import { aiProvider } from "@/lib/server/ai-provider";
import { after, type NextRequest } from "next/server";
import { suggestShoppingEmoji } from "@/lib/server/shopping-emoji";
import { applySuggestedShoppingIcon, deleteShoppingItem, shoppingItemText, updateShoppingItemIcon } from "@/lib/server/shopping-repository";
import {
  addShoppingItem,
  completeShoppingItem,
  ensureScheduledDatabaseSnapshot,
  getDatabase,
  readShoppingList,
  reopenShoppingItem,
} from "@/lib/database";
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
    return Response.json({ items: readShoppingList(db, trip.id) }, { headers: jsonHeaders });
  } catch (error) {
    return tripErrorResponse(error) ?? Response.json({ error: "Unable to load the shopping list." }, { status: 400, headers: jsonHeaders });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const db = getDatabase();
    const { trip, actor } = tripForRequest(db, request);
    const body = await request.json() as { id?: number; emoji?: unknown };
    const result = Object.hasOwn(body, "emoji")
      ? { item: updateShoppingItemIcon(db, trip.id, body.id ?? 0, body.emoji) }
      : reopenShoppingItem(db, body.id ?? 0, actor, trip.id);
    if (!result.item) {
      return Response.json({ error: "Shopping item not found." }, { status: 404, headers: jsonHeaders });
    }
    try {
      await ensureScheduledDatabaseSnapshot();
    } catch (error) {
      console.error("The scheduled database snapshot could not be created after updating a shopping item.", error);
    }
    return Response.json(result, { headers: jsonHeaders });
  } catch (error) {
    const tripError = tripErrorResponse(error);
    if (tripError) return tripError;
    const message = error instanceof Error ? error.message : "Unable to reopen the shopping item.";
    return Response.json({ error: message }, { status: 400, headers: jsonHeaders });
  }
}

export async function POST(request: NextRequest) {
  try {
    const db = getDatabase();
    const { trip, actor } = tripForRequest(db, request);
    const body = await request.json() as { text?: string; emoji?: unknown };
    const text = shoppingItemText(body.text);
    const deferred = Boolean(aiProvider("text")) && body.emoji === undefined && request.nextUrl.searchParams.get("deferEmoji") === "1";
    const emoji = body.emoji === undefined && !deferred ? await suggestShoppingEmoji(text) : body.emoji;
    const item = addShoppingItem(db, text, actor, trip.id, emoji, deferred);
    if (deferred) {
      after(async () => {
        const suggestion = await suggestShoppingEmoji(text);
        applySuggestedShoppingIcon(db, trip.id, item.id, suggestion);
        await ensureScheduledDatabaseSnapshot();
      });
      return Response.json({ item }, { status: 201, headers: jsonHeaders });
    }
    try {
      await ensureScheduledDatabaseSnapshot();
    } catch (error) {
      console.error("The scheduled database snapshot could not be created after adding a shopping item.", error);
    }
    return Response.json({ item }, { status: 201, headers: jsonHeaders });
  } catch (error) {
    const tripError = tripErrorResponse(error);
    if (tripError) return tripError;
    const message = error instanceof Error ? error.message : "Unable to add the shopping item.";
    return Response.json({ error: message }, { status: 400, headers: jsonHeaders });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const db = getDatabase();
    const { trip, actor } = tripForRequest(db, request);
    const body = await request.json() as { id?: number; permanent?: boolean };
    const result = body.permanent === true
      ? deleteShoppingItem(db, body.id ?? 0, actor, trip.id)
      : completeShoppingItem(db, body.id ?? 0, actor, trip.id);
    if ("completed" in result && !result.completed) {
      return Response.json({ error: "Shopping item not found." }, { status: 404, headers: jsonHeaders });
    }
    try {
      await ensureScheduledDatabaseSnapshot();
    } catch (error) {
      console.error("The scheduled database snapshot could not be created after removing or completing a shopping item.", error);
    }
    return Response.json(result, { headers: jsonHeaders });
  } catch (error) {
    const tripError = tripErrorResponse(error);
    if (tripError) return tripError;
    const message = error instanceof Error ? error.message : "Unable to update the shopping item.";
    return Response.json({ error: message }, { status: 400, headers: jsonHeaders });
  }
}
