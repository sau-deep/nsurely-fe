import React, { useState } from "react";
import { request } from "../api";
import { Badge, Button, DataTable, Empty, ErrorNote, Field, FormGrid, Panel, Stat, can, pula, useAction, useResource, when } from "../ui/workspace";
import { formatDay } from "../data";
import { comparisons, controlChecks, differenceReason, periodProblem, reconciliationPath, reconciliationState } from "./reconciliation";

const ALL = { from: "", to: "" };
const NO_CONFIRMATION = { batchRef: "", bankReference: "", amount: "", valueDate: "" };
const BATCH_STATUS = { MATCHED: ["Matched", "green"], DIFFERENCE: ["Difference", "red"], UNCONFIRMED: ["Not confirmed", "amber"] };

/** Commission against the subledger and the bank for a period (NS-SH06-006, SCRUM-63). */
export default function CommissionReconciliation({ session, notify, profile }) {
  const [draft, setDraft] = useState(ALL);
  const [period, setPeriod] = useState(ALL);
  const [version, setVersion] = useState(0);
  const problem = periodProblem(draft);
  const path = reconciliationPath(period);
  const set = (key) => (e) => setDraft((d) => ({ ...d, [key]: e.target.value }));
  return (
    <>
      {can(profile, "PAY_COMMISSION") && (
        <BankConfirmation session={session} notify={notify} onSaved={() => setVersion((v) => v + 1)} />
      )}
      <Panel
        title="Commission reconciliation"
        subtitle="Accrued and paid commission against the subledger, and payment batches against the bank's confirmations (NS-SH06-006)."
      >
        <FormGrid submitLabel="Show period" submitBlocked={problem} onSubmit={() => { setPeriod(draft); setVersion((v) => v + 1); }}>
          <Field label="From" hint="Blank: from the first record">
            <input type="date" value={draft.from} onChange={set("from")} />
          </Field>
          <Field label="To" hint="Blank: up to today">
            <input type="date" value={draft.to} onChange={set("to")} />
          </Field>
        </FormGrid>
      </Panel>
      {/* A new period starts clean, so a failed request never sits beside the previous period's figures. */}
      <Period key={path + "#" + version} session={session} path={path} />
    </>
  );
}

function BankConfirmation({ session, notify, onSaved }) {
  const action = useAction(notify);
  const [form, setForm] = useState(NO_CONFIRMATION);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const save = async () => {
    const saved = await action.run(
      () => request(session, "/distribution/bank-confirmations", { method: "POST", body: form }),
      "Bank confirmation recorded",
    );
    if (!saved) return;
    setForm(NO_CONFIRMATION);
    onSaved();
  };
  return (
    <Panel title="Record a bank confirmation (mock bank file)">
      <FormGrid busy={action.busy} error={action.error} onSubmit={save}>
        <Field label="Batch" required>
          <input value={form.batchRef} onChange={set("batchRef")} required />
        </Field>
        <Field label="Bank reference" required>
          <input value={form.bankReference} onChange={set("bankReference")} required />
        </Field>
        <Field label="Amount" required>
          <input type="number" step="0.01" value={form.amount} onChange={set("amount")} required />
        </Field>
        <Field label="Value date" required>
          <input type="date" value={form.valueDate} onChange={set("valueDate")} required />
        </Field>
      </FormGrid>
    </Panel>
  );
}

function Period({ session, path }) {
  const result = useResource(session, path);
  const { data } = result;
  const state = reconciliationState(result);
  if (state === "failed") {
    return (
      <Panel title="Reconciliation could not be loaded" subtitle="This is a failed request, not an empty period. No totals are shown.">
        <ErrorNote error={result.error} />
        <Button variant="secondary" onClick={result.reload}>
          Try again
        </Button>
      </Panel>
    );
  }
  if (state === "loading") {
    return (
      <div className="stat-grid three" aria-busy="true">
        <Stat label="Accrued difference" loading />
        <Stat label="Paid difference" loading />
        <Stat label="Bank difference" loading />
      </div>
    );
  }
  const span = formatDay(data.from) + " to " + formatDay(data.to);
  return (
    <>
      {state === "empty" ? (
        <Panel title={span}>
          <Empty
            text="No commission in this period"
            detail="The check ran. Nothing was accrued, clawed back, paid or posted to the subledger between these dates."
          />
        </Panel>
      ) : (
        <Figures data={data} span={span} />
      )}
      <Panel title="Control checks" subtitle="All commission to date, whatever period is shown.">
        <DataTable
          rowKey={(r) => r.key}
          rows={controlChecks(data.controls)}
          columns={[
            { key: "label", label: "Check" },
            { key: "open", label: "Open", align: "right", render: (r) => <Badge tone={r.open ? "red" : "green"}>{r.open || "None"}</Badge> },
            { key: "items", label: "Records", render: (r) => r.items || "—" },
          ]}
        />
      </Panel>
    </>
  );
}

function Figures({ data, span }) {
  return (
    <>
      <Panel
        title={span}
        subtitle={
          Number(data.paidIndividually) !== 0 &&
          pula(data.paidIndividually) + " was paid one statement at a time. The bank confirms batches only, so it is not in the bank comparison."
        }
      >
        <DataTable
          rowKey={(r) => r.key}
          rows={comparisons(data)}
          columns={[
            { key: "label", label: "Comparison" },
            { key: "left", label: "Commission", align: "right", render: (r) => pula(r.left) },
            { key: "right", label: "Subledger or bank", align: "right", render: (r) => pula(r.right) },
            { key: "difference", label: "Difference", align: "right", render: (r) => pula(r.difference) },
            { key: "ok", label: "Result", render: (r) => <Badge tone={r.ok ? "green" : "red"}>{r.ok ? "Agrees" : "Difference"}</Badge> },
          ]}
        />
      </Panel>
      {data.unmatchedCount > 0 && (
        <Panel
          title="Records behind the differences"
          subtitle={data.unmatchedCount > data.unmatched.length ? `The first ${data.unmatched.length} of ${data.unmatchedCount}.` : undefined}
        >
          <DataTable
            rowKey={(r) => r.kind + r.ref}
            rows={data.unmatched}
            columns={[
              { key: "ref", label: "Record" },
              { key: "kind", label: "Type", render: (r) => (r.kind === "PAYMENT" ? "Payment" : "Accrual or clawback") },
              { key: "commission", label: "Commission", align: "right", render: (r) => pula(r.commission) },
              { key: "subledger", label: "Subledger", align: "right", render: (r) => pula(r.subledger) },
              { key: "difference", label: "Difference", align: "right", render: (r) => pula(r.difference) },
              { key: "reason", label: "Why", render: (r) => differenceReason(r.reason) },
            ]}
          />
        </Panel>
      )}
      <Panel title="Payment batches and the bank" subtitle="Batches released in this period.">
        <DataTable
          rowKey={(r) => r.batchRef}
          rows={data.batches}
          empty="No payment batches in this period"
          columns={[
            { key: "batchRef", label: "Batch" },
            { key: "releasedAt", label: "Released", render: (r) => when(r.releasedAt) },
            { key: "total", label: "Total", align: "right", render: (r) => pula(r.total) },
            { key: "bankConfirmed", label: "Bank confirmed", align: "right", render: (r) => pula(r.bankConfirmed) },
            {
              key: "status",
              label: "Status",
              render: (r) => {
                const [text, tone] = BATCH_STATUS[r.status] || [r.status];
                return <Badge tone={tone}>{text}</Badge>;
              },
            },
          ]}
        />
      </Panel>
    </>
  );
}
