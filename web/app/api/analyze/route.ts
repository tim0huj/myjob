import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { analyse } from "@/lib/analyze";
import { ClaudeLlm, Refused } from "@/lib/claude";
import { DOCUMENT_WEIGHT } from "@/lib/scoring";
import { PostgresStore } from "@/lib/store";

export const maxDuration = 300;

const MAX_CHARACTERS = 30000; // all documents together

const Body = z.object({
  code: z.string(),
  documents: z
    .array(
      z.object({
        kind: z.enum(Object.keys(DOCUMENT_WEIGHT) as [keyof typeof DOCUMENT_WEIGHT]),
        text: z.string().trim().min(1),
      }),
    )
    .min(1)
    .max(7),
});

const digest = (value: string) => createHash("sha256").update(value).digest();

// Every analysis costs Claude API money, so until there are user accounts the
// page only works for people who know ACCESS_CODE.
function allowed(code: string) {
  const expected = process.env.ACCESS_CODE;
  return Boolean(expected) && timingSafeEqual(digest(code), digest(expected!));
}

const fail = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid");
  if (!process.env.ACCESS_CODE || !process.env.DATABASE_URL || !process.env.ANTHROPIC_API_KEY) {
    return fail(503, "not_configured");
  }
  if (!allowed(body.data.code)) return fail(401, "wrong_code");
  const size = body.data.documents.reduce((sum, doc) => sum + doc.text.length, 0);
  if (size > MAX_CHARACTERS) return fail(413, "too_long");

  // One JSON object per line: {"step": ...} while working, then {"report": ...} or {"error": ...}.
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (value: unknown) => controller.enqueue(encoder.encode(JSON.stringify(value) + "\n"));
      const store = new PostgresStore(process.env.DATABASE_URL!);
      try {
        const report = await analyse(body.data.documents, new ClaudeLlm(), store, (step) => send({ step }));
        send({ report });
      } catch (error) {
        console.error("analysis failed", error);
        send({ error: error instanceof Refused ? "refused" : "failed" });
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
