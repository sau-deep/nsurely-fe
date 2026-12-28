// The commission reconciliation screen's rules (SCRUM-63), kept apart from the page so they can be tested.

/** What the page shows: a failed request is never shown as an empty period, or beside another period's figures. */
export function reconciliationState({ data, error, loading }) {
  if (loading) return "loading";
  if (error) return "failed";
  if (!data) return "loading";
  return data.empty ? "empty" : "figures";
}

export function periodProblem({ from, to }) {
  return from && to && from > to ? "The from date must be on or before the to date." : null;
}

/** GET path for a period; a blank date is left to the server (everything up to today). */
export function reconciliationPath({ from, to } = {}) {
  const query = new URLSearchParams();
  if (from) query.set("from", from);
  if (to) query.set("to", to);
  const text = query.toString();
  return "/distribution/reconciliation" + (text ? "?" + text : "");
}

export const agrees = (difference) => Math.round(Number(difference || 0) * 100) === 0;

/** The three comparisons, each with the two totals it compares. */
export function comparisons(data) {
  const row = (key, label, left, right, difference) => ({ key, label, left, right, difference, ok: agrees(difference) });
  return [
    row("accrued", "Commission accrued, less clawbacks, against the subledger", data.accruedCommission, data.subledgerAccrued, data.accrualDifference),
    row("paid", "Commission paid against the subledger", data.paidCommission, data.subledgerPaid, data.paymentDifference),
    row("bank", "Payment batches against the bank's confirmations", data.paidBatches, data.bankConfirmed, data.bankDifference),
  ];
}

const REASONS = {
  NO_JOURNAL_IN_PERIOD: "No journal in this period",
  NO_RECORD_IN_PERIOD: "Journal without a commission record in this period",
  AMOUNTS_DIFFER: "The amounts differ",
};
export const differenceReason = (code) => REASONS[code] || code;

const CHECKS = [
  ["duplicateAccruals", "Receipts with commission accrued twice", (r) => `${r.receipt} (${r.intermediary})`],
  ["unmatchedReversals", "Clawbacks that do not match the line they reverse", (r) => `${r.reversal} against ${r.original}`],
  ["ineligibleAccruals", "Commission on products not sold through intermediaries", (r) => `${r.policy} (${r.intermediary})`],
  ["ruleExceptions", "Commission rules waiting for action", (r) => r],
  ["paidWithoutReference", "Paid statements with no payment reference", (r) => r.statement],
];

// Column names keep the case the database gives them (H2 upper-cases), so they are read in lower case.
const lowerKeys = (r) =>
  typeof r === "string" ? r : Object.fromEntries(Object.entries(r).map(([k, v]) => [k.toLowerCase(), v]));

/** The control checks as rows; they cover all commission to date, not only the period. */
export function controlChecks(controls) {
  return CHECKS.map(([key, label, describe]) => {
    const items = controls?.[key] || [];
    return { key, label, open: items.length, items: items.map(lowerKeys).map(describe).filter(Boolean).join(", ") };
  });
}
