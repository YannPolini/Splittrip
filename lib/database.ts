import { money, type TripCurrency } from "./currency";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { isItemCategory, type ItemCategory } from "@/lib/item-categories";
import { itemEmojis } from "@/lib/item-emojis";
import { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import {
  DEFAULT_RECEIPT_EMOJI,
  type Item,
  type Person,
  type Receipt,
  type ReceiptImage,
  type ReceiptSnapshot,
  type SettlementPayment,
} from "@/lib/model";
import {
  peopleAffectedByReceipt,
  receiptActivityChanges,
} from "@/lib/activity-log";
import { mergeReceiptSnapshots } from "@/lib/snapshot-merge";
import {
  cleanupOrphanedPendingReceiptImages,
  initializeDatabaseSchema,
} from "@/lib/server/database-schema";
import {
  insertActivityEntries,
  readActivityLogsFromDatabase,
} from "@/lib/server/activity-repository";
import {
  addShoppingItemToDatabase,
  completeShoppingItemInDatabase,
  readShoppingListFromDatabase,
  reopenShoppingItemInDatabase,
} from "@/lib/server/shopping-repository";
import {
  readReceiptScanUsageFromDatabase,
  reserveReceiptScanInDatabase,
} from "@/lib/server/scan-usage-repository";
import { createDatabaseSnapshotService } from "@/lib/server/database-snapshot-service";
import { getTripById } from "@/lib/server/trip-repository";

type ReceiptRow = {
  id: string;
  emoji: string | null;
  merchant: string;
  receipt_date: string;
  payer: Person | null;
  total_cents: number;
  note: string;
  needs_review: number;
  locked: number;
  updated_at: string;
  updated_by: Person | null;
  image_file_name: string | null;
  image_mime_type: ReceiptImage["mimeType"] | null;
  image_byte_size: number | null;
  image_updated_at: string | null;
};

type ReceiptImageRow = {
  receipt_id: string;
  file_name: string;
  mime_type: ReceiptImage["mimeType"];
  byte_size: number;
  image_bytes: Uint8Array;
  updated_at: string;
};

type ItemRow = {
  category: ItemCategory | null;
  use_category_defaults: number;
  id: string;
  receipt_id: string;
  original_name: string;
  english_name: string;
  emoji: string | null;
  quantity: number;
  unit_cents: number;
  total_cents: number;
  split_mode: "equal" | "custom" | "units";
  deleted: number;
};

type AllocationRow = {
  item_id: string;
  person: Person;
  included: number;
  percentage: number;
  units: number;
};

type SettlementPaymentRow = {
  id: number;
  from_person: Person;
  to_person: Person;
  cents: number;
  paid_at: string;
  recorded_by: Person | null;
};

let database: DatabaseSync | undefined;

function databasePath() {
  return process.env.SPLITTRIP_DB_PATH ?? join(process.cwd(), "data", "splittrip.sqlite");
}

function closeCurrentDatabase() {
  database?.close();
  database = undefined;
}

function currentRevision(db: DatabaseSync, tripId: string) {
  const row = db.prepare("SELECT value FROM trip_revisions WHERE trip_id = ?").get(tripId) as
    | { value: number }
    | undefined;
  return Number(row?.value ?? 0);
}

function setRevision(db: DatabaseSync, tripId: string, revision: number) {
  db.prepare(`INSERT INTO trip_revisions(trip_id, value) VALUES (?, ?)
    ON CONFLICT(trip_id) DO UPDATE SET value = excluded.value`).run(tripId, revision);
}

const databaseSnapshots = createDatabaseSnapshotService({
  closeDatabase: closeCurrentDatabase,
  databasePath,
  getDatabase: () => getDatabase(),
  getRevision: (db) => {
    const row = db.prepare("SELECT COALESCE(MAX(value), 0) AS value FROM trip_revisions").get() as { value: number };
    return row.value;
  },
});

export function getDatabase() {
  if (database) return database;
  const path = databasePath();
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    initializeDatabaseSchema(db);
    database = db;
  } catch (error) {
    db.close();
    throw error;
  }
  databaseSnapshots.startScheduler();
  return database;
}

