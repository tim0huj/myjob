import assert from "node:assert/strict";
import { test } from "node:test";
import type { Trace } from "./analyze";
import { contribute, contributionFrom, givenFrom, part, type Counted, type Counter, type Given } from "./contribution";

const statement = (
  years: number,
  occupation: string | null,
  skills: [string, number][],
  secondary: string | null = null,
): NonNullable<Trace["statements"]>[number] => ({
  document: 1,
  role: 1,
  years,
  dated: true,
  search_terms: [],
  candidates: 5,
  skills: skills.map(([id, confidence]) => ({ id, confidence })),
  occupation,
  secondary,
});

const trace: Trace = {
  method: "test",
  statements: [
    statement(2, "o1", [["s1", 0.9], ["s2", 0.5]]),
    statement(1, "o1", [["s1", 0.7]], "o2"),
    statement(0.5, null, [["s3", 0.9]]),
    statement(4, null, []), // showed nothing: not counted
  ],
};

test("an analysis hands over its statements, time, occupations, skills and links", () => {
  const given = givenFrom(trace);
  assert.equal(given.statements, 3);
  assert.equal(given.years, 3.5);
  assert.deepEqual(given.occupations, [
    { id: "o1", years: 2.8 },
    { id: "o2", years: 0.2 },
  ]);
  assert.deepEqual(given.skills, [
    { id: "s1", statements: 2 },
    { id: "s2", statements: 1 },
    { id: "s3", statements: 1 },
  ]);
  // s2 was only implied and s3 belongs to no occupation: neither makes a link.
  assert.deepEqual(given.links, [{ occupation: "o1", skill: "s1", statements: 2 }]);
});

test("an analysis that showed nothing hands over nothing", () => {
  const given = givenFrom({ method: "test" });
  assert.deepEqual(given, { statements: 0, years: 0, occupations: [], skills: [], links: [] });
});

// Keeps the counts in memory the way the database does.
class Memory implements Counter {
  total = { analyses: 0, statements: 0, years: 0 };
  occupations = new Map<string, { analyses: number; years: number }>();
  skills = new Map<string, number>();
  links = new Map<string, number>();
  constructor(private mapped: string[] = []) {}

  async addContribution(given: Given): Promise<Counted> {
    this.total.analyses += 1;
    this.total.statements += given.statements;
    this.total.years += given.years;
    for (const item of given.occupations) {
      const row = this.occupations.get(item.id) ?? { analyses: 0, years: 0 };
      this.occupations.set(item.id, { analyses: row.analyses + 1, years: row.years + item.years });
    }
    for (const item of given.skills) this.skills.set(item.id, (this.skills.get(item.id) ?? 0) + 1);
    const key = (link: { occupation: string; skill: string }) => `${link.occupation}>${link.skill}`;
    for (const link of given.links) this.links.set(key(link), (this.links.get(key(link)) ?? 0) + 1);
    return {
      ...this.total,
      occupations: given.occupations.map((item) => ({ id: item.id, ...this.occupations.get(item.id)! })),
      skills: given.skills.map((item) => ({ id: item.id, analyses: this.skills.get(item.id)! })),
      links: given.links.map((link) => ({ ...link, analyses: this.links.get(key(link))! })),
      unmapped: given.links.filter((link) => !this.mapped.includes(key(link))),
      seen: { occupations: this.occupations.size, skills: this.skills.size, links: this.links.size },
      map: { occupations: 100, skills: 1000 },
    };
  }
  async occupationNames(ids: string[]) {
    return new Map(ids.map((id) => [id, `occupation ${id}`]));
  }
  async skillNames(ids: string[]) {
    return new Map(ids.map((id) => [id, `skill ${id}`]));
  }
}

test("the first analysis is all of the data and everything in it is new", async () => {
  const result = (await contribute(trace, new Memory()))!;
  assert.equal(result.analyses, 1);
  assert.equal(part(result.years, result.total_years), 1);
  assert.equal(result.first_occupations, 2);
  assert.equal(result.first_skills, 3);
  assert.deepEqual(result.first_skill_names, ["skill s1", "skill s2", "skill s3"]);
  assert.equal(result.new_links, 1);
  assert.deepEqual(result.new_link_examples, [{ occupation: "occupation o1", skill: "skill s1" }]);
  assert.deepEqual(result.seen, { occupations: 2, skills: 3, links: 1 });
});

test("a later analysis is a part of the data and repeats are not new", async () => {
  const memory = new Memory();
  await contribute(trace, memory);
  const later: Trace = {
    method: "test",
    statements: [statement(7, "o1", [["s1", 0.9], ["s4", 0.9]]), statement(0, "o3", [["s4", 0.8]])],
  };
  const result = (await contribute(later, memory))!;
  assert.equal(result.analyses, 2);
  assert.equal(result.years, 7);
  assert.equal(result.total_years, 10.5);
  const o1 = result.occupations.find((item) => item.id === "o1")!;
  assert.deepEqual([o1.years, o1.total_years, o1.analyses], [7, 9.8, 2]);
  // o3 took no time, so it is counted but not listed.
  assert.deepEqual(result.occupations.map((item) => item.id), ["o1"]);
  assert.equal(result.first_skills, 1);
  assert.deepEqual(result.first_skill_names, ["skill s4"]);
  assert.equal(result.links, 3);
  assert.equal(result.new_links, 2); // o1>s4 and o3>s4; o1>s1 was shown before
});

test("a link the reference map already has is not new", async () => {
  const result = (await contribute(trace, new Memory(["o1>s1"])))!;
  assert.equal(result.links, 1);
  assert.equal(result.new_links, 0);
  assert.deepEqual(result.new_link_examples, []);
});

test("nothing is counted for an analysis that showed nothing", async () => {
  const memory = new Memory();
  assert.equal(await contribute({ method: "test", statements: [statement(3, null, [])] }, memory), null);
  assert.equal(memory.total.analyses, 0);
});

test("the person's part never exceeds the whole", () => {
  const given: Given = { statements: 1, years: 2.004, occupations: [{ id: "o1", years: 2.004 }], skills: [], links: [] };
  const counted: Counted = {
    analyses: 1,
    statements: 1,
    years: 2.0039999,
    occupations: [{ id: "o1", analyses: 1, years: 2.0039999 }],
    skills: [],
    links: [],
    unmapped: [],
    seen: { occupations: 1, skills: 0, links: 0 },
    map: { occupations: 1, skills: 1 },
  };
  const result = contributionFrom(given, counted, new Map([["o1", "one"]]));
  assert.equal(part(result.years, result.total_years), 1);
  assert.equal(part(result.occupations[0].years, result.occupations[0].total_years), 1);
  assert.equal(part(1, 0), 0);
});
