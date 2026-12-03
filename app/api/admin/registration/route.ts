import { personIsAdmin } from "@/lib/server/account-role";
import { authenticatedPerson, authenticationIsDisabled } from "@/lib/auth";
import { getDatabase } from "@/lib/database";
import { adminRegistrationState, createInvitation, positiveInteger, saveSettings } from "@/lib/server/registration";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
function denied(request: Request) {
  if (authenticationIsDisabled() || personIsAdmin(getDatabase(), authenticatedPerson(request))) return null;
  return Response.json({ error: "Administrator access required." }, { status: 403, headers });
}
function invalid(error: string) { return Response.json({ error }, { status: 400, headers }); }

export function GET(request: Request) {
  return denied(request) ?? Response.json({ ...adminRegistrationState(getDatabase()), signInDisabled: authenticationIsDisabled() }, { headers });
}

export async function PUT(request: Request) {
  const forbidden = denied(request);
  if (forbidden) return forbidden;
  const body = await request.json().catch(() => null);
  if (!body || (body.mode !== "open" && body.mode !== "invite-only") ||
      (body.accountLimit !== null && !positiveInteger(body.accountLimit))) {
    return invalid("Choose a registration mode and a positive whole-number account limit, or leave the limit empty.");
  }
  const db = getDatabase();
  saveSettings(db, body.mode, body.accountLimit);
  return Response.json(adminRegistrationState(db), { headers });
}

export async function POST(request: Request) {
  const forbidden = denied(request);
  if (forbidden) return forbidden;
  const body = await request.json().catch(() => null);
  if (typeof body?.label !== "string" || !body.label.trim() || body.label.trim().length > 80 ||
      !positiveInteger(body.maxUses) || !positiveInteger(body.expiresAt) ||
      body.expiresAt <= Date.now() || body.expiresAt > 8640000000000000) {
    return invalid("Enter an invitation name, a positive use limit and a future expiration.");
  }
  const db = getDatabase();
  const token = createInvitation(db, body.label.trim(), body.maxUses, body.expiresAt);
  return Response.json({ ...adminRegistrationState(db), token }, { status: 201, headers });
}

export async function DELETE(request: Request) {
  const forbidden = denied(request);
  if (forbidden) return forbidden;
  const body = await request.json().catch(() => null);
  if (!positiveInteger(body?.id)) return invalid("Choose an invitation.");
  const db = getDatabase();
  const result = db.prepare("UPDATE registration_invites SET revoked = 1 WHERE id = ?").run(body.id);
  if (!result.changes) return Response.json({ error: "Invitation not found." }, { status: 404, headers });
  return Response.json(adminRegistrationState(db), { headers });
}
