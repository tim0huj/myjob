// Reads what lib/insights.ts needs from the map and the pins.
import postgres from "postgres";
import { insightsKo } from "./koNames";
import type { Report } from "@/app/report";
import {
  carriedBy,
  credits,
  fit,
  growth,
  mixOf,
  pairKey,
  profileOf,
  RELATED_CREDIT,
  similarPins,
  skillWorth,
  type Fit,
  type Growth,
  type Links,
  type Mix,
  type SkillLinks,
  type Wanted,
} from "./insights";
import type { PinCard } from "./pins";
import { aiIndicator, impactOfIsco, type AiType } from "./aiImpact";
import { choosePaths, type Candidate } from "./aiPaths";

const connect = () => postgres(process.env.DATABASE_URL!, { max: 1, prepare: false, idle_timeout: 5, connect_timeout: 15 });

export type FitRow = Fit & { id: string; name: string; ko?: string; years?: number; share?: number };
export type SimilarPin = {
  id: string;
  color: string;
  score: number;
  occupation: string;
  skill: string | null;
  career_years: number | null;
  shared: string[]; // skills in common
};
// An occupation to move toward, where AI weighs less on the work (lib/aiPaths.ts).
export type AiPath = {
  id: string;
  name: string;
  ko?: string;
  fit: number;
  skills: number; // how much of the person's skills it uses (the skills half of the fit)
  type: AiType;
  gain: number; // how much better placed it is (lib/aiPaths.ts outlook), 0..1
  exposure: number; // 0..100, as in the AI indicator
  human: number;
  demand: number;
  learn: Growth["learn"]; // the first skills to add
  postings: number | null; // job postings collected for it so far, when any
};
export type AiPaths = {
  from: { type: AiType; exposure: number; human: number; demand: number };
  paths: AiPath[];
};

export type Insights = {
  own: FitRow[]; // the occupations of the report
  others: FitRow[]; // the best fitting occupations outside it
  target: (FitRow & Growth) | null;
  similar: SimilarPin[];
  pins: number; // how many pins were compared
  ai: AiPaths | null; // null when the report's occupations have no AI reading
};

const OTHERS = 6;
const PATH_SKILLS = 3;
const round = (value: number) => Math.round(value * 1000) / 1000;
const tidy = (value: Fit): Fit => ({ fit: round(value.fit), experience: round(value.experience), skills: round(value.skills) });

const mixOfCard = (card: PinCard): Mix => ({ occupations: card.occupations, skills: card.skills });

// The "related" connections among these occupations, and their ISCO-08 codes.
async function occupationLinks(sql: postgres.Sql, ids: string[], isco?: Map<string, string>): Promise<Links> {
  const unique = [...new Set(ids)];
  const edges = await sql`
    SELECT from_id, to_id, weight FROM map_edge
    WHERE kind = 'occupation_related' AND from_id = ANY(${unique}) AND to_id = ANY(${unique})`;
  if (!isco) {
    const rows = await sql`SELECT id, isco_code FROM occupation WHERE id = ANY(${unique}) AND isco_code IS NOT NULL`;
    isco = new Map(rows.map((row) => [row.id as string, row.isco_code as string]));
  }
  return { related: new Map(edges.map((row) => [pairKey(row.from_id, row.to_id), Number(row.weight)])), isco };
}

async function comparePins(sql: postgres.Sql, mix: Mix, leaveOut: Set<string>) {
  const rows = await sql`SELECT id, color, card FROM map_pin ORDER BY created_at DESC LIMIT 5000`;
  const pins = rows
    .filter((row) => !leaveOut.has(row.id))
    .map((row) => ({ id: row.id as string, color: row.color as string, card: row.card as PinCard, mix: mixOfCard(row.card as PinCard) }));
  const ids = [...mix.occupations, ...pins.flatMap((pin) => pin.mix.occupations)].flatMap((item) => (item.id ? [item.id] : []));
  const links = pins.length > 0 ? await occupationLinks(sql, ids) : { related: new Map(), isco: new Map() };
  const similar: SimilarPin[] = similarPins(mix, pins, links).map(({ pin, score, shared }) => ({
    id: pin.id,
    color: pin.color,
    score: round(score),
    occupation: pin.card.occupation,
    skill: pin.card.skill,
    career_years: pin.card.career_years,
    shared: shared.slice(0, 4),
  }));
  return { similar, pins: pins.length };
}

