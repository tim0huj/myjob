// What a report says beyond itself: how well the person fits an occupation, which
// skills to grow for it, and which pins on the map resemble them. Everything here is
// plain arithmetic on the map's own data; nothing is sent to a model.
import type { Report } from "@/app/report";

export const INSIGHTS_VERSION = "2026-12-18.1";

// A career of this many years in an occupation (or its close relatives) counts as full experience.
export const FULL_YEARS = 3;
// A related skill counts for this much of an exact one, times how closely the two are related.
export const RELATED_CREDIT = 0.6;
// Occupations in the same ISCO-08 unit group (4 digits) or minor group (3 digits) count as related this much.
export const SAME_UNIT = 0.5;
export const SAME_MINOR = 0.25;
// Experience in a related occupation carries over at most this much, even from the closest one.
export const TRANSFER = 0.7;
// The two halves of the fit.
export const EXPERIENCE_PART = 0.5;
// A skill used at level 1..5 counts this much; one without a level counts as level 3.
const LEVEL_FACTOR = [0.4, 0.6, 0.8, 0.9, 1];
const UNRATED = 0.8;
// A skill held below this level is worth raising for an occupation that asks for it.
export const WORKING_LEVEL = 3;
// Pins less alike than this are not called similar.
export const MIN_SIMILARITY = 0.2;

export type Profile = {
  occupations: { id: string; name: string; share: number; years?: number }[];
  skills: { id: string; name?: string; weight: number; level?: number }[];
};

// The person as the report describes them. Reports made since skill_profile exists
// carry every matched skill; older ones only the top skills.
export function profileOf(report: Report): Profile {
  const levels = new Map(report.skills.map((skill) => [skill.id, skill.level]));
  const names = new Map(report.skills.map((skill) => [skill.id, skill.name]));
  const all = report.skill_profile?.length ? report.skill_profile : report.skills;
  return {
    occupations: [...report.occupations, ...(report.minor_occupations ?? [])].map(({ id, name, share, years }) => ({
      id,
      name,
      share,
      ...(years ? { years } : {}),
    })),
    skills: all.map((skill) => ({
      id: skill.id,
      name: skill.name ?? names.get(skill.id),
      weight: skill.share,
      ...(levels.get(skill.id) ? { level: levels.get(skill.id) } : {}),
    })),
  };
}

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

// How occupations stand to each other: the map's "related" connections and ISCO-08 codes.
export type Links = { related: Map<string, number>; isco: Map<string, string> };

// 1 for the same occupation, down to 0 for occupations with nothing in common.
export function relatedness(a: string, b: string, links: Links): number {
  if (a === b) return 1;
  const edge = links.related.get(pairKey(a, b)) ?? 0;
  const [ca, cb] = [links.isco.get(a), links.isco.get(b)];
  let group = 0;
  if (ca && cb && ca.length >= 4 && ca === cb) group = SAME_UNIT;
  else if (ca && cb && ca.length >= 3 && ca.slice(0, 3) === cb.slice(0, 3)) group = SAME_MINOR;
  return Math.max(edge, group);
}

const levelFactor = (level?: number) => (level ? LEVEL_FACTOR[Math.min(5, Math.max(1, Math.round(level))) - 1] : UNRATED);

// What a profile skill is worth before asking whether an occupation uses it.
export const skillWorth = (skill: Profile["skills"][number]) => skill.weight * levelFactor(skill.level);

// Experience: years spent in the occupation or in related ones, each counted by how far
// it carries over. It cannot exceed the best carry-over, so only work in the occupation
// itself reaches 1. Without dates a share of the career stands in for the years.
export function experience(profile: Profile, occupationId: string, links: Links): number {
  let years = 0;
  let closest = 0;
  for (const item of profile.occupations) {
    const related = item.id === occupationId ? 1 : TRANSFER * relatedness(item.id, occupationId, links);
    if (related <= 0) continue;
    closest = Math.max(closest, related);
    years += related * (item.years ?? item.share * FULL_YEARS);
  }
  return Math.min(closest, years / FULL_YEARS);
}

