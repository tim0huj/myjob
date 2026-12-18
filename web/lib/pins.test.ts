import assert from "node:assert/strict";
import { test } from "node:test";
import type { Report } from "../app/report";
import { BirthDate, cardFromReport, Color, newCode, pinPlace, tidyCode } from "./pins";

const report: Report = {
  job_titles: ["Senior Data Analyst"],
  statements: 10,
  matched_statements: 9,
  occupations: [
    { id: "occ_1", name: "data analyst", share: 0.6, evidence: ["Built dashboards for the board."], years: 3 },
    { id: "occ_2", name: "data scientist", share: 0.3, evidence: ["Trained a churn model."], years: 1.5 },
  ],
  other_occupations: 0.1,
  minor_occupations: [{ id: "occ_3", name: "statistician", share: 0.1, years: 0.5 }],
  skills: [
    { id: "skl_1", name: "SQL", share: 0.5, evidence: ["Wrote SQL daily."], level: 4, reason: "Improved the team's queries." },
    { id: "skl_2", name: "statistics", share: 0.2, evidence: [] },
  ],
};

test("the public card holds names, shares and levels, and nothing the person wrote", () => {
  const card = cardFromReport(report)!;
  assert.deepEqual(card, {
    occupation: "data analyst",
    skill: "SQL",
    career_years: 5,
    occupations: [
      { id: "occ_1", name: "data analyst", share: 0.6 },
      { id: "occ_2", name: "data scientist", share: 0.3 },
    ],
    skills: [
      { id: "skl_1", name: "SQL", level: 4 },
      { id: "skl_2", name: "statistics", level: null },
    ],
  });
  const text = JSON.stringify(card);
  for (const hidden of ["Senior Data Analyst", "dashboards", "churn", "daily", "queries"]) assert.ok(!text.includes(hidden));
  assert.equal(cardFromReport({ ...report, occupations: [] }), null);

  const avatar = {
    skin: "s3", hair: "short", hairColor: "black", glasses: true, beard: "none",
    outfit: "shirt", accessory: "none", items: [], skills: [],
  } as unknown as NonNullable<Report["avatar"]>;
  assert.deepEqual(cardFromReport({ ...report, avatar })!.avatar, avatar);
});

test("a pin stands between its occupations, nearer the larger one", () => {
  const places = new Map([
    ["occ_1", { x: 100, y: 100 }],
    ["occ_2", { x: 400, y: 100 }],
  ]);
  const place = pinPlace([...report.occupations, ...report.minor_occupations!], places)!;
  assert.ok(Math.abs(place.y - 100) < 1e-9);
  assert.ok(Math.abs(place.x - 200) < 1e-9); // occ_3 has no place and is left out
  assert.equal(pinPlace(report.occupations, new Map()), null);
});

test("codes are short, unambiguous and forgiving when typed back", () => {
  const code = newCode();
  assert.match(code, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.equal(tidyCode(code.toLowerCase().replace("-", " ")), code);
  assert.equal(tidyCode("abc"), null);
});

test("birth dates and colours are checked", () => {
  assert.ok(BirthDate.safeParse("19900214").success);
  for (const bad of ["19901332", "1990214", "18991231", "29990101", "1990-02-14"]) assert.ok(!BirthDate.safeParse(bad).success, bad);
  assert.ok(Color.safeParse("#257de0").success);
  assert.ok(!Color.safeParse("red").success);
});
