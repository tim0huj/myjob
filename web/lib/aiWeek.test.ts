import assert from "node:assert/strict";
import { test } from "node:test";
import { AI_TAKES, aiWeek, BACK_TO_PEOPLE, MAX_TASKS, WEEK_HOURS } from "./aiWeek";

const skill = (id: string, name: string, share: number) => ({ id, name, share });

test("the week is split by share, and AI takes its part of each kind", () => {
  const week = aiWeek({
    skills: [skill("a", "write reports", 0.4), skill("b", "negotiate contracts", 0.3), skill("c", "Chinese", 0.2), skill("d", "operate forklift", 0.1)],
  })!;
  assert.deepEqual(
    week.tasks.map((task) => [task.id, task.kind, task.now]),
    [
      ["a", "ai", 16],
      ["b", "people", 12],
      ["c", "with", 8],
      ["d", "hands", 4],
    ],
  );
  const freed = 16 * AI_TAKES.ai + 8 * AI_TAKES.with;
  assert.equal(week.freed, Math.round(freed * 10) / 10);
  // Half of it comes back into the work that stays (people 12h and "with" 6h kept), the rest is new work with AI.
  assert.equal(week.back, Math.round(freed * BACK_TO_PEOPLE * 10) / 10);
  assert.equal(week.tasks[1].after, Math.round((12 + freed * BACK_TO_PEOPLE * (12 / 18)) * 10) / 10);
  assert.equal(week.tasks[3].after, 4);
  const after = week.after.ai + week.after.with + week.after.people + week.after.hands + week.after.new;
  assert.ok(Math.abs(after - WEEK_HOURS) < 0.3, String(after));
});

test("hours are half hours that add up to the week", () => {
  const week = aiWeek({ skills: [skill("a", "x", 1), skill("b", "y", 1), skill("c", "z", 1)] })!;
  assert.equal(week.tasks.reduce((sum, task) => sum + task.now, 0), WEEK_HOURS);
  for (const task of week.tasks) assert.equal(task.now * 2, Math.round(task.now * 2));
});

test("the full skill profile is used, small skills become other work, and nothing gives null", () => {
  const profile = Array.from({ length: MAX_TASKS + 3 }, (_, index) => ({ id: `s${index}`, name: `skill ${index}`, share: 1 / (index + 1) }));
  const week = aiWeek({ skills: [], skill_profile: profile }, "Other")!;
  assert.equal(week.tasks.length, MAX_TASKS + 1);
  assert.equal(week.tasks.at(-1)!.name, "Other");
  assert.equal(aiWeek({ skills: [] }), null);
});

test("without people work the freed time goes back into work done with AI", () => {
  const week = aiWeek({ skills: [skill("a", "data entry", 0.5), skill("b", "Chinese", 0.5)] })!;
  assert.ok(week.tasks.find((task) => task.id === "b")!.after > 20 * (1 - AI_TAKES.with));
});

test("a single people skill does not swell, and an even split is flagged", () => {
  const names = ["accounting entries", "bookkeep ledgers", "calculate tax", "financial statements", "follow an ethical code of conduct", "fraud detection", "prepare tax returns forms", "write reports"];
  const week = aiWeek({ skills: names.map((name, index) => skill(`s${index}`, name, 1)) })!;
  const ethics = week.tasks.find((task) => task.name.startsWith("follow"))!;
  assert.equal(ethics.kind, "people");
  assert.ok(ethics.after - ethics.now < 2, `${ethics.now} -> ${ethics.after}`);
  assert.equal(week.even, true);
  assert.equal(aiWeek({ skills: [skill("a", "x", 0.7), skill("b", "y", 0.3)] })!.even, false);
});