// `carried` is the part of the person's skills the occupation asks for: the sum of
// skillWorth x credit over their skills. Documents never show more than a part of what
// an occupation lists, so the plain proportion stays low even for a person's own job.
// It is therefore read against `best`, the highest value any occupation reaches for this
// person: the occupation that uses their skills most scores 1. MATCH_FLOOR keeps a thin
// profile, where even the best occupation uses little, from being scored as a full match.
export const MATCH_FLOOR = 0.3;

export function skillMatch(profile: Profile, carried: number, best: number): number {
  const total = profile.skills.reduce((sum, skill) => sum + skill.weight, 0);
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, carried / total) / Math.max(MATCH_FLOOR, best / total));
}

export type Fit = { fit: number; experience: number; skills: number };

export function fit(profile: Profile, occupationId: string, carried: number, best: number, links: Links): Fit {
  const exp = experience(profile, occupationId, links);
  const match = skillMatch(profile, carried, best);
  return { fit: EXPERIENCE_PART * exp + (1 - EXPERIENCE_PART) * match, experience: exp, skills: match };
}

// own skill id -> skill ids related to it -> how closely (0..1)
export type SkillLinks = Map<string, Map<string, number>>;

// For one occupation: what each of the person's skills counts for there (1 when the
// occupation lists the skill itself, less when it lists a related one), and through which skill.
export function credits(profile: Profile, wanted: Set<string>, skillLinks: SkillLinks) {
  const result = new Map<string, { credit: number; via: string }>();
  for (const skill of profile.skills) {
    if (wanted.has(skill.id)) {
      result.set(skill.id, { credit: 1, via: skill.id });
      continue;
    }
    let best = { credit: 0, via: "" };
    for (const [target, closeness] of skillLinks.get(skill.id) ?? []) {
      const credit = RELATED_CREDIT * closeness;
      if (wanted.has(target) && credit > best.credit) best = { credit, via: target };
    }
    if (best.credit > 0) result.set(skill.id, best);
  }
  return result;
}

export const carriedBy = (profile: Profile, credit: Map<string, { credit: number }>) =>
  profile.skills.reduce((sum, skill) => sum + skillWorth(skill) * (credit.get(skill.id)?.credit ?? 0), 0);

// `common`: in how many of the person's own and best fitting occupations the skill is also asked for.
export type Wanted = { id: string; name: string; weight: number; essential: boolean; common?: number };
export type Growth = {
  // Skills the occupation asks for that the person already shows.
  have: { id: string; name: string; ko?: string; level?: number }[];
  // Held, but below working level.
  raise: { id: string; name: string; ko?: string; level: number }[];
  // Not shown in the documents. `near` names a skill of theirs that is related, so the step is short.
  learn: { id: string; name: string; ko?: string; essential: boolean; near?: string }[];
  // Of the occupation's essential skills: how many there are and how many the person shows.
  essential: { total: number; held: number };
};

// What to grow for an occupation: its most important skills first; among equals, the
// ones next to something the person already does, then the ones that also serve the
// other occupations around the person.
export function growth(profile: Profile, wanted: Wanted[], skillLinks: SkillLinks, limit = 8): Growth {
  const mine = new Map(profile.skills.map((skill) => [skill.id, skill]));
  // The reverse of skillLinks: a wanted skill -> the person's closest skill.
  const nearest = new Map<string, { own: string; closeness: number }>();
  for (const [own, targets] of skillLinks) {
    if (!mine.has(own)) continue;
    for (const [target, closeness] of targets) {
      if (closeness > (nearest.get(target)?.closeness ?? 0)) nearest.set(target, { own, closeness });
    }
  }
  const ranked = [...wanted].sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));
  const have: Growth["have"] = [];
  const raise: Growth["raise"] = [];
  const missing: (Wanted & { near?: string; closeness: number })[] = [];
  let essential = 0;
  let held = 0;
  for (const skill of ranked) {
    const own = mine.get(skill.id);
    if (skill.essential) essential += 1;
    if (own) {
      if (skill.essential) held += 1;
      have.push({ id: skill.id, name: skill.name, ...(own.level ? { level: own.level } : {}) });
      if (own.level && own.level < WORKING_LEVEL) raise.push({ id: skill.id, name: skill.name, level: own.level });
      continue;
    }
    const close = nearest.get(skill.id);
    const near = close ? (mine.get(close.own)?.name ?? undefined) : undefined;
    missing.push({ ...skill, ...(near ? { near } : {}), closeness: close?.closeness ?? 0 });
  }
  missing.sort(
    (a, b) =>
      Number(b.essential) - Number(a.essential) || b.weight - a.weight || b.closeness - a.closeness || (b.common ?? 0) - (a.common ?? 0) || a.name.localeCompare(b.name),
  );
  return {
    have: have.slice(0, limit),
    raise: raise.slice(0, limit),
    learn: missing.slice(0, limit).map(({ id, name, essential: needed, near }) => ({ id, name, essential: needed, ...(near ? { near } : {}) })),
    essential: { total: essential, held },
  };
}

