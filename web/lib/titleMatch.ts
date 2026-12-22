// "My title vs my actual work": how much of the career the job titles in the documents
// account for (docs/analysis-method.md, "Title vs actual work"). Titles are matched to the
// report's occupations by their words, by the Korean title list (lib/koOccupations.ts)
// and by ISCO-08 unit group. Nothing is sent to a model.
import type { Report } from "@/app/report";
import { findKo } from "./koOccupations";

export const TITLE_MATCH_VERSION = "2026-12-22.1";
// Share of the career covered by the titles: at least MATCH is "matches", at least
// PARTIAL is "partly matches", below that "differs".
export const MATCH = 0.5;
export const PARTIAL = 0.2;
// Work outside the titles worth pointing out even when the titles match.
export const NOTABLE_OUTSIDE = 0.2;

export type TitleVerdict = "match" | "partial" | "differ";
export type TitleCheck = {
  verdict: TitleVerdict;
  covered: number; // 0..1 of the career that the titles account for
  titles: string[];
  matched: { id: string; name: string; share: number }[];
  outside: { id: string; name: string; ko?: string; share: number } | null; // the largest occupation the titles do not cover
};

// Words that say rank, seniority or team rather than the work.
const NOISE = new Set([
  "senior", "sr", "junior", "jr", "lead", "head", "chief", "principal", "staff", "team", "teams", "of", "and", "the",
  "for", "in", "assistant", "associate", "intern", "trainee", "i", "ii", "iii", "iv", "deputy", "acting", "global",
  "regional", "general", "part", "time", "full", "freelance", "contract", "temporary",
  "사원", "주임", "대리", "과장", "차장", "부장", "팀장", "실장", "본부장", "이사", "상무", "전무", "선임", "책임", "수석",
  "인턴", "팀", "팀원", "담당", "파트", "신입", "경력", "계약직", "정규직",
]);

// The words of a title or an occupation name, without company names and rank words.
export function words(title: string): string[] {
  const cut = title.split(/\s+(?:at|@|-|–|—|\|)\s+|[(（[]/i)[0];
  return cut
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 1 && !NOISE.has(word));
}

// Two words are the same when one is the other or they share a long start (market / marketing).
const same = (a: string, b: string) => {
  if (a === b) return true;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i >= 6 || (i >= 5 && Math.min(a.length, b.length) === i);
};

// Whether a title names an occupation: every title word is in the name, or the two end in
// the same word (analyst, manager, engineer...) and share at least half of the title's words.
export function titleNames(title: string, occupation: string): boolean {
  const t = words(title);
  const o = words(occupation);
  if (!t.length || !o.length) return false;
  const inName = t.filter((word) => o.some((other) => same(word, other))).length / t.length;
  return inName >= 0.99 || (inName >= 0.5 && same(t[t.length - 1], o[o.length - 1]));
}

export function titleCheck(report: Pick<Report, "job_titles" | "occupations" | "minor_occupations">): TitleCheck | null {
  const titles = report.job_titles.map((title) => title.trim()).filter(Boolean);
  const all = [...report.occupations, ...(report.minor_occupations ?? [])].filter((item) => item.share > 0);
  if (!titles.length || !all.length) return null;
  const total = all.reduce((sum, item) => sum + item.share, 0) || 1;
  // Occupations the Korean title list gives for a title, and their ISCO-08 unit groups.
  const listed = titles.flatMap((title) => findKo(words(title).join(" ") || title, 3));
  const listedIds = new Set(listed.map((entry) => entry.id));
  const listedUnits = new Set(listed.map((entry) => entry.isco.slice(0, 4)));
  const named = (item: (typeof all)[number]) =>
    titles.some((title) => titleNames(title, item.name)) ||
    listedIds.has(item.id) ||
    (item.isco !== undefined && item.isco.length >= 4 && listedUnits.has(item.isco.slice(0, 4)));
  const matched = all.filter(named).map(({ id, name, share }) => ({ id, name, share: share / total }));
  const covered = matched.reduce((sum, item) => sum + item.share, 0);
  const rest = all.filter((item) => !matched.some((m) => m.id === item.id)).sort((a, b) => b.share - a.share)[0];
  return {
    verdict: covered >= MATCH ? "match" : covered >= PARTIAL ? "partial" : "differ",
    covered,
    titles,
    matched,
    outside: rest ? { id: rest.id, name: rest.name, ...(rest.ko ? { ko: rest.ko } : {}), share: rest.share / total } : null,
  };
}