export function readSnapshot(db = getDatabase(), tripId: string): ReceiptSnapshot {
  const people = getTripById(db, tripId)?.members ?? [];
  const receiptRows = db
    .prepare(`SELECT
      receipts.id,
      receipts.merchant, receipts.emoji,
      receipts.receipt_date,
      receipts.payer,
      receipts.total_cents,
      receipts.note,
      receipts.needs_review,
      receipts.locked,
      receipts.updated_at,
      receipts.updated_by,
      receipt_images.file_name AS image_file_name,
      receipt_images.mime_type AS image_mime_type,
      receipt_images.byte_size AS image_byte_size,
      receipt_images.updated_at AS image_updated_at
    FROM receipts
    LEFT JOIN receipt_images ON receipt_images.receipt_id = receipts.id AND receipt_images.trip_id = receipts.trip_id
    WHERE receipts.trip_id = ?
    ORDER BY receipts.position`)
    .all(tripId) as ReceiptRow[];
  const itemRows = db
    .prepare(`SELECT items.id, items.receipt_id, items.original_name, items.english_name, items.category, items.use_category_defaults, items.emoji, items.quantity,
      items.unit_cents, items.total_cents, items.split_mode, items.deleted
      FROM items JOIN receipts ON receipts.id = items.receipt_id
      WHERE receipts.trip_id = ? ORDER BY items.receipt_id, items.position`)
    .all(tripId) as ItemRow[];
  const allocationRows = db
    .prepare(`SELECT item_allocations.item_id, item_allocations.person, item_allocations.included,
      item_allocations.percentage, item_allocations.units
      FROM item_allocations JOIN items ON items.id = item_allocations.item_id
      JOIN receipts ON receipts.id = items.receipt_id
      WHERE receipts.trip_id = ? ORDER BY item_allocations.item_id, item_allocations.person`)
    .all(tripId) as AllocationRow[];
  const settlementPaymentRows = db
    .prepare(`SELECT id, from_person, to_person, cents, paid_at, recorded_by
      FROM trip_payments WHERE trip_id = ? ORDER BY paid_at DESC, id DESC`)
    .all(tripId) as SettlementPaymentRow[];

  const allocationsByItem = new Map<string, AllocationRow[]>();
  for (const allocation of allocationRows) {
    const rows = allocationsByItem.get(allocation.item_id) ?? [];
    rows.push(allocation);
    allocationsByItem.set(allocation.item_id, rows);
  }

  const itemsByReceipt = new Map<string, Item[]>();
  for (const row of itemRows) {
    const allocations = allocationsByItem.get(row.id) ?? [];
    const included = people.filter((person) =>
      allocations.some((allocation) => allocation.person === person && Boolean(allocation.included)),
    );
    const percentages = Object.fromEntries(
      people.map((person) => [
        person,
        allocations.find((allocation) => allocation.person === person)?.percentage ?? 0,
      ]),
    ) as Record<Person, number>;
    const units = Object.fromEntries(
      people.map((person) => [
        person,
        allocations.find((allocation) => allocation.person === person)?.units ?? 0,
      ]),
    ) as Record<Person, number>;
    const item: Item = {
      id: row.id,
      // NULL means no suggestion yet. An empty string preserves an explicit No emoji choice.
      ...(row.emoji === null ? {} : { emoji: row.emoji || null }),
      ...(row.use_category_defaults ? { useCategoryDefaults: true } : {}),
      ...(row.category ? { category: row.category } : {}),
      original: row.original_name,
      english: row.english_name,
      quantity: row.quantity,
      unitCents: row.unit_cents,
      totalCents: row.total_cents,
      mode: row.split_mode,
      deleted: Boolean(row.deleted),
      included,
      percentages,
      units,
    };
    const items = itemsByReceipt.get(row.receipt_id) ?? [];
    items.push(item);
    itemsByReceipt.set(row.receipt_id, items);
  }

  return {
    revision: currentRevision(db, tripId),
    receipts: receiptRows.map((row) => ({
      id: row.id,
      merchant: row.merchant,
      emoji: row.emoji,
      date: row.receipt_date,
      payer: row.payer,
      totalCents: row.total_cents,
      note: row.note,
      needsReview: Boolean(row.needs_review),
      locked: Boolean(row.locked),
      lastChangedAt: row.updated_at,
      lastChangedBy: row.updated_by,
      image:
        row.image_file_name && row.image_mime_type && row.image_byte_size && row.image_updated_at
          ? {
              fileName: row.image_file_name,
              mimeType: row.image_mime_type,
              size: row.image_byte_size,
              updatedAt: row.image_updated_at,
            }
          : undefined,
      items: itemsByReceipt.get(row.id) ?? [],
    })),
    settlementPayments: settlementPaymentRows.map((row) => ({
      id: row.id,
      from: row.from_person,
      to: row.to_person,
      cents: row.cents,
      paidAt: row.paid_at,
      recordedBy: row.recorded_by,
    })),
  };
}

