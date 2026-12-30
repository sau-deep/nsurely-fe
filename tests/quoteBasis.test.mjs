// SCRUM-67: the agent's quote hid why Term Life Silver has no rate version. The basis now shows with the price.
import { test } from "node:test";
import assert from "node:assert/strict";
import { quoteRows } from "../src/newBusiness/quoteBasis.js";

const flat = {
  product: "Term Life",
  tier: "Silver",
  cover: 500000,
  rated: false,
  rateTableVersion: "",
  lives: [],
  premium: 420,
  effectiveDate: "2026-12-30",
  currency: "BWP",
  productVersion: 1,
  ageBasis: "NOT_RATED (flat premium)",
  flatRate: {
    reason: "The Silver plan is not priced from a rate table, so its flat plan premium applies.",
    premiumFrequency: "Monthly",
    planRevision: 1,
    revisionSource: "CATALOGUE_BASELINE",
    configuration: null,
    revisionRecordedOn: "2026-12-10",
    actuarialApprovalRecorded: false,
  },
};
const read = (quote) => Object.fromEntries(quoteRows(quote));

test("a flat quote shows its reason, plan revision and missing approval", () => {
  const rows = read(flat);
  assert.match(rows["Monthly premium"], /420\.00/);
  assert.equal(rows["Pricing basis"], "Flat plan premium");
  assert.equal(rows["Rate version"], "None: flat premium");
  assert.equal(rows.Reason, flat.flatRate.reason);
  assert.match(rows["Plan revision"], /^Revision 1 · original catalogue terms · /);
  assert.equal(rows["Actuarial approval"], "Not recorded");
});

test("a released plan names its configuration, and an unmatched premium names no revision", () => {
  const released = { ...flat.flatRate, planRevision: 3, revisionSource: "RELEASE", configuration: "CFG-007 v2" };
  assert.match(read({ ...flat, flatRate: released })["Plan revision"], /^Revision 3 · product release CFG-007 v2 · /);
  const unmatched = { ...flat.flatRate, planRevision: null, revisionSource: null, revisionRecordedOn: null };
  assert.equal(read({ ...flat, flatRate: unmatched })["Plan revision"], "No recorded revision matches this premium");
});

test("a rated quote shows its rate version and no flat-rate rows", () => {
  const rows = read({ ...flat, rated: true, rateTableVersion: "RT-00001-v1", ageBasis: "AGE_LAST_BIRTHDAY", flatRate: null });
  assert.equal(rows["Pricing basis"], "Rated by age last birthday");
  assert.equal(rows["Rate version"], "RT-00001-v1");
  assert.equal("Reason" in rows, false);
  assert.equal("Actuarial approval" in rows, false);
});

test("an older server without the basis still reads as a flat premium, claiming nothing about approval", () => {
  const rows = read({ ...flat, flatRate: undefined });
  assert.equal(rows["Pricing basis"], "Flat plan premium");
  assert.equal("Actuarial approval" in rows, false);
});
