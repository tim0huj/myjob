// Shape of the JSON written by `python -m myjob_pipeline.analyze --json`.
export type Share = { id: string; name: string; share: number; evidence: string[] };

export type Report = {
  job_titles: string[];
  statements: number;
  matched_statements: number;
  occupations: Share[];
  other_occupations: number;
  skills: Share[];
};

export const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
