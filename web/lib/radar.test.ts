import assert from "node:assert/strict";
import { test } from "node:test";
import { isAiSkill, radar } from "./radar";

const months = [
  { month: "2026-12-01", postings: 1000, with_occupation: 500, with_skills: 800 },
  { month: "2026-11-01", postings: 2000, with_occupation: 1000, with_skills: 1600 },
];

test("months are compared by shares, so a partial month does not look like a fall", () => {
  const result = radar({
    months,
    occupations: [
      // Same share in both months: no change.
      { month: "2026-12-01", id: "a", name: "clerk", isco: "4132", postings: 50 },
      { month: "2026-11-01", id: "a", name: "clerk", isco: "4132", postings: 100 },
      // Share doubles.
      { month: "2026-12-01", id: "b", name: "tutor", isco: "2359", postings: 40 },
      { month: "2026-11-01", id: "b", name: "tutor", isco: "2359", postings: 40 },
      // Share halves.
      { month: "2026-12-01", id: "c", name: "proofreader", isco: "4413", postings: 20 },
      { month: "2026-11-01", id: "c", name: "proofreader", isco: "4413", postings: 80 },
      // Too few postings to count.
      { month: "2026-12-01", id: "d", name: "rare", isco: "2359", postings: 14 },
      { month: "2026-11-01", id: "d", name: "rare", isco: "2359", postings: 1 },
    ],
    skills: [
      { month: "2026-12-01", id: "s1", name: "machine learning", postings: 80 },
      { month: "2026-11-01", id: "s1", name: "machine learning", postings: 80 },
      { month: "2026-12-01", id: "s2", name: "filing", postings: 40 },
      { month: "2026-11-01", id: "s2", name: "filing", postings: 160 },
    ],
    pins: [
      { created_at: "2026-12-21T00:00:00Z", isco: "2359" },
      { created_at: "2026-12-01T00:00:00Z", isco: "4132" },
      { created_at: "2026-12-20T00:00:00Z", isco: null },
    ],
    now: new Date("2026-12-22T00:00:00Z"),
  });
  assert.deepEqual(result.rising.map((item) => [item.id, item.change, item.type]), [["b", 1, "grow"]]);
  assert.deepEqual(result.falling.map((item) => [item.id, item.change, item.type]), [["c", -0.5, "risk"]]);
  assert.deepEqual(result.skillsUp.map((item) => [item.id, item.change]), [["s1", 0.05]]);
  assert.deepEqual(result.skillsDown.map((item) => [item.id, item.change]), [["s2", -0.05]]);
  assert.deepEqual(result.aiMentions, { latest: 100, previous: 50 });
  assert.equal(result.mix.latest.grow, Math.round((54 / 124) * 10000) / 10000);
  assert.deepEqual(result.pins, { total: 3, week: 2, mix: { risk: 0.5, reorganize: 0, grow: 0.5, steady: 0 }, typed: 2 });
});

test("with one month or none there is nothing to compare", () => {
  const one = radar({ months: months.slice(0, 1), occupations: [], skills: [], pins: [], now: new Date() });
  assert.equal(one.previous, null);
  assert.deepEqual(one.rising, []);
  const none = radar({ months: [], occupations: [], skills: [], pins: [], now: new Date() });
  assert.equal(none.latest, null);
});

test("AI skills are read from their names", () => {
  assert.ok(isAiSkill("machine learning"));
  assert.ok(isAiSkill("use generative AI tools"));
  assert.ok(!isAiSkill("maintain records"));
  assert.ok(!isAiSkill("impromptu speaking"));
});
