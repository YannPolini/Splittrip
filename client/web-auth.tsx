"use client";
import { finishSessionChange } from "./web-session";
import { AuthScreen, type Registration } from "./auth-screen";

export function WebAuth({ change = false, initialRegistration }: { change?: boolean; initialRegistration?: Registration }) {
  return <AuthScreen change={change} initialRegistration={initialRegistration}
    next={() => new URLSearchParams(window.location.search).get("next") ?? "/trips"}
    onSuccess={finishSessionChange} />;
}
