import assert from "node:assert/strict";
import { test } from "node:test";
import { aiIndicator, aiType, impactOfIsco, impactOfOccupation, observedOfIsco, OBSERVED_FULL, skillAiKind } from "./aiImpact";

test("the occupations OpenAI names fall into the type it gives them", () => {
  const type = (code: string) => impactOfIsco(code)?.type;
  // High automation risk: data entry clerks, telemarketers, proofreaders, bookkeeping clerks.
  for (const code of ["4132", "5244", "4413", "4311"]) assert.equal(type(code), "risk", code);
  // Reorganize: lawyers, accountants, software developers, financial analysts, secondary teachers.
  for (const code of ["2611", "2411", "2512", "2413", "2330"]) assert.equal(type(code), "reorganize", code);
  // Grow with AI: tutors, psychologists and counsellors, financial advisers.
  for (const code of ["2359", "2634", "2635", "2412"]) assert.equal(type(code), "grow", code);
  // Less immediate change: electricians, plumbers, roofers, construction labourers, waiters.
  for (const code of ["7411", "7126", "7121", "9313", "5131"]) assert.equal(type(code), "steady", code);
});

test("the longest matching code decides, and unknown codes give nothing", () => {
  assert.equal(impactOfIsco("22")?.type, "steady");
  assert.equal(impactOfIsco("2212")?.type, "grow");
  assert.equal(impactOfIsco("2221")?.type, "steady");
  assert.equal(impactOfIsco(""), null);
  assert.equal(impactOfIsco("C123"), null);
  assert.equal(impactOfIsco(undefined), null);
});

test("the rule: exposure first, then demand, then the need for a person", () => {
  const base = { accountable: 0, relational: 0, physical: 0, demand: 0 };
  assert.equal(aiType({ ...base, exposure: 0.4, demand: 0.9 }), "steady");
  assert.equal(aiType({ ...base, exposure: 0.8, demand: 0.6, accountable: 0.9 }), "grow");
  assert.equal(aiType({ ...base, exposure: 0.8, relational: 0.6 }), "reorganize");
  assert.equal(aiType({ ...base, exposure: 0.8, relational: 0.5 }), "risk");
});

test("a report without the ISCO code is read from the name of its group", () => {
  assert.equal(impactOfOccupation({ group: "Information and communications technology professionals" })?.type, "reorganize");
  assert.equal(impactOfOccupation({ isco: "4132", group: "Teaching professionals" })?.type, "risk");
  assert.equal(impactOfOccupation({ group: "Unknown group" }), null);
});

test("skills are read from their names", () => {
  assert.equal(skillAiKind("welding techniques"), "hands");
  assert.equal(skillAiKind("lead a team"), "people");
  assert.equal(skillAiKind("negotiate supplier arrangements"), "people");
  assert.equal(skillAiKind("SQL"), "ai");
  assert.equal(skillAiKind("write reports"), "ai");
  assert.equal(skillAiKind("machine learning"), "with");
  assert.equal(skillAiKind("statistics"), "with");
  // Digital work is never hands-on, and "customer" alone does not make analysis people work.
  assert.equal(skillAiKind("build predictive models"), "with");
  assert.equal(skillAiKind("install software"), "with");
  assert.equal(skillAiKind("customer segmentation"), "with");
  assert.equal(skillAiKind("customer service"), "people");
  assert.equal(skillAiKind("build community relations"), "people");
  assert.equal(skillAiKind("build a product's physical model"), "hands");
  assert.equal(skillAiKind("operate forklift"), "hands");
  // Words that only look like AI work or people work.
  assert.equal(skillAiKind("translate requirements into visual design"), "with");
  assert.equal(skillAiKind("adapt to type of media"), "with");
  assert.equal(skillAiKind("develop a translation strategy"), "with");
  assert.equal(skillAiKind("translate texts"), "ai");
  assert.equal(skillAiKind("bookkeeping regulations"), "with");
  assert.equal(skillAiKind("customs law"), "with");
  assert.equal(skillAiKind("touch typing"), "ai");
});

test("the indicator weights each occupation by its share of the career", () => {
  const indicator = aiIndicator({
    occupations: [
      { id: "dev", name: "software developer", share: 0.6, isco: "2512" },
      { id: "clerk", name: "data entry clerk", share: 0.2, isco: "4132" },
      { id: "odd", name: "no group", share: 0.1 },
    ],
    minor_occupations: [{ id: "welder", name: "welder", share: 0.1, isco: "7212" }],
    skills: [{ id: "s1", name: "SQL" }, { id: "s2", name: "lead a team" }],
  })!;
  assert.equal(indicator.type, "reorganize");
  assert.ok(Math.abs(indicator.covered - 0.9) < 1e-9);
  assert.ok(Math.abs(indicator.mix.reorganize - 0.6 / 0.9) < 1e-9);
  assert.ok(Math.abs(indicator.mix.risk - 0.2 / 0.9) < 1e-9);
  assert.ok(Math.abs(indicator.mix.steady - 0.1 / 0.9) < 1e-9);
  // Observed use lifts developers to 0.99 and data entry clerks to 1:
  // (0.6 x 0.99 + 0.2 x 1 + 0.1 x 0.15) / 0.9 = 0.899
  assert.equal(indicator.exposure, 90);
  assert.deepEqual(indicator.skills.map((skill) => skill.kind), ["ai", "people"]);
  assert.equal(aiIndicator({ occupations: [{ id: "odd", name: "no group", share: 1 }], skills: [] }), null);
});

test("observed AI use can raise exposure but never lowers it", () => {
  // Software developers: estimate 0.85, about half of their tasks seen in real use.
  const developer = impactOfIsco("2512")!;
  assert.ok(developer.observed !== null && developer.observed > 0.4);
  assert.equal(developer.exposure, Math.round(Math.min(1, developer.observed! / OBSERVED_FULL) * 100) / 100);
  // Chief executives: estimate 0.6, almost no observed use, so the estimate stays.
  const chief = impactOfIsco("1112")!;
  assert.ok(chief.observed !== null && chief.observed < 0.1);
  assert.equal(chief.exposure, 0.6);
  assert.equal(chief.type, "reorganize");
  // A shorter code averages its unit groups; an unknown one has no observed value.
  const clerks = observedOfIsco("41");
  assert.ok(clerks !== null && clerks > 0 && clerks < 1);
  assert.equal(observedOfIsco("0000"), null);
  assert.equal(observedOfIsco("abc"), null);
});

test("the gap chart has an estimate and an observed share for every group", async () => {
  const { gapPoints, GAP_GROUPS } = await import("./aiGap");
  const points = gapPoints();
  assert.equal(points.length, GAP_GROUPS.length);
  for (const point of points) assert.ok(point.estimate > 0 && point.estimate <= 1 && point.observed >= 0 && point.observed <= point.estimate);
});
