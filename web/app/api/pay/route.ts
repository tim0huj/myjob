import { z } from "zod";
import { fail } from "@/lib/access";
import { createCheckout, payConfig } from "@/lib/pay";
import { Queue } from "@/lib/queue";

const Body = z.object({ id: z.uuid(), secret: z.string().min(10).max(100), lang: z.enum(["en", "ko"]).optional() });

// Starts a Polar checkout to move a waiting analysis to the front of the line.
// Answers { url } to send the person to; Polar sends them back to /analyze with the
// checkout id, where /api/pay/confirm checks the payment.
export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid");
  const config = payConfig();
  if (!config || !process.env.DATABASE_URL) return fail(503, "not_configured");
  const { id, secret } = body.data;
  const lang = body.data.lang ?? "en";
  const queue = new Queue();
  try {
    const status = await queue.status({ id, secret });
    if (!status) return fail(404, "not_found");
    if (status.status !== "waiting" || status.priority) return fail(409, "not_waiting");
    const origin = new URL(request.url).origin;
    // The ticket's secret stays out of the address: the page finds it in this browser.
    const checkout = await createCheckout(
      config,
      id,
      `${origin}/analyze?lang=${lang}&paid={CHECKOUT_ID}`,
      `${origin}/analyze?lang=${lang}`,
    );
    if (!checkout.url) throw new Error("polar checkout without url");
    return Response.json({ url: checkout.url }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("checkout failed", error);
    return fail(502, "payment");
  } finally {
    await queue.close();
  }
}