export function readActivityLogs(db = getDatabase(), limit = 1_000, tripId: string) {
  return readActivityLogsFromDatabase(db, limit, tripId);
}

export function readShoppingList(db = getDatabase(), tripId: string) {
  return readShoppingListFromDatabase(db, tripId);
}

export function addShoppingItem(db: DatabaseSync, text: string, actor: Person | null = null, tripId: string, emoji?: unknown, emojiPending = false) {
  return addShoppingItemToDatabase(db, text, actor, tripId, emoji, emojiPending);
}

export function completeShoppingItem(db: DatabaseSync, id: number, actor: Person | null = null, tripId: string) {
  return completeShoppingItemInDatabase(db, id, actor, tripId);
}

export function reopenShoppingItem(db: DatabaseSync, id: number, actor: Person | null = null, tripId: string) {
  return reopenShoppingItemInDatabase(db, id, actor, tripId);
}

function assertText(value: unknown, label: string, maxLength: number) {
  if (typeof value !== "string" || value.length > maxLength) {
    throw new Error(`${label} must be text no longer than ${maxLength} characters.`);
  }
}

function assertSnapshot(receipts: Receipt[], people: readonly Person[]) {
  if (!Array.isArray(receipts) || receipts.length > 10_000) throw new Error("Invalid receipt collection.");
  const receiptIds = new Set<string>();
  const itemIds = new Set<string>();
  for (const receipt of receipts) {
    if (!receipt || typeof receipt.id !== "string" || !receipt.id || receiptIds.has(receipt.id)) {
      throw new Error("Every receipt must have a unique id.");
    }
    receiptIds.add(receipt.id);
    if (receipt.emoji != null && (typeof receipt.emoji !== "string" || !Object.hasOwn(itemEmojis, receipt.emoji))) throw new Error("Choose a supported receipt emoji.");
    assertText(receipt.merchant, `Receipt ${receipt.id} merchant`, 500);
    assertText(receipt.date, `Receipt ${receipt.id} date`, 10);
    assertText(receipt.note, `Receipt ${receipt.id} note`, 10_000);
    if (receipt.needsReview !== undefined && typeof receipt.needsReview !== "boolean") {
      throw new Error(`Receipt ${receipt.id} has an invalid review state.`);
    }
    if (receipt.locked !== undefined && typeof receipt.locked !== "boolean") {
      throw new Error(`Receipt ${receipt.id} has an invalid lock state.`);
    }
    if (receipt.image !== undefined) {
      assertText(receipt.image.fileName, `Receipt ${receipt.id} image filename`, 500);
      assertText(receipt.image.updatedAt, `Receipt ${receipt.id} image timestamp`, 50);
      if (
        !["image/jpeg", "image/png", "image/webp", "image/gif"].includes(receipt.image.mimeType) ||
        !Number.isSafeInteger(receipt.image.size) ||
        receipt.image.size <= 0 ||
        receipt.image.size > 15_000_000
      ) {
        throw new Error(`Receipt ${receipt.id} has invalid image metadata.`);
      }
    }
    if ((receipt.payer !== null && !people.includes(receipt.payer)) || !Number.isSafeInteger(receipt.totalCents) || receipt.totalCents < 0) {
      throw new Error(`Receipt ${receipt.id} has invalid core fields.`);
    }
    if (!Array.isArray(receipt.items) || receipt.items.length > 10_000) {
      throw new Error(`Receipt ${receipt.id} has invalid items.`);
    }
    for (const item of receipt.items) {
      if (!item || typeof item.id !== "string" || !item.id || itemIds.has(item.id)) {
        throw new Error("Every item must have a globally unique id.");
      }
      itemIds.add(item.id);
      if (item.useCategoryDefaults !== undefined && typeof item.useCategoryDefaults !== "boolean") throw new Error("Invalid category split setting.");
      if (item.category !== undefined && !isItemCategory(item.category)) throw new Error("Choose an available item category.");
      if (item.emoji != null && (typeof item.emoji !== "string" || !Object.hasOwn(itemEmojis, item.emoji))) {
        throw new Error(`Item ${item.id} has an unsupported emoji.`);
      }
      assertText(item.original, `Item ${item.id} original name`, 1_000);
      assertText(item.english, `Item ${item.id} English name`, 1_000);
      if (!Number.isSafeInteger(item.totalCents) || item.totalCents < 0 || !Number.isSafeInteger(item.unitCents) || item.unitCents < 0) {
        throw new Error(`Item ${item.id} has invalid money fields.`);
      }
      if (item.deleted !== undefined && typeof item.deleted !== "boolean") {
        throw new Error(`Item ${item.id} has an invalid deleted state.`);
      }
      if (!Number.isFinite(item.quantity) || item.quantity < 0 || item.quantity > 1_000_000 || !["equal", "custom", "units"].includes(item.mode)) {
        throw new Error(`Item ${item.id} has invalid quantity or split mode.`);
      }
      if (
        !Array.isArray(item.included) ||
        item.included.some((person) => !people.includes(person)) ||
        new Set(item.included).size !== item.included.length
      ) {
        throw new Error(`Item ${item.id} has invalid participants.`);
      }
      if (!item.percentages || typeof item.percentages !== "object" || Array.isArray(item.percentages)) {
        throw new Error(`Item ${item.id} has invalid percentages.`);
      }
      const percentageKeys = Object.keys(item.percentages);
      if (
        percentageKeys.some((person) => !people.includes(person as Person)) ||
        people.some((person) => {
          const percentage = item.percentages[person];
          return !Number.isFinite(percentage) || percentage < 0 || percentage > 100;
        })
      ) {
        throw new Error(`Item ${item.id} has invalid percentages.`);
      }
      if (item.units !== undefined) {
        if (!item.units || typeof item.units !== "object" || Array.isArray(item.units)) {
          throw new Error(`Item ${item.id} has invalid unit allocations.`);
        }
        const unitKeys = Object.keys(item.units);
        if (
          unitKeys.some((person) => !people.includes(person as Person)) ||
          people.some((person) => {
            const units = item.units[person];
            return !Number.isFinite(units) || units < 0 || units > 1_000_000;
          })
        ) {
          throw new Error(`Item ${item.id} has invalid unit allocations.`);
        }
      } else if (item.mode === "units") {
        throw new Error(`Item ${item.id} has invalid unit allocations.`);
      }
      if (
        item.mode === "units" &&
        (
          !Number.isSafeInteger(item.quantity) ||
          item.quantity <= 0 ||
          people.some((person) => !Number.isSafeInteger(item.units?.[person] ?? Number.NaN))
        )
      ) {
        throw new Error(`Item ${item.id} has invalid unit allocations.`);
      }
    }
  }
}

