import { readLogPattern } from "@/lib/server/log-pattern";
import { matchesLogPattern } from "@/lib/spin-unlock";
import { NextResponse } from "next/server";
import { authenticationIsDisabled } from "@/lib/auth";
import {
  createLogsAccessToken,
  DEVELOPMENT_LOGS_IDENTITY,
  LOGS_ACCESS_COOKIE_NAME,
  LOGS_ACCESS_MAX_AGE_SECONDS,
  logsAccessCookieIsSecure,
} from "@/lib/logs-access";

export async function POST(request: Request) {
  const identity = authenticationIsDisabled()
    ? DEVELOPMENT_LOGS_IDENTITY
    : request.headers.get("x-splittrip-user");
  if (!identity) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!matchesLogPattern(body?.sequence, readLogPattern())) {
    return NextResponse.json({ unlocked: false }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const response = NextResponse.json({ unlocked: true });
  response.headers.set("Cache-Control", "private, no-store");
  response.cookies.set(LOGS_ACCESS_COOKIE_NAME, createLogsAccessToken(identity), {
    httpOnly: true,
    maxAge: LOGS_ACCESS_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "strict",
    secure: logsAccessCookieIsSecure(request),
  });
  return response;
}
