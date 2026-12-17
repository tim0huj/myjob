// What an analysis returns (lib/analyze.ts). Reports shared before levels existed lack the optional fields.
export type Share = {
  id: string;
  name: string;
  share: number;
  evidence: string[];
  years?: number; // occupations: career years spent on it; skills: years over which it was used
  level?: number; // skills: 1 to 5 on the NIH Proficiency Scale
  reason?: string; // skills: what decided the level
};

export type Report = {
  job_titles: string[];
  statements: number;
  matched_statements: number;
  occupations: Share[];
  other_occupations: number;
  skills: Share[];
};

export const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
