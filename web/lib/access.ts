import { createHash, timingSafeEqual } from "node:crypto";
import postgres from "postgres";

const digest = (value: string) => createHash("sha256").update(value).digest();

// The access code is paused: the site works without it unless
// ACCESS_CODE_REQUIRED=1 is set. While it is off, usage limits (below) keep
// the cost of the paid analysis bounded.
export const codeRequired = () => process.env.ACCESS_CODE_REQUIRED === "1";

export function allowed(code: string) {
  if (!codeRequired()) return true;
  const expected = process.env.ACCESS_CODE;
  return Boolean(expected) && timingSafeEqual(digest(code), digest(expected!));
}

export const configured = () =>
  Boolean(process.env.DATABASE_URL && process.env.ANTHROPIC_API_KEY && (!codeRequired() || process.env.ACCESS_CODE));

export const fail = (status: number, error: string) => Response.json({ error }, { status });

type Kind = "analyze" | "share" | "survey" | "caricature" | "pin" | "find" | "insight" | "lookup" | "queue" | "notify" | "email";

const limit = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
};

// Per day (UTC): what one visitor may do, and what the whole site may do.
const LIMITS: Record<Kind, () => { visitor: number; site: number }> = {
  analyze: () => ({ visitor: limit("ANALYSES_PER_VISITOR_PER_DAY", 5), site: limit("ANALYSES_PER_DAY", 200) }),
  // Joining the waiting line once the site's daily analyses are used up (lib/queue.ts).
  // The line has its own size limit, so the site figure here is only a backstop.
  queue: () => ({ visitor: limit("QUEUED_PER_VISITOR_PER_DAY", 5), site: limit("QUEUED_PER_DAY", 100000) }),
  // Emails (lib/email.ts). The free Brevo plan sends 300 a day: at most 200 go to
  // people waiting in line (one per analysis), so report links get the rest.
  notify: () => ({ visitor: limit("QUEUE_EMAILS_PER_VISITOR_PER_DAY", 5), site: limit("QUEUE_EMAILS_PER_DAY", 100000) }),
  email: () => ({ visitor: limit("EMAILS_PER_VISITOR_PER_DAY", 5), site: limit("EMAILS_PER_DAY", 90) }),
  share: () => ({ visitor: limit("SHARES_PER_VISITOR_PER_DAY", 20), site: limit("SHARES_PER_DAY", 1000) }),
  survey: () => ({ visitor: limit("SURVEYS_PER_VISITOR_PER_DAY", 10), site: limit("SURVEYS_PER_DAY", 400) }),
  pin: () => ({ visitor: limit("PINS_PER_VISITOR_PER_DAY", 10), site: limit("PINS_PER_DAY", 2000) }),
  // Looking for a pin by code or birth date: kept low so neither can be guessed at.
  find: () => ({ visitor: limit("PIN_SEARCHES_PER_VISITOR_PER_DAY", 30), site: limit("PIN_SEARCHES_PER_DAY", 5000) }),
  // No paid work behind these two; the limits only keep the database from being hammered.
  insight: () => ({ visitor: limit("INSIGHTS_PER_VISITOR_PER_DAY", 200), site: limit("INSIGHTS_PER_DAY", 20000) }),
  lookup: () => ({ visitor: limit("LOOKUPS_PER_VISITOR_PER_DAY", 1000), site: limit("LOOKUPS_PER_DAY", 100000) }),
  caricature: () => ({ visitor: limit("CARICATURES_PER_VISITOR_PER_DAY", 10), site: limit("CARICATURES_PER_DAY", 400) }),
};

// The visitor is the caller's network address, stored only as a hash.
function visitor(request: Request) {
  const address = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  return digest(`${process.env.DATABASE_URL}|${address}`).toString("hex").slice(0, 32);
}

// Counts one use and says whether it is still within today's limits:
// null when it is, otherwise the error to answer with.
export async function overLimit(request: Request, kind: Kind): Promise<"visitor_limit" | "site_limit" | null> {
  const { visitor: perVisitor, site } = LIMITS[kind]();
  const who = visitor(request);
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false, idle_timeout: 5, connect_timeout: 15 });
  try {
    // Paid analyses have their own places (lib/queue.ts) and do not use up the free ones.
    const [total] = await sql`
      SELECT coalesce(sum(uses), 0)::int AS uses FROM usage_count
      WHERE day = current_date AND kind = ${kind} AND visitor <> 'paid'`;
    if (total.uses >= site) return "site_limit";
    // The count only moves while under the limit, so a refused try costs nothing.
    const rows = await sql`
      INSERT INTO usage_count AS u (day, kind, visitor, uses) VALUES (current_date, ${kind}, ${who}, 1)
      ON CONFLICT (day, kind, visitor) DO UPDATE SET uses = u.uses + 1 WHERE u.uses < ${perVisitor}
      RETURNING uses`;
    return rows.length > 0 && perVisitor > 0 ? null : "visitor_limit";
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}