// Everything the report page shows under "fit, growth and similar pins".
// `targetId` is the occupation to look at closely; without it, the person's top occupation.
export async function insightsFor(report: Report, targetId: string | null, ownPins: string[]): Promise<Insights> {
  const profile = profileOf(report);
  const sql = connect();
  try {
    const skillIds = profile.skills.map((skill) => skill.id);
    const edges = await sql`
      SELECT from_id, to_id, weight FROM map_edge
      WHERE kind = 'skill_related' AND (from_id = ANY(${skillIds}) OR to_id = ANY(${skillIds}))`;
    const mine = new Set(skillIds);
    const skillLinks: SkillLinks = new Map();
    const link = (own: string, other: string, weight: number) => {
      if (!mine.has(own) || own === other) return;
      if (!skillLinks.has(own)) skillLinks.set(own, new Map());
      skillLinks.get(own)!.set(other, weight);
    };
    for (const row of edges) {
      link(row.from_id, row.to_id, Number(row.weight));
      link(row.to_id, row.from_id, Number(row.weight));
    }

    // For every occupation at once: how much of the person's skills it asks for. Each
    // skill of theirs counts once per occupation, by its best route (itself or a related skill).
    const reach = profile.skills.flatMap((skill) => [
      { own: skill.id, target: skill.id, credit: 1 },
      ...[...(skillLinks.get(skill.id) ?? [])].map(([target, weight]) => ({ own: skill.id, target, credit: RELATED_CREDIT * weight })),
    ]);
    const worth = new Map(profile.skills.map((skill) => [skill.id, skillWorth(skill)]));
    const carriedRows =
      reach.length > 0
        ? await sql`
            SELECT occupation_id, sum(credit * worth) AS carried FROM (
              SELECT os.occupation_id, r.own, max(r.credit) AS credit, max(r.worth) AS worth
              FROM unnest(${reach.map((r) => r.own)}::text[], ${reach.map((r) => r.target)}::text[],
                          ${reach.map((r) => r.credit)}::float8[], ${reach.map((r) => worth.get(r.own)!)}::float8[])
                   AS r(own, target, credit, worth)
              JOIN occupation_skill os ON os.skill_id = r.target
              GROUP BY 1, 2
            ) best GROUP BY 1`
        : [];
    const carried = new Map(carriedRows.map((row) => [row.occupation_id as string, Number(row.carried)]));

    const all = await sql`SELECT id, name_en, isco_code FROM occupation WHERE id NOT LIKE 'isco\_%'`;
    const names = new Map(all.map((row) => [row.id as string, row.name_en as string]));
    const isco = new Map(all.filter((row) => row.isco_code).map((row) => [row.id as string, row.isco_code as string]));
    const ownIds = profile.occupations.map((item) => item.id);
    const near = await sql`
      SELECT from_id, to_id, weight FROM map_edge
      WHERE kind = 'occupation_related' AND (from_id = ANY(${ownIds}) OR to_id = ANY(${ownIds}))`;
    const links: Links = { related: new Map(near.map((row) => [pairKey(row.from_id, row.to_id), Number(row.weight)])), isco };

    let best = 0;
    for (const [id, value] of carried) if (names.has(id) && value > best) best = value;
    const rate = (id: string) => tidy(fit(profile, id, carried.get(id) ?? 0, best, links));
    const inReport = new Map(profile.occupations.map((item) => [item.id, item]));
    const own: FitRow[] = profile.occupations
      .filter((item) => names.has(item.id))
      .map((item) => ({ id: item.id, name: item.name, share: round(item.share), ...(item.years ? { years: item.years } : {}), ...rate(item.id) }));
    const rated: FitRow[] = [...names.keys()]
      .filter((id) => !inReport.has(id))
      .map((id) => ({ id, name: names.get(id)!, ...rate(id) }))
      .filter((row) => row.fit > 0)
      .sort((a, b) => b.fit - a.fit || a.id.localeCompare(b.id));
    const others = rated.slice(0, OTHERS);

    const chosen = targetId && names.has(targetId) ? targetId : (own[0]?.id ?? others[0]?.id ?? null);
    let target: Insights["target"] = null;
    if (chosen) {
      // The occupations around the person: a skill many of them ask for is worth more to learn.
      const around = [...own, ...others].map((row) => row.id).filter((id) => id !== chosen);
      const rows = await sql`
        SELECT s.id, s.name_en, max(os.weight) AS weight, bool_or(os.relation = 'essential') AS essential,
               (SELECT count(DISTINCT c.occupation_id) FROM occupation_skill c
                WHERE c.skill_id = s.id AND c.occupation_id = ANY(${around}))::int AS common
        FROM occupation_skill os JOIN skill s ON s.id = os.skill_id
        WHERE os.occupation_id = ${chosen} GROUP BY s.id, s.name_en`;
      const wanted: Wanted[] = rows.map((row) => ({
        id: row.id,
        name: row.name_en,
        weight: Number(row.weight),
        essential: row.essential,
        common: row.common,
      }));
      // The exact figure for this one occupation, from the same data the growth list uses.
      const exact = carriedBy(profile, credits(profile, new Set(wanted.map((skill) => skill.id)), skillLinks));
      const item = inReport.get(chosen);
      target = {
        id: chosen,
        name: names.get(chosen)!,
        ...(item ? { share: round(item.share), ...(item.years ? { years: item.years } : {}) } : {}),
        ...tidy(fit(profile, chosen, exact, Math.max(best, exact), links)),
        ...growth(profile, wanted, skillLinks),
      };
    }

    const ai = await aiPaths(sql, report, rated, isco, profile, skillLinks);
    return insightsKo({ own, others, target, ...(await comparePins(sql, mixOf(report), new Set(ownPins))), ai });
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}

// Where the person could go with the skills they have, toward work AI weighs on less.
async function aiPaths(
  sql: postgres.Sql,
  report: Report,
  rated: FitRow[],
  isco: Map<string, string>,
  profile: ReturnType<typeof profileOf>,
  skillLinks: SkillLinks,
): Promise<AiPaths | null> {
  const indicator = aiIndicator(report);
  if (!indicator) return null;
  const candidates: Candidate[] = rated.flatMap((row) => {
    const impact = impactOfIsco(isco.get(row.id));
    return impact ? [{ id: row.id, name: row.name, fit: row.fit, skills: row.skills, impact }] : [];
  });
  const from = { exposure: indicator.exposure / 100, human: indicator.human / 100, demand: indicator.demand / 100 };
  const main = [...report.occupations].sort((a, b) => b.share - a.share)[0];
  const chosen = choosePaths(from, candidates, isco, undefined, main?.isco ?? (main ? isco.get(main.id) : undefined));
  const ids = chosen.map((item) => item.id);
  const rows = ids.length
    ? await sql`
        SELECT os.occupation_id, s.id, s.name_en, max(os.weight) AS weight, bool_or(os.relation = 'essential') AS essential
        FROM occupation_skill os JOIN skill s ON s.id = os.skill_id
        WHERE os.occupation_id = ANY(${ids}) GROUP BY 1, 2, 3`
    : [];
  // Postings are counted by another job (pipeline/postings.py); a site without them still works.
  const postings = new Map<string, number>();
  if (ids.length) {
    try {
      const counted = await sql`
        SELECT occupation_id, sum(postings)::int AS postings FROM posting_occupation
        WHERE occupation_id = ANY(${ids}) GROUP BY 1`;
      for (const row of counted) postings.set(row.occupation_id as string, Number(row.postings));
    } catch {
      // no posting tables here
    }
  }
  const percent = (value: number) => Math.round(value * 100);
  return {
    from: { type: indicator.type, exposure: indicator.exposure, human: indicator.human, demand: indicator.demand },
    paths: chosen.map((item) => {
      const wanted: Wanted[] = rows
        .filter((row) => row.occupation_id === item.id)
        .map((row) => ({ id: row.id, name: row.name_en, weight: Number(row.weight), essential: row.essential }));
      return {
        id: item.id,
        name: item.name,
        fit: item.fit,
        skills: item.skills,
        type: item.impact.type,
        gain: item.gain,
        exposure: percent(item.impact.exposure),
        human: percent(item.impact.human),
        demand: percent(item.impact.demand),
        learn: growth(profile, wanted, skillLinks, PATH_SKILLS).learn,
        postings: postings.get(item.id) ?? null,
      };
    }),
  };
}

// The pins most like one pin on the map.
export async function similarToPin(id: string): Promise<SimilarPin[] | null> {
  const sql = connect();
  try {
    const [row] = await sql`SELECT card FROM map_pin WHERE id = ${id}`;
    if (!row) return null;
    return (await comparePins(sql, mixOfCard(row.card as PinCard), new Set([id]))).similar;
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}

// Occupations whose name (or another label of theirs) holds the typed words.
export async function findOccupations(query: string, limit = 8): Promise<{ id: string; name: string }[]> {
  const q = query.trim().toLowerCase();
  // Short letter codes (PM, HR, QA, MD) match whole words only, so "PM" does not find "equipment".
  const short = /^[a-z0-9]{1,3}$/.test(q);
  const pattern = short ? `\\m${q}\\M` : `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const sql = connect();
  try {
    const rows = short
      ? await sql`
      SELECT id, name_en FROM (
        SELECT DISTINCT ON (o.id) o.id, o.name_en, (o.name_en ~* ${pattern}) AS by_name
        FROM occupation o LEFT JOIN alias a ON a.target_type = 'occupation' AND a.target_id = o.id AND a.label ~* ${pattern}
        WHERE o.id NOT LIKE 'isco\_%' AND (o.name_en ~* ${pattern} OR a.id IS NOT NULL)
        ORDER BY o.id
      ) found ORDER BY by_name DESC, length(name_en), name_en LIMIT ${limit}`
      : await sql`
      SELECT id, name_en FROM (
        SELECT DISTINCT ON (o.id) o.id, o.name_en, (lower(o.name_en) LIKE ${pattern}) AS by_name
        FROM occupation o LEFT JOIN alias a ON a.target_type = 'occupation' AND a.target_id = o.id AND lower(a.label) LIKE ${pattern}
        WHERE o.id NOT LIKE 'isco\_%' AND (lower(o.name_en) LIKE ${pattern} OR a.id IS NOT NULL)
        ORDER BY o.id
      ) found ORDER BY by_name DESC, length(name_en), name_en LIMIT ${limit}`;
    return rows.map((row) => ({ id: row.id as string, name: row.name_en as string }));
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}
