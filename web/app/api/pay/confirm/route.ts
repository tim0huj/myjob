import { after } from "next/server";
import { z } from "zod";
import { fail } from "@/lib/access";
import { getCheckout, paidFor, payConfig } from "@/lib/pay";
import { Queue } from "@/lib/queue";
import { kick } from "@/lib/queueWorker";

const Body = z.object({ checkout: z.string().min(5).max(100), id: z.uuid(), secret: z.string().min(10).max(100) });

// After Polar sends the person back: asks Polar whether the checkout succeeded for this
// ticket, then moves the ticket to the front and starts a worker. Answers
// { result: "ok" | "pending" | "used" | "late" }. "pending" means Polar has not
// finished taking the payment yet; the page asks again a little later.
export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid");
  const config = payConfig();
  if (!config || !process.env.DATABASE_URL) return fail(503, "not_configured");
  const { checkout: checkoutId, id, secret } = body.data;
  let checkout;
  try {
    checkout = await getCheckout(config, checkoutId);
  } catch (error) {
    console.error("checkout lookup failed", error);
    return fail(502, "payment");
  }
  if (checkout.status === "open" || checkout.status === "confirmed") return Response.json({ result: "pending" });
  if (!paidFor(checkout, config.product, id)) return fail(402, "not_paid");
  const queue = new Queue();
  try {
    const result = await queue.prioritize(
      { id, secret },
      { id: checkout.id, amount: checkout.total_amount ?? null, currency: checkout.currency ?? null },
    );
    if (!result) return fail(404, "not_found");
    if (result === "late") console.error("paid after the analysis had started; refund in Polar", checkout.id);
    if (result === "ok") {
      const origin = new URL(request.url).origin;
      after(() => kick(origin));
    }
    return Response.json({ result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("prioritize failed", error);
    return fail(503, "database");
  } finally {
    await queue.close();
  }
}
