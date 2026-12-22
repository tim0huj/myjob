// Korean names for occupations, occupation groups and skills, read on the server only.
// Hand-written names win: lib/koOccupations.ts (the titles people search for most) and
// i18n/ko/groups.json (the ISCO-08 groups). i18n/ko/occupations.json and skills.json (id -> name) are
// filled by scripts/translate-ko.ts (workflow task translate-ko); names missing there stay English.
// Components never import this file: the server puts a `ko` field next to each English name.
import type { Report, Share } from "@/app/report";
import groups from "@/i18n/ko/groups.json";
import occupations from "@/i18n/ko/occupations.json";
import skills from "@/i18n/ko/skills.json";
import type { Insights } from "./insightsStore";
import { koName } from "./koOccupations";

// occupations.json: id -> [Korean name, English name as translated]; the English name lets search show both.
const OCCUPATION_PAIRS = occupations as unknown as Record<string, [string, string]>;
const OCCUPATIONS: Record<string, string> = Object.fromEntries(Object.entries(OCCUPATION_PAIRS).map(([id, [ko]]) => [id, ko]));
const ENGLISH: Record<string, string> = Object.fromEntries(Object.entries(OCCUPATION_PAIRS).map(([id, [, en]]) => [id, en]));
// groups.json: id -> [Korean name, English name]; reports that lack the ISCO code carry the English group name.
const GROUP_PAIRS = groups as unknown as Record<string, [string, string]>;
const GROUPS: Record<string, string> = Object.fromEntries(Object.entries(GROUP_PAIRS).map(([id, [ko]]) => [id, ko]));
const GROUP_BY_ENGLISH = new Map(Object.values(GROUP_PAIRS).map(([ko, en]) => [en.toLowerCase(), ko]));
const SKILLS = skills as Record<string, string>;

export const koOccupation = (id: string): string | undefined => koName(id) ?? GROUPS[id] ?? OCCUPATIONS[id];
export const koSkill = (id: string): string | undefined => SKILLS[id];
// The ISCO-08 sub-major group of a code ("2411" -> 경영·사무 전문가).
export const koGroup = (isco?: string, english?: string): string | undefined =>
  (isco && isco.length >= 2 ? GROUPS[`isco_${isco.slice(0, 2)}`] : undefined) ?? (english ? GROUP_BY_ENGLISH.get(english.toLowerCase()) : undefined);

// Adds `ko` to every named occupation and skill of a report. The English names stay as they are,
// so a report stored or shared with these fields still reads the same in English.
export function withKo<R extends Report>(report: R): R {
  const occ = <S extends Pick<Share, "id" | "isco" | "group">>(item: S) => {
    const ko = koOccupation(item.id);
    const group = koGroup(item.isco, item.group);
    return { ...item, ...(ko ? { ko } : {}), ...(group ? { group_ko: group } : {}) };
  };
  const skill = <S extends { id: string }>(item: S) => {
    const ko = koSkill(item.id);
    return ko ? { ...item, ko } : item;
  };
  return {
    ...report,
    occupations: report.occupations.map(occ),
    ...(report.minor_occupations ? { minor_occupations: report.minor_occupations.map(occ) } : {}),
    skills: report.skills.map(skill),
    ...(report.skill_profile ? { skill_profile: report.skill_profile.map(skill) } : {}),
    ...(report.contribution
      ? { contribution: { ...report.contribution, occupations: report.contribution.occupations.map((item) => ({ ...item, ...(koOccupation(item.id) ? { ko: koOccupation(item.id) } : {}) })) } }
      : {}),
  };
}

// How much of a list has a Korean name, for the build check and the method note.
export const koCounts = () => ({ occupations: Object.keys(OCCUPATIONS).length, skills: Object.keys(SKILLS).length });

type Named = { id: string; name: string; ko?: string };
const occKo = <T extends Named>(item: T): T => (koOccupation(item.id) ? { ...item, ko: koOccupation(item.id) } : item);
const skillKo = <T extends Named>(item: T): T => (koSkill(item.id) ? { ...item, ko: koSkill(item.id) } : item);

// The same for job fit, skill growth and the AI career paths (lib/insightsStore.ts).
export function insightsKo<I extends Insights>(insights: I): I {
  const target = insights.target;
  return {
    ...insights,
    own: insights.own.map(occKo),
    others: insights.others.map(occKo),
    target: target ? { ...occKo(target), have: target.have.map(skillKo), raise: target.raise.map(skillKo), learn: target.learn.map(skillKo) } : null,
    ai: insights.ai ? { ...insights.ai, paths: insights.ai.paths.map((path) => ({ ...occKo(path), learn: path.learn.map(skillKo) })) } : null,
  };
}

// Occupations whose Korean name holds the typed words (from the translated list); exact names first.
export function searchKo(query: string, limit = 12): { id: string; name: string; ko: string }[] {
  const q = query.toLowerCase().replace(/\s+/g, "");
  if (q.length < 2 || !/[가-힣]/.test(q)) return [];
  const found: { id: string; ko: string; score: number }[] = [];
  for (const [id, ko] of Object.entries(OCCUPATIONS)) {
    const name = ko.replace(/\s+/g, "");
    if (name === q) found.push({ id, ko, score: 0 });
    else if (name.includes(q)) found.push({ id, ko, score: 1 + name.length - q.length });
  }
  return found
    .sort((a, b) => a.score - b.score || a.ko.localeCompare(b.ko, "ko"))
    .slice(0, limit)
    .map(({ id, ko }) => ({ id, name: ENGLISH[id] ?? ko, ko }));
}
