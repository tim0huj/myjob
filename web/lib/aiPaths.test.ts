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
