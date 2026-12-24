import { after } from "next/server";
import { z } from "zod";
import { fail, overLimit } from "@/lib/access";
import { emailConfigured } from "@/lib/email";
import { Queue } from "@/lib/queue";
import { payConfig } from "@/lib/pay";
import { kick, tell } from "@/lib/queueWorker";

const Id = z.uuid();
const Secret = z.string().min(10).max(100);

// The secret travels in a header, never in the address, so it stays out of logs.
function ticket(request: Request, id: string) {
  const secret = request.headers.get("x-queue-secret") ?? "";
  return Id.safeParse(id).success && Secret.safeParse(secret).success ? { id, secret } : null;
}

// Where a queued analysis stands: its place in line and the expected wait, or the
// finished report. Asking also nudges the workers, in case the chain had stopped.
export async function GET(request: Request, { params }: RouteContext<"/api/queue/[id]">) {
  const found = ticket(request, (await params).id);
  if (!found) return fail(400, "invalid");
  if (!process.env.DATABASE_URL) return fail(503, "not_configured");
  const queue = new Queue();
  try {
    const status = await queue.status(found);
    if (!status) return fail(404, "not_found");
    if ((status.status === "waiting" && status.today) || status.status === "running") {
      const origin = new URL(request.url).origin;
      if (await queue.hasWork()) after(() => kick(origin));
    }
    // pay: the price of skipping the line, when payments are set up (lib/pay.ts).
    const pay = status.status === "waiting" && !status.priority ? (payConfig()?.price ?? null) : null;
    return Response.json({ ...status, pay }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("queue status failed", error);
    return fail(503, "database");
  } finally {
    await queue.close();
  }
}

const Notify = z.object({ email: z.email().max(254) });

// "Email me when it is ready": keeps the address (sealed) until the result is final,
// or sends at once if it already is.
export async function POST(request: Request, { params }: RouteContext<"/api/queue/[id]">) {
  const found = ticket(request, (await params).id);
  const body = Notify.safeParse(await request.json().catch(() => null));
  if (!found || !body.success) return fail(400, "invalid");
  if (!process.env.DATABASE_URL || !emailConfigured()) return fail(503, "not_configured");
  const queue = new Queue();
  try {
    const over = await overLimit(request, "notify");
    if (over) return fail(429, over);
    const when = await queue.notifyAt(found, body.data.email);
    if (!when) return fail(404, "not_found");
    if (when === "now") await tell(queue, found.id);
    return Response.json({ saved: true });
  } catch (error) {
    console.error("queue email request failed", error);
    return fail(503, "database");
  } finally {
    await queue.close();
  }
}

// Leaves the line, or deletes a finished result.
export async function DELETE(request: Request, { params }: RouteContext<"/api/queue/[id]">) {
  const found = ticket(request, (await params).id);
  if (!found) return fail(400, "invalid");
  if (!process.env.DATABASE_URL) return fail(503, "not_configured");
  const queue = new Queue();
  try {
    return Response.json({ deleted: await queue.remove(found) });
  } catch (error) {
    console.error("queue delete failed", error);
    return fail(500, "failed");
  } finally {
    await queue.close();
  }
}
