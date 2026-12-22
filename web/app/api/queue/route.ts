import { fail } from "@/lib/access";
import { Queue } from "@/lib/queue";

// The waiting line as it stands now: how many wait, how many run, today's use and limit.
// Numbers only, for the site owner (and the front page if it ever wants them).
export async function GET() {
  if (!process.env.DATABASE_URL) return fail(503, "not_configured");
  const queue = new Queue();
  try {
    return Response.json(await queue.summary(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("queue summary failed", error);
    return fail(503, "database");
  } finally {
    await queue.close();
  }
}
