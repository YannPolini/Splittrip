import type { DatabaseSync } from "node:sqlite";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import { authenticateSession } from "@/lib/auth-store";
import { requireTripAccess, TripAccessError } from "@/lib/server/trip-repository";

export function requestedTripId(request: Request) {
  const value = new URL(request.url).searchParams.get("tripId")?.trim();
  if (!value) throw new TripAccessError("Select a trip.", 400);
  return value;
}

export function requireTripPerson(token: string | undefined, db: DatabaseSync) {
  const session = authenticateSession(token, db);
  if (!session) throw new TripAccessError("Authentication required.", 401);
  if (session.user.mustChangePassword) throw new TripAccessError("Password change required.", 403);
  return session.user.person;
}

export function tripForRequest(db: DatabaseSync, request: NextRequest) {
  const actor = requireTripPerson(request.cookies.get(SESSION_COOKIE_NAME)?.value, db);
  return { actor, trip: requireTripAccess(db, requestedTripId(request), actor) };
}

export function tripErrorResponse(error: unknown) {
  if (error instanceof TripAccessError) return Response.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "private, no-store" } });
  return null;
}
