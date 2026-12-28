// SCRUM-83: how expiries and reinstatements of agents and brokers read, and what a request needs before it is sent.
// The server decides everything here again; these only show and offer what it allows.

/** How a row of the expiry queue reads. An item is valid through its expiry date. */
export function expiryState(row) {
  if (row.state === "NOT_RECORDED") return { label: "Date not recorded", tone: "amber" };
  if (row.state === "EXPIRED") return { label: "Expired", tone: "red" };
  if (row.daysLeft === 0) return { label: "Last day", tone: "amber" };
  return { label: row.daysLeft + (row.daysLeft === 1 ? " day left" : " days left"), tone: row.daysLeft <= 14 ? "amber" : "blue" };
}

/** The status of an appointment; one that has expired but is not suspended yet reads as expired. */
export const appointmentStatus = (row) => (row.status === "ACTIVE" && !row.canTakeBusiness ? "EXPIRED" : row.status);

/** "60, 30, 7" as whole days, longest first and without repeats; null when the text is not a list of 1 to 365. */
export function reminderDays(text) {
  const parts = String(text ?? "").split(/[\s,;]+/).filter(Boolean);
  const days = [...new Set(parts.map(Number))].sort((a, b) => b - a);
  const valid = days.length > 0 && days.length <= 10 && days.every((d) => Number.isInteger(d) && d >= 1 && d <= 365);
  return valid ? days : null;
}

/** The current versions a reinstatement may rest on. */
export function usableEvidence(documents) {
  return (documents?.documents || []).flatMap((d) =>
    d.versions.filter((v) => v.usableForApproval).map((v) => ({ ...v, documentType: d.documentType })),
  );
}

export function blankReinstatement(row, today) {
  return {
    reason: "",
    documentIds: [],
    renewLicence: Boolean(row.licenceExpiry && row.licenceExpiry < today),
    renewAppointment: row.appointmentExpiry < today,
    licenceExpiry: "",
    appointmentExpiry: "",
  };
}

/** Why the request cannot be sent yet, or null. */
export function reinstatementProblem(form, today) {
  if (!form.documentIds.length) return "Choose the renewed evidence.";
  if (form.renewLicence && !(form.licenceExpiry >= today)) return "Enter the renewed licence expiry date.";
  if (form.renewAppointment && !(form.appointmentExpiry >= today)) return "Enter the renewed appointment expiry date.";
  if (form.reason.trim().length < 5) return "Say why the appointment can be reinstated.";
  return null;
}

export const reinstatementBody = (form) => ({
  reason: form.reason.trim(),
  documentIds: form.documentIds,
  licenceExpiry: form.renewLicence ? form.licenceExpiry : null,
  appointmentExpiry: form.renewAppointment ? form.appointmentExpiry : null,
});

const STEPS = {
  REQUESTED: { label: "Waiting for verification", tone: "amber" },
  VERIFIED: { label: "Waiting for approval", tone: "amber" },
  APPROVED: { label: "Reinstated", tone: "green" },
  REJECTED: { label: "Rejected", tone: "red" },
};
export const reinstatementState = (request) => STEPS[request.status] || { label: request.status, tone: "blue" };

export const isOpen = (request) => request.status === "REQUESTED" || request.status === "VERIFIED";

/** Why the signed-in person has no step to take on an open request, or null. */
export function waitingNote(request) {
  if (!isOpen(request) || request.canVerify || request.canApprove) return null;
  return request.status === "REQUESTED"
    ? "Someone who neither asked for this nor uploaded the evidence verifies it."
    : "Someone who neither asked for this nor verified it approves it.";
}
