import type { Avatar } from "@/lib/avatar";

// What an analysis returns (lib/analyze.ts). Reports shared before levels existed lack the optional fields.
export type Share = {
  id: string;
  name: string;
  ko?: string; // Korean name, added on the server where MYJOB has one (lib/koNames.ts)
  group_ko?: string; // occupations: Korean name of `group`
  share: number;
  evidence: string[];
  years?: number; // occupations: career years spent on it; skills: years over which it was used
  level?: number; // skills: 1 to 5 on the NIH Proficiency Scale
  reason?: string; // skills: what decided the level
  group?: string; // occupations: the broad occupational group (ISCO-08 sub-major group)
  isco?: string; // occupations: the ISCO-08 code, used for the AI impact (lib/aiImpact.ts)
  // Set once the follow-up survey changed or confirmed this entry (lib/survey.ts).
  // skills: `document` is the level estimated from the documents, `answer` the level the
  // person chose. occupations: `document` is the share before the survey.
  survey?: { document?: number; answer?: number };
};

export type Report = {
  job_titles: string[];
  // Companies, customers and people named in the documents. Never shown; used to hide them when the report is shared.
  names?: string[];
  statements: number;
  matched_statements: number;
  occupations: Share[];
  other_occupations: number; // everything outside `occupations`
  // The named part of that: occupations under 5%. The remainder
  // of other_occupations is work that fits none of the occupations.
  minor_occupations?: (Omit<Share, "evidence"> & { evidence?: string[] })[];
  skills: Share[];
  // Every skill the documents showed (ids and weights only, at most 60), not just the top
  // ones. Job fit and skill growth are worked out from it (lib/insights.ts).
  skill_profile?: { id: string; name?: string; ko?: string; share: number }[];
  // Present when the person's survey answers were applied: how many questions they answered.
  survey?: { version: string; answered: number };
  avatar?: Avatar; // the caricature, once the person has made one
  contribution?: Contribution; // what this analysis added to MYJOB's data, when it was counted
};

// How much this analysis added to what MYJOB has learned from real careers (lib/contribution.ts).
// The numbers are as they stood right after the analysis was counted, this analysis included.
export type Contribution = {
  analyses: number; // analyses counted so far; this one is the last of them
  years: number; // career time in this analysis
  total_years: number; // career time in all analyses
  statements: number;
  total_statements: number;
  // Per occupation of this analysis: the person's years, everyone's years, and how many analyses showed it.
  occupations: { id: string; name: string; ko?: string; years: number; total_years: number; analyses: number }[];
  first_occupations: number; // of those, occupations nobody had shown before
  skills: number; // skills this analysis showed
  first_skills: number; // of those, skills nobody had shown before
  first_skill_names: string[];
  links: number; // occupation-to-skill links this analysis showed
  new_links: number; // of those, links that are neither in the reference map nor shown before
  new_link_examples: { occupation: string; skill: string }[];
  // How much of the map real careers have reached so far, and how large the map is.
  seen: { occupations: number; skills: number; links: number };
  map: { occupations: number; skills: number };
};

// The name to show: the Korean one on Korean pages, where there is one.
export const label = (item: { name: string; ko?: string }, lang: string) => (lang === "ko" && item.ko ? item.ko : item.name);

export const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

const HIDDEN = "●●●";

// The report as other people may see it: the names of companies, customers and people are covered.
export function withoutNames<R extends Report>(report: R): Omit<R, "names"> {
  const { names = [], ...rest } = report;
  const terms = [...new Set(names.map((name) => name.trim()).filter((name) => name.length >= 2))].sort(
    (a, b) => b.length - a.length,
  );
  if (terms.length === 0) return rest;
  const escaped = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  // A name must not be cut out of the middle of a longer word ("GV" inside "GVC").
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${escaped.join("|")})(?![\\p{L}\\p{N}])`, "giu");
  const hide = (text: string) => text.replace(pattern, HIDDEN);
  const item = <S extends { evidence?: string[]; reason?: string }>(share: S): S => ({
    ...share,
    ...(share.evidence ? { evidence: share.evidence.map(hide) } : {}),
    ...(share.reason ? { reason: hide(share.reason) } : {}),
  });
  return {
    ...rest,
    job_titles: rest.job_titles.map(hide),
    occupations: rest.occupations.map(item),
    ...(rest.minor_occupations ? { minor_occupations: rest.minor_occupations.map(item) } : {}),
    skills: rest.skills.map(item),
  };
}
