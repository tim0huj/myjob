# Revenue: ads, affiliate course links, paid "skip the line"

All three are off until their settings exist. Set them in Vercel (Project → Settings →
Environment Variables, Production) and redeploy. `NEXT_PUBLIC_*` values are built into
the pages, so they need a new deployment to take effect.

## 1. Ads (Google AdSense) — occupation pages only

Shown only on `/jobs` and `/jobs/[id]` (`components/AdSlot.tsx`). Never on reports,
analyses, shared results or the queue.

| Variable | Example | From |
|---|---|---|
| `NEXT_PUBLIC_ADSENSE_CLIENT` | `ca-pub-1234567890123456` | AdSense → Account → Account information |
| `NEXT_PUBLIC_ADSENSE_SLOT_JOB` | `1234567890` | AdSense → Ads → By ad unit → Display ad, responsive |

With the publisher id set, the site also serves `/ads.txt` and the
`google-adsense-account` meta tag that AdSense needs to approve the site. Order: set
the client id first and deploy, then request the site review in AdSense, then add the
slot id once an ad unit exists.

Consent: turn on AdSense → Privacy & messaging → European regulations message (Google's
own certified consent tool). Without it, visitors from the EEA, UK and Switzerland only
get limited ads.

## 2. Recommended courses — "Skills to add"

Every skill to add (AI career paths, and the skill plan under job fit) gets course
searches on **Coursera, edX and DataCamp** (`components/CourseLinks.tsx`,
`lib/monetize.ts`). They are plain links now and become affiliate links when a value is set:

| Variable | Program |
|---|---|
| `NEXT_PUBLIC_AFFILIATE_COURSERA` | Coursera affiliate program (15–45%, 30-day cookie) |
| `NEXT_PUBLIC_AFFILIATE_EDX` | edX affiliate program |
| `NEXT_PUBLIC_AFFILIATE_DATACAMP` | DataCamp affiliate program |

A value can be: a tracking link with `{url}` where the course address goes; a tracking
link without it (Impact style, the course address is added as `u`); or only parameters
such as `utm_source=myjob&ref=123`, which are added to the course address. Once any is
set, affiliate links carry `rel="sponsored"` and a disclosure line is shown.

## 3. Paid "skip the line" (Polar)

**Switched off since 2026-12-25** (Polar declined the account). It only runs when `PAID_ENABLED=1`
is set next to the Polar variables; without it the button, `/api/pay` and the payment sections of
the privacy policy and terms are not shown.

A person waiting in the queue can pay once to move their analysis to the front. Paid
tickets run before free ones and even when the free daily limit is used up, within
`PAID_PER_DAY` (default 100). Paid runs are counted separately (`usage_count.visitor =
'paid'`) and do not use up free places. `paid_order` stores checkout id, amount and
currency only.

Flow: queued page → `POST /api/pay` (Polar checkout with `metadata.queue_id`) → Polar
→ back to `/analyze?paid={CHECKOUT_ID}` → `POST /api/pay/confirm` asks Polar whether the
checkout succeeded for that ticket → ticket gets `priority = true` → worker starts.

| Variable | Notes |
|---|---|
| `POLAR_ACCESS_TOKEN` | Organization access token, scopes `checkouts:read`, `checkouts:write` |
| `POLAR_PRODUCT_ID` | One-time product "Skip the line", price set in Polar |
| `POLAR_SERVER` | `sandbox` while testing with Polar's sandbox; leave empty for production |
| `PAID_PRICE_LABEL` | Price shown on the button, e.g. `$5` |
| `PAID_PER_DAY` | Paid analyses per day on top of the free limit (default 100) |

Before going live run the workflow `Load taxonomy` with task `schema` (adds
`analysis_queue.priority` and `paid_order`).

Refunds are manual in the Polar dashboard. The site logs
`paid after the analysis had started; refund in Polar <checkout id>` when a payment
arrived too late, and failed analyses of paid tickets should be refunded the same way.

Why Polar: it is a merchant of record (handles VAT/sales tax worldwide) and pays out to
Korea. Stripe does not take Korea-based sellers; Lemon Squeezy closed to new sellers in
November 2026 and shuts down in March 2027. Paddle is the alternative.

## Pages

`/privacy` and `/terms` (English and Korean, text in `app/text.ts` → `money.legal`),
linked from the front page and the occupation pages.
