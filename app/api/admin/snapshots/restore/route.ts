import { personIsAdmin } from "@/lib/server/account-role";
import { getDatabase } from "@/lib/database";
import { authenticatedPerson, authenticationIsDisabled } from "@/lib/auth";
import { restoreDatabaseSnapshot } from "@/lib/database";

export const dynamic = "force-dynamic";

const jsonHeaders = {
  "Cache-Control": "private, no-store",
  "Content-Type": "application/json; charset=utf-8",
};

export async function POST(request: Request) {
  if (!authenticationIsDisabled() && !personIsAdmin(getDatabase(), authenticatedPerson(request))) {
    return Response.json(
      { error: "Administrator access required." },
      { status: 403, headers: jsonHeaders },
    );
  }
  try {
    const body = await request.json() as { name?: string };
    if (!body.name) {
      return Response.json({ error: "Select a snapshot to restore." }, { status: 400, headers: jsonHeaders });
    }
    const result = await restoreDatabaseSnapshot(body.name);
    return Response.json(result, { headers: jsonHeaders });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to restore the snapshot.";
    const status = /not found|invalid/i.test(message) ? 400 : 500;
    return Response.json({ error: message }, { status, headers: jsonHeaders });
  }
}
