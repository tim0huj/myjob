import { after } from "next/server";
import { workOnce } from "@/lib/queueWorker";

export const maxDuration = 300;

// Starts one worker on the waiting line. Safe to call at any time and by anyone:
// it only ever runs what is already in line, within today's limit and the
// number of workers allowed at once (lib/queue.ts). GET is for the Vercel cron.
function start(request: Request) {
  const origin = new URL(request.url).origin;
  after(() => workOnce(origin));
  return Response.json({ started: true }, { headers: { "Cache-Control": "no-store" } });
}

export const POST = start;
export const GET = start;
