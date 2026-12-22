import { z } from "zod";
import { allowed, configured, fail, overLimit } from "@/lib/access";
import { analyse, METHOD_VERSION, type InputDocument, type Trace } from "@/lib/analyze";
import { ClaudeLlm } from "@/lib/claude";
import { contribute } from "@/lib/contribution";
import { KINDS, toDocument, UnsupportedFile } from "@/lib/files";
import { reasonFor } from "@/lib/reasons";
import { PostgresStore } from "@/lib/store";
import { withKo } from "@/lib/koNames";

export const maxDuration = 300;

const MAX_BASE64 = 4_000_000; // about 3 MB of files; the platform refuses larger requests
const MAX_CHARACTERS = 50000; // text documents together

const Body = z.object({
  code: z.string(),
  improve: z.boolean().optional(), // agreed to the wording being recorded for improving the analysis
  files: z
    .array(
      z.object({
        kind: z.enum(KINDS),
        name: z.string().min(1).max(200),
        data: z.string().min(1),
      }),
    )
    .min(1)
    .max(KINDS.length),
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
  // A job description alone says what the job asks for, not what the person did.
  if (documents.every((doc) => doc.kind === "job_description")) return fail(400, "invalid");

  try {
    const over = await overLimit(request, "analyze");
    if (over) return fail(429, over);
  } catch (error) {
    console.error("usage check failed", error);
    return fail(503, "database");
  }

  // One JSON object per line: {"step": ...} while working, then {"report": ...} or {"error": ...}.
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (value: unknown) => controller.enqueue(encoder.encode(JSON.stringify(value) + "\n"));
      const store = new PostgresStore(process.env.DATABASE_URL!);
      const llm = new ClaudeLlm();
      const trace: Trace = { method: METHOD_VERSION };
      const started = Date.now();
      const keepText = body.data.improve === true;
      // The record of how this run went, for improving the method. A failure to save it
      // never blocks the answer. With consent it holds the wording too, and the browser
      // gets what it needs to delete it again.
      const record = (outcome: string) => {
        trace.usage = llm.usage; // tokens and time per skill
        return store
          .saveLog({
            method: METHOD_VERSION,
            outcome,
            ms: Date.now() - started,
            inputTokens: llm.inputTokens,
            outputTokens: llm.outputTokens,
            trace,
            hasText: trace.text !== undefined,
          })
          .catch((error) => {
            console.error("analysis log not saved", error);
            return null;
          });
      };
      try {
        send({ step: "extract" });
        await store.ping();
        const report = await analyse(documents, llm, store, { onStep: (step) => send({ step }), trace, keepText });
        if (report.statements === 0) send({ error: "nothing_found", log: await record("nothing_found") });
        else {
          // What this analysis adds to the data. The report is complete without it,
          // so a failure here only leaves that part out.
          const contribution = await contribute(trace, store).catch((error) => {
            console.error("contribution not counted", error);
            return null;
          });
          send({ report: withKo(contribution ? { ...report, contribution } : report), log: await record("ok") });
        }
      } catch (error) {
        console.error("analysis failed", error);
        const reason = reasonFor(error);
        send({ error: reason, log: await record(reason) });
      } finally {
        await store.close().catch(() => {});
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}

const Removal = z.object({ id: z.uuid(), token: z.string().min(1).max(100) });

// "Delete my data": removes a run's record that holds the person's wording.
export async function DELETE(request: Request) {
  const body = Removal.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid");
  if (!process.env.DATABASE_URL) return fail(503, "not_configured");
  const store = new PostgresStore(process.env.DATABASE_URL);
  try {
    return Response.json({ deleted: await store.deleteLog(body.data.id, body.data.token) });
  } catch (error) {
    console.error("delete failed", error);
    return fail(500, "failed");
  } finally {
    await store.close().catch(() => {});
  }
}
