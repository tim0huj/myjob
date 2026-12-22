import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { estimate, matches, newSecret, open, seal } from "./queue";

const now = new Date("2026-12-22T10:00:00Z");
const base = { cap: 200, minutesPerRun: 2, workers: 2, now };

test("a place within today's limit runs today, two at a time", () => {
  const first = estimate({ ...base, position: 1, usedToday: 150 });
  assert.equal(first.today, true);
  assert.equal(first.minutes, 2);
  const tenth = estimate({ ...base, position: 10, usedToday: 150 });
  assert.equal(tenth.minutes, 10); // five rounds of two
});

test("past today's limit it waits for the next days, starting at midnight UTC", () => {
  // 50 places left today; place 51 is the first of tomorrow.
  const next = estimate({ ...base, position: 51, usedToday: 150 });
  assert.equal(next.today, false);
  assert.equal(next.readyAt, "2026-12-23T00:02:00.000Z");
  // 50 today + 200 tomorrow: place 251 is the first of the day after.
  const later = estimate({ ...base, position: 251, usedToday: 150 });
  assert.equal(later.readyAt, "2026-12-24T00:02:00.000Z");
  // the last of tomorrow: 200th of the day, 100 rounds of two minutes
  const last = estimate({ ...base, position: 250, usedToday: 150 });
  assert.equal(last.readyAt, "2026-12-23T03:20:00.000Z");
});

test("with today used up, place 1 is tomorrow's first", () => {
  const found = estimate({ ...base, position: 1, usedToday: 230 });
  assert.equal(found.readyAt, "2026-12-23T00:02:00.000Z");
  assert.equal(found.minutes, 14 * 60 + 2);
});

test("a daily limit of zero gives no estimate", () => {
  assert.equal(estimate({ ...base, cap: 0, position: 1, usedToday: 0 }).minutes, -1);
});

test("documents come back as they went in, and the secret matches only itself", () => {
  process.env.DATABASE_URL ??= "postgres://test";
  const docs = [{ kind: "resume" as const, text: "이력서 내용" }];
  assert.deepEqual(open(seal(docs)), docs);
  const secret = newSecret();
  const stored = createHash("sha256").update(`queue|${secret}`).digest("hex");
  assert.ok(matches(secret, stored));
  assert.ok(!matches(newSecret(), stored));
});
