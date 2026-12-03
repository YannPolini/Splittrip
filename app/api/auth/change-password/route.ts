import { NextResponse, type NextRequest } from "next/server";
import { safeReturnPath, SESSION_COOKIE_NAME, SESSION_MAX_AGE_SECONDS } from "@/lib/auth";
import { authenticateSession, changeUserPassword, createAuthSession } from "@/lib/auth-store";

export async function POST(request: NextRequest) {
  const currentToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = authenticateSession(currentToken);
  if (!session) {
    return NextResponse.json(
      { error: "Your session has expired. Sign in again." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: { currentPassword?: unknown; newPassword?: unknown; next?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Enter your current and new password." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const result = await changeUserPassword(
    session.user.username,
    typeof body.currentPassword === "string" ? body.currentPassword : "",
    typeof body.newPassword === "string" ? body.newPassword : "",
  );
  if ("error" in result) {
    return NextResponse.json(result, {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const token = createAuthSession(result.user);
  const response = NextResponse.json(
    { redirectTo: safeReturnPath(body.next), user: result.user },
    { headers: { "Cache-Control": "no-store" } },
  );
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
