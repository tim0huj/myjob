// Paid "skip the line" for a queued analysis, sold through Polar (polar.sh), a
// merchant of record: Polar is the seller towards the buyer, charges and pays the
// sales taxes of each country, and pays the site owner out. Stripe does not take
// sellers based in Korea, and Lemon Squeezy closed to new sellers in November 2026.
//
// Off unless PAID_ENABLED is "1" and these are set (server only). Since 2026-12-25 it is
// switched off: Polar declined the account, so the button and the legal text about payments
// are not shown.
//   PAID_ENABLED        "1" to offer the paid option at all
//   POLAR_ACCESS_TOKEN  an organization access token with checkouts:read and checkouts:write
//   POLAR_PRODUCT_ID    the one-time product "Skip the line" (its price is set in Polar)
//   POLAR_SERVER        "sandbox" to test with Polar's test cards, otherwise production
//   PAID_PRICE_LABEL    the price as shown on the button, e.g. "$5" (Polar's price wins)
//   PAID_PER_DAY        paid analyses a day on top of the free daily limit (default 100)
//
// There are no accounts, so a payment is tied to the queue ticket: the checkout carries
// the ticket id in its metadata, and on return the site asks Polar whether that checkout
// succeeded before moving the ticket to the front. A checkout can be used only once.

export type PayConfig = { token: string; product: string; api: string; price: string };

export function payConfig(env: Record<string, string | undefined> = process.env): PayConfig | null {
  const token = env.POLAR_ACCESS_TOKEN?.trim();
  const product = env.POLAR_PRODUCT_ID?.trim();
  if (env.PAID_ENABLED !== "1" || !token || !product) return null;
  const api = env.POLAR_SERVER === "sandbox" ? "https://sandbox-api.polar.sh" : "https://api.polar.sh";
  return { token, product, api, price: env.PAID_PRICE_LABEL?.trim() || "$5" };
}

export const paidPerDay = (env: Record<string, string | undefined> = process.env) => {
  const value = Number(env.PAID_PER_DAY);
  return Number.isInteger(value) && value >= 0 ? value : 100;
};

export type Checkout = {
  id: string;
  status: "open" | "expired" | "confirmed" | "succeeded" | "failed";
  url?: string;
  product_id?: string | null;
  products?: { id: string }[];
  metadata?: Record<string, unknown>;
  total_amount?: number;
  currency?: string;
};

// Whether a checkout paid for skipping the line with this ticket.
export function paidFor(checkout: Checkout, product: string, queueId: string) {
  const products = [checkout.product_id, ...(checkout.products ?? []).map((item) => item.id)].filter(Boolean);
  return checkout.status === "succeeded" && products.includes(product) && checkout.metadata?.queue_id === queueId;
}

async function polar<T>(config: PayConfig, path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${config.api}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json", ...init.headers },
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`polar ${path}: ${response.status} ${(await response.text()).slice(0, 300)}`);
  return (await response.json()) as T;
}

// successUrl must keep "{CHECKOUT_ID}" as written: Polar puts the checkout id there.
export function createCheckout(config: PayConfig, queueId: string, successUrl: string, returnUrl: string) {
  return polar<Checkout>(config, "/v1/checkouts/", {
    method: "POST",
    body: JSON.stringify({
      products: [config.product],
      success_url: successUrl,
      return_url: returnUrl,
      metadata: { queue_id: queueId, purpose: "skip_line" },
      allow_discount_codes: true,
    }),
  });
}

export const getCheckout = (config: PayConfig, id: string) => polar<Checkout>(config, `/v1/checkouts/${encodeURIComponent(id)}`);
