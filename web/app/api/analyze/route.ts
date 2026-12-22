import { after } from "next/server";
import { z } from "zod";
import { allowed, configured, fail, overLimit } from "@/lib/access";
import type { InputDocument } from "@/lib/analyze";
import { KINDS, toDocument, UnsupportedFile } from "@/lib/files";
import { Queue } from "@/lib/queue";
import { kick } from "@/lib/queueWorker";
import { runAnalysis } from "@/lib/runAnalysis";
import { PostgresStore } from "@/lib/store";

export const maxDuration = 300;

const MAX_BASE64 = 4_000_000; // about 3 MB of files; the platform refuses larger requests
const MAX_CHARACTERS = 50000; // text documents together

const Body = z.object({
  code: z.string(),
  improve: z.boolean().optional(), // agreed to the wording being recorded for improving the analysis
  lang: z.enum(["en", "ko"]).optional(), // the page's language, kept with a queued request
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

  // Once people are waiting, or today's analyses are used up, a new request joins the
  // line (lib/queue.ts) and the person is told their place and the expected wait.
  let queued = false;
  try {
    const queue = new Queue();
    try {
      queued = (await queue.waiting()) > 0;
    } finally {
      await queue.close();
    }
    if (!queued) {
      const over = await overLimit(request, "analyze");
      if (over === "visitor_limit") return fail(429, over);
      queued = over === "site_limit";
    }
  } catch (error) {
    console.error("usage check failed", error);
    return fail(503, "database");
  }
  if (queued) return joinQueue(request, documents, body.data.improve === true, body.data.lang ?? "en");

  // One JSON object per line: {"step": ...} while working, then {"report": ...} or {"error": ...}.
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (value: unknown) => controller.enqueue(encoder.encode(JSON.stringify(value) + "\n"));
      try {
        send(await runAnalysis(documents, { improve: body.data.improve === true, onStep: (step) => send({ step }) }));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// Answers 202 with the ticket and the expected wait, and starts a worker in case
// there is room today (the line may only be there because it was busy a moment ago).
async function joinQueue(request: Request, documents: InputDocument[], improve: boolean, lang: string) {
  const queue = new Queue();
  try {
    const over = await overLimit(request, "queue");
    if (over) return fail(429, over === "visitor_limit" ? "visitor_limit" : "queue_full");
    const ticket = await queue.join(documents, { improve, lang });
    if (!ticket) return fail(503, "queue_full");
    const status = await queue.status(ticket);
    const origin = new URL(request.url).origin;
    after(() => kick(origin));
    return Response.json({ queued: { ...ticket, ...status } }, { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("joining the queue failed", error);
    return fail(503, "database");
  } finally {
    await queue.close();
  }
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
