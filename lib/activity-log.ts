import { defaultTripCurrency, money, type TripCurrency } from "./currency.ts";
import { itemCategories } from "./item-categories.ts";
import { isDeepStrictEqual } from "node:util";
import {
  type ActivityLogAction,
  type ActivityLogEntry,
  type Person,
  type Receipt,
} from "./model.ts";

export type PendingActivityLogEntry = {
  action: ActivityLogAction;
  summary: string;
  receiptId: string | null;
  receiptName: string | null;
  affectedPeople: Person[];
};

const EDIT_SESSION_GAP_MS = 90_000;

function receiptName(receipt: Receipt) {
  return receipt.merchant.trim() || "Untitled receipt";
}

function receiptContent(receipt: Receipt) {
  const content = { ...receipt };
  delete content.lastChangedAt;
  delete content.lastChangedBy;
  return content;
}

function itemName(item: Receipt["items"][number]) {
  return item.english.trim() || item.original.trim() || "unnamed item";
}

function names(values: string[]) {
  if (values.length <= 1) return values[0] ?? "";
  return `${values.slice(0, -1).join(", ")} and ${values.at(-1)}`;
}

function orderedPeople(values: Iterable<Person>) {
  return [...new Set(values)];
}

function itemPeople(item: Receipt["items"][number]) {
  return orderedPeople([
    ...item.included,
    ...Object.keys(item.percentages ?? {}),
    ...Object.keys(item.units ?? {}),
  ]);
}

function splitModeName(mode: Receipt["items"][number]["mode"]) {
  if (mode === "custom") return "custom percentages";
  if (mode === "units") return "item counts";
  return "equal shares";
}

export function peopleAffectedByReceipt(receipt: Receipt) {
  const affected = new Set<Person>();
  if (receipt.payer) affected.add(receipt.payer);
  for (const item of receipt.items) {
    if (item.deleted) continue;
    for (const person of item.included) affected.add(person);
  }
  return orderedPeople(affected);
}

function peopleDirectlyChanged(previous: Receipt, next: Receipt) {
  const affected = new Set<Person>();
  const addReceiptPeople = () => {
    for (const person of peopleAffectedByReceipt(previous)) affected.add(person);
    for (const person of peopleAffectedByReceipt(next)) affected.add(person);
  };

  if (previous.payer !== next.payer) {
    if (previous.payer) affected.add(previous.payer);
    if (next.payer) affected.add(next.payer);
  }
  if (
    previous.totalCents !== next.totalCents ||
    Boolean(previous.needsReview) !== Boolean(next.needsReview)
  ) {
    addReceiptPeople();
  }

  const previousItems = new Map(previous.items.map((item) => [item.id, item]));
  const nextItems = new Map(next.items.map((item) => [item.id, item]));
  for (const item of next.items) {
    const oldItem = previousItems.get(item.id);
    if (!oldItem) {
      if (!item.deleted) for (const person of item.included) affected.add(person);
      continue;
    }
    if (isDeepStrictEqual(oldItem, item)) continue;

    const removedPeople = oldItem.included.filter((person) => !item.included.includes(person));
    const addedPeople = item.included.filter((person) => !oldItem.included.includes(person));
    for (const person of [...removedPeople, ...addedPeople]) affected.add(person);

    const itemItselfChanged =
      oldItem.original !== item.original ||
      oldItem.english !== item.english ||
      oldItem.category !== item.category ||
      oldItem.emoji !== item.emoji ||
      oldItem.quantity !== item.quantity ||
      oldItem.unitCents !== item.unitCents ||
      oldItem.totalCents !== item.totalCents ||
      oldItem.mode !== item.mode ||
      Boolean(oldItem.deleted) !== Boolean(item.deleted);
    if (itemItselfChanged) {
      for (const person of [...oldItem.included, ...item.included]) affected.add(person);
    } else if (!removedPeople.length && !addedPeople.length) {
      if (item.mode === "custom") {
        for (const person of orderedPeople([...itemPeople(oldItem), ...itemPeople(item)])) {
          if (oldItem.percentages[person] !== item.percentages[person]) affected.add(person);
        }
      }
      if (item.mode === "units") {
        for (const person of orderedPeople([...itemPeople(oldItem), ...itemPeople(item)])) {
          if (oldItem.units[person] !== item.units[person]) affected.add(person);
        }
      }
    }
  }
  for (const item of previous.items) {
    if (!nextItems.has(item.id) && !item.deleted) {
      for (const person of item.included) affected.add(person);
    }
  }

  return orderedPeople(affected);
}

