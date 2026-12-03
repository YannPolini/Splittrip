import type { DatabaseSync } from "node:sqlite";
import { itemEmojis } from "@/lib/item-emojis";
import type { Person, ShoppingListItem } from "@/lib/model";
import { insertActivityEntries } from "@/lib/server/activity-repository";

type ShoppingListItemRow = {
  id: number;
  item_text: string;
  emoji: string | null;
  emoji_pending: number;
  created_at: string;
  created_by: Person | null;
  completed_at: string | null;
  completed_by: Person | null;
};

function rowToShoppingItem(row: ShoppingListItemRow): ShoppingListItem {
  return {
    id: row.id,
    text: row.item_text,
    emoji: row.emoji,
    ...(row.emoji_pending ? { emojiPending: true } : {}),
    createdAt: row.created_at,
    addedBy: row.created_by,
    completedAt: row.completed_at,
    completedBy: row.completed_by,
  };
}

export function readShoppingListFromDatabase(db: DatabaseSync, tripId: string): ShoppingListItem[] {
  const rows = db.prepare(`SELECT id, item_text, emoji, emoji_pending, created_at, created_by, completed_at, completed_by
    FROM shopping_items WHERE trip_id = ?
    ORDER BY completed_at IS NOT NULL, COALESCE(completed_at, created_at) DESC, id DESC`).all(tripId) as ShoppingListItemRow[];
  return rows.map(rowToShoppingItem);
}

function validateIcon(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value !== "string" || !Object.hasOwn(itemEmojis, value)) throw new Error("Choose an icon from the list.");
  return value;
}

export function updateShoppingItemIcon(db: DatabaseSync, tripId: string, id: number, emoji: unknown) {
  const row = db.prepare(`UPDATE shopping_items SET emoji = ?, emoji_pending = 0 WHERE trip_id = ? AND id = ?
    RETURNING id, item_text, emoji, emoji_pending, created_at, created_by, completed_at, completed_by`)
    .get(validateIcon(emoji), tripId, id) as ShoppingListItemRow | undefined;
  return row && rowToShoppingItem(row);
}

export function applySuggestedShoppingIcon(db: DatabaseSync, tripId: string, id: number, emoji: string) {
  db.prepare("UPDATE shopping_items SET emoji = ?, emoji_pending = 0 WHERE trip_id = ? AND id = ? AND emoji_pending = 1")
    .run(validateIcon(emoji), tripId, id);
}

export function shoppingItemText(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > 200) throw new Error("Shopping item must be between 1 and 200 characters.");
  return text;
}

export function addShoppingItemToDatabase(
  db: DatabaseSync,
  text: string,
  actor: Person | null = null,
  tripId: string,
  icon?: unknown,
  emojiPending = false,
): ShoppingListItem {
  const emoji = validateIcon(icon);
  const itemText = shoppingItemText(text);
  const createdAt = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = db.prepare("INSERT INTO shopping_items(trip_id, item_text, emoji, emoji_pending, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)")
      .run(tripId, itemText, emoji, Number(emojiPending), createdAt, actor);
    insertActivityEntries(db, [{
      action: "shopping_item_added",
      summary: `Added ${itemText} to the shopping list.`,
      receiptId: null,
      receiptName: null,
      affectedPeople: [],
    }], actor, createdAt, tripId);
    db.exec("COMMIT");
    return {
      id: Number(result.lastInsertRowid),
      text: itemText,
      ...(emojiPending ? { emojiPending: true } : {}),
      emoji,
      createdAt,
      addedBy: actor,
      completedAt: null,
      completedBy: null,
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function deleteShoppingItem(db: DatabaseSync, id: number, actor: Person | null, tripId: string) {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Invalid shopping item.");
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db.prepare("DELETE FROM shopping_items WHERE id = ? AND trip_id = ? RETURNING item_text")
      .get(id, tripId) as { item_text: string } | undefined;
    if (row) {
      insertActivityEntries(db, [{
        action: "shopping_item_deleted",
        summary: `Deleted ${row.item_text} from the shopping list.`,
        receiptId: null, receiptName: null, affectedPeople: [],
      }], actor, undefined, tripId);
    }
    db.exec("COMMIT");
    return { deletedId: id };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function completeShoppingItemInDatabase(db: DatabaseSync, id: number, actor: Person | null = null, tripId: string) {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Invalid shopping item.");
  db.exec("BEGIN IMMEDIATE");
  try {
    const item = db.prepare(`SELECT id, item_text, emoji, emoji_pending, created_at, created_by, completed_at, completed_by
      FROM shopping_items WHERE id = ? AND trip_id = ?`).get(id, tripId) as ShoppingListItemRow | undefined;
    const completedAt = new Date().toISOString();
    const result = db.prepare(`UPDATE shopping_items SET completed_at = ?, completed_by = ?
      WHERE id = ? AND trip_id = ? AND completed_at IS NULL`).run(completedAt, actor, id, tripId);
    if (result.changes && item) {
      insertActivityEntries(db, [{
        action: "shopping_item_completed",
        summary: `Completed ${item.item_text} on the shopping list.`,
        receiptId: null,
        receiptName: null,
        affectedPeople: [],
      }], actor, completedAt, tripId);
    }
    db.exec("COMMIT");
    return {
      completed: Boolean(result.changes),
      item: item && result.changes ? { ...rowToShoppingItem(item), completedAt, completedBy: actor } : undefined,
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function reopenShoppingItemInDatabase(db: DatabaseSync, id: number, actor: Person | null = null, tripId: string) {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Invalid shopping item.");
  db.exec("BEGIN IMMEDIATE");
  try {
    const item = db.prepare(`SELECT id, item_text, emoji, emoji_pending, created_at, created_by, completed_at, completed_by
      FROM shopping_items WHERE id = ? AND trip_id = ?`).get(id, tripId) as ShoppingListItemRow | undefined;
    const result = db.prepare(`UPDATE shopping_items SET completed_at = NULL, completed_by = NULL
      WHERE id = ? AND trip_id = ? AND completed_at IS NOT NULL`).run(id, tripId);
    if (result.changes && item) {
      insertActivityEntries(db, [{
        action: "shopping_item_reopened",
        summary: `Reopened ${item.item_text} on the shopping list.`,
        receiptId: null,
        receiptName: null,
        affectedPeople: [],
      }], actor, undefined, tripId);
    }
    db.exec("COMMIT");
    return {
      reopened: Boolean(result.changes),
      item: item && result.changes ? { ...rowToShoppingItem(item), completedAt: null, completedBy: null } : undefined,
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
