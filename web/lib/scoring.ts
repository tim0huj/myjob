// Turns matched evidence into occupation shares and skill weights.
// Time is the unit: a statement counts for the years the person spent on it.

export const DOCUMENT_WEIGHT = {
  kpi: 1.0,
  work_log: 1.0,
  output: 1.0,
  work_description: 0.8,
  interview: 0.8,
  resume: 0.8,
  job_description: 0.6, // requirements, not work actually done
} as const;

export type DocumentKind = keyof typeof DOCUMENT_WEIGHT;

const MIN_OCCUPATION_SHARE = 0.05;
// A statement with no dates at all (a tools list, a requirement) counts as this many years.
export const UNDATED_YEARS = 0.25;
export const OTHER = "other";

// Months are counted from year 0: January 2020 is 2020 * 12. `end` is exclusive.
export type Period = { start: number; end: number };

const DATE = /^(\d{4})(?:-(\d{1,2}))?$/;

type Month = { at: number; bare: boolean }; // bare: only the year was given

function month(value: string | null): Month | null {
  const match = value ? DATE.exec(value.trim()) : null;
  if (!match) return null;
  const index = match[2] ? Math.min(12, Math.max(1, Number(match[2]))) - 1 : 0;
  return { at: Number(match[1]) * 12 + index, bare: !match[2] };
}

export const monthOf = (date: Date) => date.getFullYear() * 12 + date.getMonth() + 1;

// The period a start/end pair ("2020-02" or "2020") describes, or null when there is no usable start.
// An end month is included. An end given only as a year is taken at the same point in the year as
// the start, so "2018 - 2022" is four years; a single year ("2014", "2014 - 2014") is half a year.
export function period(start: string | null, end: string | null, ongoing: boolean, now: number): Period | null {
  const from = month(start);
  if (!from || from.at >= now) return null;
  const last = month(end);
  let to = from.at + (from.bare ? 6 : 1);
  if (ongoing) to = now;
  else if (last && !last.bare) to = last.at + 1;
  else if (last && last.at > from.at - (from.at % 12)) to = last.at + (from.at % 12);
  return { start: from.at, end: Math.min(now, Math.max(to, from.at + 1)) };
}

export const years = (p: Period) => (p.end - p.start) / 12;

// Total length of the periods with overlaps counted once, in years.
export function span(periods: Period[]): number {
  const sorted = [...periods].sort((a, b) => a.start - b.start);
  let months = 0;
  let reach = -Infinity;
  for (const p of sorted) {
    if (p.end <= reach) continue;
    months += p.end - Math.max(p.start, reach);
    reach = p.end;
  }
  return months / 12;
}

export type Timed = { role: number | null; own: Period | null };

// Years each statement stands for. The statements of one role share that role's
// length between them, in proportion to their own length, so a role counts for
// the time it lasted however many lines describe it.
export function timeWeights(statements: Timed[], roles: (Period | null)[]): { years: number; dated: boolean }[] {
  const totals = new Map<number, number>();
  const lengths = statements.map((statement) => {
    const rolePeriod = statement.role === null ? null : (roles[statement.role] ?? null);
    const length = statement.own ? years(statement.own) : rolePeriod ? years(rolePeriod) : null;
    if (rolePeriod && length !== null) totals.set(statement.role!, (totals.get(statement.role!) ?? 0) + length);
    return { rolePeriod, length };
  });
  return statements.map((statement, i) => {
    const { rolePeriod, length } = lengths[i];
    if (length === null) return { years: UNDATED_YEARS, dated: false };
    if (!rolePeriod) return { years: length, dated: true };
    return { years: (years(rolePeriod) * length) / totals.get(statement.role!)!, dated: true };
  });
}

export type Evidence = {
  skillId: string;
  documentKind: DocumentKind;
  confidence: number; // 0..1
  years: number; // from timeWeights
};

function normalise(scores: Map<string, number>): Map<string, number> {
  const total = [...scores.values()].reduce((sum, value) => sum + value, 0);
  if (total <= 0) return new Map();
  return new Map(
    [...scores.entries()]
      .filter(([, value]) => value > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([key, value]) => [key, value / total]),
  );
}

export function skillShares(evidence: Evidence[]): Map<string, number> {
  const scores = new Map<string, number>();
  for (const item of evidence) {
    const weight = DOCUMENT_WEIGHT[item.documentKind] * item.years * item.confidence;
    scores.set(item.skillId, (scores.get(item.skillId) ?? 0) + weight);
  }
  return normalise(scores);
}

// Folds shares under 5% into "other".
function foldSmall(shares: Map<string, number>): Map<string, number> {
  const kept = new Map([...shares].filter(([key, value]) => key !== OTHER && value >= MIN_OCCUPATION_SHARE));
  const other = [...shares].filter(([key]) => !kept.has(key)).reduce((sum, [, value]) => sum + value, 0);
  if (other > 0) kept.set(OTHER, other);
  return kept;
}

// Each piece of work belongs to one occupation (or to none: OTHER) and counts for its weight.
export function occupationSharesByTime(work: { occupationId: string | null; weight: number }[]): Map<string, number> {
  const scores = new Map<string, number>();
  for (const item of work) {
    const key = item.occupationId ?? OTHER;
    scores.set(key, (scores.get(key) ?? 0) + item.weight);
  }
  return foldSmall(normalise(scores));
}

// Used when the work could not be assigned: how far the person's skills overlap
// each occupation's skills. occupationSkills maps occupation id -> skill id -> weight 0..1.
export function occupationShares(
  skills: Map<string, number>,
  occupationSkills: Map<string, Map<string, number>>,
): Map<string, number> {
  const scores = new Map<string, number>();
  for (const [occupationId, weights] of occupationSkills) {
    let score = 0;
    for (const [skillId, share] of skills) score += share * (weights.get(skillId) ?? 0);
    scores.set(occupationId, score);
  }
  return foldSmall(normalise(scores));
}

export const top = (shares: Map<string, number>, n: number) =>
  [...shares].filter(([key]) => key !== OTHER).slice(0, n);
