import { registerAccount } from "@/lib/auth-store";
import { authenticationIsDisabled, getAuthenticationConfiguration } from "@/lib/auth";
import { getDatabase } from "@/lib/database";
import { registrationEligibility } from "@/lib/server/registration";

import { publicRegistrationState } from "@/lib/server/public-registration";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

export function GET(request: Request) {
  const db = getDatabase();
  const token = request.headers.get("x-splittrip-invite");
  const eligibility = token === null ? null : registrationEligibility(db, token);
  return Response.json({
    ...publicRegistrationState(db),
    ...(eligibility && "error" in eligibility ? { invitationError: eligibility.error } : {}),
  }, { headers });
}

export async function POST(request: Request) {
  if (authenticationIsDisabled() || "error" in getAuthenticationConfiguration()) {
    return Response.json({ error: "The host must enable sign-in before accepting registrations." }, { status: 503, headers });
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.person !== "string" || typeof body.username !== "string" || typeof body.password !== "string" ||
      (body.token != null && typeof body.token !== "string")) {
    return Response.json({ error: "Enter a display name, username and password." }, { status: 400, headers });
  }
  const result = await registerAccount(body.person, body.username, body.password, body.token ?? null);
  if ("error" in result) return Response.json({ error: result.error }, { status: 400, headers });
  return Response.json({ username: result.user.username }, { status: 201, headers });
}
