import React, { useState } from "react";
import { BadgeCheck, Ban, Eye, RotateCcw, SearchCheck } from "lucide-react";
import { fetchFile, request } from "../api";
import { todayIso } from "../data";
import { Badge, Button, Empty, ErrorNote, Field, FormGrid, can, useAction, useResource, when } from "../ui/workspace";
import { Dialog } from "../ui/overlay";
import {
  blankReinstatement,
  isOpen,
  reinstatementBody,
  reinstatementProblem,
  reinstatementState,
  usableEvidence,
  waitingNote,
} from "./expiryRules";
import "./onboarding-documents.css";

const documentsPath = (ref) => "/distribution/intermediaries/" + encodeURIComponent(ref) + "/documents";

const VERDICTS = {
  verify: { title: "Verify the evidence", submit: "Verify", done: "Evidence verified; someone else approves it" },
  approve: { title: "Approve the reinstatement", submit: "Approve and reinstate", done: "Reinstated" },
  reject: { title: "Reject the reinstatement", submit: "Reject", done: "Rejected; the appointment stays stopped" },
};

/** SCRUM-83: reinstatement requests, of one intermediary (`intermediaryRef`) or all, with the reader's next step. */
export function ReinstatementList({ session, notify, intermediaryRef, onChange, resource: given }) {
  const own = useResource(session, given ? null : "/distribution/reinstatements", []);
  const resource = given || own;
  const action = useAction(notify);
  const [step, setStep] = useState(null); // { verdict, request, source, text }

  const send = async () => {
    const { verdict, source, text } = step;
    const done = await action.run(
      () =>
        request(session, "/distribution/reinstatements/" + step.request.ref + "/" + verdict, {
          method: "POST",
          body: verdict === "verify" ? { evidenceSource: source.trim(), note: text.trim() } : { reason: text.trim() },
        }),
      VERDICTS[verdict].done,
    );
    if (done) {
      setStep(null);
      resource.reload();
      onChange?.();
    }
  };
  const open = async (r, document) => {
    const blob = await action.run(() => fetchFile(session, documentsPath(r.intermediaryRef) + "/" + document.id + "/file?download=true"));
    if (!blob) return;
    const link = window.document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = document.documentType + " v" + document.version;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  };

  const rows = resource.data || [];
  return (
    <div className="onb-docs">
      <ErrorNote error={resource.error || (!step && action.error)} />
      {!rows.length && !resource.loading && <Empty text="No reinstatement requests" />}
      {rows.map((r) => {
        const state = reinstatementState(r);
        const note = waitingNote(r);
        const start = (verdict) => () => setStep({ verdict, request: r, source: "", text: "" });
        return (
          <article className="onb-doc" key={r.ref}>
            <header>
              <strong>{r.ref}{!intermediaryRef && " · " + r.intermediaryName}</strong>
              <Badge tone={state.tone}>{state.label}</Badge>
            </header>
            <div className="onb-version">
              <dl>
                <div className="full"><dt>Stopped because</dt><dd>{r.suspensionReason || "—"}</dd></div>
                <div className="full"><dt>Request</dt><dd>{r.reason}</dd></div>
                <div><dt>Asked by</dt><dd>{r.requestedBy} · {when(r.requestedAt)}</dd></div>
                {r.licenceExpiry && <div><dt>Renewed licence expiry</dt><dd>{r.licenceExpiry}</dd></div>}
                {r.appointmentExpiry && <div><dt>Renewed appointment expiry</dt><dd>{r.appointmentExpiry}</dd></div>}
                {r.verifiedBy && (
                  <div className="full">
                    <dt>Verified</dt>
                    <dd>{r.verifiedBy} · {when(r.verifiedAt)} · {r.evidenceSource}: {r.verificationNote}</dd>
                  </div>
                )}
                {r.decidedBy && (
                  <div className="full">
                    <dt>{r.status === "APPROVED" ? "Approved" : "Rejected"}</dt>
                    <dd>{r.decidedBy} · {when(r.decidedAt)}: {r.decisionReason}</dd>
                  </div>
                )}
              </dl>
              <div className="onb-actions">
                {r.documents.map((d) => (
                  <Button key={d.id} variant="ghost" icon={Eye} disabled={action.busy} onClick={() => open(r, d)}>
                    {d.documentType} v{d.version}
                  </Button>
                ))}
              </div>
            </div>
            {isOpen(r) && (
              <div className="onb-actions">
                {r.canVerify && <Button icon={SearchCheck} onClick={start("verify")}>Verify</Button>}
                {r.canApprove && <Button icon={BadgeCheck} onClick={start("approve")}>Approve</Button>}
                {r.canReject && <Button variant="secondary" icon={Ban} onClick={start("reject")}>Reject</Button>}
                {note && <small className="ws-hint">{note}</small>}
              </div>
            )}
          </article>
        );
      })}
      {step && (
        <Dialog title={VERDICTS[step.verdict].title} description={step.request.intermediaryName + " · " + step.request.ref} onClose={() => setStep(null)}>
          <FormGrid
            submitLabel={VERDICTS[step.verdict].submit}
            busy={action.busy}
            error={action.error}
            submitBlocked={
              step.verdict === "verify" && step.source.trim().length < 5
                ? "Say what you checked the evidence against."
                : step.text.trim().length < 5
                  ? step.verdict === "verify" ? "Record what the check showed." : "Give a reason."
                  : null
            }
            onSubmit={send}
          >
            {step.verdict === "verify" && (
              <Field label="Checked against" hint="For example the regulator's register" full required>
                <input value={step.source} maxLength={150} onChange={(e) => setStep({ ...step, source: e.target.value })} />
              </Field>
            )}
            <Field label={step.verdict === "verify" ? "Result" : "Reason"} full required>
              <input value={step.text} maxLength={500} onChange={(e) => setStep({ ...step, text: e.target.value })} />
            </Field>
          </FormGrid>
        </Dialog>
      )}
    </div>
  );
}

