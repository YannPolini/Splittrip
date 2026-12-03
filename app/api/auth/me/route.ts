import { type NextRequest } from "next/server";
import { authenticationIsDisabled, SESSION_COOKIE_NAME } from "@/lib/auth";
import { authenticateSession } from "@/lib/auth-store";

export async function GET(request: NextRequest) {
  if (authenticationIsDisabled()) {
    return Response.json({ user: null, authenticationDisabled: true }, { headers: { "Cache-Control": "no-store" } });
  }
  const session = authenticateSession(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!session) {
    return Response.json(
      { error: "Authentication required." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  return Response.json(
    { user: session.user },
    { headers: { "Cache-Control": "no-store" } },
  );
}
