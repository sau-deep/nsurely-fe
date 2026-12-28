import React, { useEffect, useState } from "react";
import { Ban, CheckCheck, Download, Eye, KeyRound, Plus, RefreshCw } from "lucide-react";
import { fetchFile, request, uploadFile } from "../api";
import { todayIso } from "../data";
import { Badge, Button, Empty, ErrorNote, Field, FormGrid, can, useAction, useResource, when } from "../ui/workspace";
import { Dialog } from "../ui/overlay";
import {
  ACCEPT,
  addableTypes,
  blankDocument,
  documentFields,
  documentProblem,
  fileSize,
  replacementForm,
  reviewState,
  typeRules,
  uploadResult,
  versionState,
} from "./documentRules";
import "./onboarding-documents.css";

/**
 * SCRUM-79: the onboarding documents of one agent or broker. Staff open it on the intermediary (`path` under
 * /distribution); an agent or broker sees their own in the partner portal (`path` under /ops/portal, `portal`).
 */
export default function OnboardingDocuments({ session, notify, profile, path, portal = false }) {
  const resource = useResource(session, path, null);
  const action = useAction(notify);
  const [form, setForm] = useState(null); // { values, replacing: document | null }
  const [deciding, setDeciding] = useState(null); // { version, verdict, text }
  const [preview, setPreview] = useState(null); // { url, name, type }
  const [references, setReferences] = useState({});
  const data = resource.data;
  const manage = portal || can(profile, "MANAGE_DISTRIBUTION");

  // The file stays in memory only while its preview is open.
  useEffect(() => () => preview && URL.revokeObjectURL(preview.url), [preview]);

  const show = async (version, filePath) => {
    const blob = await action.run(() => fetchFile(session, filePath));
    if (blob) setPreview({ url: URL.createObjectURL(blob), name: version.fileName, type: version.contentType });
  };
  const download = async (version) => {
    const blob = await action.run(() => fetchFile(session, path + "/" + version.id + "/file?download=true"));
    if (!blob) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = version.fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  };
  const reveal = async (version) => {
    const done = await action.run(() => request(session, path + "/" + version.id + "/reference"));
    if (done) setReferences({ ...references, [version.id]: done.data.reference });
  };
  const send = async () => {
    const { values, replacing } = form;
    const target = replacing ? path + "/" + replacing.versions[0].id + "/replace" : path;
    const done = await action.run(
      () => uploadFile(session, target, values.file, documentFields(values, Boolean(replacing))),
    );
    if (done) {
      const [message, tone] = uploadResult(data, done.data);
      notify?.(message, tone);
      setForm(null);
      resource.setData(done.data);
    }
  };
  const decide = async () => {
    const release = deciding.verdict === "release";
    const text = deciding.text.trim();
    const done = await action.run(
      () =>
        request(session, "/portfolio/document-quarantine/" + deciding.version.uploadId + "/" + deciding.verdict, {
          method: "POST",
          body: release ? { note: text } : { reason: text },
        }),
      release ? "Document released" : "Document rejected",
    );
    if (done) {
      setDeciding(null);
      resource.reload();
    }
  };

  if (!data) return resource.error ? <ErrorNote error={resource.error} /> : <p className="ws-hint">Loading documents…</p>;

  if (form) {
    const { values, replacing } = form;
    const rules = typeRules(data, values.documentType);
    const set = (key) => (e) => setForm({ ...form, values: { ...values, [key]: e.target.value } });
    return (
      <section className="onb-docs">
        <h3>{replacing ? "Replace " + replacing.documentType : "Upload a document"}</h3>
        <p className="ws-hint">
          PDF, JPG or PNG, up to 10 MB. The reference is shown masked after upload.
          {replacing && " The version on file now is kept."}
        </p>
        <FormGrid
          submitLabel={replacing ? "Upload new version" : "Upload"}
          busy={action.busy}
          error={action.error}
          submitBlocked={documentProblem(values, rules, todayIso(), Boolean(replacing))}
          onSubmit={send}
          extra={
            <Button type="button" variant="secondary" onClick={() => setForm(null)}>
              Cancel
            </Button>
          }
        >
          {!replacing && (
            <Field label="Document type" full required>
              <select value={values.documentType} onChange={set("documentType")}>
                <option value="">Choose…</option>
                {addableTypes(data).map((t) => (
                  <option key={t.type}>{t.type}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Issuer" required>
            <input value={values.issuer} maxLength={150} onChange={set("issuer")} />
          </Field>
          <Field label="Reference" required={rules?.referenceRequired}>
            <input value={values.reference} maxLength={60} autoComplete="off" onChange={set("reference")} />
          </Field>
          <Field label="Issue date" required>
            <input type="date" max={todayIso()} value={values.issueDate} onChange={set("issueDate")} />
          </Field>
          <Field label="Expiry date" required={rules?.expiryRequired}>
            <input type="date" min={todayIso()} value={values.expiryDate} onChange={set("expiryDate")} />
          </Field>
          {replacing && (
            <Field label="Reason for the replacement" full required>
              <input value={values.reason} maxLength={500} onChange={set("reason")} />
            </Field>
          )}
          <Field label="File" full required>
            <input
              type="file"
              accept={ACCEPT}
              onChange={(e) => setForm({ ...form, values: { ...values, file: e.target.files?.[0] || null } })}
            />
          </Field>
        </FormGrid>
      </section>
    );
  }

  const version = (doc, v) => {
    const state = versionState(v);
    const review = reviewState(v, profile);
    return (
      <div className="onb-version" key={v.id}>
        <div className="onb-version-head">
          <strong>Version {v.version}</strong>
          <Badge tone={state.tone}>{state.label}</Badge>
        </div>
        <dl>
          <div><dt>File</dt><dd>{v.fileName} · {fileSize(v.size)}</dd></div>
          <div><dt>Issuer</dt><dd>{v.issuer}</dd></div>
          <div>
            <dt>Reference</dt>
            <dd>
              {references[v.id] ?? v.referenceMasked ?? "—"}
              {!portal && manage && v.referenceMasked && references[v.id] === undefined && (
                <button type="button" className="onb-link" disabled={action.busy} onClick={() => reveal(v)}>
                  <KeyRound size={13} aria-hidden="true" /> Show
                </button>
              )}
            </dd>
          </div>
          <div><dt>Issued</dt><dd>{v.issueDate}</dd></div>
          <div><dt>Expires</dt><dd>{v.expiryDate || "No expiry"}</dd></div>
          <div><dt>Uploaded</dt><dd>{when(v.uploadedAt)} by {v.uploadedBy}</dd></div>
          <div><dt>Scan</dt><dd>{v.scanLabel}</dd></div>
          {v.changeReason && <div><dt>Replaced because</dt><dd>{v.changeReason}</dd></div>}
          {v.decidedAt && (
            <div>
              <dt>{v.status === "REJECTED" ? "Refused" : "Released"}</dt>
              <dd>{when(v.decidedAt)} by {v.decidedBy}{v.decisionNote ? ": " + v.decisionNote : ""}</dd>
            </div>
          )}
          <div className="full"><dt>SHA-256</dt><dd><code>{v.sha256}</code></dd></div>
        </dl>
        <div className="onb-actions">
          {v.canOpen && (
            <>
              <Button variant="secondary" icon={Eye} disabled={action.busy} onClick={() => show(v, path + "/" + v.id + "/file")}>
                Preview
              </Button>
              <Button variant="secondary" icon={Download} disabled={action.busy} onClick={() => download(v)}>
                Download
              </Button>
            </>
          )}
          {!v.canOpen && ["CURRENT", "SUPERSEDED"].includes(v.status) && (
            <small className="ws-hint">Sensitive: you do not have access to open it.</small>
          )}
          {review.inspect && (
            <Button
              variant="secondary"
              icon={Eye}
              disabled={action.busy}
              onClick={() => show(v, "/portfolio/document-quarantine/" + v.uploadId + "/file")}
            >
              Inspect
            </Button>
          )}
          {review.decide && (
            <>
              <Button icon={CheckCheck} onClick={() => setDeciding({ version: v, verdict: "release", text: "" })}>
                Release
              </Button>
              <Button variant="secondary" icon={Ban} onClick={() => setDeciding({ version: v, verdict: "reject", text: "" })}>
                Reject
              </Button>
            </>
          )}
          {review.note && <small className="ws-hint">{review.note}</small>}
        </div>
        {deciding?.version.id === v.id && (
          <FormGrid
            submitLabel={deciding.verdict === "release" ? "Release without a scan" : "Reject document"}
            busy={action.busy}
            error={action.error}
            onSubmit={decide}
            extra={
              <Button type="button" variant="secondary" onClick={() => setDeciding(null)}>
                Cancel
              </Button>
            }
          >
            <Field label={deciding.verdict === "release" ? "What you checked" : "Reason"} full hint="5 to 500 characters">
              <textarea
                rows={2}
                required
                minLength={5}
                maxLength={500}
                value={deciding.text}
                onChange={(e) => setDeciding({ ...deciding, text: e.target.value })}
              />
            </Field>
          </FormGrid>
        )}
      </div>
    );
  };

  return (
    <section className="onb-docs">
      <div className="onb-toolbar">
        <p className="ws-hint">Uploads are held until a scan or a second person clears them.</p>
        {manage && (
          <Button icon={Plus} onClick={() => setForm({ values: blankDocument(), replacing: null })}>
            Upload document
          </Button>
        )}
      </div>
      <ErrorNote error={resource.error || (!deciding && action.error)} />
      {!data.documents.length && (
        <Empty text="No onboarding documents yet" detail="Licence, identity, bank and agreement files are kept here." />
      )}
      {data.documents.map((doc) => (
        <article className="onb-doc" key={doc.seriesId}>
          <header>
            <div>
              <h3>{doc.documentType}</h3>
              <small className="ws-hint">{doc.classification}</small>
            </div>
            <Badge tone={doc.usableForApproval ? "green" : "amber"}>
              {doc.usableForApproval ? "Usable for approval" : "Not usable for approval"}
            </Badge>
          </header>
          {doc.blockedReason && <p className="ws-hint">{doc.blockedReason}</p>}
          {version(doc, doc.versions[0])}
          {doc.versions.length > 1 && (
            <details open={doc.versions[0].status !== "CURRENT"}>
              <summary>Earlier versions ({doc.versions.length - 1})</summary>
              {doc.versions.slice(1).map((v) => version(doc, v))}
            </details>
          )}
          {manage && doc.replaceable && (
            <Button
              variant="secondary"
              icon={RefreshCw}
              onClick={() => setForm({ values: replacementForm(doc), replacing: doc })}
            >
              Replace
            </Button>
          )}
        </article>
      ))}
      {preview && (
        <Dialog title={preview.name} size="lg" className="onb-preview" onClose={() => setPreview(null)}>
          {preview.type.startsWith("image/") ? (
            <img src={preview.url} alt={preview.name} />
          ) : (
            <iframe src={preview.url} title={preview.name} />
          )}
        </Dialog>
      )}
    </section>
  );
}
