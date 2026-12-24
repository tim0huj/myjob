import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import postgres from "postgres";
import type { InputDocument } from "./analyze";
import { paidPerDay } from "./pay";
import type { Outcome } from "./runAnalysis";

// The waiting line for analyses once the site's daily limit is reached.
//
// The site runs at most ANALYSES_PER_DAY analyses a day (UTC). When that is used up,
// or when people are already waiting, a new request joins the line instead of being
// turned away. Each day the line is worked through in order, up to the daily limit,
// by a few workers at once (POST /api/queue/work). There are no accounts, so the
// person gets a private ticket (id + secret) that lives in their browser and in a
// link they can keep; only a hash of the secret is stored.
//
// Tables (db/schema.sql): analysis_queue (the line itself) and queue_day (one row per
// day: how many joined, the longest the line got, how many were run or turned away).
// queue_day is what tells the site owner whether the daily limit needs raising.
//
// A paid ticket (lib/pay.ts, table paid_order) has priority: it goes before every free
// one and runs even when the free daily limit is used up, within PAID_PER_DAY. Paid runs
// are counted in usage_count under the visitor 'paid' and do not use up free places.

const number = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
};

export const dailyCap = () => Math.floor(number("ANALYSES_PER_DAY", 200));
export const workers = () => Math.max(1, Math.floor(number("QUEUE_WORKERS", 2)));
const MAX_WAITING = () => Math.floor(number("QUEUE_MAX", 3000));
const MAX_BYTES = () => number("QUEUE_MAX_MB", 150) * 1_000_000;
const RESULT_DAYS = 30; // results not picked up are deleted after this
const STALE_MINUTES = 10; // a run that has not finished by then is taken as lost
const MAX_ATTEMPTS = 2;
const DEFAULT_MINUTES = 2; // per analysis, until the site has its own timings
const RETRY = new Set(["busy", "timeout"]); // worth trying again later
// The site's own setup is broken (AI key, credit, database): nobody's request is at
// fault, so it goes back in line untouched and the workers pause until it is fixed.
const OWNER = new Set(["service_key", "service_credit", "database"]);

// ---------------------------------------------------------------------------
// The waiting-time estimate (pure, tested in queue.test.ts)

export type Estimate = {
  position: number; // 1 = next
  minutes: number; // from now until the result should be ready
  readyAt: string; // ISO time
  today: boolean; // whether it runs within today's limit
};

const DAY = 24 * 60 * 60 * 1000;
const startOfNextUtcDay = (now: Date, days: number) =>
  Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) + days * DAY;

// position: place in the line (1 = next). usedToday: analyses already counted today,
// including those running. Today's remaining places go first, then each later day
// takes `cap` more, starting at 00:00 UTC.
export function estimate(input: {
  position: number;
  usedToday: number;
  cap: number;
  minutesPerRun: number;
  workers: number;
  now: Date;
}): Estimate {
  const { position, cap, minutesPerRun, now } = input;
  const lanes = Math.max(1, input.workers);
  const left = Math.max(0, cap - input.usedToday);
  const runTime = (place: number) => Math.ceil(place / lanes) * minutesPerRun * 60_000;
  let at: number;
  if (position <= left) at = now.getTime() + runTime(position);
  else if (cap <= 0) at = Number.POSITIVE_INFINITY;
  else {
    const later = position - left;
    const days = Math.ceil(later / cap);
    at = startOfNextUtcDay(now, days) + runTime(later - (days - 1) * cap);
  }
  if (!Number.isFinite(at)) return { position, minutes: -1, readyAt: "", today: false };
  return {
    position,
    minutes: Math.max(1, Math.ceil((at - now.getTime()) / 60_000)),
    readyAt: new Date(at).toISOString(),
    today: position <= left,
  };
}

// ---------------------------------------------------------------------------
// Tickets and the stored documents

export const newSecret = () => randomBytes(24).toString("base64url");
const hash = (secret: string) => createHash("sha256").update(`queue|${secret}`).digest("hex");
export const matches = (secret: string, stored: string) => {
  const a = Buffer.from(hash(secret), "hex");
  const b = Buffer.from(stored, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
};

// Documents wait encrypted, with a key that is not in the database, and are deleted
// as soon as the analysis has run.
const key = () => createHash("sha256").update(`queue-key|${process.env.QUEUE_KEY || process.env.DATABASE_URL}`).digest();

export function seal(value: unknown): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

export function open<T = InputDocument[]>(sealed: Buffer): T {
  const decipher = createDecipheriv("aes-256-gcm", key(), sealed.subarray(0, 12));
  decipher.setAuthTag(sealed.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]).toString("utf8"));
}

