import { after } from "next/server";
import { z } from "zod";
import { fail } from "@/lib/access";
import { Queue } from "@/lib/queue";
import { kick } from "@/lib/queueWorker";
import { payConfig } from "@/lib/pay";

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
