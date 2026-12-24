import { AI_TYPES, impactOfIsco, skillAiKind, type AiType, type SkillAiKind } from "./aiImpact";

// How the map's counts split by AI impact, for the small donuts on the front page.
// Occupations read by their AI type; skills by their AI kind, which share the same four
// colours (AI can do much of it = high automation risk, stronger with AI = the work changes,
// stays with people = grows, hands-on = less immediate change). "none": no ISCO code to read.
export type AiBucket = AiType | "none";
export type AiSplit = Record<AiBucket, number>;
export type MapAiSplit = { occupations: AiSplit; skills: AiSplit; aliases: AiSplit; links: AiSplit };

export const AI_BUCKETS: readonly AiBucket[] = [...AI_TYPES, "none"];

export const KIND_BUCKET: Record<SkillAiKind, AiType> = { ai: "risk", with: "reorganize", people: "grow", hands: "steady" };

export const emptySplit = (): AiSplit => ({ risk: 0, reorganize: 0, grow: 0, steady: 0, none: 0 });

export const occupationBucket = (isco: string | null | undefined): AiBucket => impactOfIsco(isco)?.type ?? "none";

export const skillBucket = (name: string): AiBucket => KIND_BUCKET[skillAiKind(name)];

// Adds `n` to the bucket of each row and returns the split.
export function split<T>(rows: Iterable<T>, bucket: (row: T) => AiBucket, n: (row: T) => number = () => 1): AiSplit {
  const out = emptySplit();
  for (const row of rows) out[bucket(row)] += n(row);
  return out;
}
