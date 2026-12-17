// Turns matched evidence into occupation and skill shares.
// Same rules and weights as pipeline/myjob_pipeline/scoring.py; change both together.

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

const RECENT_YEARS = 2;
const YEARLY_DECAY = 0.15;
const MIN_OCCUPATION_SHARE = 0.05;
export const OTHER = "other";

export type Evidence = {
  skillId: string;
  documentKind: DocumentKind;
  confidence: number; // 0..1
  yearsAgo: number; // how long ago the work ended
};

export const recency = (yearsAgo: number) => (1 - YEARLY_DECAY) ** Math.max(0, yearsAgo - RECENT_YEARS);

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
    const weight = DOCUMENT_WEIGHT[item.documentKind] * recency(item.yearsAgo) * item.confidence;
    scores.set(item.skillId, (scores.get(item.skillId) ?? 0) + weight);
  }
  return normalise(scores);
}

// occupationSkills maps occupation id -> skill id -> weight 0..1.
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
  const shares = normalise(scores);
  const kept = new Map([...shares].filter(([, value]) => value >= MIN_OCCUPATION_SHARE));
  const other = [...shares].filter(([key]) => !kept.has(key)).reduce((sum, [, value]) => sum + value, 0);
  if (other > 0) kept.set(OTHER, other);
  return kept;
}

export const top = (shares: Map<string, number>, n: number) =>
  [...shares].filter(([key]) => key !== OTHER).slice(0, n);
