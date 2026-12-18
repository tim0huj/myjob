// How much one analysis adds to what MYJOB has learned from real careers.
//
// The map itself comes from official classifications. On top of it MYJOB counts,
// per occupation, skill and occupation-to-skill link, how much real work has been
// seen for it. These counts hold ids and numbers only: no wording, and nothing that
// ties them to a person or to one analysis.

import type { Contribution } from "@/app/report";
import type { Trace } from "./analyze";

// A statement is taken as evidence that a skill is used in an occupation only when
// the skill was plainly shown, not merely implied.
const LINK_CONFIDENCE = 0.6;
// The part of a statement's time its secondary occupation gets (as in lib/analyze.ts).
const SECONDARY_PART = 0.2;
const MAX_NAMES = 5;
const MAX_EXAMPLES = 3;

// What one analysis hands over to be counted.
export type Given = {
  statements: number; // statements that showed a skill or belonged to an occupation
  years: number; // career time behind those statements
  occupations: { id: string; years: number }[];
  skills: { id: string; statements: number }[];
  links: { occupation: string; skill: string; statements: number }[];
};

// The totals after counting it, as the database answers.
export type Counted = {
  analyses: number;
  statements: number;
  years: number;
  occupations: { id: string; analyses: number; years: number }[];
  skills: { id: string; analyses: number }[];
  links: { occupation: string; skill: string; analyses: number }[];
  // Links of this analysis that the reference map (ESCO, O*NET) does not have.
  unmapped: { occupation: string; skill: string }[];
  seen: { occupations: number; skills: number; links: number };
  map: { occupations: number; skills: number };
};

const round = (value: number) => Math.round(value * 1000) / 1000;

export function givenFrom(trace: Trace): Given {
  const occupations = new Map<string, number>();
  const skills = new Map<string, number>();
  const links = new Map<string, { occupation: string; skill: string; statements: number }>();
  let statements = 0;
  let years = 0;
  for (const statement of trace.statements ?? []) {
    const main = statement.occupation ?? null;
    const secondary = statement.secondary && statement.secondary !== main ? statement.secondary : null;
    if (!main && statement.skills.length === 0) continue;
    statements += 1;
    years += statement.years;
    if (main) {
      occupations.set(main, (occupations.get(main) ?? 0) + statement.years * (secondary ? 1 - SECONDARY_PART : 1));
      if (secondary) occupations.set(secondary, (occupations.get(secondary) ?? 0) + statement.years * SECONDARY_PART);
    }
    for (const skill of new Set(statement.skills.map((pick) => pick.id))) {
      skills.set(skill, (skills.get(skill) ?? 0) + 1);
    }
    if (!main) continue;
    for (const pick of statement.skills) {
      if (pick.confidence < LINK_CONFIDENCE) continue;
      const key = `${main}\n${pick.id}`;
      const link = links.get(key) ?? { occupation: main, skill: pick.id, statements: 0 };
      link.statements += 1;
      links.set(key, link);
    }
  }
  return {
    statements,
    years: round(years),
    occupations: [...occupations].map(([id, value]) => ({ id, years: round(value) })),
    skills: [...skills].map(([id, value]) => ({ id, statements: value })),
    links: [...links.values()],
  };
}

// What the report shows. `names` holds the name of every occupation and skill that may be named.
export function contributionFrom(given: Given, counted: Counted, names: Map<string, string>): Contribution {
  const mine = new Map(given.occupations.map((item) => [item.id, item.years]));
  const strength = new Map(given.skills.map((item) => [item.id, item.statements]));
  const occupations = counted.occupations
    .filter((item) => names.has(item.id) && (mine.get(item.id) ?? 0) > 0)
    .map((item) => ({
      id: item.id,
      name: names.get(item.id)!,
      years: mine.get(item.id)!,
      // Never less than the person's own part, whatever rounding did.
      total_years: Math.max(round(item.years), mine.get(item.id)!),
      analyses: item.analyses,
    }))
    .sort((a, b) => b.years - a.years || a.id.localeCompare(b.id));
  // The skills shown most often come first when only a few can be named.
  const byStrength = (a: string, b: string) => (strength.get(b) ?? 0) - (strength.get(a) ?? 0) || a.localeCompare(b);
  const firstSkills = counted.skills.filter((item) => item.analyses === 1).map((item) => item.id).sort(byStrength);
  const unmapped = new Set(counted.unmapped.map((link) => `${link.occupation}\n${link.skill}`));
  // New to MYJOB: neither in the reference map nor shown by anyone before.
  const fresh = counted.links
    .filter((link) => link.analyses === 1 && unmapped.has(`${link.occupation}\n${link.skill}`))
    .sort((a, b) => byStrength(a.skill, b.skill) || a.occupation.localeCompare(b.occupation));
  return {
    analyses: counted.analyses,
    years: given.years,
    total_years: Math.max(round(counted.years), given.years),
    statements: given.statements,
    total_statements: Math.max(counted.statements, given.statements),
    occupations,
    first_occupations: occupations.filter((item) => item.analyses === 1).length,
    skills: given.skills.length,
    first_skills: firstSkills.length,
    first_skill_names: firstSkills.filter((id) => names.has(id)).slice(0, MAX_NAMES).map((id) => names.get(id)!),
    links: given.links.length,
    new_links: fresh.length,
    new_link_examples: fresh
      .filter((link) => names.has(link.occupation) && names.has(link.skill))
      .slice(0, MAX_EXAMPLES)
      .map((link) => ({ occupation: names.get(link.occupation)!, skill: names.get(link.skill)! })),
    seen: counted.seen,
    map: counted.map,
  };
}

// The person's part of everything counted so far, from 0 to 1.
export const part = (mine: number, all: number) => (all > 0 ? Math.min(1, mine / all) : 0);

export interface Counter {
  addContribution(given: Given): Promise<Counted>;
  occupationNames(occupationIds: string[]): Promise<Map<string, string>>;
  skillNames(skillIds: string[]): Promise<Map<string, string>>;
}

// Counts one finished analysis and says what it added. Null when it showed nothing to count.
export async function contribute(trace: Trace, counter: Counter): Promise<Contribution | null> {
  const given = givenFrom(trace);
  if (given.statements === 0) return null;
  const counted = await counter.addContribution(given);
  const [occupations, skills] = await Promise.all([
    counter.occupationNames(given.occupations.map((item) => item.id)),
    // Only skills that may be named: those nobody had shown before, and those in a link the map lacks.
    counter.skillNames([
      ...new Set([
        ...counted.skills.filter((item) => item.analyses === 1).map((item) => item.id),
        ...counted.unmapped.map((link) => link.skill),
      ]),
    ]),
  ]);
  return contributionFrom(given, counted, new Map([...occupations, ...skills]));
}
