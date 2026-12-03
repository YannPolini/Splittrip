import type { NextRequest } from "next/server";
import { getDatabase } from "@/lib/database";
import { isItemCategory } from "@/lib/item-categories";
import { classifyItem, defaultParticipants } from "@/lib/server/receipt-categories";
import { tripErrorResponse, tripForRequest } from "@/lib/server/trip-request";

export async function POST(request: NextRequest) {
  try {
    const db = getDatabase();
    tripForRequest(db, request);
    const body = await request.json().catch(() => null);
    if (!body || typeof body.name !== "string" || !body.name.trim() || body.name.length > 2010 ||
        (body.category !== undefined && !isItemCategory(body.category))) {
      return Response.json({ error: "Choose an item name and a valid category." }, { status: 400 });
    }
    const { category, emoji } = body.category ? { category: body.category, emoji: null }
      : await classifyItem(body.name, body.suggestEmoji === true);
    const { trip } = tripForRequest(db, request);
    return Response.json({ category, ...(body.suggestEmoji === true ? { emoji } : {}), included: category ? defaultParticipants(db, trip.id, trip.members, category) : trip.members },
      { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { const denied = tripErrorResponse(error); if (denied) return denied; throw error; }
}
