import assert from "node:assert/strict";
import { test } from "node:test";
import type { z } from "zod";
import { withoutNames } from "@/app/report";
import { analyse, Extraction, LevelJudgement, OccupationJudgement, SkillJudgement, type Llm, type Store, type Trace } from "./analyze";
import { occupationSharesByTime, period, span, timeWeights } from "./scoring";

const NOW = 2026 * 12 + 12; // through December 2026

test("periods: a year range counts whole years, ongoing runs to now", () => {
  assert.deepEqual(period("2018", "2022", false, NOW), { start: 2018 * 12, end: 2022 * 12 });
  assert.deepEqual(period("2014", "2014", false, NOW), { start: 2014 * 12, end: 2014 * 12 + 6 });
  assert.deepEqual(period("2020-02", "2021-01", false, NOW), { start: 2020 * 12 + 1, end: 2021 * 12 + 1 });
  assert.deepEqual(period("2020-02", null, true, NOW), { start: 2020 * 12 + 1, end: NOW });
  assert.equal(period(null, "2021", false, NOW), null);
});

test("overlapping periods are counted once", () => {
  assert.equal(span([{ start: 0, end: 24 }, { start: 12, end: 36 }, { start: 48, end: 60 }]), 4);
});

test("a role counts for its length however many statements describe it", () => {
  const roles = [{ start: 0, end: 96 }, { start: 96, end: 120 }]; // 8 years, 2 years
  const weights = timeWeights(
    [
      { role: 0, own: null },
      { role: 1, own: null },
      { role: 1, own: null },
      { role: 1, own: { start: 96, end: 108 } }, // a one-year project inside the second role
      { role: null, own: null },
    ],
    roles,
  );
  assert.equal(weights[0].years, 8);
  assert.ok(Math.abs(weights[1].years + weights[2].years + weights[3].years - 2) < 1e-9);
  assert.equal(weights[1].years, 2 * weights[3].years);
  assert.deepEqual(weights[4], { years: 0.25, dated: false });
});

test("occupation shares follow the time assigned, unassigned work is other", () => {
  const shares = occupationSharesByTime([
    { occupationId: "a", weight: 8 },
    { occupationId: "b", weight: 1.7 },
    { occupationId: "c", weight: 0.2 },
    { occupationId: null, weight: 0.1 },
  ]);
  assert.ok(Math.abs(shares.get("a")! - 0.8) < 1e-9);
  assert.ok(Math.abs(shares.get("c")! - 0.02) < 1e-9);
  assert.ok(Math.abs(shares.get("other")! - 0.01) < 1e-9);
});

// A long first job in one occupation and a short second job in another.
class FakeLlm implements Llm {
  constructor(private levels?: z.infer<typeof LevelJudgement>) {}
  async ask<S extends z.ZodType>(_system: string, _user: unknown, answer: S): Promise<z.infer<S>> {
    const fixed = new Map<z.ZodType, unknown>([
      [
        Extraction,
        {
          job_titles: ["Team lead", "Welder"],
          occupation_terms: ["welder"],
          names: ["Acme Steel"],
          roles: [
            { title: "Welder", start: "2010", end: "2020", ongoing: false },
            { title: "Team lead", start: "2025-01", end: null, ongoing: true },
          ],
          statements: [
            { document: 1, role: 2, text: "Checked one weld.", search_terms: [], start: "2025-01", end: "2025-01", ongoing: false },
            { document: 1, role: 1, text: "Welded steel frames.", search_terms: ["welding"], start: null, end: null, ongoing: false },
            { document: 1, role: 2, text: "Planned the team's shifts.", search_terms: ["planning"], start: null, end: null, ongoing: false },
            { document: 1, role: 2, text: "Trained new welders.", search_terms: ["training"], start: null, end: null, ongoing: false },
          ],
        },
      ],
      [
        SkillJudgement,
        {
          results: [
            { statement: 2, skills: [{ skill_id: "weld", confidence: 1 }] },
            { statement: 3, skills: [{ skill_id: "plan", confidence: 1 }] },
            { statement: 4, skills: [{ skill_id: "weld", confidence: 0.6 }, { skill_id: "made-up", confidence: 1 }] },
          ],
        },
      ],
      [
        OccupationJudgement,
        {
          occupations: [
            { occupation_id: "welder", reason: "Welds." },
            { occupation_id: "supervisor", reason: "Leads." },
            { occupation_id: "inspector", reason: "Inspects." },
            { occupation_id: "made-up", reason: "No." },
          ],
          assignments: [
            { statement: 1, occupation_id: "inspector", secondary_occupation_id: null },
            { statement: 2, occupation_id: "welder", secondary_occupation_id: null },
            { statement: 3, occupation_id: "supervisor", secondary_occupation_id: null },
            { statement: 4, occupation_id: "supervisor", secondary_occupation_id: "welder" },
          ],
        },
      ],
      [
        LevelJudgement,
        this.levels ?? {
          skills: [
            { skill_id: "weld", level: 4, reason: "Trains others.", same_as: null },
            { skill_id: "plan", level: 9, reason: "Plans.", same_as: null },
          ],
        },
      ],
    ]);
    return fixed.get(answer) as z.infer<S>;
  }
}

