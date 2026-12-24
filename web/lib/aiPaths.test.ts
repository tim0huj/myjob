import assert from "node:assert/strict";
import { test } from "node:test";
import { impactOfIsco } from "./aiImpact";
import { choosePaths, MIN_GAIN, outlook } from "./aiPaths";

const candidate = (id: string, code: string, fit: number) => ({ id, name: id, fit, skills: fit, impact: impactOfIsco(code)! });

test("the outlook prefers growing demand, a central person and low exposure", () => {
  const tutor = outlook(impactOfIsco("2359")!);
  const clerk = outlook(impactOfIsco("4132")!);
  assert.ok(tutor > clerk);
  assert.equal(outlook({ exposure: 0, human: 1, demand: 1 }), 1);
});

test("paths are better placed, fit well enough, and one per unit group", () => {
  const from = impactOfIsco("4132")!; // data entry clerk
  const isco = new Map([
    ["tutor", "2359"],
    ["tutor2", "2359"],
    ["clerk2", "4132"],
    ["adviser", "2412"],
    ["counsellor", "2635"],
    ["weak", "2634"],
  ]);
  const paths = choosePaths(
    from,
    [
      candidate("tutor", "2359", 0.6),
      candidate("tutor2", "2359", 0.7),
      candidate("clerk2", "4132", 0.95), // no better placed than where the person is
      candidate("adviser", "2412", 0.5),
      candidate("counsellor", "2635", 0.4),
      candidate("weak", "2634", 0.2), // fits too little
    ],
    isco,
  );
  assert.deepEqual(
    paths.map((item) => item.id),
    ["tutor2", "adviser", "counsellor"],
  );
  for (const item of paths) assert.ok(item.gain >= MIN_GAIN);
});

test("a person already well placed gets no path that is worse", () => {
  const from = { exposure: 0, human: 1, demand: 1 };
  assert.deepEqual(choosePaths(from, [candidate("tutor", "2359", 0.9)], new Map()), []);
});

test("no step two skill levels down, no top executive for non-managers, no higher exposure", () => {
  const nurse = { exposure: 0.9, human: 0.5, demand: 0.2 };
  const isco = new Map([
    ["nurse assistant", "5321"],
    ["chief marketing officer", "1221"],
    ["midwife", "2222"],
  ]);
  const better = { exposure: 0.3, human: 0.9, demand: 0.8, type: "grow" as const };
  const make = (id: string) => ({ id, name: id, fit: 0.8, skills: 0.8, impact: better });
  const paths = choosePaths(nurse, [make("nurse assistant"), make("chief marketing officer"), make("midwife")], isco, 3, "2221");
  assert.deepEqual(paths.map((item) => item.id), ["midwife"]);
  // A manager may be pointed to an executive role.
  const manager = choosePaths(nurse, [make("chief marketing officer")], isco, 3, "1221");
  assert.deepEqual(manager.map((item) => item.id), ["chief marketing officer"]);
  // More exposure than today is never a path, whatever else improves.
  const worse = { ...better, exposure: 0.95 };
  assert.deepEqual(choosePaths(nurse, [{ ...make("midwife"), impact: worse }], isco, 3, "2221"), []);
});
