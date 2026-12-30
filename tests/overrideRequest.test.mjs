// SCRUM-68: a blank override request was sent to /underwriting/cases/undefined/overrides and came back 404.
import { test } from "node:test";
import assert from "node:assert/strict";
import { overrideBody, overridePath, overrideProblems } from "../src/underwriting/overrideRequest.js";

const valid = {
  caseRef: "UW-000012",
  decision: "ACCEPT_WITH_TERMS",
  breach: "Sum assured above my limit",
  reason: "Specialist report supports these terms",
};

test("a blank form names every missing field", () => {
  assert.deepEqual(Object.keys(overrideProblems({})), ["caseRef", "decision", "breach", "reason"]);
});

test("each mandatory field is required on its own, and spaces do not count", () => {
  for (const field of Object.keys(valid)) {
    for (const blank of [undefined, "", "   "]) {
      assert.deepEqual(Object.keys(overrideProblems({ ...valid, [field]: blank })), [field]);
    }
  }
});

test("a reason the API would refuse as too short is caught first", () => {
  assert.match(overrideProblems({ ...valid, reason: "  fourteen chars " }).reason, /at least 15 characters/);
  assert.deepEqual(overrideProblems({ ...valid, reason: "fifteen charact" }), {});
});

test("a complete form sends the case's own reference and the API's fields", () => {
  assert.deepEqual(overrideProblems(valid), {});
  assert.equal(overridePath({ ...valid, caseRef: " UW-000012 " }), "/underwriting/cases/UW-000012/overrides");
  assert.deepEqual(overrideBody({ ...valid, breach: " Sum assured above my limit " }), {
    decision: valid.decision,
    breach: valid.breach,
    reason: valid.reason,
  });
});

test("a case reference cannot change the address it is sent to", () => {
  assert.equal(overridePath({ caseRef: "UW-1/evidence?x" }), "/underwriting/cases/UW-1%2Fevidence%3Fx/overrides");
});
