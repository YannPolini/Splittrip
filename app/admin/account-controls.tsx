"use client";
import { useState } from "react";
import { api, errorMessage } from "@/client/api";

export function AccountControls({ person, displayName, onDeleted }: { person: string; displayName: string; onDeleted: () => void }) {
  const [action, setAction] = useState<"reset" | "delete" | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function confirm() {
    if (!action || busy) return;
    setBusy(true); setError("");
    try {
      if (action === "delete") {
        await api("/api/admin/accounts", "DELETE", { person });
        onDeleted();
      } else {
        const result = await api<{ temporaryPassword: string }>("/api/admin/accounts", "POST", { action: "reset-temporary", person });
        setPassword(result.temporaryPassword);
      }
      setAction(null);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(false); }
  }
  if (password) return <div className="restore-confirm"><label className="settings-field">Temporary password for {displayName}
    <input readOnly value={password} onFocus={event => event.target.select()} /></label>
    <small>Copy this now and share it privately. They’ll choose their own password at sign-in.</small>
    <button className="settings-btn" onClick={() => setPassword("")}>Done</button></div>;
  if (action) return <div className="restore-confirm">
    <p>{action === "reset" ? `Sign out ${displayName} and generate a temporary password?` : `Delete ${displayName}’s account? They’ll lose access immediately. Their past receipts and payments stay in the trip history.`}</p>
    {error && <p role="alert">{error}</p>}
    <div className="settings-actions"><button disabled={busy} onClick={() => { setError(""); setAction(null); }}>Cancel</button>
      <button disabled={busy} className={action === "delete" ? "danger" : "primary"} onClick={confirm}>{action === "reset" ? "Generate temporary password" : "Delete account"}</button></div></div>;
  return <div className="settings-actions"><button aria-label={`Reset password for ${displayName}`} onClick={() => setAction("reset")}>Reset password</button>
    <button className="danger" aria-label={`Delete account for ${displayName}`} onClick={() => setAction("delete")}>Delete account</button></div>;
}
