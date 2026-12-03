import { defaultTripCurrency, isTripCurrency, type TripCurrency } from "../currency";
import { tripEmojis } from "../item-emojis";
import { personIsAdmin } from "./account-role";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { tripCovers, type TripCover, type Person, type Trip } from "@/lib/model";

type TripRow = {
  id: string;
  name: string;
  currency: TripCurrency;
  cover: TripCover | null;
  emoji: string | null;
  created_at: string;
  created_by: Person | null;
};

function tripFromRow(db: DatabaseSync, row: TripRow): Trip {
  const members = db.prepare(`SELECT person FROM trip_members
    WHERE trip_id = ? ORDER BY added_at, person COLLATE NOCASE`).all(row.id) as { person: Person }[];
  return {
    id: row.id,
    name: row.name,
    currency: row.currency,
    ...(row.cover ? { cover: row.cover } : {}),
    ...(row.emoji ? { emoji: row.emoji } : {}),
    createdAt: row.created_at,
    createdBy: row.created_by,
    members: members.map((member) => member.person),
  };
}

export function getTripById(db: DatabaseSync, tripId: string) {
  const row = db.prepare(`SELECT id, name, currency, cover, emoji, created_at, created_by FROM trips WHERE id = ?`)
    .get(tripId) as TripRow | undefined;
  return row ? tripFromRow(db, row) : null;
}

export function listTripsForPerson(db: DatabaseSync, person: Person) {
  const rows = db.prepare(`SELECT trips.id, trips.name, trips.currency, trips.cover, trips.emoji, trips.created_at, trips.created_by
    FROM trips JOIN trip_members ON trip_members.trip_id = trips.id
    WHERE trip_members.person = ?
    ORDER BY COALESCE(
      (SELECT MAX(activity_logs.created_at) FROM activity_logs WHERE activity_logs.trip_id = trips.id),
      trips.created_at
    ) DESC, trips.created_at DESC, trips.name COLLATE NOCASE`).all(person) as TripRow[];
  const totals = db.prepare(`SELECT COUNT(*) AS receiptCount, COALESCE(SUM(total_cents), 0) AS totalCents
    FROM receipts WHERE trip_id = ?`);
  return rows.map(row => ({
    ...tripFromRow(db, row),
    ...totals.get(row.id) as { receiptCount: number; totalCents: number },
  }));
}

export function requireTripAccess(db: DatabaseSync, tripId: string, person: Person) {
  const trip = getTripById(db, tripId);
  if (!trip || !trip.members.includes(person)) throw new TripAccessError("Trip not found.", 404);
  return trip;
}

export function listAvailableTripMembers(db: DatabaseSync) {
  return (db.prepare(`SELECT person FROM auth_users WHERE disabled = 0
    ORDER BY person COLLATE NOCASE`).all() as { person: Person }[]).map((row) => row.person);
}

export function tripName(value: unknown) {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (name.length < 1 || name.length > 80) throw new Error("Choose a trip name between 1 and 80 characters.");
  return name;
}

export function createTrip(
  db: DatabaseSync,
  input: { name: string; members: Person[]; createdBy: Person; cover?: unknown; currency?: unknown; emoji?: unknown },
) {
  const name = tripName(input.name);
  const emoji = input.emoji;
  if (emoji != null && (typeof emoji !== "string" || !Object.hasOwn(tripEmojis, emoji))) throw new Error("Choose a supported trip emoji.");
  const currency = input.currency === undefined ? defaultTripCurrency : input.currency;
  if (!isTripCurrency(currency)) throw new Error("Choose a supported trip currency.");
  const available = listAvailableTripMembers(db);
  const selected = [...new Set([...input.members, input.createdBy]
    .map((person) => person.trim()).filter(Boolean))];
  if (!selected.length) throw new Error("Select at least one trip member.");
  if (selected.some((person) => !available.includes(person))) throw new Error("Every trip member needs an active account.");

  if (input.cover !== undefined && (typeof input.cover !== "string" || !Object.hasOwn(tripCovers, input.cover))) throw new Error("Choose an available trip cover.");
  const trip: Trip = {
    ...(input.cover ? { cover: input.cover as TripCover } : {}),
    ...(emoji ? { emoji } : {}),
    currency,
    id: randomUUID(),
    name,
    createdAt: new Date().toISOString(),
    createdBy: input.createdBy,
    members: selected,
  };
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("INSERT INTO trips(id, name, created_at, created_by, cover, currency, emoji) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(trip.id, trip.name, trip.createdAt, trip.createdBy, trip.cover ?? null, trip.currency, trip.emoji ?? null);
    const insertMember = db.prepare("INSERT INTO trip_members(trip_id, person, added_at) VALUES (?, ?, ?)");
    for (const member of trip.members) insertMember.run(trip.id, member, trip.createdAt);
    db.prepare("INSERT INTO trip_revisions(trip_id, value) VALUES (?, 0)").run(trip.id);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return trip;
}

function samePerson(left: Person | null, right: Person | null) {
  return Boolean(left && right && left.localeCompare(right, undefined, { sensitivity: "accent" }) === 0);
}

export function canDeleteTrip(db: DatabaseSync, trip: Trip, actor: Person) {
  return samePerson(trip.createdBy, actor) || personIsAdmin(db, actor);
}

export function deleteTrip(
  db: DatabaseSync,
  input: { tripId: string; confirmation: string; actor: Person },
) {
  const trip = requireTripAccess(db, input.tripId, input.actor);
  if (!canDeleteTrip(db, trip, input.actor)) {
    throw new TripAccessError("Only the person who created this trip can delete it.", 403);
  }
  if (input.confirmation !== trip.name) {
    throw new TripAccessError("Type the trip name exactly to confirm deletion.", 400);
  }

  db.exec("BEGIN IMMEDIATE");
  try {
    const result = db.prepare("DELETE FROM trips WHERE id = ?").run(trip.id);
    if (result.changes !== 1) throw new TripAccessError("Trip not found.", 404);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return trip;
}

export class TripAccessError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}
