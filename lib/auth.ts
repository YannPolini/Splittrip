import type { Person } from "@/lib/model";

export const SESSION_COOKIE_NAME = "splittrip_session";
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export function authenticationIsDisabled() {
  return (
    process.env.SPLITTRIP_AUTH_DISABLED === "1" ||
    (process.env.NODE_ENV !== "production" &&
      !process.env.SPLITTRIP_SESSION_SECRET)
  );
}

export function personFromHeaders(headers: Pick<Headers, "get">): Person | null {
  if (authenticationIsDisabled()) return null;
  const encoded = headers.get("x-splittrip-person");
  const person = encoded ? decodeURIComponent(encoded) : null;
  return person && person.length <= 100 ? person : null;
}

export function authenticatedPerson(request: Request): Person | null {
  return personFromHeaders(request.headers);
}

export function getAuthenticationConfiguration() {
  const sessionSecret = process.env.SPLITTRIP_SESSION_SECRET ?? "";
  if (sessionSecret.length < 32) {
    return { error: "SPLITTRIP_SESSION_SECRET must contain at least 32 characters." } as const;
  }
  return { sessionSecret } as const;
}

export function safeReturnPath(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return "/";
  try {
    const url = new URL(value, "https://splittrip.local");
    if (
      url.origin !== "https://splittrip.local" ||
      url.pathname === "/login" ||
      url.pathname === "/change-password"
    ) return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}