// ---------------------------------------------------------------------------
// The database side

export type Ticket = { id: string; secret: string };
export type Status =
  | ({ status: "waiting" | "running" } & Estimate & { cap: number; priority: boolean })
  | { status: "done"; result: Outcome }
  | { status: "failed"; error: string };

export class Queue {
  private sql: postgres.Sql;

  constructor(url = process.env.DATABASE_URL!) {
    this.sql = postgres(url, { max: 2, prepare: false, idle_timeout: 5, connect_timeout: 15 });
  }

  close() {
    return this.sql.end({ timeout: 5 }).catch(() => {});
  }

  async waiting(): Promise<number> {
    const [row] = await this.sql`SELECT count(*)::int AS n FROM analysis_queue WHERE status = 'waiting'`;
    return row.n;
  }

  // Free analyses counted today (the paid ones are kept apart under the visitor 'paid').
  private async usedToday(sql: postgres.Sql | postgres.TransactionSql = this.sql): Promise<number> {
    const [row] = await sql`
      SELECT coalesce(sum(uses), 0)::int AS n FROM usage_count
      WHERE day = current_date AND kind = 'analyze' AND visitor <> 'paid'`;
    return row.n;
  }

  private async paidToday(sql: postgres.Sql | postgres.TransactionSql = this.sql): Promise<number> {
    const [row] = await sql`
      SELECT coalesce(sum(uses), 0)::int AS n FROM usage_count
      WHERE day = current_date AND kind = 'analyze' AND visitor = 'paid'`;
    return row.n;
  }

  // Average minutes per analysis over the site's recent successful runs.
  private async minutesPerRun(): Promise<number> {
    const [row] = await this.sql`
      SELECT avg(duration_ms)::float8 AS ms FROM (
        SELECT duration_ms FROM analysis_log WHERE outcome = 'ok' ORDER BY created_at DESC LIMIT 50) AS recent`;
    return row?.ms ? Math.max(0.5, row.ms / 60_000) : DEFAULT_MINUTES;
  }

  private async countDay(field: "joined" | "turned_away" | "processed" | "failed", waitMinutes = 0) {
    const peak = await this.waiting();
    await this.sql`
      INSERT INTO queue_day (day, joined, turned_away, processed, failed, peak_waiting, wait_minutes)
      VALUES (current_date, ${field === "joined" ? 1 : 0}, ${field === "turned_away" ? 1 : 0},
              ${field === "processed" ? 1 : 0}, ${field === "failed" ? 1 : 0}, ${peak}, ${waitMinutes})
      ON CONFLICT (day) DO UPDATE SET
        joined = queue_day.joined + EXCLUDED.joined,
        turned_away = queue_day.turned_away + EXCLUDED.turned_away,
        processed = queue_day.processed + EXCLUDED.processed,
        failed = queue_day.failed + EXCLUDED.failed,
        peak_waiting = greatest(queue_day.peak_waiting, EXCLUDED.peak_waiting),
        wait_minutes = queue_day.wait_minutes + EXCLUDED.wait_minutes`;
  }

  // Adds a request to the end of the line; null when the line is full.
  async join(documents: InputDocument[], options: { improve: boolean; lang: string }): Promise<Ticket | null> {
    const sealed = seal(documents);
    const [load] = await this.sql`
      SELECT count(*)::int AS n, coalesce(sum(bytes), 0)::float8 AS bytes FROM analysis_queue WHERE status = 'waiting'`;
    if (load.n >= MAX_WAITING() || load.bytes + sealed.length > MAX_BYTES()) {
      await this.countDay("turned_away");
      return null;
    }
    const secret = newSecret();
    const [row] = await this.sql`
      INSERT INTO analysis_queue (token_hash, lang, improve, documents, bytes)
      VALUES (${hash(secret)}, ${options.lang}, ${options.improve}, ${sealed}, ${sealed.length})
      RETURNING id`;
    await this.countDay("joined");
    return { id: row.id, secret };
  }

  async status(ticket: Ticket, now = new Date()): Promise<Status | null> {
    const [row] = await this.sql`
      SELECT seq, status, token_hash, result, priority FROM analysis_queue WHERE id = ${ticket.id}`;
    if (!row || !matches(ticket.secret, row.token_hash)) return null;
    if (row.status === "done") return { status: "done", result: row.result as Outcome };
    if (row.status === "failed") return { status: "failed", error: (row.result as { error?: string })?.error ?? "failed" };
    const priority = row.priority === true;
    const cap = dailyCap();
    let position = 1;
    if (row.status === "waiting") {
      const [ahead] = await this.sql`
        SELECT count(*)::int AS n FROM analysis_queue WHERE status = 'waiting'
          AND (priority > ${priority} OR (priority = ${priority} AND seq < ${row.seq}))`;
      position = ahead.n + 1;
    }
    // A paid ticket only waits for the paid places of the day.
    const used = priority ? await this.paidToday() : await this.usedToday();
    const limit = priority ? paidPerDay() : cap;
    const found = estimate({ position, usedToday: used, cap: limit, minutesPerRun: await this.minutesPerRun(), workers: workers(), now });
    return { status: row.status, ...found, cap, priority };
  }

