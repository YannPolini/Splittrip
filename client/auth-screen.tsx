import { useEffect, useState } from "react";
import { LoginPostcard } from "./login-postcard";
import { RegisterScreen } from "./register-screen";
import { api, errorMessage } from "./api";
import { Action, Field, Label, Panel, Screen } from "./ui";

type Props = { change?: boolean; initialRegistration?: Registration; next: () => string; onSuccess: (path: string) => void };

export type Registration = { setupRequired?: boolean; mode: string; full: boolean };
export type LoginProps = {
  name: string; password: string; setName: (name: string) => void; setPassword: (password: string) => void;
  setup?: { code: string; setCode: (code: string) => void; confirmation: string; setConfirmation: (value: string) => void };
  busy: boolean; error: string; submit: () => Promise<void>; registration: Registration | null; onRegister: () => void;
};

export function AuthScreen({ change = false, initialRegistration, next, onSuccess }: Props) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [replacement, setReplacement] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [setupKey, setSetupKey] = useState("");
  const [signup, setSignup] = useState(false);
  const [registration, setRegistration] = useState<Registration | null>(initialRegistration ?? null);
  useEffect(() => {
    if (change || initialRegistration) return;
    let active = true;
    api<Registration>("/api/auth/register").then(result => {
      if (active) setRegistration(result);
    }).catch(() => { /* An unavailable registration service must not prevent sign-in. */ });
    return () => { active = false; };
  }, [change, initialRegistration]);
  const setup = registration?.setupRequired;
  const valid = password && (change ? replacement.length >= 8 && confirmation : name.trim()) && (!setup || (setupKey && password.length >= 8 && confirmation));
  async function submit() {
    if (busy || !valid) return;
    if (change && replacement !== confirmation) { setError("The two new passwords do not match."); return; }
    if (setup && password !== confirmation) { setError("The passwords do not match."); return; }
    setBusy(true);
    setError("");
    try {
      const body = change ? { currentPassword: password, newPassword: replacement } : { username: name, password, ...(setup ? { action: "setup", setupKey } : {}) };
      const result = await api<{ redirectTo: string }>(change ? "/api/auth/change-password" : "/api/auth/login", "POST", { ...body, next: next() });
      onSuccess(result.redirectTo);
    } catch (caught) {
      setError(errorMessage(caught));
      if (!change && !setup) setPassword("");
    } finally { setBusy(false); }
  }
  if (signup) return <RegisterScreen token={null} onSignIn={() => setSignup(false)} />;
  if (!change) return <LoginPostcard name={name} password={password} setName={setName} setPassword={setPassword}
    setup={setup ? { code: setupKey, setCode: setSetupKey, confirmation, setConfirmation } : undefined}
    busy={busy} error={error} submit={submit} registration={registration} onRegister={() => setSignup(true)} />;
  return <Screen compact title="Choose your password">
    <Panel>
      <Label muted>Use at least 8 characters for your new password.</Label>
      <Field label="Current password" secret value={password} onChangeText={setPassword} autoComplete="current-password" maxLength={128} />
      <Field label="New password" secret value={replacement} onChangeText={setReplacement} autoComplete="new-password" maxLength={128} />
      <Field label="Confirm new password" secret value={confirmation} onChangeText={setConfirmation} autoComplete="new-password" maxLength={128} onSubmitEditing={submit} />
      {error ? <Label alert>{error}</Label> : null}
      <Action disabled={busy || !valid} onPress={submit}>{busy ? "Please wait…" : "Save password"}</Action>
    </Panel>
  </Screen>;
}
