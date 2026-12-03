import type { DatabaseSync } from "node:sqlite";
import { groupActivityLogEntries, type PendingActivityLogEntry } from "@/lib/activity-log";
import { type ActivityLogAction, type ActivityLogEntry, type Person } from "@/lib/model";

type ActivityLogRow = {
  id: number;
  created_at: string;
  action: ActivityLogAction;
  summary: string;
  receipt_id: string | null;
  receipt_name: string | null;
  actor_person: Person | null;
  affected_people: string;
};

export function insertActivityEntries(
  db: DatabaseSync,
  entries: PendingActivityLogEntry[],
  actor: Person | null,
  createdAt = new Date().toISOString(),
  tripId: string,
) {
  if (!entries.length) return;
  const insert = db.prepare(`INSERT INTO activity_logs(
    trip_id, created_at, action, summary, receipt_id, receipt_name, actor_person, affected_people
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const entry of entries) {
    insert.run(
      tripId, createdAt,
      entry.action,
      entry.summary,
      entry.receiptId,
      entry.receiptName,
      actor,
      JSON.stringify(entry.affectedPeople),
    );
  }
}

export function readActivityLogsFromDatabase(db: DatabaseSync, limit = 1_000, tripId: string): ActivityLogEntry[] {
  const safeLimit = Math.max(1, Math.min(5_000, Math.floor(limit)));
  const rows = db.prepare(`SELECT
    id, created_at, action, summary, receipt_id, receipt_name, actor_person, affected_people
  FROM activity_logs WHERE trip_id = ? ORDER BY created_at DESC, id DESC LIMIT ?`).all(tripId, safeLimit) as ActivityLogRow[];
  const entries = rows.map((row) => {
    let affectedPeople: Person[] = [];
    try {
      const parsed = JSON.parse(row.affected_people) as unknown;
      if (Array.isArray(parsed)) affectedPeople = [...new Set(parsed.filter((person): person is string => typeof person === "string"))];
    } catch {
      // Malformed legacy metadata should not make the activity page unavailable.
    }
    return {
      id: row.id,
      createdAt: row.created_at,
      action: row.action,
      summary: row.summary,
      receiptId: row.receipt_id,
      receiptName: row.receipt_name,
      actor: row.actor_person,
      affectedPeople,
    };
  });
  return groupActivityLogEntries(entries);
}
