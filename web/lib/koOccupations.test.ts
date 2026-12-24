import assert from "node:assert/strict";
import { test } from "node:test";
import { findKo, KO_OCCUPATIONS, koName, POPULAR } from "./koOccupations";

test("every Korean entry points to its own occupation", () => {
  assert.equal(new Set(KO_OCCUPATIONS.map((entry) => entry.id)).size, KO_OCCUPATIONS.length);
  for (const entry of KO_OCCUPATIONS) assert.match(entry.id, /^occ_\d{6}$/);
  assert.equal(POPULAR.length, 12);
  assert.ok(POPULAR.every(Boolean));
});

test("Korean titles find their occupation, exact names first", () => {
  assert.equal(findKo("회계사")[0].en, "accountant");
  assert.equal(findKo("마케터")[0].en, "marketing manager");
  assert.equal(findKo("개발자")[0].en, "software developer");
  assert.equal(findKo(" 간호사 ")[0].en, "nurse responsible for general care");
  assert.equal(findKo("nurse")[0].en, "nurse responsible for general care");
  assert.deepEqual(findKo(""), []);
  assert.equal(koName("occ_000327"), "번역가");
});

test("common Korean titles from the site review find the right occupation first", () => {
  assert.equal(findKo("마케터")[0].en, "marketing manager");
  assert.notEqual(findKo("마케터")[1]?.en, "call centre agent");
  assert.equal(findKo("MD")[0].en, "merchandiser");
  assert.equal(findKo("물류 관리자")[0].en, "logistics and distribution manager");
  assert.equal(findKo("컨설턴트")[0].en, "business consultant");
});