  // The person cancels, or deletes a result they have seen ("delete my data").
  async remove(ticket: Ticket): Promise<boolean> {
    const [row] = await this.sql`SELECT token_hash, status FROM analysis_queue WHERE id = ${ticket.id}`;
    if (!row || !matches(ticket.secret, row.token_hash) || row.status === "running") return false;
    await this.sql`DELETE FROM analysis_queue WHERE id = ${ticket.id}`;
    return true;
  }

  // Housekeeping before each claim: runs that were lost go back in line (or fail after
  // MAX_ATTEMPTS), and results nobody picked up are deleted after RESULT_DAYS.
  async tidy() {
    await this.sql`
      UPDATE analysis_queue SET
        status = CASE WHEN attempts >= ${MAX_ATTEMPTS} THEN 'failed' ELSE 'waiting' END,
        result = CASE WHEN attempts >= ${MAX_ATTEMPTS} THEN '{"error":"timeout"}'::jsonb ELSE result END,
        documents = CASE WHEN attempts >= ${MAX_ATTEMPTS} THEN NULL ELSE documents END,
        finished_at = CASE WHEN attempts >= ${MAX_ATTEMPTS} THEN now() ELSE NULL END
      WHERE status = 'running' AND started_at < now() - make_interval(mins => ${STALE_MINUTES})`;
    await this.sql`
      DELETE FROM analysis_queue WHERE status IN ('done', 'failed')
        AND finished_at < now() - make_interval(days => ${RESULT_DAYS})`;
  }

