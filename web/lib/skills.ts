// The analysis is a fixed chain of "skills": small, separately tuned jobs, each with
// one fixed instruction (system prompt), one answer shape and its own settings.
// Every model call names the skill it runs, so tokens and time are counted per skill
// (ClaudeLlm.usage, Trace.usage) and each skill can be tuned without touching the others.
// Skills marked `code` never call the model: they are plain code over the database.
//
// docs/skills.md explains each skill and holds the measured tokens and times.

export type Effort = "low" | "medium" | "high";

export type SkillName =
  | "extract" // documents -> work statements, roles, dates, search terms
  | "search_skills" // statement -> candidate skills (code: trigram search)
  | "match_skills" // statements + candidates -> skills with confidence
  | "find_occupations" // titles, terms, skills -> candidate occupations (code)
  | "choose_occupations" // statements + candidates -> occupations + assignment of time
  | "rate_levels" // top skills + evidence -> NIH level 1-5, same-ability merges
  | "survey"; // finished report -> follow-up questions

export type SkillSpec = {
  name: SkillName;
  code?: true; // runs without the model
  effort?: Effort; // how hard the model thinks: the main lever on output tokens and time
  cache?: boolean; // cache the fixed instruction between calls (5 minutes)
  maxTokens?: number;
};

export const SKILLS: Record<SkillName, SkillSpec> = {
  // Quality-critical: everything after it depends on the statements, their roles and dates.
  extract: { name: "extract", effort: "medium", cache: true, maxTokens: 16000 },
  search_skills: { name: "search_skills", code: true },
  // Its instruction is shorter than the 512 tokens the cache needs, so it is not cached.
  // Low effort was measured (2026-12-22) and saved nothing: the output is the answer itself.
  match_skills: { name: "match_skills", effort: "medium", cache: false, maxTokens: 16000 },
  find_occupations: { name: "find_occupations", code: true },
  // Judging meaning, level of responsibility and time: keeps medium.
  choose_occupations: { name: "choose_occupations", effort: "medium", cache: true, maxTokens: 16000 },
  // A rubric (NIH scale) applied to a short list of evidence. Low effort saved only 5% of
  // its output when measured, so it stays at medium.
  rate_levels: { name: "rate_levels", effort: "medium", cache: true, maxTokens: 8000 },
  // Writing five level descriptions per skill from a fixed rubric: the text is the work, not the
  // reasoning. Low effort halved its output tokens and time when measured.
  survey: { name: "survey", effort: "low", cache: true, maxTokens: 16000 },
};

// What one skill used during one analysis.
export type SkillUsage = {
  calls: number;
  ms: number; // wall time of its calls, added up
  input: number; // input tokens billed at the full price
  output: number; // output tokens, thinking included
  cacheRead: number; // input tokens served from the cache
  cacheWrite: number; // input tokens written to the cache
};

export const emptyUsage = (): SkillUsage => ({ calls: 0, ms: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });

export function addUsage(into: Partial<Record<SkillName, SkillUsage>>, skill: SkillName, add: Partial<SkillUsage>) {
  const entry = (into[skill] ??= emptyUsage());
  entry.calls += add.calls ?? 0;
  entry.ms += add.ms ?? 0;
  entry.input += add.input ?? 0;
  entry.output += add.output ?? 0;
  entry.cacheRead += add.cacheRead ?? 0;
  entry.cacheWrite += add.cacheWrite ?? 0;
}

// US dollars per million tokens for the model the site uses (claude-opus-5-5, list price
// on the Claude API, December 2026). Cache reads are 0.05x and 5-minute writes 1.25x input.
export const PRICE = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 } as const;

export function dollars(usage: Partial<Record<SkillName, SkillUsage>>) {
  let total = 0;
  for (const u of Object.values(usage)) {
    if (!u) continue;
    total += (u.input * PRICE.input + u.output * PRICE.output + u.cacheRead * PRICE.cacheRead + u.cacheWrite * PRICE.cacheWrite) / 1e6;
  }
  return total;
}
