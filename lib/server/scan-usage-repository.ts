import type { DatabaseSync } from "node:sqlite";

export type ReceiptScanUsage = {
  date: string;
  timeZone: "Europe/Vienna";
  used: number;
  limit: number;
  remaining: number;
};

function viennaDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "Europe/Vienna",
    year: "numeric",
  }).formatToParts(now);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

export function readReceiptScanUsageFromDatabase(db: DatabaseSync, limit = 20, now = new Date()): ReceiptScanUsage {
  const date = viennaDate(now);
  const row = db.prepare("SELECT scan_count FROM receipt_scan_usage WHERE scan_date = ?").get(date) as
    | { scan_count: number }
    | undefined;
  const used = row?.scan_count ?? 0;
  return { date, timeZone: "Europe/Vienna", used, limit, remaining: Math.max(0, limit - used) };
}

export function reserveReceiptScanInDatabase(db: DatabaseSync, limit = 20, now = new Date()) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const usage = readReceiptScanUsageFromDatabase(db, limit, now);
    if (usage.remaining === 0) {
      db.exec("COMMIT");
      return { allowed: false as const, usage };
    }
    db.prepare(`INSERT INTO receipt_scan_usage(scan_date, scan_count, updated_at)
      VALUES (?, 1, ?)
      ON CONFLICT(scan_date) DO UPDATE SET
        scan_count = receipt_scan_usage.scan_count + 1,
        updated_at = excluded.updated_at`).run(usage.date, now.toISOString());
    db.exec("COMMIT");
    return {
      allowed: true as const,
      usage: { ...usage, used: usage.used + 1, remaining: usage.remaining - 1 },
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
