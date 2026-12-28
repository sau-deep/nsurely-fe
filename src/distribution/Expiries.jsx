import React, { useState } from "react";
import { BellRing, RefreshCw } from "lucide-react";
import { request } from "../api";
import { Badge, Button, DataTable, Drawer, ErrorNote, Field, FormGrid, Panel, can, useAction, useResource, when } from "../ui/workspace";
import { expiryState, reminderDays } from "./expiryRules";
import { ReinstatementList } from "./Reinstatement";

/** SCRUM-83: what is about to expire or has expired on agents and brokers, and the reinstatements waiting. */
export default function Expiries({ session, notify, profile, onOpen, onChange }) {
  const queue = useResource(session, "/distribution/expiries", []);
  const settings = useResource(session, "/distribution/expiries/settings", null);
  const action = useAction(notify);
  const [days, setDays] = useState(null); // the reminder intervals being edited, as text
  const manage = can(profile, "MANAGE_DISTRIBUTION");

  const run = async () => {
    const done = await action.run(() => request(session, "/distribution/expiries/run", { method: "POST" }));
    if (!done) return;
    notify?.(done.data.suspended + " suspended, " + done.data.reminders + " reminders sent", "success");
    queue.reload();
    onChange?.();
  };
  const save = async () => {
    const done = await action.run(
      () => request(session, "/distribution/expiries/settings", { method: "PUT", body: { reminderDays: reminderDays(days) } }),
      "Reminder intervals saved",
    );
    if (done) {
      setDays(null);
      settings.setData(done.data);
      queue.reload();
    }
  };

  return (
    <>
      <Panel
        title="Expiries"
        subtitle={
          "Licences, appointments, agreements and documents. New business stops the day after an expiry date." +
          (settings.data ? " Reminders go out " + settings.data.reminderDays.join(", ") + " days before." : "")
        }
        action={
          manage && (
            <div className="ws-row-actions">
              <Button variant="secondary" icon={BellRing} onClick={() => setDays(settings.data?.reminderDays.join(", ") || "")}>
                Reminder intervals
              </Button>
              <Button icon={RefreshCw} busy={action.busy} onClick={run}>
                Check now
              </Button>
            </div>
          )
        }
      >
        <ErrorNote error={queue.error || (days === null && action.error)} />
        <DataTable
          rows={queue.data}
          loading={queue.loading}
          rowKey={(r) => r.intermediaryRef + r.kind + r.item}
          onRowClick={(r) => onOpen(r.intermediaryRef)}
          empty="Nothing is due to expire"
          searchPlaceholder="Search name, ref, item…"
          columns={[
            { key: "intermediaryName", label: "Name", render: (r) => r.intermediaryName + " · " + r.intermediaryRef },
            { key: "intermediaryType", label: "Type", render: (r) => (r.intermediaryType === "BROKER" ? "Broker" : "Agent") },
            { key: "item", label: "Item", render: (r) => r.item[0].toUpperCase() + r.item.slice(1) },
            { key: "expiresOn", label: "Expires", render: (r) => r.expiresOn || "—" },
            {
              key: "state",
              label: "State",
              sortValue: (r) => r.daysLeft ?? 9999,
              render: (r) => <Badge tone={expiryState(r).tone}>{expiryState(r).label}</Badge>,
            },
            { key: "status", label: "Appointment", render: (r) => <Badge>{r.status}</Badge> },
            { key: "lastReminderAt", label: "Last reminder", render: (r) => (r.lastReminderAt ? when(r.lastReminderAt) : "—") },
          ]}
        />
      </Panel>
      <Panel title="Reinstatements" subtitle="Asked for, verified and approved by three different people.">
        <ReinstatementList session={session} notify={notify} onChange={() => { queue.reload(); onChange?.(); }} />
      </Panel>
      {days !== null && (
        <Drawer title="Reminder intervals" description="Each item gets one reminder per interval." onClose={() => setDays(null)}>
          <FormGrid
            submitLabel="Save intervals"
            busy={action.busy}
            error={action.error}
            submitBlocked={reminderDays(days) ? null : "Enter 1 to 10 numbers of days, each from 1 to 365."}
            onSubmit={save}
          >
            <Field label="Days before expiry" hint="Separate with commas" full required>
              <input value={days} onChange={(e) => setDays(e.target.value)} />
            </Field>
          </FormGrid>
        </Drawer>
      )}
    </>
  );
}
