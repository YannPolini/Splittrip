import { NextResponse, type NextRequest } from "next/server";
import {
  authenticationIsDisabled,
  getAuthenticationConfiguration,
  safeReturnPath,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
} from "@/lib/auth";
import {
  clearLoginFailures,
  createAuthSession,
  reserveLoginAttempt,
  setupAdministrator,
  verifyUserPassword,
} from "@/lib/auth-store";

function noStoreJson(body: object, init?: ResponseInit) {
  const response = NextResponse.json(body, init);
  response.headers.set("Cache-Control", "no-store");
  return response;
}

function tooManyAttempts(seconds: number) {
  return noStoreJson(
    { error: `Too many attempts. Try again in ${Math.ceil(seconds / 60)} min.` },
    { status: 429, headers: { "Retry-After": String(seconds) } },
  );
}

export async function POST(request: NextRequest) {
  if (authenticationIsDisabled()) return noStoreJson({ redirectTo: "/" });
  const configuration = getAuthenticationConfiguration();
  if ("error" in configuration) {
    return noStoreJson({ error: configuration.error }, { status: 503 });
  }

  let body: { action?: unknown; setupKey?: unknown; username?: unknown; password?: unknown; next?: unknown };
  try {
    body = await request.json();
  } catch {
    return noStoreJson({ error: "Enter your name and password." }, { status: 400 });
  }

  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const setup = body.action === "setup";
  const attempt = setup ? null : username;
  const { allowed, retryAfter } = reserveLoginAttempt(attempt);
  if (!allowed) return tooManyAttempts(retryAfter);

  let user;
  try {
    if (setup) {
      const result = setupAdministrator(username, password, typeof body.setupKey === "string" ? body.setupKey : "");
      if ("error" in result) {
        if (retryAfter) return tooManyAttempts(retryAfter);
        return noStoreJson({ error: result.error }, { status: 400 });
      }
      user = result.user;
    } else user = await verifyUserPassword(username, password);
  } catch (error) {
    return noStoreJson(
      { error: error instanceof Error ? error.message : "Authentication is not configured." },
      { status: 503 },
    );
  }
  if (!user) {
    if (retryAfter) return tooManyAttempts(retryAfter);
    return noStoreJson({ error: "The name or password is not correct." }, { status: 401 });
  }

  clearLoginFailures(attempt);
  const token = createAuthSession(user);
  const next = safeReturnPath(body.next);
  const redirectTo = user.mustChangePassword
    ? `/change-password?${new URLSearchParams({ next })}`
    : next;
  const response = noStoreJson({ redirectTo, user });
  const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    maxAge: SESSION_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "strict",
    secure: forwardedProtocol === "https" || request.nextUrl.protocol === "https:",
  });
  return response;
}