// A person or a pin as far as likeness goes. Entries without an id (pins saved
// before ids were kept) are compared by name.
export type Mix = {
  occupations: { id?: string; name: string; share: number }[];
  skills: { id?: string; name: string; level?: number | null }[];
};

const keyOf = (item: { id?: string; name: string }) => item.id ?? `name:${item.name.trim().toLowerCase()}`;

function occupationLikeness(a: Mix, b: Mix, links: Links) {
  const between = (x: Mix, y: Mix) => {
    let sum = 0;
    for (const p of x.occupations) {
      for (const q of y.occupations) {
        const [kp, kq] = [keyOf(p), keyOf(q)];
        const related = kp === kq ? 1 : p.id && q.id ? relatedness(p.id, q.id, links) : 0;
        sum += p.share * q.share * related;
      }
    }
    return sum;
  };
  const [aa, bb] = [between(a, a), between(b, b)];
  return aa > 0 && bb > 0 ? Math.min(1, between(a, b) / Math.sqrt(aa * bb)) : 0;
}

// Shared skills over all skills of the two; a shared skill counts less the further the levels are apart.
function skillLikeness(a: Mix, b: Mix) {
  const theirs = new Map(b.skills.map((skill) => [keyOf(skill), skill.level ?? null]));
  let shared = 0;
  let same = 0;
  for (const skill of a.skills) {
    const key = keyOf(skill);
    if (!theirs.has(key)) continue;
    same += 1;
    const [la, lb] = [skill.level ?? null, theirs.get(key)!];
    shared += la && lb ? 1 - Math.abs(la - lb) / 8 : 1;
  }
  const union = a.skills.length + b.skills.length - same;
  return union > 0 ? shared / union : 0;
}

export type Likeness = { score: number; occupations: number; skills: number; shared: string[] };

// How alike two mixes are, 0..1: mostly the occupations (related ones count in part), then the skills.
export function likeness(a: Mix, b: Mix, links: Links): Likeness {
  const occupations = occupationLikeness(a, b, links);
  const skills = skillLikeness(a, b);
  const both = a.skills.length > 0 && b.skills.length > 0;
  const theirs = new Set(b.skills.map(keyOf));
  return {
    score: both ? 0.65 * occupations + 0.35 * skills : occupations,
    occupations,
    skills,
    shared: a.skills.filter((skill) => theirs.has(keyOf(skill))).map((skill) => skill.name),
  };
}

export function mixOf(report: Report): Mix {
  return {
    occupations: [...report.occupations, ...(report.minor_occupations ?? [])].map(({ id, name, share }) => ({ id, name, share })),
    skills: report.skills.slice(0, 7).map(({ id, name, level }) => ({ id, name, level: level ?? null })),
  };
}

// The pins most like `mix`, best first.
export function similarPins<P extends { id: string; mix: Mix }>(mix: Mix, pins: P[], links: Links, limit = 5) {
  return pins
    .map((pin) => ({ pin, ...likeness(mix, pin.mix, links) }))
    .filter((item) => item.score >= MIN_SIMILARITY)
    .sort((x, y) => y.score - x.score || x.pin.id.localeCompare(y.pin.id))
    .slice(0, limit);
}
