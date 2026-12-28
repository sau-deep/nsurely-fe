import test from "node:test";
import assert from "node:assert/strict";
import { comparisons, controlChecks, periodProblem, reconciliationPath, reconciliationState } from "../src/distribution/reconciliation.js";

test("SCRUM-63: a failed request is never shown as an empty period or as figures", () => {
  assert.equal(reconciliationState({ data: null, error: "Server fault", loading: false }), "failed");
  assert.equal(reconciliationState({ data: { empty: true }, error: "Server fault", loading: false }), "failed");
  assert.equal(reconciliationState({ data: { empty: true }, error: "", loading: false }), "empty");
  assert.equal(reconciliationState({ data: { empty: false }, error: "", loading: false }), "figures");
  assert.equal(reconciliationState({ data: null, error: "", loading: true }), "loading");
});

test("SCRUM-63: the period goes to the server; blank dates are left out and a reversed period is refused", () => {
  assert.equal(reconciliationPath({ from: "", to: "" }), "/distribution/reconciliation");
  assert.equal(
    reconciliationPath({ from: "2026-12-01", to: "2026-12-31" }),
    "/distribution/reconciliation?from=2026-12-01&to=2026-12-31",
  );
  assert.ok(periodProblem({ from: "2026-12-31", to: "2026-12-01" }));
  assert.equal(periodProblem({ from: "2026-12-01", to: "" }), null);
});

test("SCRUM-63: each comparison agrees only when its difference is zero", () => {
  const rows = comparisons({ accrualDifference: 0, paymentDifference: "-0.01", bankDifference: 5 });
  assert.deepEqual(rows.map((r) => r.ok), [true, false, false]);
  assert.equal(comparisons({ accrualDifference: 0.004 })[0].ok, false);
});

test("SCRUM-63: control checks name the open records", () => {
  const rows = controlChecks({ paidWithoutReference: [{ statement: "CST-00001" }, { STATEMENT: "CST-00002" }] });
  assert.equal(rows.length, 5);
  const paid = rows.find((r) => r.key === "paidWithoutReference");
  assert.equal(paid.open, 2);
  assert.equal(paid.items, "CST-00001, CST-00002");
  assert.equal(rows[0].open, 0);
  const rules = controlChecks({ ruleExceptions: ["Rule #4 waits for CFG-1"] }).find((r) => r.key === "ruleExceptions");
  assert.equal(rules.items, "Rule #4 waits for CFG-1");
});
