import assert from "node:assert/strict";
import { test } from "node:test";
import type { Report } from "@/app/report";
import type { Llm } from "./analyze";
import { calibrate, calibratedLevel, makeQuestions, NOT_USED, summary, type Question } from "./survey";

const report: Report = {
  job_titles: ["Data analyst"],
  statements: 10,
  matched_statements: 9,
  occupations: [
    { id: "o1", name: "data analyst", share: 0.5, evidence: ["a"], years: 5 },
    { id: "o2", name: "data scientist", share: 0.3, evidence: ["b"], years: 3 },
  ],
  other_occupations: 0.2,
  minor_occupations: [{ id: "o3", name: "trainer", share: 0.1, years: 1 }],
  skills: [
    { id: "s1", name: "SQL", share: 0.5, evidence: ["x"], level: 3 },
    { id: "s3", name: "welding", share: 0.2, evidence: ["z"], level: 3 },
    { id: "s2", name: "statistics", share: 0.3, evidence: ["y"], level: 2 },
  ],
};

const questions: Question[] = [
  { id: "level:s1", kind: "level", skill_id: "s1", text: "?", options: ["1", "2", "3", "4", "5"] },
  { id: "level:s2", kind: "level", skill_id: "s2", text: "?", options: ["1", "2", "3", "4", "5"] },
  { id: "level:s3", kind: "level", skill_id: "s3", text: "?", options: ["1", "2", "3", "4", "5"] },
  { id: "share:o1", kind: "share", occupation_id: "o1" },
  { id: "share:o3", kind: "share", occupation_id: "o3" },
  {
    id: "focus:1",
    kind: "focus",
    text: "?",
    options: [
      { text: "reports", occupation_id: "o1" },
      { text: "models", occupation_id: "o2" },
      { text: "both", occupation_id: null },
    ],
  },
];

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("a self-rating raises a level by one step at most and lowers it freely", () => {
  assert.equal(calibratedLevel(3, 3), 3);
  assert.equal(calibratedLevel(3, 4), 4);
  assert.equal(calibratedLevel(2, 5), 3);
  assert.equal(calibratedLevel(4, 1), 1);
  assert.equal(calibratedLevel(undefined, 5), 5);
});

test("skill answers correct levels, drop unused skills and keep what the documents said", () => {
  const result = calibrate(report, questions, { "level:s1": 3, "level:s2": 4, "level:s3": NOT_USED });
  assert.deepEqual(result.skills.map((s) => [s.id, s.level]), [["s1", 4], ["s2", 3]]);
  assert.deepEqual(result.skills[1].survey, { document: 2, answer: 5 });
  assert.equal(result.survey?.answered, 3);
  // No occupation question answered: shares untouched.
  assert.deepEqual(result.occupations, report.occupations);
  assert.equal(report.skills.length, 3); // the original is not changed
});

test("no answers change nothing but the survey mark", () => {
  const result = calibrate(report, questions, {});
  assert.deepEqual({ ...result, survey: undefined }, { ...report, survey: undefined });
});

test("share answers rescale occupations and the total stays 100%", () => {
  // o1 "clearly less" (x0.5), o3 "much more" (x2): 0.25, 0.3, 0.2 and 0.1 unplaced = 0.85.
  const result = calibrate(report, questions, { "share:o1": 1, "share:o3": 4 });
  assert.deepEqual(result.occupations.map((o) => o.id), ["o2", "o1", "o3"]);
  close(result.occupations[0].share, 0.3 / 0.85);
  close(result.occupations[1].share, 0.25 / 0.85);
  close(result.occupations[2].share, 0.2 / 0.85);
  close(result.other_occupations, 0.1 / 0.85);
  assert.deepEqual(result.minor_occupations, []);
  assert.equal(result.occupations[1].survey?.document, 0.5);
  assert.equal(result.occupations[0].years, 3.5); // 10 years of career per 100%
});

test("'not my work' removes an occupation", () => {
  const result = calibrate(report, questions, { "share:o1": 0 });
  assert.deepEqual(result.occupations.map((o) => o.id), ["o2", "o3"]);
  close(result.occupations[0].share, 0.6);
  close(result.other_occupations, 0.2);
});

test("an either/or answer moves part of the other occupation's share", () => {
  const result = calibrate(report, questions, { "focus:1": 1 });
  close(result.occupations[0].share, 0.3 + 0.5 * 0.3);
  assert.equal(result.occupations[0].id, "o2");
  close(result.occupations[1].share, 0.35);
  close(result.occupations[2].share, 0.1); // now large enough to be shown by name
  // "Both about equally" moves nothing.
  assert.deepEqual(calibrate(report, questions, { "focus:1": 2 }).occupations, report.occupations);
});

test("the record of a survey holds ids and numbers only", () => {
  const answers = { "level:s2": 4, "level:s3": NOT_USED, "share:o1": 1, "focus:1": 1 };
  const record = summary(report, calibrate(report, questions, answers), questions, answers);
  assert.deepEqual(record.skills, [
    { id: "s3", document: 3, answer: 0, final: null },
    { id: "s2", document: 2, answer: 5, final: 3 },
  ]);
  assert.equal(record.occupations.find((o) => o.id === "o1")?.answer, 1);
  assert.deepEqual(record.focus, [{ options: ["o1", "o2", null], chosen: 1 }]);
  assert.ok(!JSON.stringify(record).includes("SQL") && !JSON.stringify(record).includes("analyst"));
});

test("questions are built from the model's draft and checked against the report", async () => {
  const llm: Llm = {
    async ask() {
      return {
        skills: [
          { skill_id: "s1", question: "SQL?", options: ["a", "b", "c", "d", "e"] },
          { skill_id: "s2", question: "short", options: ["a", "b"] }, // not five options: dropped
          { skill_id: "unknown", question: "?", options: ["a", "b", "c", "d", "e"] },
        ],
        focus: [
          { question: "kept", options: [{ text: "x", occupation_id: "o1" }, { text: "y", occupation_id: "o2" }] },
          { question: "one-sided", options: [{ text: "x", occupation_id: "o1" }, { text: "y", occupation_id: "made-up" }] },
        ],
      } as never;
    },
  };
  const made = await makeQuestions(report, "en", llm);
  assert.deepEqual(made.map((q) => q.id), ["level:s1", "share:o1", "share:o2", "share:o3", "focus:1"]);
});
