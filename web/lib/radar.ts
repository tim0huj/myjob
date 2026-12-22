// "AI change radar": what the job postings MYJOB collects say about how work is
// changing, read through the AI impact of each occupation (docs/analysis-method.md,
// "AI change radar"). Plain arithmetic on monthly counts; nothing is sent to a model.
//
// The newest month is usually still running, so months are compared by shares (the
// part of a month's postings), never by raw counts.
import { AI_TYPES, impactOfIsco, type AiType } from "./aiImpact";

export const RADAR_VERSION = "2026-12-22.1";

// An occupation or skill needs at least this many postings in each month compared;
// fewer move by chance.
export const MIN_OCCUPATION_POSTINGS = 15;
export const MIN_SKILL_POSTINGS = 20;
export const LIST = 5;

// Skills that are about AI itself, read from their names.
const AI_SKILL =
  /(?<![a-z])(?:artificial intelligence|machine learning|deep learning|neural network|natural language processing|computer vision|data science|large language model|generative|chatbot|prompt)/i;
export const isAiSkill = (name: string) => AI_SKILL.test(name);

export type MonthTotals = { month: string; postings: number; with_occupation: number; with_skills: number };
export type RadarInput = {
  months: MonthTotals[]; // newest first
  occupations: { month: string; id: string; name: string; isco: string | null; postings: number }[];
  skills: { month: string; id: string; name: string; postings: number }[];
  pins: { created_at: string; isco: string | null }[];
  now: Date;
};

export type Mover = { id: string; name: string; type: AiType | null; before: number; after: number; change: number };
export type Radar = {
  version: string;
  latest: MonthTotals | null;
  previous: MonthTotals | null;
  // Postings by the AI type of their occupation, as parts of the postings with an occupation.
  mix: { latest: Record<AiType, number>; previous: Record<AiType, number> | null };
  // Mentions of AI skills per 1,000 postings with skills.
  aiMentions: { latest: number; previous: number | null };
  rising: Mover[]; // occupations, by relative change of their share
  falling: Mover[];
  skillsUp: Mover[]; // skills, by change of the share of postings that mention them (in points)
  skillsDown: Mover[];
  pins: { total: number; week: number; mix: Record<AiType, number>; typed: number };
};

const zeroMix = (): Record<AiType, number> => ({ risk: 0, reorganize: 0, grow: 0, steady: 0 });
const typeOf = (isco: string | null) => impactOfIsco(isco)?.type ?? null;
const round = (value: number, digits = 4) => Math.round(value * 10 ** digits) / 10 ** digits;

function mixOf(rows: RadarInput["occupations"], month: string) {
  const mix = zeroMix();
  let total = 0;
  for (const row of rows) {
    if (row.month !== month) continue;
    const type = typeOf(row.isco);
    if (!type) continue;
    mix[type] += row.postings;
    total += row.postings;
  }
  if (total === 0) return null;
  for (const type of AI_TYPES) mix[type] = round(mix[type] / total);
  return mix;
}

// Items present in both months with enough postings, with their share in each month.
function compare<R extends { month: string; id: string; name: string; postings: number }>(
  rows: R[],
  latest: string,
  previous: string,
  totals: [number, number],
  min: number,
  type: (row: R) => AiType | null,
) {
  const byId = new Map<string, { row: R; before: number; after: number }>();
  for (const row of rows) {
    if (row.month !== latest && row.month !== previous) continue;
    const entry = byId.get(row.id) ?? { row, before: 0, after: 0 };
    if (row.month === latest) entry.after += row.postings;
    else entry.before += row.postings;
    byId.set(row.id, entry);
  }
  return [...byId.values()]
    .filter((entry) => entry.before >= min && entry.after >= min && totals[0] > 0 && totals[1] > 0)
    .map(({ row, before, after }) => ({ id: row.id, name: row.name, type: type(row), before: before / totals[1], after: after / totals[0] }));
}

export function radar(input: RadarInput): Radar {
  const [latest = null, previous = null] = input.months;
  const empty: Radar = {
    version: RADAR_VERSION,
    latest,
    previous,
    mix: { latest: zeroMix(), previous: null },
    aiMentions: { latest: 0, previous: null },
    rising: [],
    falling: [],
    skillsUp: [],
    skillsDown: [],
    pins: pinsOf(input),
  };
  if (!latest) return empty;

  const aiPer1000 = (month: MonthTotals) => {
    const mentions = input.skills.filter((row) => row.month === month.month && isAiSkill(row.name)).reduce((sum, row) => sum + row.postings, 0);
    return month.with_skills > 0 ? round((mentions / month.with_skills) * 1000, 1) : 0;
  };
  const result: Radar = {
    ...empty,
    mix: { latest: mixOf(input.occupations, latest.month) ?? zeroMix(), previous: previous ? mixOf(input.occupations, previous.month) : null },
    aiMentions: { latest: aiPer1000(latest), previous: previous ? aiPer1000(previous) : null },
  };
  if (!previous) return result;

  const occupations = compare(
    input.occupations,
    latest.month,
    previous.month,
    [latest.with_occupation, previous.with_occupation],
    MIN_OCCUPATION_POSTINGS,
    (row) => typeOf(row.isco),
  ).map((item) => ({ ...item, change: round(item.after / item.before - 1) }));
  result.rising = occupations.filter((item) => item.change > 0).sort((a, b) => b.change - a.change || a.id.localeCompare(b.id)).slice(0, LIST);
  result.falling = occupations.filter((item) => item.change < 0).sort((a, b) => a.change - b.change || a.id.localeCompare(b.id)).slice(0, LIST);

  // posting_skill counts a skill once per occupation of a posting, and a posting has one
  // occupation, so summing over occupations counts each posting once.
  const skills = compare(input.skills, latest.month, previous.month, [latest.with_skills, previous.with_skills], MIN_SKILL_POSTINGS, () => null).map(
    (item) => ({ ...item, change: round(item.after - item.before) }),
  );
  result.skillsUp = skills.filter((item) => item.change > 0).sort((a, b) => b.change - a.change || a.id.localeCompare(b.id)).slice(0, LIST);
  result.skillsDown = skills.filter((item) => item.change < 0).sort((a, b) => a.change - b.change || a.id.localeCompare(b.id)).slice(0, LIST);
  for (const list of [result.rising, result.falling, result.skillsUp, result.skillsDown]) {
    for (const item of list) {
      item.before = round(item.before);
      item.after = round(item.after);
    }
  }
  return result;
}

function pinsOf(input: RadarInput): Radar["pins"] {
  const weekAgo = input.now.getTime() - 7 * 24 * 3600 * 1000;
  const mix = zeroMix();
  let typed = 0;
  let week = 0;
  for (const pin of input.pins) {
    if (new Date(pin.created_at).getTime() >= weekAgo) week += 1;
    const type = typeOf(pin.isco);
    if (!type) continue;
    mix[type] += 1;
    typed += 1;
  }
  if (typed > 0) for (const type of AI_TYPES) mix[type] = round(mix[type] / typed);
  return { total: input.pins.length, week, mix, typed };
}
