import { useState } from "react";
import { api, errorMessage } from "./api";

export type RegistrationProps = {
  token: string | null;
  checking?: boolean;
  unavailable?: string;
  onSignIn?: () => void;
};

export function useRegistration({ token, checking, unavailable }: RegistrationProps) {
  const [person, setPerson] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [createdAs, setCreatedAs] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (busy || checking || unavailable || createdAs) return;
    if (password !== confirmation) { setError("The passwords do not match."); return; }
    setBusy(true); setError("");
    try {
      const result = await api<{ username: string }>("/api/auth/register", "POST", { person, username, password, token });
      setPassword(""); setConfirmation(""); setCreatedAs(result.username);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(false); }
  }
  const title = createdAs ? "Your account is ready." : "Create an account";
  const description = createdAs ? `Sign in as ${createdAs} to get started.` : unavailable ?? "Travel companions see your display name. Sign in with your username.";
  return { person, setPerson, username, setUsername, password, setPassword, confirmation, setConfirmation,
    error, createdAs, busy, submit, title, description };
}
