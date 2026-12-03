"use client";
import { useEffect, useState } from "react";
import { RegisterScreen } from "@/client/register-screen";
import { errorMessage } from "@/client/api";

type JoinState = { token: string | null; message?: string; checking?: boolean };

export default function RegisterPage() {
  const [state, setState] = useState<JoinState | null>(null);
  useEffect(() => {
    let revision = 0;
    async function check() {
      const current = ++revision;
      const token = new URLSearchParams(window.location.hash.slice(1)).get("invite");
      if (token !== null && !/^[A-Za-z0-9_-]{43}$/.test(token)) {
        setState({ token, message: "This invitation is invalid." });
        return;
      }
      setState({ token, checking: true });
      try {
        const response = await fetch("/api/auth/register", {
          cache: "no-store",
          headers: token ? { "X-SplitTrip-Invite": token } : undefined,
        });
        if (!response.ok) throw new Error("Could not check registration. Reload to try again.");
        const policy = await response.json() as { mode: string; full: boolean; invitationError?: string };
        if (current !== revision) return;
        const message = policy.full ? "The instance has reached its account limit." : policy.invitationError ??
          (!token && policy.mode === "invite-only" ? "Ask the host for an invitation link." : undefined);
        setState({ token, message });
      } catch (error) {
        if (current === revision) setState({ token, message: errorMessage(error) });
      }
    }
    void check();
    window.addEventListener("hashchange", check);
    return () => { revision++; window.removeEventListener("hashchange", check); };
  }, []);
  return <RegisterScreen key={state?.token ?? "public"} token={state?.token ?? null} checking={!state || state.checking} unavailable={state?.message} />;
}