function writeSnapshot(
  db: DatabaseSync,
  receipts: Receipt[],
  changedReceiptIds = new Set(receipts.map((receipt) => receipt.id)),
  actor: Person | null = null,
  tripId: string,
  people: readonly Person[] = [],
) {
    const existingRows = db.prepare("SELECT id, updated_at, updated_by FROM receipts WHERE trip_id = ?").all(tripId) as Array<{
      id: string;
      updated_at: string;
      updated_by: Person | null;
    }>;
    const existingMetadata = new Map(existingRows.map((row) => [row.id, row]));
    db.prepare("DELETE FROM receipts WHERE trip_id = ?").run(tripId);

    const now = new Date().toISOString();
    const insertReceipt = db.prepare(
      "INSERT INTO receipts(id, trip_id, merchant, emoji, receipt_date, payer, total_cents, note, needs_review, locked, position, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const insertItem = db.prepare(
      "INSERT INTO items(id, receipt_id, original_name, english_name, emoji, category, use_category_defaults, quantity, unit_cents, total_cents, split_mode, deleted, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const insertAllocation = db.prepare(
      "INSERT INTO item_allocations(item_id, person, included, percentage, units) VALUES (?, ?, ?, ?, ?)",
    );

    receipts.forEach((receipt, receiptPosition) => {
      const existing = existingMetadata.get(receipt.id);
      const changed = changedReceiptIds.has(receipt.id) || !existing;
      insertReceipt.run(
        receipt.id,
        tripId,
        receipt.merchant,
        receipt.emoji ?? null,
        receipt.date,
        receipt.payer,
        receipt.totalCents,
        receipt.note,
        receipt.needsReview ? 1 : 0,
        receipt.locked ? 1 : 0,
        receiptPosition,
        changed ? now : existing.updated_at,
        changed ? actor : existing.updated_by,
      );
      receipt.items.forEach((item, itemPosition) => {
        insertItem.run(
          item.id,
          receipt.id,
          item.original,
          item.english,
          item.emoji === null ? "" : item.emoji ?? null,
          item.category ?? null,
          item.useCategoryDefaults ? 1 : 0,
          item.quantity,
          item.unitCents,
          item.totalCents,
          item.mode,
          item.deleted ? 1 : 0,
          itemPosition,
        );
        for (const person of people) {
          insertAllocation.run(
            item.id,
            person,
            item.included.includes(person) ? 1 : 0,
            Number(item.percentages?.[person] ?? 0),
            Number(item.units?.[person] ?? 0),
          );
        }
      });
    });

    db.prepare(`UPDATE receipt_images SET pending = 0
      WHERE trip_id = ? AND receipt_id IN (SELECT id FROM receipts WHERE trip_id = ?)`).run(tripId, tripId);
    db.prepare(`DELETE FROM receipt_images WHERE trip_id = ? AND pending = 0
      AND receipt_id NOT IN (SELECT id FROM receipts WHERE trip_id = ?)`).run(tripId, tripId);
    cleanupOrphanedPendingReceiptImages(db);

}

