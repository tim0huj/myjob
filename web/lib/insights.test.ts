import assert from "node:assert/strict";
import { test } from "node:test";
import type { Report } from "../app/report";
import {
  carriedBy,
  credits,
  experience,
  fit,
  growth,
  likeness,
  mixOf,
  pairKey,
  profileOf,
  relatedness,
  RELATED_CREDIT,
  SAME_MINOR,
  SAME_UNIT,
  similarPins,
  skillMatch,
  TRANSFER,
  type Links,
  type Mix,
  type SkillLinks,
} from "./insights";

const report: Report = {
  job_titles: ["Senior Data Analyst"],
  statements: 10,
  matched_statements: 9,
  occupations: [
    { id: "analyst", name: "data analyst", share: 0.6, evidence: [], years: 4 },
    { id: "scientist", name: "data scientist", share: 0.3, evidence: [], years: 1 },
  ],
  other_occupations: 0.1,
  minor_occupations: [{ id: "statistician", name: "statistician", share: 0.1 }],
  skills: [
    { id: "sql", name: "SQL", share: 0.5, evidence: [], level: 4 },
    { id: "stats", name: "statistics", share: 0.3, evidence: [], level: 2 },
  ],
  skill_profile: [
    { id: "sql", name: "SQL", share: 0.4 },
    { id: "stats", name: "statistics", share: 0.3 },
    { id: "python", name: "Python", share: 0.3 },
  ],
};

const links: Links = {
  related: new Map([[pairKey("analyst", "engineer"), 0.8]]),
  isco: new Map([
    ["analyst", "2511"],
    ["tester", "2511"],
    ["developer", "2512"],
    ["nurse", "2221"],
  ]),
};

test("the profile takes every skill the report kept, with the levels of the rated ones", () => {
  const profile = profileOf(report);
  assert.deepEqual(profile.occupations.map((item) => item.id), ["analyst", "scientist", "statistician"]);
  assert.deepEqual(profile.skills, [
    { id: "sql", name: "SQL", weight: 0.4, level: 4 },
    { id: "stats", name: "statistics", weight: 0.3, level: 2 },
    { id: "python", name: "Python", weight: 0.3 },
  ]);
  // A report from before skill_profile existed falls back on its top skills.
  const old = profileOf({ ...report, skill_profile: undefined });
  assert.deepEqual(old.skills.map((skill) => [skill.id, skill.weight]), [["sql", 0.5], ["stats", 0.3]]);
});

test("occupations are related by the map's connections or by their ISCO group", () => {
  assert.equal(relatedness("analyst", "analyst", links), 1);
  assert.equal(relatedness("engineer", "analyst", links), 0.8);
  assert.equal(relatedness("analyst", "tester", links), SAME_UNIT);
  assert.equal(relatedness("analyst", "developer", links), SAME_MINOR);
  assert.equal(relatedness("analyst", "nurse", links), 0);
  assert.equal(relatedness("analyst", "unknown", links), 0);
});

test("experience is full after three years in the occupation and only carries over in part", () => {
  const profile = profileOf(report);
  assert.equal(experience(profile, "analyst", links), 1);
  // One year as a data scientist: a third of full experience.
  assert.ok(Math.abs(experience(profile, "scientist", links) - 1 / 3) < 1e-9);
  // Never worked as an engineer: four related years carry over, capped by the relation.
  assert.ok(Math.abs(experience(profile, "engineer", links) - TRANSFER * 0.8) < 1e-9);
  assert.equal(experience(profile, "nurse", links), 0);
  // Without dates, the share of the career stands in: 10% of three years.
  assert.ok(Math.abs(experience(profile, "statistician", links) - 0.1) < 1e-9);
});

