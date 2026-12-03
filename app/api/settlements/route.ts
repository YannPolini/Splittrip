import type { NextRequest } from "next/server";
import {
  ensureScheduledDatabaseSnapshot,
  getDatabase,
  recordSettlementPayment,
  removeSettlementPayment,
} from "@/lib/database";
import type { Person } from "@/lib/model";
import { tripErrorResponse, tripForRequest } from "@/lib/server/trip-request";

export const dynamic = "force-dynamic";

const jsonHeaders = {
  "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8",
};

function errorResponse(error: unknown) {
  const message = error instanceof Error ? error.message : "Unable to update the settlement payment.";
  const status = error instanceof Error && error.name === "SettlementPaymentAuthorizationError" ? 403 : 400;
  return Response.json({ error: message }, { status, headers: jsonHeaders });
}

async function snapshotAfterPaymentChange() {
  try {
    await ensureScheduledDatabaseSnapshot();
  } catch (error) {
    console.error("The scheduled database snapshot could not be created after updating a settlement.", error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const db = getDatabase();
    const { trip, actor } = tripForRequest(db, request);
    const body = await request.json() as {
      to?: Person;
      cents?: number;
    };
    if (!body.to || !Number.isSafeInteger(body.cents)) {
      return Response.json({ error: "Invalid settlement payment request." }, { status: 400, headers: jsonHeaders });
    }
    const result = recordSettlementPayment(
      db,
      { to: body.to, cents: body.cents! },
      actor,
      trip.id,
    );
    await snapshotAfterPaymentChange();
    return Response.json(result, { headers: jsonHeaders });
  } catch (error) {
    return tripErrorResponse(error) ?? errorResponse(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const db = getDatabase();
    const { trip, actor } = tripForRequest(db, request);
    const body = await request.json() as { id?: number };
    const result = removeSettlementPayment(db, body.id ?? 0, actor, trip.id);
    if (!result.removed) {
      return Response.json({ error: "Recorded payment not found." }, { status: 404, headers: jsonHeaders });
    }
    await snapshotAfterPaymentChange();
    return Response.json(result, { headers: jsonHeaders });
  } catch (error) {
    return tripErrorResponse(error) ?? errorResponse(error);
  }
}
