import type { Avatar } from "@/lib/avatar";

// What an analysis returns (lib/analyze.ts). Reports shared before levels existed lack the optional fields.
export type Share = {
  id: string;
  name: string;
  share: number;
  evidence: string[];
  years?: number; // occupations: career years spent on it; skills: years over which it was used
  level?: number; // skills: 1 to 5 on the NIH Proficiency Scale
  reason?: string; // skills: what decided the level
  group?: string; // occupations: the broad occupational group (ISCO-08 sub-major group)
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
  skill_profile?: { id: string; name?: string; share: number }[];
  // Present when the person's survey answers were applied: how many questions they answered.
  survey?: { version: string; answered: number };
  avatar?: Avatar; // the caricature, once the person has made one
};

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
