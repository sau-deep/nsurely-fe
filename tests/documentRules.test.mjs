// SCRUM-79: what the onboarding Documents tab offers, checks and sends.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_BYTES,
  addableTypes,
  blankDocument,
  documentFields,
  documentProblem,
  fileProblem,
  replacementForm,
  reviewState,
  uploadResult,
  versionState,
} from "../src/distribution/documentRules.js";

const TODAY = "2026-12-27";
const LICENCE = { type: "Licence", referenceRequired: true, expiryRequired: true, multiple: false };
const DIRECTOR = { type: "Director identity document", referenceRequired: true, expiryRequired: false, multiple: true };
const file = { name: "licence.pdf", size: 2048 };
const filled = (over = {}) => ({
  ...blankDocument("Licence"),
  issuer: "Regulator",
  reference: "LIC-1",
  issueDate: "2026-01-01",
  expiryDate: "2027-01-01",
  file,
  ...over,
});

test("a file is checked for type, content and size before it is sent", () => {
  assert.equal(fileProblem(file), null);
  assert.equal(fileProblem({ name: "SCAN.JPEG", size: 1 }), null);
  assert.match(fileProblem(null), /Choose/);
  assert.match(fileProblem({ name: "run.exe", size: 1 }), /Only PDF/);
  assert.match(fileProblem({ name: "licence.pdf.exe", size: 1 }), /Only PDF/);
  assert.match(fileProblem({ name: "a.pdf", size: 0 }), /empty/);
  assert.equal(fileProblem({ name: "a.pdf", size: MAX_BYTES }), null);
  assert.match(fileProblem({ name: "a.pdf", size: MAX_BYTES + 1 }), /10 MB/);
});

test("the details follow the document type's rules", () => {
  assert.equal(documentProblem(filled(), LICENCE, TODAY, false), null);
  assert.match(documentProblem(filled({ reference: " " }), LICENCE, TODAY, false), /reference/);
  assert.match(documentProblem(filled({ expiryDate: "" }), LICENCE, TODAY, false), /expiry/);
  assert.equal(documentProblem(filled({ expiryDate: "" }), DIRECTOR, TODAY, false), null);
  assert.match(documentProblem(filled({ issueDate: "2026-12-28" }), LICENCE, TODAY, false), /future/);
  assert.match(documentProblem(filled({ expiryDate: "2026-12-26" }), LICENCE, TODAY, false), /expired/);
  assert.equal(documentProblem(filled({ expiryDate: TODAY }), LICENCE, TODAY, false), null);
  assert.match(documentProblem(filled(), LICENCE, TODAY, true), /why/);
});

test("a single-copy type on file is replaced, never added again", () => {
  const data = {
    documentTypes: [LICENCE, DIRECTOR],
    documents: [{ documentType: "Licence" }, { documentType: "Director identity document" }],
  };
  assert.deepEqual(addableTypes(data).map((t) => t.type), ["Director identity document"]);
  const form = replacementForm({ documentType: "Licence", versions: [{ issuer: "Regulator", referenceMasked: "••••2345" }] });
  assert.equal(form.issuer, "Regulator");
  assert.equal(form.reference, ""); // never the masked value
  assert.equal("documentType" in documentFields(form, true), false);
  assert.equal(documentFields(filled(), false).documentType, "Licence");
});

test("a released document that has expired does not read as current", () => {
  assert.equal(versionState({ status: "CURRENT", usableForApproval: true }).label, "Current");
  assert.equal(versionState({ status: "CURRENT", usableForApproval: false }).label, "Expired");
  assert.equal(versionState({ status: "QUARANTINED" }).label, "Being checked");
  assert.equal(versionState({ status: "REJECTED" }).label, "Not accepted");
});

test("only a reviewer who did not upload the file decides on it", () => {
  const held = { status: "QUARANTINED", uploadId: 7, uploadedBy: "admin" };
  const reviewer = (username) => ({ username, permissions: ["RELEASE_DOCUMENT"] });
  assert.equal(reviewState(held, reviewer("secadmin")).decide, true);
  assert.equal(reviewState(held, reviewer("Admin")).decide, false);
  assert.match(reviewState(held, reviewer("admin")).note, /someone else/);
  assert.equal(reviewState(held, { username: "x", permissions: [] }).inspect, false);
  assert.equal(reviewState({ ...held, status: "CURRENT" }, reviewer("secadmin")).inspect, false);
});

test("the message after an upload says what became of the file", () => {
  const data = (...versions) => ({ documents: [{ versions }] });
  const old = { id: 1, status: "CURRENT" };
  const after = (status) => uploadResult(data(old), data({ id: 2, status, decisionNote: "Malware found" }, old));
  assert.match(after("QUARANTINED")[0], /until it has been checked/);
  assert.match(after("CURRENT")[0], /cleared/);
  assert.deepEqual(after("REJECTED"), ["The file was not accepted. Malware found", "error"]);
});