/** The Reinstatement tab of one intermediary: ask while it is stopped, and every request so far. */
export default function Reinstatement({ session, notify, profile, row, onChange }) {
  const requests = useResource(session, "/distribution/reinstatements?intermediaryRef=" + encodeURIComponent(row.ref), []);
  const documents = useResource(session, documentsPath(row.ref), null);
  const action = useAction(notify);
  const [form, setForm] = useState(null);
  const today = todayIso();
  const stopped = row.status !== "ACTIVE" || !row.canTakeBusiness;
  const mayAsk = can(profile, "MANAGE_DISTRIBUTION") && stopped && !requests.loading && !(requests.data || []).some(isOpen);
  const evidence = usableEvidence(documents.data);

  const send = async () => {
    const done = await action.run(
      () =>
        request(session, "/distribution/intermediaries/" + encodeURIComponent(row.ref) + "/reinstatements", {
          method: "POST",
          body: reinstatementBody(form),
        }),
      "Reinstatement asked for; someone else verifies the evidence",
    );
    if (done) {
      setForm(null);
      requests.reload();
      onChange?.();
    }
  };
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const toggle = (id) =>
    setForm({
      ...form,
      documentIds: form.documentIds.includes(id) ? form.documentIds.filter((d) => d !== id) : [...form.documentIds, id],
    });

  if (form) {
    return (
      <section className="onb-docs">
        <h3>Ask for reinstatement</h3>
        <FormGrid
          submitLabel="Ask for reinstatement"
          busy={action.busy}
          error={action.error}
          submitBlocked={reinstatementProblem(form, today)}
          onSubmit={send}
          extra={
            <Button type="button" variant="secondary" onClick={() => setForm(null)}>
              Cancel
            </Button>
          }
        >
          <div className="form-label full" role="group" aria-label="Renewed evidence">
            <span>Renewed evidence</span>
            {evidence.map((d) => (
              <label key={d.id}>
                <input type="checkbox" checked={form.documentIds.includes(d.id)} onChange={() => toggle(d.id)} />{" "}
                {d.documentType} v{d.version}{d.expiryDate ? ", valid to " + d.expiryDate : ""}
              </label>
            ))}
            {!evidence.length && <small className="ws-hint">No accepted document is on file. Upload the renewed one under Documents.</small>}
          </div>
          {form.renewLicence && (
            <Field label="Renewed licence expiry" required>
              <input type="date" min={today} value={form.licenceExpiry} onChange={set("licenceExpiry")} />
            </Field>
          )}
          {form.renewAppointment && (
            <Field label="Renewed appointment expiry" required>
              <input type="date" min={today} value={form.appointmentExpiry} onChange={set("appointmentExpiry")} />
            </Field>
          )}
          <Field label="Reason" full required>
            <input value={form.reason} maxLength={500} onChange={set("reason")} />
          </Field>
        </FormGrid>
      </section>
    );
  }
  return (
    <section className="onb-docs">
      {mayAsk && (
        <div className="onb-toolbar">
          <span className="ws-hint">Upload the renewed documents first; they must be accepted before you ask.</span>
          <Button icon={RotateCcw} onClick={() => setForm(blankReinstatement(row, today))}>
            Ask for reinstatement
          </Button>
        </div>
      )}
      <ReinstatementList session={session} notify={notify} intermediaryRef={row.ref} resource={requests} onChange={onChange} />
    </section>
  );
}