test("a skill counts in full when the occupation lists it and in part through a related skill", () => {
  const profile = profileOf(report);
  const skillLinks: SkillLinks = new Map([["python", new Map([["r", 0.5], ["pandas", 0.9]])]]);
  const credit = credits(profile, new Set(["sql", "r", "pandas", "excel"]), skillLinks);
  assert.deepEqual(credit.get("sql"), { credit: 1, via: "sql" });
  assert.deepEqual(credit.get("python"), { credit: RELATED_CREDIT * 0.9, via: "pandas" });
  assert.equal(credit.has("stats"), false);
  // SQL at level 4 counts 0.9 of its weight; Python has no level and counts 0.8.
  const carried = carriedBy(profile, credit);
  assert.ok(Math.abs(carried - (0.4 * 0.9 + 0.3 * 0.8 * RELATED_CREDIT * 0.9)) < 1e-9);
});

test("the skill match is read against the occupation that uses the person's skills most", () => {
  const profile = profileOf(report);
  assert.equal(skillMatch(profile, 0.5, 0.5), 1);
  assert.equal(skillMatch(profile, 0.25, 0.5), 0.5);
  // A thin profile: the best occupation uses 10% of the skills, which is not a full match.
  assert.ok(Math.abs(skillMatch(profile, 0.1, 0.1) - 1 / 3) < 1e-9);
  assert.equal(skillMatch({ occupations: [], skills: [] }, 0, 0), 0);
  const result = fit(profile, "analyst", 0.25, 0.5, links);
  assert.deepEqual(result, { fit: 0.75, experience: 1, skills: 0.5 });
});

test("growth lists essential skills first and says which are near a skill the person has", () => {
  const profile = profileOf(report);
  const skillLinks: SkillLinks = new Map([["python", new Map([["pandas", 0.9]])]]);
  const result = growth(
    profile,
    [
      { id: "sql", name: "SQL", weight: 1, essential: true },
      { id: "stats", name: "statistics", weight: 1, essential: true },
      { id: "viz", name: "data visualisation", weight: 1, essential: true },
      { id: "pandas", name: "pandas", weight: 0.5, essential: false },
      { id: "etl", name: "ETL", weight: 0.8, essential: false },
    ],
    skillLinks,
  );
  assert.deepEqual(result.essential, { total: 3, held: 2 });
  assert.deepEqual(result.have.map((skill) => skill.id), ["sql", "stats"]);
  assert.deepEqual(result.raise, [{ id: "stats", name: "statistics", level: 2 }]);
  assert.deepEqual(result.learn, [
    { id: "viz", name: "data visualisation", essential: true },
    { id: "etl", name: "ETL", essential: false },
    { id: "pandas", name: "pandas", essential: false, near: "Python" },
  ]);
});

test("pins are alike by their occupations first, related ones in part, then by shared skills", () => {
  const me = mixOf(report);
  const twin: Mix = { occupations: me.occupations, skills: me.skills };
  assert.ok(Math.abs(likeness(me, twin, links).score - 1) < 1e-9);

  const engineer: Mix = { occupations: [{ id: "engineer", name: "data engineer", share: 1 }], skills: [{ id: "sql", name: "SQL", level: 4 }] };
  const nurse: Mix = { occupations: [{ id: "nurse", name: "nurse", share: 1 }], skills: [{ id: "care", name: "nursing care", level: 3 }] };
  const near = likeness(me, engineer, links);
  assert.ok(near.score > 0.3 && near.score < 1);
  assert.deepEqual(near.shared, ["SQL"]);
  assert.equal(likeness(me, nurse, links).score, 0);

  // A pin saved before ids were kept is compared by name.
  const named: Mix = { occupations: [{ name: "Data Analyst", share: 1 }], skills: [{ name: "sql", level: 4 }] };
  assert.ok(likeness({ occupations: [{ name: "data analyst", share: 1 }], skills: [{ name: "SQL", level: 4 }] }, named, links).score > 0.99);

  const found = similarPins(me, [{ id: "b", mix: nurse }, { id: "a", mix: engineer }, { id: "c", mix: twin }], links);
  assert.deepEqual(found.map((item) => item.pin.id), ["c", "a"]);
});
