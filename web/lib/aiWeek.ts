// "My week with AI": a working week divided by what AI is likely to do with each part
// of it (docs/analysis-method.md, "My week with AI"). Plain arithmetic on the report;
// nothing is sent to a model.
//
// The week is split between the person's skills by their share of the evidence in the
// documents, each skill is read with skillAiKind (lib/aiImpact.ts), and each kind hands
// a fixed part of its hours to AI. Part of the freed time goes to the work that stays
// with people, part to new work that AI brings: setting tasks for it and checking its output.
import { skillAiKind, SKILL_AI_KINDS, type SkillAiKind } from "./aiImpact";

export const AI_WEEK_VERSION = "2026-12-24.1";

export const WEEK_HOURS = 40;
// Working weeks in a year, for the yearly figure.
export const WORK_WEEKS = 46;
// The part of a kind's hours AI is assumed to take on.
export const AI_TAKES: Record<SkillAiKind, number> = { ai: 0.7, with: 0.25, people: 0, hands: 0 };
// Of the freed hours, this part goes back into the work that stays with people; the
// rest becomes new work with AI (directing it and checking what it produces).
export const BACK_TO_PEOPLE = 0.5;
// At most this many skills are listed one by one; the rest is "other work".
export const MAX_TASKS = 8;

export type WeekTask = {
  id: string;
  name: string;
  ko?: string;
  kind: SkillAiKind;
  now: number; // hours a week today
  after: number; // hours a week once AI takes its part (and freed time comes back)
};

export type AiWeek = {
  tasks: WeekTask[];
  // Hours a week per kind, today and after; `after` also has the new work with AI.
  now: Record<SkillAiKind, number>;
  after: Record<SkillAiKind, number> & { new: number };
  freed: number; // hours a week AI takes on
  yearly: number; // freed hours over a working year
  back: number; // of the freed hours, how many go back into the work that stays with the person
  added: number; // of the freed hours, how many become new work with AI
  // True when the skills were weighed equally (an occupation page has no documents to
  // weigh them by), so the hours per skill are an even split, not a measurement.
  even: boolean;
};

type SkillLike = { id: string; name?: string; ko?: string; share: number };

const round1 = (value: number) => Math.round(value * 10) / 10;

const zero = (): Record<SkillAiKind, number> => ({ ai: 0, with: 0, people: 0, hands: 0 });

// Rounds to half hours and makes the parts add up to `total` (largest remainder).
function halves(values: number[], total: number): number[] {
  const units = Math.round(total * 2);
  const sum = values.reduce((a, b) => a + b, 0);
  if (sum <= 0) return values.map(() => 0);
  const raw = values.map((value) => (value / sum) * units);
  const floors = raw.map(Math.floor);
  let rest = units - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((value, index) => ({ index, left: value - Math.floor(value) })).sort((a, b) => b.left - a.left || a.index - b.index);
  for (const { index } of order) {
    if (rest <= 0) break;
    floors[index] += 1;
    rest -= 1;
  }
  return floors.map((value) => value / 2);
}

// The week of a report. Uses every skill the documents showed when the report has them
// (skill_profile), else the top skills. Null without any skill.
export function aiWeek(report: { skills: SkillLike[]; skill_profile?: SkillLike[] }, other = "Other work"): AiWeek | null {
  const names = new Map(report.skills.map((skill) => [skill.id, skill.name]));
  const kos = new Map(report.skills.map((skill) => [skill.id, skill.ko]));
  const source = (report.skill_profile?.length ? report.skill_profile : report.skills)
    .map((skill) => {
      const ko = skill.ko ?? kos.get(skill.id);
      return { id: skill.id, name: skill.name ?? names.get(skill.id) ?? "", ...(ko ? { ko } : {}), share: skill.share };
    })
    .filter((skill) => skill.share > 0 && skill.name);
  if (source.length === 0) return null;
  source.sort((a, b) => b.share - a.share || a.name.localeCompare(b.name));

  // The largest skills one by one, the rest together (read as "stronger with AI").
  const listed = source.slice(0, MAX_TASKS);
  const rest = source.slice(MAX_TASKS).reduce((sum, skill) => sum + skill.share, 0);
  const parts: { id: string; name: string; ko?: string; share: number; kind: SkillAiKind }[] = [
    ...listed.map((skill) => ({ ...skill, kind: skillAiKind(skill.name) })),
    ...(rest > 0 ? [{ id: "other", name: other, share: rest, kind: "with" as SkillAiKind }] : []),
  ];
  const hours = halves(
    parts.map((part) => part.share),
    WEEK_HOURS,
  );

  const now = zero();
  const tasks: WeekTask[] = parts.map((part, index) => {
    now[part.kind] += hours[index];
    return { id: part.id, name: part.name, ...(part.ko ? { ko: part.ko } : {}), kind: part.kind, now: hours[index], after: hours[index] * (1 - AI_TAKES[part.kind]) };
  });
  const freed = tasks.reduce((sum, task) => sum + (task.now - task.after), 0);

  // Freed time goes back into the work that stays with the person (people work and work
  // done together with AI), in proportion to the hours each keeps, so no single skill swells.
  const receiving = tasks.filter((task) => task.kind === "people" || task.kind === "with");
  const base = receiving.reduce((sum, task) => sum + task.after, 0);
  const back = base > 0 ? freed * BACK_TO_PEOPLE : 0;
  const kept = receiving.map((task) => task.after);
  receiving.forEach((task, index) => (task.after += base > 0 ? back * (kept[index] / base) : 0));

  // Rounded so that the two parts add up to the shown total.
  const after = { ...zero(), new: round1(round1(freed) - round1(back)) };
  for (const task of tasks) {
    task.now = round1(task.now);
    task.after = round1(task.after);
    after[task.kind] += task.after;
  }
  for (const kind of SKILL_AI_KINDS) {
    after[kind] = round1(after[kind]);
    now[kind] = round1(now[kind]);
  }
  return {
    tasks,
    now,
    after,
    freed: round1(freed),
    yearly: Math.round(freed * WORK_WEEKS),
    back: round1(back),
    added: after.new,
    even: listed.length > 1 && listed[0].share - listed[listed.length - 1].share < 1e-6,
  };
}