function changedItemDetails(previous: Receipt, next: Receipt, currency: TripCurrency) {
  const details: string[] = [];
  const previousItems = new Map(previous.items.map((item) => [item.id, item]));
  const nextItems = new Map(next.items.map((item) => [item.id, item]));

  for (const item of next.items) {
    const oldItem = previousItems.get(item.id);
    if (!oldItem) {
      if (!item.deleted) details.push(`added ${itemName(item)} (${money(item.totalCents, currency)})`);
      continue;
    }
    const oldName = itemName(oldItem);
    const nextName = itemName(item);
    if (!oldItem.deleted && item.deleted) {
      details.push(`deleted ${oldName}`);
      continue;
    }
    if (oldItem.deleted && !item.deleted) {
      details.push(`restored ${nextName}`);
      continue;
    }
    if (isDeepStrictEqual(oldItem, item)) continue;

    if (oldItem.category !== item.category) details.push(item.category ? `classified ${nextName} as ${itemCategories[item.category]}` : `cleared the category for ${nextName}`);
    if (oldItem.emoji !== item.emoji) details.push(item.emoji ? `set ${nextName} icon to ${item.emoji}` : `removed ${nextName} icon`);
    if (oldName !== nextName) details.push(`renamed ${oldName} to ${nextName}`);
    if (oldItem.original !== item.original) {
      details.push(`changed ${nextName} original label from ${oldItem.original || "blank"} to ${item.original || "blank"}`);
    }
    if (oldItem.quantity !== item.quantity) {
      details.push(`changed ${nextName} quantity from ${oldItem.quantity} to ${item.quantity}`);
    }
    if (oldItem.unitCents !== item.unitCents) {
      details.push(`changed ${nextName} unit price from ${money(oldItem.unitCents, currency)} to ${money(item.unitCents, currency)}`);
    }
    if (oldItem.totalCents !== item.totalCents) {
      details.push(`changed ${nextName} total from ${money(oldItem.totalCents, currency)} to ${money(item.totalCents, currency)}`);
    }
    if (oldItem.mode !== item.mode) {
      details.push(`changed ${nextName} split from ${splitModeName(oldItem.mode)} to ${splitModeName(item.mode)}`);
    }

    const removedPeople = oldItem.included.filter((person) => !item.included.includes(person));
    const addedPeople = item.included.filter((person) => !oldItem.included.includes(person));
    if (removedPeople.length) details.push(`removed ${names(removedPeople)} from ${nextName}`);
    if (addedPeople.length) details.push(`added ${names(addedPeople)} to ${nextName}`);

    if (!removedPeople.length && !addedPeople.length && item.mode === "custom") {
      const changedShares = orderedPeople([...itemPeople(oldItem), ...itemPeople(item)]).filter(
        (person) => oldItem.percentages[person] !== item.percentages[person],
      ).map(
        (person) => `${person} ${oldItem.percentages[person]}% → ${item.percentages[person]}%`,
      );
      if (changedShares.length) details.push(`changed ${nextName} shares: ${changedShares.join(", ")}`);
    }
    if (!removedPeople.length && !addedPeople.length && item.mode === "units") {
      const changedUnits = orderedPeople([...itemPeople(oldItem), ...itemPeople(item)]).filter(
        (person) => oldItem.units[person] !== item.units[person],
      ).map(
        (person) => `${person} ${oldItem.units[person]} → ${item.units[person]}`,
      );
      if (changedUnits.length) details.push(`changed ${nextName} item counts: ${changedUnits.join(", ")}`);
    }
  }
  for (const item of previous.items) {
    if (!nextItems.has(item.id) && !item.deleted) details.push(`deleted ${itemName(item)}`);
  }
  return details;
}

function changedReceiptDetails(previous: Receipt, next: Receipt, currency: TripCurrency) {
  const details: string[] = [];
  if (previous.emoji !== next.emoji) details.push("changed the receipt emoji");
  if (previous.merchant !== next.merchant) details.push("renamed the receipt");
  if (previous.date !== next.date) details.push("changed the date");
  if (previous.payer !== next.payer) {
    details.push(`changed payer from ${previous.payer ?? "unknown"} to ${next.payer ?? "unknown"}`);
  }
  if (previous.totalCents !== next.totalCents) {
    details.push(`changed total from ${money(previous.totalCents, currency)} to ${money(next.totalCents, currency)}`);
  }
  if (previous.note !== next.note) details.push("updated the note");
  if (Boolean(previous.needsReview) !== Boolean(next.needsReview)) {
    details.push(next.needsReview ? "marked it for review" : "confirmed the receipt");
  }
  if (Boolean(previous.locked) !== Boolean(next.locked)) {
    details.push(next.locked ? "locked the receipt" : "unlocked the receipt");
  }
  return [...details, ...changedItemDetails(previous, next, currency)];
}

