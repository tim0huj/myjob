import assert from "node:assert/strict";
import { test } from "node:test";
import type { Report } from "@/app/report";
import { titleCheck, titleNames, words } from "./titleMatch";

const occ = (id: string, name: string, share: number, isco?: string) => ({ id, name, share, evidence: [], ...(isco ? { isco } : {}) });

test("rank, team and company words are left out of a title", () => {
  assert.deepEqual(words("Senior Data Analyst at ●●●"), ["data", "analyst"]);
  assert.deepEqual(words("Purchasing Team Manager"), ["purchasing", "manager"]);
  assert.deepEqual(words("구매팀 과장"), ["구매팀"]);
});

test("a title names an occupation by its words", () => {
  assert.ok(titleNames("Senior Data Analyst", "data analyst"));
  assert.ok(titleNames("Marketing Analyst", "market research analyst"));
  assert.ok(titleNames("Purchasing Team Manager", "purchasing manager"));
  assert.ok(!titleNames("Purchasing Team Manager", "purchaser"));
  assert.ok(!titleNames("Senior Data Analyst", "data scientist"));
  assert.ok(!titleNames("Data Analyst", "business intelligence manager"));
  assert.ok(!titleNames("Marketing Analyst", "data scientist"));
});

test("the sample analyst's titles cover most of the career", () => {
  const report = {
    job_titles: ["Senior Data Analyst", "Marketing Analyst"],
    occupations: [
      occ("a", "data analyst", 0.44),
      occ("b", "data scientist", 0.205),
      occ("c", "market research analyst", 0.127),
      occ("d", "digital marketing manager", 0.127),
      occ("e", "business intelligence manager", 0.101),
    ],
  } as Pick<Report, "job_titles" | "occupations">;
  const check = titleCheck(report)!;
  assert.equal(check.verdict, "match");
  assert.ok(Math.abs(check.covered - 0.567) < 0.001);
  assert.equal(check.outside?.name, "data scientist");
});

test("a title far from the work differs, and Korean titles go through the list", () => {
  const differ = titleCheck({ job_titles: ["Marketer"], occupations: [occ("x", "data analyst", 0.8), occ("y", "marketing manager", 0.2)] })!;
  assert.equal(differ.verdict, "partial");
  assert.equal(differ.outside?.name, "data analyst");
  const korean = titleCheck({ job_titles: ["회계사"], occupations: [occ("z", "financial auditor", 0.3, "2411"), occ("w", "tax clerk", 0.7, "4312")] })!;
  assert.equal(korean.verdict, "partial");
  assert.ok(Math.abs(korean.covered - 0.3) < 0.001);
  assert.equal(titleCheck({ job_titles: [], occupations: [occ("x", "data analyst", 1)] }), null);
});
