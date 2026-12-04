"use client";

import { useEffect, useState } from "react";
import type { DatabaseSnapshotInfo } from "@/lib/database";
import { LogPatternPanel } from "./log-pattern-panel";
import { AccountControls } from "./account-controls";
import type { RegistrationAdminState } from "@/lib/registration-types";
import { RegistrationPanel } from "./registration-panel";
import type { AccountProfile } from "@/lib/account-profile";
import { Avatar } from "@/client/avatar";
import { AppShell } from "@/client/app-shell";
import { Action } from "@/client/ui";

type SnapshotStatus = {
  schedule: string;
  scheduledRetention: number;
  onDemandRetention: number;
  currentSlotCovered: boolean;
};

type SnapshotResponse = {
  error?: string;
  status?: SnapshotStatus;
  snapshots?: DatabaseSnapshotInfo[];
};

type Member = { username: string; person: string; disabled: boolean; isAdmin: boolean };

const kindLabel: Record<DatabaseSnapshotInfo["kind"], string> = {
  "scheduled-am": "Automatic · morning",
  "scheduled-pm": "Automatic · afternoon",
  manual: "Manual",
  "pre-restore": "Safety · before restore",
};

function formatDate(value: string | null) {
  if (!value) return "No activity recorded";
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Vienna",
  }).format(new Date(value));
}

