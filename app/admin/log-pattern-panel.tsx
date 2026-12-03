"use client";
import { useState } from "react";
import { api, errorMessage } from "@/client/api";
import { AppSelect } from "@/app/app-select";
import { CLASSIC_LOG_PATTERN, MAX_LOG_SPINS } from "@/lib/spin-unlock";

const presets = [{ value: CLASSIC_LOG_PATTERN, label: "Default" }, { value: "R", label: "One clockwise spin" },
  { value: "RLR", label: "Clockwise, back, clockwise" }, { value: "custom", label: "Custom pattern" }];
const endpoint = "/api/admin/log-pattern";
export function LogPatternPanel({ initial }: { initial: string }) {
  const preset = presets.some(p => p.value === initial);
  const [saved, setSaved] = useState(initial);
  const [choice, setChoice] = useState(preset ? initial : "custom");
  const [custom, setCustom] = useState(preset ? "" : initial);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const pattern = choice === "custom" ? custom : choice;
  async function save() {
    setBusy(true); setStatus("");
    try { await api(endpoint, "PUT", { pattern }); setSaved(pattern); setStatus("Spin pattern saved."); }
    catch (error) { setStatus(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return <section className="settings-card"><h2>Activity log shortcut</h2>
    <p>Spin the trip’s spending chart in this order to open its activity log.</p>
    <div className="settings-field"><span>Spin pattern</span><AppSelect id="log-pattern" ariaLabel="Spin pattern" options={presets} value={choice}
      disabled={busy} onChange={value => { setChoice(value); setStatus(""); }} /></div>
      <div className="spin-preview" aria-live="polite">{[...pattern].map((turn, index) => <span key={index} aria-label={turn === "R" ? "Clockwise" : "Counterclockwise"}>{turn === "R" ? "↻" : "↺"}</span>)}</div>
      {choice === "custom" && <div className="settings-actions">{(["R","L"] as const).map(d => <button key={d} disabled={busy || custom.length >= MAX_LOG_SPINS}
        onClick={() => setCustom(custom + d)}>{d === "R" ? "↻ Clockwise" : "↺ Counterclockwise"}</button>)}
        <button disabled={busy || !custom} onClick={() => setCustom(custom.slice(0,-1))}>Remove last</button></div>}
      <button className="settings-btn primary" disabled={busy || !pattern || pattern === saved} onClick={save}>Save pattern</button>
    {status && <small role="status">{status}</small>}
  </section>;
}
