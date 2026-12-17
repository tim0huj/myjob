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
};

export type Report = {
  job_titles: string[];
  statements: number;
  matched_statements: number;
  occupations: Share[];
  other_occupations: number; // everything outside `occupations`
  // The named part of that: occupations beyond the top three or under 5%. The remainder
  // of other_occupations is work that fits none of the occupations.
  minor_occupations?: (Omit<Share, "evidence"> & { evidence?: string[] })[];
  skills: Share[];
  avatar?: Avatar; // the caricature, once the person has made one
};

export const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
