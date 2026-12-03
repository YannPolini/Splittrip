import { aiCapabilities } from "@/lib/server/ai-provider";
import type { DatabaseSync } from "node:sqlite";
import type { NextRequest } from "next/server";
import { authenticateSession } from "@/lib/auth-store";
import { authenticationIsDisabled, SESSION_COOKIE_NAME } from "@/lib/auth";
import { readViewer } from "@/lib/server/read-viewer";
import { getDatabase } from "@/lib/database";
import { isPostcardPortrait, maxPhotoBytes, photoPrefix, validDisplayName, type AccountProfile } from "@/lib/account-profile";

import { isItemCategory, type ItemCategory } from "@/lib/item-categories";

const headers = { "Cache-Control": "private, no-store" };
function reply(body: object, status = 200) { return Response.json(body, { status, headers }); }

function takenPortraits(db: DatabaseSync, person: string) {
  return db.prepare(`SELECT DISTINCT p.photo FROM trip_members mine
    JOIN trip_members other ON other.trip_id = mine.trip_id AND other.person <> mine.person
    JOIN auth_users u ON u.person = other.person
    JOIN account_profiles p ON p.username = u.username
    WHERE mine.person = ? AND p.photo GLOB '/portraits/*'`).all(person).map(row => String(row.photo));
}

export function GET(request: NextRequest) {
  if (authenticationIsDisabled()) return reply({ user: null, authenticationDisabled: true, ai: aiCapabilities() });
  const session = authenticateSession(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!session) return reply({ error: "Sign in to see your profile." }, 401);
  if (request.nextUrl.searchParams.has("portraits")) return reply({ taken: takenPortraits(getDatabase(), session.user.person) });
  return reply(readViewer(session.user));
}

export async function PATCH(request: NextRequest) {
  const session = authenticationIsDisabled() ? null : authenticateSession(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!session) return reply({ error: "Sign in to save preferences." }, 401);
  const body = await request.json().catch(() => null);
  if (body && Object.hasOwn(body, "excludedCategories")) {
    const categories: unknown = body.excludedCategories;
    if (!Array.isArray(categories) || categories.length > 12 || !categories.every(isItemCategory))
      return reply({ error: "Choose an available split category." }, 400);
    const db = getDatabase();
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("DELETE FROM account_split_exclusions WHERE username = ?").run(session.user.username);
      const insert = db.prepare("INSERT INTO account_split_exclusions(username, category) VALUES (?, ?)");
      for (const category of new Set<ItemCategory>(categories)) insert.run(session.user.username, category);
      db.exec("COMMIT");
    } catch (error) { db.exec("ROLLBACK"); throw error; }
    return reply({ excludedCategories: categories });
  }
  if (typeof body?.showShoppingList !== "boolean") return reply({ error: "Choose whether to show the shopping list." }, 400);
  getDatabase().prepare(`INSERT INTO account_profiles(username, display_name, show_shopping_list) VALUES (?, ?, ?)
    ON CONFLICT(username) DO UPDATE SET show_shopping_list = excluded.show_shopping_list`)
    .run(session.user.username, session.user.person, Number(body.showShoppingList));
  return reply({ showShoppingList: body.showShoppingList });
}

export async function PUT(request: NextRequest) {
  const session = authenticationIsDisabled() ? null : authenticateSession(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!session) return reply({ error: "Sign in to update an account profile." }, 401);
  const reader = request.body?.getReader();
  if (!reader) return reply({ error: "Missing profile." }, 400);
  const chunks: Uint8Array[] = [];
  let length = 0;
  let profile: Partial<AccountProfile> | null;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > Math.ceil(maxPhotoBytes / 3) * 4 + 2048) {
        await reader.cancel();
        return reply({ error: "Choose a smaller photo." }, 413);
      }
      chunks.push(value);
    }
    profile = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch { return reply({ error: "Invalid profile." }, 400); }
  if (!profile || !validDisplayName(profile.displayName)) return reply({ error: "Enter a display name of up to 64 characters." }, 400);
  const photo = profile.photo;
  if (photo !== null && !isPostcardPortrait(photo)) {
    if (typeof photo !== "string" || !photo.startsWith(photoPrefix)) return reply({ error: "Choose a JPEG profile photo." }, 400);
    const bytes = Buffer.from(photo.slice(photoPrefix.length), "base64");
    if (bytes.length > maxPhotoBytes || bytes.length < 6 || !bytes.subarray(0, 3).equals(Buffer.from([255,216,255])) ||
      !bytes.subarray(-2).equals(Buffer.from([255,217])) || photo !== photoPrefix + bytes.toString("base64")) {
      return reply({ error: "Invalid profile photo." }, 400);
    }
  }
  const displayName = profile.displayName.trim();
  const db = getDatabase();
  db.exec("BEGIN IMMEDIATE");
  try {
    if (isPostcardPortrait(photo) && takenPortraits(db, session.user.person).includes(photo)) {
      const current = db.prepare("SELECT photo FROM account_profiles WHERE username = ?").get(session.user.username);
      if (current?.photo !== photo) {
        db.exec("ROLLBACK");
        return reply({ error: "Someone on one of your trips already has this portrait. Choose another character.", code: "PORTRAIT_TAKEN" }, 409);
      }
    }
    db.prepare(`INSERT INTO account_profiles(username, display_name, photo) VALUES (?, ?, ?)
      ON CONFLICT(username) DO UPDATE SET display_name = excluded.display_name, photo = excluded.photo, photo_revision = photo_revision + 1`).run(session.user.username, displayName, photo);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return reply({ profile: { displayName, photo } });
}