const store: Store = {
  searchSkills: async () => [
    { skillId: "weld", name: "welding", kind: "skill" },
    { skillId: "plan", name: "plan shifts", kind: "skill" },
  ],
  searchOccupations: async () => [],
  occupationsForSkills: async () =>
    new Map([
      ["welder", new Map([["weld", 1]])],
      ["supervisor", new Map([["plan", 1]])],
      ["inspector", new Map([["weld", 0.5]])],
    ]),
  occupationNames: async (ids) => new Map(ids.map((id) => [id, id])),
  occupationGroups: async () => new Map([["welder", { name: "Metal trades workers", isco: "7212" }]]),
};

const trace: Trace = { method: "test" };

test("ten years of welding outweigh two years of leading, and skills get levels", async () => {
  const report = await analyse([{ kind: "resume", text: "cv" }], new FakeLlm(), store, { today: new Date(2026, 11, 17), trace });
  assert.deepEqual(report.occupations.map((o) => [o.name, Math.round(o.share * 1000) / 1000, o.years]), [
    ["welder", 0.85, 10.2], // ten years, plus a fifth of the year spent training welders
    ["supervisor", 0.147, 1.8],
  ]);
  assert.equal(report.occupations[0].group, "Metal trades workers");
  // The record of the run holds ids and numbers, never the statement text.
  assert.equal(trace.statements!.length, 4);
  assert.deepEqual(trace.statements![3].secondary, "welder");
  assert.equal(JSON.stringify(trace).includes("Welded steel"), false);

  // Only with consent does the record keep the wording.
  const full: Trace = { method: "test" };
  await analyse([{ kind: "resume", text: "cv" }], new FakeLlm(), store, { trace: full, keepText: true });
  assert.equal(full.text!.statements[1], "Welded steel frames.");
  assert.equal(full.text!.occupation_reasons!.welder, "Welds.");
  // One month of inspection is under 5%: listed by name, not in the ring.
  assert.deepEqual(report.minor_occupations!.map((o) => o.name), ["inspector"]);
  assert.ok(Math.abs(report.other_occupations - report.minor_occupations![0].share) < 1e-9);
  assert.deepEqual(report.skills.map((s) => [s.id, s.level, s.years]), [
    ["plan", 5, 2], // a level outside 1..5 is clamped
    ["weld", 4, 12],
  ]);
  assert.equal(report.skills.some((s) => s.id === "made-up"), false);
});

test("two names for one ability are shown once, with the evidence of both", async () => {
  const llm = new FakeLlm({
    skills: [
      { skill_id: "weld", level: 3, reason: "Welds.", same_as: null },
      { skill_id: "plan", level: 3, reason: "Plans.", same_as: "weld" },
    ],
  });
  const report = await analyse([{ kind: "resume", text: "cv" }], llm, store, { today: new Date(2026, 11, 17) });
  assert.deepEqual(report.skills.map((s) => s.id), ["weld"]);
  assert.ok(Math.abs(report.skills[0].share - 1) < 1e-9);
  assert.deepEqual(report.skills[0].evidence, ["Welded steel frames.", "Planned the team's shifts.", "Trained new welders."]);

  // Answers that point at each other merge nothing.
  const circle = new FakeLlm({
    skills: [
      { skill_id: "weld", level: 3, reason: "Welds.", same_as: "plan" },
      { skill_id: "plan", level: 3, reason: "Plans.", same_as: "weld" },
    ],
  });
  const both = await analyse([{ kind: "resume", text: "cv" }], circle, store, { today: new Date(2026, 11, 17) });
  assert.equal(both.skills.length, 2);
});

test("a shared report hides the names of companies and people", async () => {
  const report = await analyse([{ kind: "resume", text: "cv" }], new FakeLlm(), store, { today: new Date(2026, 11, 17) });
  assert.deepEqual(report.names, ["Acme Steel"]);
  const shared = withoutNames({
    ...report,
    names: ["Acme Steel", "GV", "C++ Ltd."],
    job_titles: ["Welder at Acme Steel"],
    skills: [{ ...report.skills[0], evidence: ["Welded frames for acme steel and GV, not GVC, at C++ Ltd."], reason: "Acme Steel's lead." }],
  });
  assert.equal("names" in shared, false);
  assert.deepEqual(shared.job_titles, ["Welder at ●●●"]);
  assert.deepEqual(shared.skills[0].evidence, ["Welded frames for ●●● and ●●●, not GVC, at ●●●"]);
  assert.equal(shared.skills[0].reason, "●●●'s lead.");
});