export function receiptActivityChanges(previous: Receipt[], next: Receipt[], currency: TripCurrency = defaultTripCurrency): PendingActivityLogEntry[] {
  const changes: PendingActivityLogEntry[] = [];
  const previousById = new Map(previous.map((receipt) => [receipt.id, receipt]));
  const nextById = new Map(next.map((receipt) => [receipt.id, receipt]));

  for (const receipt of next) {
    const oldReceipt = previousById.get(receipt.id);
    if (!oldReceipt) {
      changes.push({
        action: "receipt_added",
        summary: `Added ${receiptName(receipt)} for ${money(receipt.totalCents, currency)}.`,
        receiptId: receipt.id,
        receiptName: receiptName(receipt),
        affectedPeople: peopleAffectedByReceipt(receipt),
      });
      continue;
    }
    if (isDeepStrictEqual(receiptContent(oldReceipt), receiptContent(receipt))) continue;
    const details = changedReceiptDetails(oldReceipt, receipt, currency);
    if (!details.length) continue;
    changes.push({
      action: "receipt_updated",
      summary: `Updated ${receiptName(receipt)}: ${details.join("; ")}.`,
      receiptId: receipt.id,
      receiptName: receiptName(receipt),
      affectedPeople: peopleDirectlyChanged(oldReceipt, receipt),
    });
  }

  for (const receipt of previous) {
    if (nextById.has(receipt.id)) continue;
    changes.push({
      action: "receipt_deleted",
      summary: `Deleted ${receiptName(receipt)} (${money(receipt.totalCents, currency)}).`,
      receiptId: receipt.id,
      receiptName: receiptName(receipt),
      affectedPeople: peopleAffectedByReceipt(receipt),
    });
  }

  return changes;
}

function updateDetails(entry: ActivityLogEntry) {
  const prefix = `Updated ${entry.receiptName ?? "Untitled receipt"}: `;
  const summary = entry.summary.startsWith(prefix) ? entry.summary.slice(prefix.length) : entry.summary;
  return summary.replace(/\.$/, "").split("; ");
}

function combineParticipantDetails(details: string[]) {
  const combined: Array<string | { action: "added" | "removed"; item: string; people: Person[] }> = [];
  const participantChanges = new Map<string, { action: "added" | "removed"; item: string; people: Person[] }>();

  for (const detail of details) {
    const match = detail.match(/^(added|removed) (.+?) (to|from) (.+)$/);
    if (!match) {
      combined.push(detail);
      continue;
    }
    const action = match[1] as "added" | "removed";
    const item = match[4];
    const mentionedPeople = orderedPeople(
      match[2].split(/, | and /).map((person) => person.trim()).filter(Boolean),
    );
    if (!mentionedPeople.length) {
      combined.push(detail);
      continue;
    }
    const key = `${action}:${item}`;
    let change = participantChanges.get(key);
    if (!change) {
      change = { action, item, people: [] };
      participantChanges.set(key, change);
      combined.push(change);
    }
    for (const person of mentionedPeople) {
      if (!change.people.includes(person)) change.people.push(person);
    }
  }

  return combined.map((detail) =>
    typeof detail === "string"
      ? detail
      : `${detail.action} ${names(detail.people)} ${detail.action === "added" ? "to" : "from"} ${detail.item}`,
  );
}

function mergeReceiptUpdates(newer: ActivityLogEntry, older: ActivityLogEntry): ActivityLogEntry {
  const affected = new Set([...older.affectedPeople, ...newer.affectedPeople]);
  const receiptName = newer.receiptName ?? older.receiptName ?? "Untitled receipt";
  return {
    ...newer,
    receiptName,
    summary: `Updated ${receiptName}: ${combineParticipantDetails([
      ...updateDetails(older),
      ...updateDetails(newer),
    ]).join("; ")}.`,
    affectedPeople: orderedPeople(affected),
  };
}

export function groupActivityLogEntries(entries: ActivityLogEntry[]) {
  const grouped: ActivityLogEntry[] = [];
  let previousRawEntry: ActivityLogEntry | undefined;
  for (const entry of entries) {
    const previousGroup = grouped.at(-1);
    const gap = previousRawEntry
      ? new Date(previousRawEntry.createdAt).getTime() - new Date(entry.createdAt).getTime()
      : Number.POSITIVE_INFINITY;
    const shouldGroup =
      previousGroup !== undefined &&
      previousRawEntry?.action === "receipt_updated" &&
      entry.action === "receipt_updated" &&
      previousGroup.receiptId !== null &&
      previousGroup.receiptId === entry.receiptId &&
      previousGroup.actor === entry.actor &&
      gap >= 0 &&
      gap <= EDIT_SESSION_GAP_MS;
    if (shouldGroup && previousGroup) grouped[grouped.length - 1] = mergeReceiptUpdates(previousGroup, entry);
    else grouped.push(entry);
    previousRawEntry = entry;
  }
  return grouped;
}