function receiptContent(receipt: Receipt) {
  const content = { ...receipt };
  delete content.locked;
  delete content.lastChangedAt;
  delete content.lastChangedBy;
  return JSON.parse(JSON.stringify(content)) as Omit<Receipt, "locked">;
}

function assertLockedReceiptsUnchanged(current: Receipt[], next: Receipt[]) {
  const nextById = new Map(next.map((receipt) => [receipt.id, receipt]));
  for (const receipt of current) {
    if (!receipt.locked) continue;
    const nextReceipt = nextById.get(receipt.id);
    if (!nextReceipt || !isDeepStrictEqual(receiptContent(nextReceipt), receiptContent(receipt))) {
      throw new Error(`Receipt ${receipt.merchant || receipt.id} is locked. Unlock it before making changes.`);
    }
  }
}

export function saveSnapshot(
  db: DatabaseSync,
  receipts: Receipt[],
  expectedRevision: number,
  baseReceipts: Receipt[] | undefined,
  actor: Person | null = null,
  tripId: string,
) {
  const trip = getTripById(db, tripId);
  if (!trip?.members.length) throw new Error("Trip not found or has no members.");
  const people = trip.members;
  assertSnapshot(receipts, people);
  if (baseReceipts) assertSnapshot(baseReceipts, people);
  db.exec("BEGIN IMMEDIATE");
  try {
    const actualRevision = currentRevision(db, tripId);
    const currentReceipts = readSnapshot(db, tripId).receipts;
    const existingEmoji = new Map(currentReceipts.map(entry => [entry.id, entry.emoji]));
    function withReceiptEmoji(entry: Receipt): Receipt {
      if (entry.emoji !== undefined) return entry;
      const previous = existingEmoji.get(entry.id);
      return { ...entry, emoji: previous === undefined ? DEFAULT_RECEIPT_EMOJI : previous };
    }
    let savedReceipts = receipts.map(withReceiptEmoji);
    let merged = false;
    if (actualRevision !== expectedRevision) {
      if (!baseReceipts) {
        const error = new Error("The stored data changed on another device.");
        error.name = "RevisionConflict";
        throw error;
      }
      const result = mergeReceiptSnapshots(baseReceipts.map(withReceiptEmoji), savedReceipts, currentReceipts);
      if (result.conflictIds.length) {
        const error = new Error("The same receipt changed on another device.") as Error & {
          conflictIds?: string[];
        };
        error.name = "RevisionConflict";
        error.conflictIds = result.conflictIds;
        throw error;
      }
      savedReceipts = result.receipts;
      merged = true;
    }

    assertLockedReceiptsUnchanged(currentReceipts, savedReceipts);
    const activityChanges = receiptActivityChanges(currentReceipts, savedReceipts, trip.currency);
    const changedReceiptIds = new Set(
      activityChanges.flatMap((change) =>
        change.receiptId && change.action !== "receipt_deleted" ? [change.receiptId] : [],
      ),
    );
    writeSnapshot(db, savedReceipts, changedReceiptIds, actor, tripId, people);
    insertActivityEntries(db, activityChanges, actor, undefined, tripId);
    const revision = actualRevision + 1;
    setRevision(db, tripId, revision);
    db.exec("COMMIT");
    return { ...readSnapshot(db, tripId), revision, merged };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function settlementPaymentAuthorizationError(message: string) {
  const error = new Error(message);
  error.name = "SettlementPaymentAuthorizationError";
  return error;
}

export function recordSettlementPayment(
  db: DatabaseSync,
  payment: { to: Person; cents: number },
  actor: Person | null,
  tripId: string,
) {
  if (!actor) {
    throw settlementPaymentAuthorizationError("Sign in with your account to record a payment.");
  }
  const trip = getTripById(db, tripId);
  if (
    !trip?.members.includes(payment.to) ||
    !trip.members.includes(actor) ||
    payment.to === actor ||
    !Number.isSafeInteger(payment.cents) ||
    payment.cents <= 0 ||
    payment.cents > 100_000_000
  ) {
    throw new Error("Invalid settlement payment.");
  }

  const paidAt = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = db.prepare(`INSERT INTO trip_payments(
      trip_id, from_person, to_person, cents, paid_at, recorded_by
    ) VALUES (?, ?, ?, ?, ?, ?)`).run(tripId, actor, payment.to, payment.cents, paidAt, actor);
    insertActivityEntries(db, [{
      action: "settlement_paid",
      summary: `Recorded ${actor}'s payment of ${money(payment.cents, trip.currency)} to ${payment.to}.`,
      receiptId: null,
      receiptName: null,
      affectedPeople: [actor, payment.to],
    }], actor, paidAt, tripId);
    const revision = currentRevision(db, tripId) + 1;
    setRevision(db, tripId, revision);
    db.exec("COMMIT");
    return {
      payment: {
        id: Number(result.lastInsertRowid),
        from: actor,
        to: payment.to,
        cents: payment.cents,
        paidAt,
        recordedBy: actor,
      } satisfies SettlementPayment,
      revision,
      settlementPayments: readSnapshot(db, tripId).settlementPayments,
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function removeSettlementPayment(
  db: DatabaseSync,
  paymentId: number,
  actor: Person | null,
  tripId: string,
) {
  if (!actor) {
    throw settlementPaymentAuthorizationError("Sign in with your account to undo a payment.");
  }
  if (!Number.isSafeInteger(paymentId) || paymentId <= 0) {
    throw new Error("Invalid settlement payment.");
  }

  db.exec("BEGIN IMMEDIATE");
  try {
    const payment = db.prepare(`SELECT p.*, t.currency FROM trip_payments p JOIN trips t ON t.id = p.trip_id
      WHERE p.id = ? AND p.trip_id = ?`).get(paymentId, tripId) as (SettlementPaymentRow & { currency: TripCurrency }) | undefined;
    if (!payment) {
      db.exec("COMMIT");
      return { removed: false as const, revision: currentRevision(db, tripId), settlementPayments: readSnapshot(db, tripId).settlementPayments };
    }
    if (payment.from_person !== actor) {
      throw settlementPaymentAuthorizationError("You can only undo payments that you made yourself.");
    }

    db.prepare("DELETE FROM trip_payments WHERE id = ? AND trip_id = ?").run(paymentId, tripId);
    const changedAt = new Date().toISOString();
    insertActivityEntries(db, [{
      action: "settlement_unpaid",
      summary: `Removed ${actor}'s recorded payment of ${money(payment.cents, payment.currency)} to ${payment.to_person}.`,
      receiptId: null,
      receiptName: null,
      affectedPeople: [actor, payment.to_person],
    }], actor, changedAt, tripId);
    const revision = currentRevision(db, tripId) + 1;
    setRevision(db, tripId, revision);
    db.exec("COMMIT");
    return { removed: true as const, revision, settlementPayments: readSnapshot(db, tripId).settlementPayments };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function assertReceiptImageInput(receiptId: string, fileName: string, mimeType: string, bytes: Uint8Array) {
  assertText(receiptId, "Receipt id", 200);
  assertText(fileName, "Receipt image filename", 500);
  if (!receiptId || !fileName) throw new Error("Receipt image id and filename are required.");
  if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(mimeType)) {
    throw new Error("Receipt image has an unsupported type.");
  }
  if (!bytes.byteLength || bytes.byteLength > 15_000_000) {
    throw new Error("Receipt image must be between 1 byte and 15 MB.");
  }
}

export function saveReceiptImage(
  db: DatabaseSync,
  receiptId: string,
  fileName: string,
  mimeType: ReceiptImage["mimeType"],
  bytes: Uint8Array,
  options: { allowPending?: boolean } = {},
  actor: Person | null = null,
  tripId: string,
) {
  assertReceiptImageInput(receiptId, fileName, mimeType, bytes);
  db.exec("BEGIN IMMEDIATE");
  try {
    cleanupOrphanedPendingReceiptImages(db);
    const receipt = db.prepare("SELECT merchant, locked FROM receipts WHERE id = ? AND trip_id = ?").get(receiptId, tripId) as
      | { merchant: string; locked: number }
      | undefined;
    const receiptExists = Boolean(receipt);
    if (!receiptExists && !options.allowPending) throw new Error("Receipt not found.");
    if (receipt?.locked) throw new Error("This receipt is locked. Unlock it before replacing its image.");
    const updatedAt = new Date().toISOString();
    db.prepare(`INSERT INTO receipt_images(
      receipt_id, trip_id, file_name, mime_type, byte_size, image_bytes, pending, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(receipt_id) DO UPDATE SET
      trip_id = excluded.trip_id,
      file_name = excluded.file_name,
      mime_type = excluded.mime_type,
      byte_size = excluded.byte_size,
      image_bytes = excluded.image_bytes,
      pending = excluded.pending,
      updated_at = excluded.updated_at`).run(
      receiptId,
      tripId,
      fileName,
      mimeType,
      bytes.byteLength,
      bytes,
      receiptExists ? 0 : 1,
      updatedAt,
    );
    if (receipt) {
      const receiptSnapshot = readSnapshot(db, tripId).receipts.find((entry) => entry.id === receiptId);
      insertActivityEntries(db, [{
        action: "image_attached",
        summary: `Attached ${fileName} to ${receipt.merchant.trim() || "Untitled receipt"}.`,
        receiptId,
        receiptName: receipt.merchant.trim() || "Untitled receipt",
        affectedPeople: receiptSnapshot ? peopleAffectedByReceipt(receiptSnapshot) : [],
      }], actor, updatedAt, tripId);
      db.prepare("UPDATE receipts SET updated_at = ?, updated_by = ? WHERE id = ? AND trip_id = ?")
        .run(updatedAt, actor, receiptId, tripId);
    }
    const revision = currentRevision(db, tripId) + 1;
    setRevision(db, tripId, revision);
    db.exec("COMMIT");
    const image: ReceiptImage = { fileName, mimeType, size: bytes.byteLength, updatedAt };
    return {
      image,
      revision,
      ...(receiptExists ? { lastChangedAt: updatedAt, lastChangedBy: actor } : {}),
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function readReceiptImage(db: DatabaseSync, receiptId: string, tripId: string) {
  const row = db.prepare(`SELECT
    receipt_id, file_name, mime_type, byte_size, image_bytes, updated_at
  FROM receipt_images WHERE receipt_id = ? AND trip_id = ?`).get(receiptId, tripId) as ReceiptImageRow | undefined;
  if (!row) return null;
  return {
    receiptId: row.receipt_id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    size: row.byte_size,
    bytes: row.image_bytes,
    updatedAt: row.updated_at,
  };
}

export function deleteReceiptImage(db: DatabaseSync, receiptId: string, actor: Person | null = null, tripId: string) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const receipt = db.prepare("SELECT merchant, locked FROM receipts WHERE id = ? AND trip_id = ?").get(receiptId, tripId) as
      | { merchant: string; locked: number }
      | undefined;
    if (receipt?.locked) throw new Error("This receipt is locked. Unlock it before removing its image.");
    const receiptSnapshot = receipt ? readSnapshot(db, tripId).receipts.find((entry) => entry.id === receiptId) : undefined;
    const result = db.prepare("DELETE FROM receipt_images WHERE receipt_id = ? AND trip_id = ?").run(receiptId, tripId);
    if (result.changes && receipt) {
      const updatedAt = new Date().toISOString();
      insertActivityEntries(db, [{
        action: "image_removed",
        summary: `Removed the image from ${receipt.merchant.trim() || "Untitled receipt"}.`,
        receiptId,
        receiptName: receipt.merchant.trim() || "Untitled receipt",
        affectedPeople: receiptSnapshot ? peopleAffectedByReceipt(receiptSnapshot) : [],
      }], actor, updatedAt, tripId);
      db.prepare("UPDATE receipts SET updated_at = ?, updated_by = ? WHERE id = ? AND trip_id = ?")
        .run(updatedAt, actor, receiptId, tripId);
      const revision = currentRevision(db, tripId) + 1;
      setRevision(db, tripId, revision);
      db.exec("COMMIT");
      return { deleted: true, revision, lastChangedAt: updatedAt, lastChangedBy: actor };
    }
    const revision = currentRevision(db, tripId) + (result.changes ? 1 : 0);
    if (result.changes) {
      setRevision(db, tripId, revision);
    }
    db.exec("COMMIT");
    return { deleted: Boolean(result.changes), revision };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export type { ReceiptScanUsage } from "@/lib/server/scan-usage-repository";

export function readReceiptScanUsage(db = getDatabase(), limit = 20, now = new Date()) {
  return readReceiptScanUsageFromDatabase(db, limit, now);
}

export function reserveReceiptScan(db = getDatabase(), limit = 20, now = new Date()) {
  return reserveReceiptScanInDatabase(db, limit, now);
}

export type {
  DatabaseSnapshotInfo,
  DatabaseSnapshotKind,
} from "@/lib/server/database-snapshot-service";

export function ensureScheduledDatabaseSnapshot(now = new Date()) {
  return databaseSnapshots.ensureScheduledSnapshot(now);
}

export function createManualDatabaseSnapshot() {
  return databaseSnapshots.createManualSnapshot();
}

export function listDatabaseSnapshots() {
  return databaseSnapshots.listSnapshots();
}

export function databaseSnapshotStatus() {
  return databaseSnapshots.status();
}

export function deleteDatabaseSnapshot(name: string) {
  return databaseSnapshots.deleteSnapshot(name);
}

export function restoreDatabaseSnapshot(name: string) {
  return databaseSnapshots.restoreSnapshot(name);
}
