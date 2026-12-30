import { formatDay, formatMoney } from "../data.js";

// SCRUM-67: what the agent's quote shows: the price, and what it rests on. The server prices and names the basis; a
// price with no rate version says so and why, and an approval is shown only when the server says one is recorded.

const SOURCES = {
  CATALOGUE_BASELINE: "original catalogue terms",
  PLAN_EDIT: "plan edit",
  RELEASE: "product release",
  SCHEDULED_RELEASE: "scheduled product release",
};

const AGE_WORDS = {
  AGE_LAST_BIRTHDAY: "age last birthday",
  AGE_NEAREST_BIRTHDAY: "age nearest birthday",
  AGE_NEXT_BIRTHDAY: "age next birthday",
};
export const ageWords = (basis) => AGE_WORDS[basis] || "age";

const premiumLabel = (frequency) => (frequency ? frequency + " premium" : "Premium");

function revisionText(flat) {
  if (flat.planRevision == null) return "No recorded revision matches this premium";
  const from = [SOURCES[flat.revisionSource] || "recorded terms", flat.configuration].filter(Boolean).join(" ");
  return "Revision " + flat.planRevision + " · " + from + (flat.revisionRecordedOn ? " · " + formatDay(flat.revisionRecordedOn) : "");
}

/** The rows of a priced quote, as [label, text]. */
export function quoteRows(quote) {
  const flat = quote.flatRate;
  const rows = [
    ["Plan", quote.product + " · " + quote.tier],
    ["Cover", formatMoney(quote.cover, { cents: "always" })],
    [quote.rated ? "Monthly premium" : premiumLabel(flat?.premiumFrequency), formatMoney(quote.premium, { cents: "always" })],
    ["Priced for", formatDay(quote.effectiveDate)],
    ["Product terms", quote.productVersion == null ? "—" : "Version " + quote.productVersion],
  ];
  if (quote.rated) {
    rows.push(["Pricing basis", "Rated by " + ageWords(quote.ageBasis)], ["Rate version", quote.rateTableVersion]);
    if (quote.rating) rows.push(["Rating factors", quote.rating]);
    return rows;
  }
  rows.push(["Pricing basis", "Flat plan premium"], ["Rate version", "None: flat premium"]);
  if (flat) {
    rows.push(["Reason", flat.reason], ["Plan revision", revisionText(flat)]);
    rows.push(["Actuarial approval", flat.actuarialApprovalRecorded ? "Recorded" : "Not recorded"]);
  }
  return rows;
}