  // Takes the next request in line, if today's limit and the number of workers allow.
  // It counts towards today's limit the moment it is taken. Null when there is nothing to do.
  async claim(): Promise<{ id: string; documents: InputDocument[]; improve: boolean; waited: number } | null> {
    const claimed = await this.sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(724100)`; // one claim at a time, site-wide
      const [running] = await tx`SELECT count(*)::int AS n FROM analysis_queue WHERE status = 'running'`;
      if (running.n >= workers()) return null;
      const free = (await this.usedToday(tx)) < dailyCap();
      const paid = (await this.paidToday(tx)) < paidPerDay();
      if (!free && !paid) return null;
      // Paid tickets first (when paid places are left), then free ones (when free places are left).
      const [row] = await tx`
        UPDATE analysis_queue SET status = 'running', started_at = now(), attempts = attempts + 1
        WHERE id = (
          SELECT id FROM analysis_queue
          WHERE status = 'waiting' AND ((priority AND ${paid}) OR (NOT priority AND ${free}))
          ORDER BY priority DESC, seq LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING id, documents, improve, priority, extract(epoch FROM now() - created_at)::float8 / 60 AS waited`;
      if (!row) return null;
      const counter = row.priority ? "paid" : "queue";
      await tx`
        INSERT INTO usage_count AS u (day, kind, visitor, uses) VALUES (current_date, 'analyze', ${counter}, 1)
        ON CONFLICT (day, kind, visitor) DO UPDATE SET uses = u.uses + 1`;
      return row;
    });
    if (!claimed) return null;
    try {
      return { id: claimed.id, documents: open(claimed.documents), improve: claimed.improve, waited: claimed.waited };
    } catch (error) {
      console.error("queued documents could not be opened", error);
      await this.finish(claimed.id, { error: "failed", log: null }, 0);
      return null;
    }
  }

  // Stores how a run ended. A failure that may pass (busy, timeout) goes back in line
  // once; anything else is final. The documents are deleted once the result is final.
  // Answers false when the workers should stop (the site's setup is broken).
  async finish(id: string, outcome: Outcome, waited: number): Promise<boolean> {
    if ("error" in outcome && OWNER.has(outcome.error)) {
      await this.sql.begin(async (tx) => {
        await tx`UPDATE analysis_queue SET status = 'waiting', started_at = NULL, attempts = greatest(attempts - 1, 0) WHERE id = ${id}`;
        await tx`
          UPDATE usage_count SET uses = greatest(uses - 1, 0)
          WHERE day = current_date AND kind = 'analyze'
            AND visitor = (SELECT CASE WHEN priority THEN 'paid' ELSE 'queue' END FROM analysis_queue WHERE id = ${id})`;
      });
      return false;
    }
    if ("error" in outcome && RETRY.has(outcome.error)) {
      const [row] = await this.sql`
        UPDATE analysis_queue SET status = 'waiting', started_at = NULL
        WHERE id = ${id} AND attempts < ${MAX_ATTEMPTS} RETURNING id`;
      if (row) return true;
    }
    const ok = "report" in outcome;
    await this.sql`
      UPDATE analysis_queue SET status = ${ok ? "done" : "failed"}, result = ${this.sql.json(outcome as never)},
        documents = NULL, bytes = 0, finished_at = now()
      WHERE id = ${id}`;
    await this.countDay(ok ? "processed" : "failed", ok ? Math.round(waited) : 0);
    return true;
  }

  // Asks to be emailed when the result is ready. The address and the ticket's secret
  // (needed for the link in the email) are kept sealed and deleted once it is sent.
  // Answers "later", "now" (already finished: send at once) or null (wrong ticket).
  async notifyAt(ticket: Ticket, email: string): Promise<"later" | "now" | null> {
    const [row] = await this.sql`SELECT token_hash, status FROM analysis_queue WHERE id = ${ticket.id}`;
    if (!row || !matches(ticket.secret, row.token_hash)) return null;
    await this.sql`UPDATE analysis_queue SET notify = ${seal({ email, secret: ticket.secret })} WHERE id = ${ticket.id}`;
    return row.status === "waiting" || row.status === "running" ? "later" : "now";
  }

  // Once a request has its final result: who asked to be told, taken out of the row.
  async takeNotify(id: string): Promise<{ email: string; secret: string; lang: "en" | "ko"; ok: boolean } | null> {
    const [row] = await this.sql`
      UPDATE analysis_queue AS q SET notify = NULL
      FROM (SELECT id, notify FROM analysis_queue WHERE id = ${id} AND notify IS NOT NULL
              AND status IN ('done', 'failed') FOR UPDATE) AS old
      WHERE q.id = old.id
      RETURNING old.notify, q.lang, q.status`;
    if (!row) return null;
    try {
      const { email, secret } = open<{ email: string; secret: string }>(row.notify);
      return { email, secret, lang: row.lang === "ko" ? "ko" : "en", ok: row.status === "done" };
    } catch {
      return null;
    }
  }

  // For the owner and the front page: the line as it stands now, nothing personal.
  async summary() {
    const [line] = await this.sql`
      SELECT count(*) FILTER (WHERE status = 'waiting')::int AS waiting,
             count(*) FILTER (WHERE status = 'running')::int AS running
      FROM analysis_queue`;
    return { ...line, usedToday: await this.usedToday(), cap: dailyCap(), workers: workers() };
  }

  // Moves a ticket to the front after Polar has confirmed its checkout (lib/pay.ts).
  // A checkout counts once: it is stored in paid_order, tied to this ticket. Answers
  // "ok" (moved, or already moved by this checkout), "used" (the checkout belongs to
  // another ticket), "late" (the analysis had already started or finished) or null
  // (no such ticket, or wrong secret).
  async prioritize(ticket: Ticket, checkout: { id: string; amount: number | null; currency: string | null }) {
    const [row] = await this.sql`SELECT token_hash, status FROM analysis_queue WHERE id = ${ticket.id}`;
    if (!row || !matches(ticket.secret, row.token_hash)) return null;
    return this.sql.begin(async (tx) => {
      await tx`
        INSERT INTO paid_order (checkout_id, queue_id, amount, currency)
        VALUES (${checkout.id}, ${ticket.id}, ${checkout.amount}, ${checkout.currency})
        ON CONFLICT (checkout_id) DO NOTHING`;
      const [order] = await tx`SELECT queue_id FROM paid_order WHERE checkout_id = ${checkout.id}`;
      if (order.queue_id !== ticket.id) return "used" as const;
      const [moved] = await tx`
        UPDATE analysis_queue SET priority = true WHERE id = ${ticket.id} AND status = 'waiting' RETURNING id`;
      if (moved) return "ok" as const;
      const [current] = await tx`SELECT priority FROM analysis_queue WHERE id = ${ticket.id}`;
      return current?.priority ? ("ok" as const) : ("late" as const);
    });
  }

  async hasWork(): Promise<boolean> {
    const [row] = await this.sql`
      SELECT (SELECT count(*) FROM analysis_queue WHERE status = 'waiting') > 0
         AND (SELECT count(*) FROM analysis_queue WHERE status = 'running') < ${workers()} AS yes`;
    return row.yes;
  }
}
