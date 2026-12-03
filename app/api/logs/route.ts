import type { NextRequest } from "next/server";
import { readActivityLogs } from "@/lib/database";
import { getDatabase } from "@/lib/database";
import { tripErrorResponse, tripForRequest } from "@/lib/server/trip-request";

export const dynamic = "force-dynamic";

const jsonHeaders = {
  "Cache-Control": "private, no-store",
  "Content-Type": "application/json; charset=utf-8",
};

export async function GET(request: NextRequest) {
  try {
    const db = getDatabase();
    const { trip } = tripForRequest(db, request);
    return Response.json({ entries: readActivityLogs(db, 1_000, trip.id) }, { headers: jsonHeaders });
  } catch (error) {
    return tripErrorResponse(error) ?? Response.json({ error: "Unable to load history." }, { status: 400, headers: jsonHeaders });
  }
}
