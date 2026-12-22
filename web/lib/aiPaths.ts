// "AI career paths": occupations a person could move to with the skills they have, and
// where AI weighs less on the work than in their own (docs/analysis-method.md, "AI
// career paths"). It joins two existing readings: job fit (lib/insights.ts) and the AI
// impact of each occupation (lib/aiImpact.ts). Nothing is sent to a model.
import type { AiType } from "./aiImpact";

export const AI_PATHS_VERSION = "2026-12-22.1";

// How well an occupation is placed for the years ahead, 0..1, from the same three
// questions as the AI types: room for demand to grow counts most, then how much a person
// stays central, then how little of the work AI can take on.
export const OUTLOOK_WEIGHTS = { demand: 0.4, human: 0.35, unexposed: 0.25 };
// A path must improve the outlook by at least this much, and fit at least this well.
export const MIN_GAIN = 0.04;
export const MIN_PATH_FIT = 0.4;
// Paths are ranked by fit plus this many times the gain in outlook.
export const GAIN_WEIGHT = 0.5;
export const PATHS = 3;

// The three scores, each 0..1 (exposure, need for a person, room for demand).
export type Scores = { exposure: number; human: number; demand: number };
export type Candidate = { id: string; name: string; fit: number; skills: number; impact: Scores & { type: AiType } };

export const outlook = (s: Scores) =>
  OUTLOOK_WEIGHTS.demand * s.demand + OUTLOOK_WEIGHTS.human * s.human + OUTLOOK_WEIGHTS.unexposed * (1 - s.exposure);

// The best paths from a person whose career has the scores `from`: occupations that fit
// and are better placed, ranked by fit plus the gain. Several occupations of one ISCO
// unit group are near copies of each other, so only the best of each group is kept.
export function choosePaths<C extends Candidate>(from: Scores, candidates: C[], isco: Map<string, string>, limit = PATHS) {
  const base = outlook(from);
  const ranked = candidates
    .map((item) => ({ item, gain: outlook(item.impact) - base }))
    .filter(({ item, gain }) => gain >= MIN_GAIN && item.fit >= MIN_PATH_FIT)
    .map((entry) => ({ ...entry, score: entry.item.fit + GAIN_WEIGHT * entry.gain }))
    .sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));
  const seen = new Set<string>();
  const chosen: (C & { gain: number })[] = [];
  for (const { item, gain } of ranked) {
    const code = isco.get(item.id);
    const group = code && code.length >= 4 ? code.slice(0, 4) : `id:${item.id}`;
    if (seen.has(group)) continue;
    seen.add(group);
    chosen.push({ ...item, gain: Math.round(gain * 1000) / 1000 });
    if (chosen.length >= limit) break;
  }
  return chosen;
}
