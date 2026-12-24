// "Could do" against "already does": MYJOB's exposure estimate next to the share of tasks seen
// in real AI use (Anthropic Economic Index), averaged over the unit groups of an ISCO-08
// sub-major group (docs/analysis-method.md, "AI impact").

import { impactOfIsco, observedUnits } from "./aiImpact";

// Sub-major groups shown on the chart, clockwise from the top: office work first, hands-on last.
export const GAP_GROUPS = ["25", "24", "33", "41", "42", "12", "26", "21", "23", "22", "52", "53", "51", "71", "83"] as const;

export type GapPoint = { code: string; estimate: number; observed: number; units: number };

export function gapOfGroup(code: string): GapPoint | null {
  const impacts = observedUnits(code).flatMap((unit) => impactOfIsco(unit) ?? []);
  if (impacts.length === 0) return null;
  const mean = (pick: (impact: (typeof impacts)[number]) => number) => impacts.reduce((sum, impact) => sum + pick(impact), 0) / impacts.length;
  return { code, estimate: mean((impact) => impact.estimate), observed: mean((impact) => impact.observed ?? 0), units: impacts.length };
}

export const gapPoints = (): GapPoint[] => GAP_GROUPS.flatMap((code) => gapOfGroup(code) ?? []);