function formatSize(bytes: number) {
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1_000))} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export default function AdminClient({ profile, initialMembers, initialProfiles, registration, signInDisabled, logPattern, openedAt }: {
  openedAt: number;
  registration: RegistrationAdminState; signInDisabled: boolean; logPattern: string;
  profile?: AccountProfile; initialMembers?: Member[]; initialProfiles?: Record<string, AccountProfile>;
}) {
  const [status, setStatus] = useState<SnapshotStatus | null>(null);
  const [snapshots, setSnapshots] = useState<DatabaseSnapshotInfo[]>([]);
  const [message, setMessage] = useState("Loading snapshots…");
  const [busy, setBusy] = useState(false);
  const [snapshotAction, setSnapshotAction] = useState<"restore" | "delete">("restore");
  const [selected, setSelected] = useState<DatabaseSnapshotInfo | null>(null);
  const [members, setMembers] = useState<Member[] | null>(initialMembers ?? null);
  const [section, setSection] = useState<"Registration" | "Accounts" | "Backups" | "Activity log">("Registration");
  const [profiles, setProfiles] = useState<Record<string, AccountProfile>>(initialProfiles ?? {});
  const directoryOpen = section === "Accounts";
  const [directoryError, setDirectoryError] = useState("");

  useEffect(() => {
    void fetch("/api/admin/snapshots")
      .then(async (response) => {
        const result = await response.json() as SnapshotResponse;
        if (!response.ok) throw new Error(result.error ?? "Unable to load snapshots.");
        return result;
      })
      .then((result) => {
        setStatus(result.status ?? null);
        setSnapshots(result.snapshots ?? []);
        setMessage("");
      })
      .catch((error) => setMessage(error instanceof Error ? error.message : "Unable to load snapshots."));
  }, []);

  useEffect(() => {
    if (!directoryOpen) return;
    let active = true;
    fetch("/api/admin/accounts", { cache: "no-store" }).then(async response => {
      const result = await response.json() as { accounts: Member[]; profiles: Record<string, AccountProfile>; error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not load accounts.");
      if (active) { setMembers(result.accounts); setProfiles(result.profiles); }
    }).catch(error => { if (active) setDirectoryError(error instanceof Error ? error.message : "Could not load accounts."); });
    return () => { active = false; };
  }, [directoryOpen]);

  const createSnapshot = async () => {
    setBusy(true);
    setMessage("Creating a complete snapshot…");
    try {
      const response = await fetch("/api/admin/snapshots", { method: "POST" });
      const result = await response.json() as SnapshotResponse;
      if (!response.ok) throw new Error(result.error ?? "Unable to create the snapshot.");
      setStatus(result.status ?? null);
      setSnapshots(result.snapshots ?? []);
      setMessage("Snapshot created.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to create the snapshot.");
    } finally {
      setBusy(false);
    }
  };

  const deleteSnapshot = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const response = await fetch("/api/admin/snapshots", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: selected.name }) });
      const result: SnapshotResponse = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not delete the snapshot.");
      setSnapshots(result.snapshots ?? []); setStatus(result.status ?? null);
      setMessage("Snapshot deleted."); setSelected(null);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not delete the snapshot."); }
    finally { setBusy(false); }
  };

  const restoreSnapshot = async () => {
    if (!selected) return;
    setBusy(true);
    setMessage(`Restoring ${formatDate(selected.createdAt)}…`);
    try {
      const response = await fetch("/api/admin/snapshots/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: selected.name }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Unable to restore the snapshot.");
      window.location.replace("/");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to restore the snapshot.");
      setBusy(false);
      setSelected(null);
    }
  };

  return <AppShell profile={profile} current="account" contentWidth={1100} title="Administration" action={<Action quiet href="/account">Back to account</Action>}>
    <div className="admin-settings">
      <nav className="admin-nav" aria-label="Administration sections">{(["Registration", "Accounts", "Backups", "Activity log"] as const).map(item =>
        <button key={item} type="button" aria-pressed={section === item} onClick={() => { setSection(item); setDirectoryError(""); }}>
          {item}
        </button>)}</nav>
      <div hidden={section !== "Registration"}><RegistrationPanel openedAt={openedAt} initial={registration} preview={signInDisabled} /></div>
      <div hidden={section !== "Activity log"}><LogPatternPanel initial={logPattern} /></div>
      {directoryOpen && <section className="settings-card"><h2>Account directory</h2>
        {directoryError ? <p role="alert">{directoryError}</p> : members === null ? <small>Loading accounts…</small> :
        members.length ? members.map(member => {
          const profile = profiles[member.person] ?? { displayName: member.person, photo: null };
          return <div key={member.username} className="member-record"><div className="settings-record"><div className="directory-person"><Avatar profile={profile} />
            <div><strong>{profile.displayName}</strong><small>@{member.username}</small></div></div>
            <span className="record-state">{member.isAdmin ? "Administrator" : member.disabled ? "Inactive" : "Active"}</span></div>
            {!member.isAdmin && <details className="member-management"><summary aria-label={`Manage ${profile.displayName} (@${member.username})`}>Manage</summary><AccountControls person={member.person} displayName={profile.displayName}
              onDeleted={() => setMembers(current => current?.filter(row => row.username !== member.username) ?? null)} /></details>}</div>;
        }) : <small>No accounts yet.</small>}</section>}
      {section === "Backups" && <section className="settings-card">
        <div className="settings-record heading"><div><h2>Database snapshots</h2>
          <small>Scheduled at 00:00 and 12:00 Europe/Vienna · {status?.scheduledRetention ?? "…"} retained</small></div>
          <button type="button" className="settings-btn primary" disabled={busy} onClick={createSnapshot}>{busy ? "Working…" : "Create snapshot"}</button></div>
        {status && <p>Current backup window · {status.currentSlotCovered ? "Protected" : "Pending"}</p>}
        {message && <p role="status">{message}</p>}
        {!snapshots.length && !message && <small>No snapshots yet.</small>}
        {snapshots.map(snapshot => <div key={snapshot.name} className="snapshot-entry">
          <div className="settings-record"><div><strong>{formatDate(snapshot.createdAt)} · {kindLabel[snapshot.kind]}</strong>
            <small>{snapshot.receiptCount} receipts · {snapshot.shoppingItemCount} shopping items · {snapshot.paymentCount} payments · Revision {snapshot.revision}</small>
            <small>{snapshot.lastActivityAt ? "Last change " + formatDate(snapshot.lastActivityAt) : "No activity recorded"} · {formatSize(snapshot.size)}</small></div>
            <div className="settings-actions"><button type="button" disabled={busy} aria-label={`Restore ${snapshot.name}`} onClick={() => { setSnapshotAction("restore"); setSelected(snapshot); }}>Restore</button>
              <button type="button" className="danger" disabled={busy} aria-label={`Delete ${snapshot.name}`} onClick={() => { setSnapshotAction("delete"); setSelected(snapshot); }}>Delete</button></div></div>
          {selected?.name === snapshot.name && snapshotAction === "delete" && <div className="restore-confirm">
            <p>Permanently delete the {kindLabel[snapshot.kind].toLowerCase()} snapshot from {formatDate(snapshot.createdAt)}?</p>
            <div className="settings-actions"><button disabled={busy} onClick={() => setSelected(null)}>Cancel</button>
              <button className="danger" disabled={busy} onClick={deleteSnapshot}>Delete snapshot</button></div></div>}
          {selected?.name === snapshot.name && snapshotAction === "restore" && <div className="restore-confirm"><p>Restore all receipts, shopping items, payments, logs, accounts and sessions to {formatDate(snapshot.createdAt)}?
            Splittrip saves a safety snapshot of the current data first.</p>
            <div className="settings-actions"><button type="button" disabled={busy} onClick={() => setSelected(null)}>Cancel</button>
              <button type="button" className="danger" disabled={busy} onClick={restoreSnapshot}>{busy ? "Restoring…" : "Restore everything"}</button></div></div>}
        </div>)}
      </section>}
    </div>
  </AppShell>;
}
