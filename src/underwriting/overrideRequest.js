// The "Ask for an override" form (NS-IL02-004), checked before anything is sent. The case is part of the request's
// address, so a blank one used to ask for /underwriting/cases/undefined/overrides (SCRUM-68).

const REASON_MIN = 15; // the API refuses a shorter reason

const text = (v) => String(v ?? "").trim();

/** What stops the request being sent, by field name; empty when it is ready. */
export function overrideProblems(values) {
  const problems = {};
  if (!text(values.caseRef)) problems.caseRef = "Enter the underwriting case, for example UW-000012.";
  if (!text(values.decision)) problems.decision = "Choose the decision you want to record.";
  if (!text(values.breach)) problems.breach = "Say which authority limit the decision exceeds.";
  const reason = text(values.reason);
  if (!reason) problems.reason = "Give the reason for the override.";
  else if (reason.length < REASON_MIN) problems.reason = `Give the reason in at least ${REASON_MIN} characters.`;
  return problems;
}

export const overridePath = (values) => `/underwriting/cases/${encodeURIComponent(text(values.caseRef))}/overrides`;

export const overrideBody = (values) => ({
  decision: text(values.decision),
  breach: text(values.breach),
  reason: text(values.reason),
});
