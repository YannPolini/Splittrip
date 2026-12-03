import { chooseValue } from "@/lib/server/ai-provider";
import { tripEmojis } from "@/lib/item-emojis";
import { tripState } from "@/lib/server/trip-library";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import { requireTripPerson, tripErrorResponse } from "@/lib/server/trip-request";
import { createManualDatabaseSnapshot, getDatabase } from "@/lib/database";
import {
  canDeleteTrip,
  createTrip,
  tripName,
  deleteTrip,
  requireTripAccess,
  TripAccessError,
} from "@/lib/server/trip-repository";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

const emojiQuestion = {
  name: "trip_emoji", type: "choice",
  instructions: "Choose an emoji for this trip based on its name, destination or activities. Choose luggage for an unspecified trip.",
  choices: Object.keys(tripEmojis).map(value => ({ value })),
};

function requestPerson(request: NextRequest) {
  return requireTripPerson(request.cookies.get(SESSION_COOKIE_NAME)?.value, getDatabase());
}

export function GET(request: NextRequest) {
  try {
    return Response.json(tripState(requestPerson(request)), { headers });
  } catch (error) {
    const denied = tripErrorResponse(error);
    if (denied) return denied;
    throw error;
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json() as { name?: unknown; members?: unknown; cover?: unknown; currency?: unknown; emoji?: unknown };
    const members = Array.isArray(body.members)
      ? body.members.filter((member): member is string => typeof member === "string")
      : [];
    const actor = requestPerson(request);
    const name = tripName(body.name);
    // Resolve the initial icon before insertion so a later manual edit always wins.
    const emoji = body.emoji === undefined ? await chooseValue(name, emojiQuestion, 2500) : body.emoji;
    const trip = createTrip(getDatabase(), {
      name,
      emoji,
      members,
      createdBy: actor,
      cover: body.cover,
      currency: body.currency,
    });
    return Response.json({ ...tripState(actor), trip }, { status: 201, headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to create the trip.";
    return tripErrorResponse(error) ?? Response.json({ error: message }, { status: 400, headers });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { tripId, emoji } = await request.json();
    if (typeof tripId !== "string" || (emoji !== null && (typeof emoji !== "string" || !Object.hasOwn(tripEmojis, emoji)))) {
      return Response.json({ error: "Choose a trip and a supported emoji." }, { status: 400, headers });
    }
    const db = getDatabase();
    const trip = requireTripAccess(db, tripId, requestPerson(request));
    db.prepare("UPDATE trips SET emoji = ? WHERE id = ?").run(emoji, trip.id);
    return Response.json({ emoji }, { headers });
  } catch (error) {
    return Response.json({ error: error instanceof TripAccessError ? error.message : "Unable to update trip emoji." },
      { status: error instanceof TripAccessError ? error.status : 400, headers });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const body = await request.json() as { tripId?: unknown; confirmation?: unknown };
    if (typeof body.tripId !== "string" || typeof body.confirmation !== "string") {
      return Response.json({ error: "Choose a trip and type its name to confirm deletion." }, { status: 400, headers });
    }

    const db = getDatabase();
    const actor = requestPerson(request);
    const trip = requireTripAccess(db, body.tripId, actor);
    if (!canDeleteTrip(db, trip, actor)) {
      return Response.json({ error: "Only the person who created this trip can delete it." }, { status: 403, headers });
    }
    if (body.confirmation !== trip.name) {
      return Response.json({ error: "Type the trip name exactly to confirm deletion." }, { status: 400, headers });
    }

    // Never remove trip data unless a restorable full-database snapshot succeeded first.
    await createManualDatabaseSnapshot();
    const deletedTrip = deleteTrip(db, {
      tripId: body.tripId,
      confirmation: body.confirmation,
      actor,
    });
    return Response.json({
      ...tripState(actor),
      deletedTrip: { id: deletedTrip.id, name: deletedTrip.name },
      safetySnapshotCreated: true,
    }, { headers });
  } catch (error) {
    const status = error instanceof TripAccessError ? error.status : 500;
    const message = error instanceof TripAccessError
      ? error.message
      : "The safety snapshot could not be created, so the trip was not deleted.";
    return Response.json({ error: message }, { status, headers });
  }
}
