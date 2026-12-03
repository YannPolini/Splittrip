import { personIsAdmin } from "@/lib/server/account-role";
import { getDatabase } from "@/lib/database";
import { authenticatedPerson, authenticationIsDisabled } from "@/lib/auth";
import {
  createManualDatabaseSnapshot,
  databaseSnapshotStatus,
  deleteDatabaseSnapshot,
  listDatabaseSnapshots,
} from "@/lib/database";

export const dynamic = "force-dynamic";

const jsonHeaders = {
  "Cache-Control": "private, no-store",
  "Content-Type": "application/json; charset=utf-8",
};

function adminDenied(request: Request) {
  if (authenticationIsDisabled() || personIsAdmin(getDatabase(), authenticatedPerson(request))) return null;
  return Response.json(
    { error: "Administrator access required." },
    { status: 403, headers: jsonHeaders },
  );
}

export async function GET(request: Request) {
  const denied = adminDenied(request);
  if (denied) return denied;
  return Response.json(
    { status: databaseSnapshotStatus(), snapshots: listDatabaseSnapshots() },
    { headers: jsonHeaders },
  );
}

export async function DELETE(request: Request) {
  const denied = adminDenied(request);
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  try {
    await deleteDatabaseSnapshot(typeof body?.name === "string" ? body.name : "");
    return GET(request);
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not delete the snapshot." }, { status: 400, headers: jsonHeaders });
  }
}

export async function POST(request: Request) {
  const denied = adminDenied(request);
  if (denied) return denied;
  try {
    await createManualDatabaseSnapshot();
    return Response.json(
      { status: databaseSnapshotStatus(), snapshots: listDatabaseSnapshots() },
      { status: 201, headers: jsonHeaders },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to create the snapshot.";
    return Response.json({ error: message }, { status: 500, headers: jsonHeaders });
  }
}
