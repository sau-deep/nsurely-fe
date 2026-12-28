// SCRUM-79: what the onboarding Documents tab shows, checks and sends for an agent or broker. The server enforces
// every rule here (file type, content and size, quarantine, who may open or release); the screen only says it sooner.

const has = (profile, code) => Boolean(profile?.permissions?.includes(code));
const same = (a, b) => Boolean(a && b && String(a).toLowerCase() === String(b).toLowerCase());

export const MAX_BYTES = 10 * 1024 * 1024;
export const ACCEPT = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";

export const blankDocument = (documentType = "") => ({
  documentType,
  issuer: "",
  reference: "",
  issueDate: "",
  expiryDate: "",
  reason: "",
  file: null,
});

/** The form for a new version: the type and issuer carry over, everything that changes is entered again. */
export function replacementForm(document) {
  return { ...blankDocument(document.documentType), issuer: document.versions[0]?.issuer || "" };
}

/** Types that can be added now. A single-copy type already on file is replaced from its own row instead. */
export function addableTypes(data) {
  const onFile = new Set((data?.documents || []).map((d) => d.documentType));
  return (data?.documentTypes || []).filter((t) => t.multiple || !onFile.has(t.type));
}

export const typeRules = (data, type) => (data?.documentTypes || []).find((t) => t.type === type) || null;

export function fileProblem(file) {
  if (!file) return "Choose a file.";
  if (!/\.(pdf|jpe?g|png)$/i.test(file.name || "")) return "Only PDF, JPG and PNG files can be uploaded.";
  if (!file.size) return "The file is empty.";
  if (file.size > MAX_BYTES) return "Files can be at most 10 MB.";
  return null;
}

/** The first thing to correct before sending, or null. Dates are ISO strings, so they compare as text. */
export function documentProblem(form, rules, today, replacing) {
  if (!form.documentType) return "Choose a document type.";
  if (!form.issuer.trim()) return "Enter who issued the document.";
  if (rules?.referenceRequired && !form.reference.trim()) return "Enter the reference number.";
  if (!form.issueDate) return "Enter the issue date.";
  if (form.issueDate > today) return "The issue date is in the future.";
  if (rules?.expiryRequired && !form.expiryDate) return "Enter the expiry date.";
  if (form.expiryDate && form.expiryDate <= form.issueDate) return "The expiry date must be after the issue date.";
  if (form.expiryDate && form.expiryDate < today) return "The document has already expired.";
  if (replacing && form.reason.trim().length < 5) return "Say why the document is replaced.";
  return fileProblem(form.file);
}

/** The form fields sent beside the file. */
export function documentFields(form, replacing) {
  const fields = {
    issuer: form.issuer.trim(),
    reference: form.reference.trim(),
    issueDate: form.issueDate,
    expiryDate: form.expiryDate,
  };
  return replacing ? { ...fields, reason: form.reason.trim() } : { ...fields, documentType: form.documentType };
}

/** How a version reads: a released one that has expired is not shown as in order. */
export function versionState(version) {
  switch (version.status) {
    case "QUARANTINED":
      return { label: "Being checked", tone: "amber" };
    case "REJECTED":
      return { label: "Not accepted", tone: "red" };
    case "SUPERSEDED":
      return { label: "Superseded", tone: "blue" };
    default:
      return version.usableForApproval ? { label: "Current", tone: "green" } : { label: "Expired", tone: "red" };
  }
}

/** What a reviewer may do with a waiting upload, and why not when it is their own. */
export function reviewState(version, profile) {
  if (version.status !== "QUARANTINED" || !version.uploadId || !has(profile, "RELEASE_DOCUMENT")) {
    return { inspect: false, decide: false, note: null };
  }
  return same(version.uploadedBy, profile?.username)
    ? { inspect: true, decide: false, note: "You uploaded this, so someone else decides." }
    : { inspect: true, decide: true, note: null };
}

export const fileSize = (bytes) =>
  bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(1) + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB";

/** What happened to the version just sent: a scanner may have cleared or refused it at once. [message, tone] */
export function uploadResult(before, after) {
  const versions = (data) => (data?.documents || []).flatMap((d) => d.versions);
  const known = new Set(versions(before).map((v) => v.id));
  const added = versions(after).find((v) => !known.has(v.id));
  if (added?.status === "REJECTED") return ["The file was not accepted. " + (added.decisionNote || ""), "error"];
  if (added?.status === "CURRENT") return ["Document received and cleared.", "success"];
  return ["Received. It cannot be used until it has been checked.", "success"];
}
