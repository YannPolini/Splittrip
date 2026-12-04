"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ReceiptDatePicker } from "@/app/receipt-date-picker";
import { AppSelect } from "@/app/app-select";
import { LineIcon } from "@/client/line-icon";
import { api, errorMessage } from "@/client/api";
import type { RegistrationAdminState, RegistrationMode } from "@/lib/registration-types";

function clockOptions(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const value = String(index).padStart(2, "0");
    return { value, label: value };
  });
}
const hours = clockOptions(24);
const minutes = clockOptions(60);
const endpoint = "/api/admin/registration";
const subscribeToHydration = () => () => {};
const inBrowser = () => true;
const onServer = () => false;
function nextWeek(openedAt: number) {
  const date = new Date(openedAt);
  date.setDate(date.getDate() + 7);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}
function wholeNumber(value: string) {
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
}

function ShareLink({ label, link }: { label: string; link: string }) {
  const [message, setMessage] = useState("");
  async function copy() {
    try { await navigator.clipboard.writeText(link); setMessage("Link copied."); }
    catch { setMessage("Select the link and copy it."); }
  }
  return <div className="settings-link"><label>{label}<input readOnly value={link} onFocus={event => event.target.select()} /></label>
    <button className="settings-btn" type="button" onClick={copy}>Copy link</button>
    {message && <small role="status">{message}</small>}</div>;
}

export function RegistrationPanel({ initial, preview, openedAt }: { initial: RegistrationAdminState; preview: boolean; openedAt: number }) {
  const [state, setState] = useState(initial);
  const ready = useSyncExternalStore(subscribeToHydration, inBrowser, onServer);
  const origin = ready ? window.location.origin : "";
  const [mode, setMode] = useState<RegistrationMode>(initial.mode);
  const [limit, setLimit] = useState(initial.accountLimit?.toString() ?? "");
  const [name, setName] = useState("");
  const [uses, setUses] = useState("5");
  const [chosenDate, setDate] = useState<string | null>(null);
  const [chosenTime, setTime] = useState<string | null>(null);
  const [defaultDate, defaultTime] = ready ? nextWeek(openedAt).split("T") : ["", "12:00"];
  const date = chosenDate ?? defaultDate;
  const time = chosenTime ?? defaultTime;
  const expiresAt = date ? new Date(date + "T" + time).getTime() : NaN;
  const [link, setLink] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(openedAt);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);
  async function update(method: "PUT" | "POST" | "DELETE", data: object) {
    if (busy) return;
    setBusy(true); setError(""); setStatus("");
    try {
      const result = await api<RegistrationAdminState & { token?: string }>(endpoint, method, data);
      setState(result); setNow(Date.now());
      if (result.token) {
        setLink(window.location.origin + "/register#invite=" + result.token);
        setName(""); setStatus("Invitation created. Copy the link before leaving this page.");
      } else if (method === "DELETE") {
        setLink(""); setStatus("Invitation revoked.");
      } else setStatus("Registration settings saved.");
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(false); }
  }
  return <div className="admin-registration">
    {error && <p className="settings-error" role="alert">{error}</p>}
    {preview && <p>Local preview · Sign-in disabled</p>}
      <div className="admin-columns">
        <section className="settings-card">
          <h2>Who can join?</h2>
          <div className="mode-options" role="group" aria-label="Registration mode">
            {(["invite-only", "open"] as const).map(value => <button key={value} type="button" aria-pressed={mode === value}
              disabled={busy} onClick={() => setMode(value)}>
              <LineIcon name={value === "open" ? "unlock" : "lock"} size={16} color="currentColor" />
              {value === "open" ? "Open registration" : "Invite-only"}</button>)}
          </div>
          <small>{mode === "open" ? "Anyone with the public join link can create an account." : "Travelers need a valid invitation to create an account."}</small>
          <label className="settings-field short">Account limit<input type="text" inputMode="numeric" value={limit}
            placeholder="Unlimited" onChange={event => setLimit(event.target.value)} /></label>
          <small>{state.activeAccounts} active · {state.accountLimit === null ? "Unlimited places" : `${Math.max(0, state.accountLimit - state.activeAccounts)} places available`}</small>
          <button type="button" className="settings-btn primary" disabled={busy || (limit !== "" && !wholeNumber(limit)) ||
            (mode === state.mode && limit === (state.accountLimit?.toString() ?? ""))}
            onClick={() => update("PUT", { mode, accountLimit: limit ? Number(limit) : null })}>Save changes</button>
          {state.mode === "open" && origin && <ShareLink label="Public join link" link={origin + "/register"} />}
        </section>
        <section className="settings-card">
          <h2>Invite travelers</h2>
          <label className="settings-field">Invitation name<input type="text" value={name} onChange={event => setName(event.target.value)}
            placeholder="Group invitation" maxLength={80} /></label>
          <label className="settings-field short">Maximum signups<input type="text" inputMode="numeric" value={uses} onChange={event => setUses(event.target.value)} /></label>
          <div className="expiry-fields">
            <div className="settings-field"><span>Expiry date</span><ReceiptDatePicker label="Invitation expiry date" value={date} onChange={setDate} disabled={busy} /></div>
            <div className="settings-field"><span>Local time</span><div className="expiry-time">
              <AppSelect id="invite-hour" ariaLabel="Expiry hour" options={hours} disabled={busy} value={time.slice(0, 2)} onChange={h => setTime(h + time.slice(2))} />
              <span aria-hidden="true">:</span>
              <AppSelect id="invite-minute" ariaLabel="Expiry minute" options={minutes} disabled={busy} value={time.slice(3)} onChange={m => setTime(time.slice(0, 3) + m)} />
            </div></div>
          </div>
          <button className="settings-btn primary" type="button" disabled={busy || !wholeNumber(uses) || !(expiresAt > now)}
            onClick={() => update("POST", { label: name.trim() || "Group invitation", maxUses: Number(uses), expiresAt })}>Create invitation</button>
          {link && <ShareLink key={link} label="Invitation link" link={link} />}
        </section>
      </div>
      {status && <p role="status">{status}</p>}
      <section className="settings-card"><h2>Invitations</h2>
        {!state.invitations.length && <small>No invitations yet.</small>}
        {state.invitations.map(invite => {
          const ended = invite.revoked ? "Revoked" : invite.expiresAt <= now ? "Expired" : invite.used >= invite.maxUses ? "Fully used" : "";
          return <div className="settings-record" key={invite.id}><div>
            <strong>{invite.label}</strong><small>{invite.used} of {invite.maxUses} used · Expires <time dateTime={new Date(invite.expiresAt).toISOString()}>{ready ? new Date(invite.expiresAt).toLocaleString() : new Date(invite.expiresAt).toISOString().slice(0, 10)}</time></small>
          </div>{ended ? <span className="record-state">{ended}</span> : <button type="button" className="settings-btn danger"
            aria-label={`Revoke invitation: ${invite.label}`} disabled={busy} onClick={() => update("DELETE", { id: invite.id })}>Revoke invitation</button>}</div>;
        })}
      </section>
  </div>;
}
