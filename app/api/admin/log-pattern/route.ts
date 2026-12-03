import { personIsAdmin } from "@/lib/server/account-role";
import { getDatabase } from "@/lib/database";
import { authenticationIsDisabled, authenticatedPerson } from "@/lib/auth";
import { readLogPattern, saveLogPattern } from "@/lib/server/log-pattern";
import { isLogPattern } from "@/lib/spin-unlock";

const headers = { "Cache-Control": "private, no-store" };
function allowed(request: Request) {
  return authenticationIsDisabled() || personIsAdmin(getDatabase(), authenticatedPerson(request));
}
export function GET(request: Request) {
  if (!allowed(request)) return Response.json({ error: "Administrator access required." }, { status: 403, headers });
  return Response.json({ pattern: readLogPattern() }, { headers });
}

export async function PUT(request: Request) {
  if (!allowed(request)) return Response.json({ error: "Administrator access required." }, { status: 403, headers });
  const body = await request.json().catch(() => null);
  if (!isLogPattern(body?.pattern)) return Response.json({ error: "Choose between 1 and 12 spins." }, { status: 400, headers });
  saveLogPattern(body.pattern);
  return Response.json({ pattern: body.pattern }, { headers });
}
