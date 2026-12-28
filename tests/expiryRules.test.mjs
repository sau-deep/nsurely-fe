// SCRUM-83: how expiries and reinstatements read, and what a request needs before it is sent.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  appointmentStatus,
  blankReinstatement,
  expiryState,
  reinstatementBody,
  reinstatementProblem,
  reminderDays,
  usableEvidence,
  waitingNote,
} from "../src/distribution/expiryRules.js";

const TODAY = "2026-12-28";

test("an item is valid through its expiry date", () => {
  assert.equal(expiryState({ state: "DUE_SOON", daysLeft: 1 }).label, "1 day left");
  assert.equal(expiryState({ state: "DUE_SOON", daysLeft: 0 }).label, "Last day");
  assert.equal(expiryState({ state: "EXPIRED", daysLeft: -1 }).tone, "red");
  assert.equal(expiryState({ state: "NOT_RECORDED", daysLeft: null }).label, "Date not recorded");
});

test("an expired appointment reads as expired before it is suspended", () => {
  assert.equal(appointmentStatus({ status: "ACTIVE", canTakeBusiness: false }), "EXPIRED");
  assert.equal(appointmentStatus({ status: "ACTIVE", canTakeBusiness: true }), "ACTIVE");
  assert.equal(appointmentStatus({ status: "SUSPENDED", canTakeBusiness: false }), "SUSPENDED");
});

test("reminder intervals are whole days, longest first, without repeats", () => {
  assert.deepEqual(reminderDays("7, 60 30,7"), [60, 30, 7]);
  for (const bad of ["", "abc", "0", "366", "1.5", "1,2,3,4,5,6,7,8,9,10,11"]) assert.equal(reminderDays(bad), null, bad);
});

test("only a usable version counts as evidence", () => {
  const documents = { documents: [{ documentType: "Licence", versions: [{ id: 2, usableForApproval: true }, { id: 1, usableForApproval: false }] }] };
  assert.deepEqual(usableEvidence(documents).map((d) => [d.id, d.documentType]), [[2, "Licence"]]);
  assert.deepEqual(usableEvidence(null), []);
});

test("a request asks only for the dates that have passed", () => {
  const row = { licenceExpiry: "2026-12-27", appointmentExpiry: TODAY };
  const form = { ...blankReinstatement(row, TODAY), documentIds: [2], reason: "Licence renewed" };
  assert.equal(form.renewLicence, true);
  assert.equal(form.renewAppointment, false, "the expiry date itself is still valid");
  assert.match(reinstatementProblem(form, TODAY), /licence expiry/);
  const ready = { ...form, licenceExpiry: "2027-12-27" };
  assert.equal(reinstatementProblem(ready, TODAY), null);
  assert.match(reinstatementProblem({ ...ready, documentIds: [] }, TODAY), /evidence/);
  assert.match(reinstatementProblem({ ...ready, reason: " no " }, TODAY), /why/);
  assert.deepEqual(reinstatementBody(ready), {
    reason: "Licence renewed", documentIds: [2], licenceExpiry: "2027-12-27", appointmentExpiry: null,
  });
  assert.equal(blankReinstatement({ licenceExpiry: null, appointmentExpiry: TODAY }, TODAY).renewLicence, false);
});

test("a person with no step to take is told who has it", () => {
  assert.match(waitingNote({ status: "REQUESTED" }), /verifies/);
  assert.match(waitingNote({ status: "VERIFIED" }), /approves/);
  assert.equal(waitingNote({ status: "VERIFIED", canApprove: true }), null);
  assert.equal(waitingNote({ status: "APPROVED" }), null);
});
