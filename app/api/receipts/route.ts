import type { NextRequest } from "next/server";
import { ensureScheduledDatabaseSnapshot, getDatabase, readSnapshot, saveSnapshot } from "@/lib/database";
import type { Receipt } from "@/lib/model";
import { requestedTripId, tripErrorResponse, tripForRequest } from "@/lib/server/trip-request";

export const dynamic = "force-dynamic";

const jsonHeaders = {
  "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8",
};
const MAX_SNAPSHOT_BYTES = 4_000_000;

export async function GET(request: NextRequest) {
  try {
    const db = getDatabase();
    const { trip } = tripForRequest(db, request);
    return Response.json(readSnapshot(db, trip.id), { headers: jsonHeaders });
  } catch (error) {
    return tripErrorResponse(error) ?? Response.json({ error: "Unable to load the trip." }, { status: 400, headers: jsonHeaders });
  }
}

export async function PUT(request: NextRequest) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_SNAPSHOT_BYTES) {
    return Response.json({ error: "Snapshot is too large." }, { status: 413, headers: jsonHeaders });
  }

  try {
    const db = getDatabase();
    const { trip, actor } = tripForRequest(db, request);
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_SNAPSHOT_BYTES) {
      return Response.json({ error: "Snapshot is too large." }, { status: 413, headers: jsonHeaders });
    }
    const body = JSON.parse(rawBody) as {
      expectedRevision?: number;
      receipts?: Receipt[];
      baseReceipts?: Receipt[];
    };
    if (!Number.isSafeInteger(body.expectedRevision) || !Array.isArray(body.receipts)) {
      return Response.json({ error: "Invalid snapshot request." }, { status: 400, headers: jsonHeaders });
    }
    const result = saveSnapshot(
      db,
      body.receipts,
      body.expectedRevision!,
      Array.isArray(body.baseReceipts) ? body.baseReceipts : undefined,
      actor,
      trip.id,
    );
    try {
      await ensureScheduledDatabaseSnapshot();
    } catch (error) {
      console.error("The scheduled database snapshot could not be created after a successful save.", error);
    }
    return Response.json(result, { headers: jsonHeaders });
  } catch (error) {
    const tripError = tripErrorResponse(error);
    if (tripError) return tripError;
    if (error instanceof Error && error.name === "RevisionConflict") {
      return Response.json(
        {
          error: error.message,
          conflictIds: (error as Error & { conflictIds?: string[] }).conflictIds ?? [],
          snapshot: readSnapshot(getDatabase(), requestedTripId(request)),
        },
        { status: 409, headers: jsonHeaders },
      );
    }
    const message = error instanceof Error ? error.message : "Unable to save the snapshot.";
    return Response.json({ error: message }, { status: 400, headers: jsonHeaders });
  }
}
