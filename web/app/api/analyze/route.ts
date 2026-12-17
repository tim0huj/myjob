import { z } from "zod";
import { allowed, configured, fail } from "@/lib/access";
import { analyse, METHOD_VERSION, type InputDocument, type Trace } from "@/lib/analyze";
import { ClaudeLlm } from "@/lib/claude";
import { toDocument, UnsupportedFile } from "@/lib/files";
import { reasonFor } from "@/lib/reasons";
import { PostgresStore } from "@/lib/store";

export const maxDuration = 300;

const MAX_BASE64 = 4_000_000; // about 3 MB of files; the platform refuses larger requests
const MAX_CHARACTERS = 30000; // text documents together

const Body = z.object({
  code: z.string(),
  files: z
    .array(
      z.object({
        kind: z.enum(["resume", "job_description"]),
        name: z.string().min(1).max(200),
        data: z.string().min(1),
      }),
    )
    .min(1)
    .max(2),
});

export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid");
  if (!configured()) return fail(503, "not_configured");
  if (!allowed(body.data.code)) return fail(401, "wrong_code");
  if (body.data.files.reduce((sum, file) => sum + file.data.length, 0) > MAX_BASE64) return fail(413, "too_long");

  let documents: InputDocument[];
  try {
    documents = await Promise.all(body.data.files.map(toDocument));
  } catch (error) {
    if (error instanceof UnsupportedFile) return fail(415, "unsupported");
    throw error;
  }
  const characters = documents.reduce((sum, doc) => sum + ("text" in doc ? doc.text.length : 0), 0);
  if (characters > MAX_CHARACTERS) return fail(413, "too_long");
  if (documents.some((doc) => "text" in doc && !doc.text.trim())) return fail(415, "unsupported");

  // One JSON object per line: {"step": ...} while working, then {"report": ...} or {"error": ...}.
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (value: unknown) => controller.enqueue(encoder.encode(JSON.stringify(value) + "\n"));
      const store = new PostgresStore(process.env.DATABASE_URL!);
      const llm = new ClaudeLlm();
      const trace: Trace = { method: METHOD_VERSION };
      const started = Date.now();
      let outcome = "ok";
      try {
        send({ step: "extract" });
        await store.ping();
        const report = await analyse(documents, llm, store, { onStep: (step) => send({ step }), trace });
        if (report.statements === 0) send({ error: (outcome = "nothing_found") });
        else send({ report });
      } catch (error) {
        console.error("analysis failed", error);
        send({ error: (outcome = reasonFor(error)) });
      } finally {
        // The record of how this run went, for improving the method. Never blocks the answer.
        await store
          .saveLog({
            method: METHOD_VERSION,
            outcome,
            ms: Date.now() - started,
            inputTokens: llm.inputTokens,
            outputTokens: llm.outputTokens,
            trace,
          })
          .catch((error) => console.error("analysis log not saved", error));
        await store.close().catch(() => {});
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
