import { DATABASE_SCHEMA_VERSION } from "./database-schema";
import { setInterval, setTimeout } from "node:timers/promises";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { backup, DatabaseSync } from "node:sqlite";

export type DatabaseSnapshotKind = "scheduled-am" | "scheduled-pm" | "manual" | "pre-restore";

export type DatabaseSnapshotInfo = {
  name: string;
  kind: DatabaseSnapshotKind;
  createdAt: string;
  size: number;
  revision: number;
  receiptCount: number;
  shoppingItemCount: number;
  paymentCount: number;
  lastActivityAt: string | null;
};

type DatabaseSnapshotRuntime = {
  closeDatabase: () => void;
  databasePath: () => string;
  getDatabase: () => DatabaseSync;
  getRevision: (db: DatabaseSync) => number;
};

const SNAPSHOT_NAME_PATTERN = /^splittrip-(\d{4}-\d{2}-\d{2})-(\d{2})-(\d{2})-(\d{2})-(\d{3})-(scheduled-am|scheduled-pm|manual|pre-restore)\.sqlite$/;
const SCHEDULED_SNAPSHOT_RETENTION = 60;
const ON_DEMAND_SNAPSHOT_RETENTION = 20;
const SNAPSHOT_CHECK_INTERVAL_MS = 15 * 60 * 1_000;

export function createDatabaseSnapshotService(runtime: DatabaseSnapshotRuntime) {
  let schedulerStarted = false;
  let operationQueue: Promise<void> = Promise.resolve();

  const snapshotsDirectory = () =>
    process.env.SPLITTRIP_SNAPSHOT_DIR ?? resolve(dirname(runtime.databasePath()), "snapshots");

  const viennaDateTimeParts = (now = new Date()) => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
      minute: "2-digit",
      month: "2-digit",
      second: "2-digit",
      timeZone: "Europe/Vienna",
      year: "numeric",
    }).formatToParts(now);
    const value = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((part) => part.type === type)?.value ?? "00";
    return {
      date: `${value("year")}-${value("month")}-${value("day")}`,
      hour: Number(value("hour")),
      hourText: value("hour"),
      minute: value("minute"),
      second: value("second"),
    };
  };

  const snapshotName = (kind: DatabaseSnapshotKind, now = new Date()) => {
    const parts = viennaDateTimeParts(now);
    const milliseconds = String(now.getMilliseconds()).padStart(3, "0");
    return `splittrip-${parts.date}-${parts.hourText}-${parts.minute}-${parts.second}-${milliseconds}-${kind}.sqlite`;
  };

  const scheduledSnapshotName = (now = new Date()) => {
    const parts = viennaDateTimeParts(now);
    const kind: DatabaseSnapshotKind = parts.hour < 12 ? "scheduled-am" : "scheduled-pm";
    const slotHour = kind === "scheduled-am" ? "00" : "12";
    return `splittrip-${parts.date}-${slotHour}-00-00-000-${kind}.sqlite`;
  };

  const enqueueOperation = <T,>(operation: () => Promise<T>) => {
    const result = operationQueue.then(operation, operation);
    operationQueue = result.then(() => undefined, () => undefined);
    return result;
  };

  const snapshotPathForName = (name: string) => {
    if (!SNAPSHOT_NAME_PATTERN.test(name) || basename(name) !== name) {
      throw new Error("Invalid snapshot name.");
    }
    const directory = resolve(snapshotsDirectory());
    const path = resolve(directory, name);
    if (dirname(path) !== directory) throw new Error("Invalid snapshot path.");
    return path;
  };

  const snapshotKind = (name: string): DatabaseSnapshotKind => {
    const match = SNAPSHOT_NAME_PATTERN.exec(name);
    if (!match) throw new Error("Invalid snapshot name.");
    return match[6] as DatabaseSnapshotKind;
  };

  const validateDatabaseFile = (path: string) => {
    const candidate = new DatabaseSync(path, { readOnly: true });
    try {
      const row = candidate.prepare("PRAGMA integrity_check").get() as { integrity_check?: string };
      if (row.integrity_check !== "ok") throw new Error("Snapshot integrity check failed.");
      const meta = candidate.prepare("SELECT value FROM app_meta WHERE key = 'schema_version'").get() as
        | { value: string }
        | undefined;
      if (meta?.value !== "1" && meta?.value !== String(DATABASE_SCHEMA_VERSION)) throw new Error("Unsupported Splittrip snapshot version.");
    } finally {
      candidate.close();
    }
  };

  const pruneSnapshots = () => {
    const directory = snapshotsDirectory();
    if (!existsSync(directory)) return;
    const grouped = new Map<"scheduled" | "on-demand", string[]>([
      ["scheduled", []],
      ["on-demand", []],
    ]);
    for (const name of readdirSync(directory)) {
      if (!SNAPSHOT_NAME_PATTERN.test(name)) continue;
      const kind = snapshotKind(name);
      grouped.get(kind.startsWith("scheduled") ? "scheduled" : "on-demand")!.push(name);
    }
    for (const [group, names] of grouped) {
      names.sort().reverse();
      const keep = group === "scheduled" ? SCHEDULED_SNAPSHOT_RETENTION : ON_DEMAND_SNAPSHOT_RETENTION;
      for (const name of names.slice(keep)) rmSync(snapshotPathForName(name), { force: true });
    }
  };

  const createSnapshot = async (kind: DatabaseSnapshotKind, name = snapshotName(kind)) => {
    const directory = snapshotsDirectory();
    mkdirSync(directory, { recursive: true });
    const destination = snapshotPathForName(name);
    if (!existsSync(destination)) {
      await backup(runtime.getDatabase(), destination);
      validateDatabaseFile(destination);
    }
    pruneSnapshots();
    return destination;
  };

  const ensureScheduledSnapshot = (now = new Date()) => enqueueOperation(() => {
    const name = scheduledSnapshotName(now);
    return createSnapshot(snapshotKind(name), name);
  });

  const createManualSnapshot = () => enqueueOperation(() => createSnapshot("manual"));

  const startScheduler = () => {
    if (schedulerStarted || process.env.NODE_ENV === "test") return;
    schedulerStarted = true;
    const createIfNeeded = () => {
      void ensureScheduledSnapshot().catch((error) => {
        console.error("The scheduled database snapshot could not be created.", error);
      });
    };
    void (async () => {
      await setTimeout(0, undefined, { ref: false });
      createIfNeeded();
      for await (const check of setInterval(SNAPSHOT_CHECK_INTERVAL_MS, createIfNeeded, { ref: false })) {
        check();
      }
    })();
  };

  const readSnapshotInfo = (name: string): DatabaseSnapshotInfo | null => {
    const path = snapshotPathForName(name);
    const match = SNAPSHOT_NAME_PATTERN.exec(name);
    if (!match || !existsSync(path)) return null;
    const candidate = new DatabaseSync(path, { readOnly: true });
    try {
      const scalar = (sql: string) => {
        try {
          const row = candidate.prepare(sql).get() as { value: number | string | null } | undefined;
          return row?.value ?? 0;
        } catch {
          return 0;
        }
      };
      const createdAt = new Date(`${match[1]}T${match[2]}:${match[3]}:${match[4]}.${match[5]}`).toISOString();
      return {
        name,
        kind: match[6] as DatabaseSnapshotKind,
        createdAt,
        size: statSync(path).size,
        revision: Number(scalar(`SELECT COALESCE(
          (SELECT MAX(value) FROM trip_revisions),
          CAST((SELECT value FROM app_meta WHERE key = 'revision') AS INTEGER),
          0
        ) AS value`)),
        receiptCount: Number(scalar("SELECT COUNT(*) AS value FROM receipts")),
        shoppingItemCount: Number(scalar("SELECT COUNT(*) AS value FROM shopping_items")),
        paymentCount: Number(scalar("SELECT COUNT(*) AS value FROM trip_payments")),
        lastActivityAt: String(scalar("SELECT MAX(created_at) AS value FROM activity_logs") || "") || null,
      };
    } finally {
      candidate.close();
    }
  };

  const listSnapshots = () => {
    const directory = snapshotsDirectory();
    if (!existsSync(directory)) return [];
    return readdirSync(directory)
      .filter((name) => SNAPSHOT_NAME_PATTERN.test(name))
      .sort()
      .reverse()
      .map(readSnapshotInfo)
      .filter((snapshot): snapshot is DatabaseSnapshotInfo => Boolean(snapshot));
  };

  const status = () => {
    const currentSlotName = scheduledSnapshotName(new Date());
    return {
      directory: snapshotsDirectory(),
      schedule: "Twice daily, at 00:00 and 12:00 Europe/Vienna",
      scheduledRetention: SCHEDULED_SNAPSHOT_RETENTION,
      onDemandRetention: ON_DEMAND_SNAPSHOT_RETENTION,
      currentSlotCovered: existsSync(snapshotPathForName(currentSlotName)),
    };
  };

  const restoreSnapshot = (name: string) => enqueueOperation(async () => {
    const source = snapshotPathForName(name);
    if (!existsSync(source)) throw new Error("Snapshot not found.");
    validateDatabaseFile(source);


    const path = runtime.databasePath();
    const temporaryPath = `${path}.restore-next`;
    const previousPath = `${path}.restore-previous`;
    rmSync(temporaryPath, { force: true });
    copyFileSync(source, temporaryPath);
    validateDatabaseFile(temporaryPath);
    await createSnapshot("pre-restore");

    runtime.closeDatabase();
    rmSync(`${path}-wal`, { force: true });
    rmSync(`${path}-shm`, { force: true });
    rmSync(previousPath, { force: true });
    if (existsSync(path)) renameSync(path, previousPath);
    try {
      renameSync(temporaryPath, path);
      const restored = runtime.getDatabase();
      validateDatabaseFile(path);
      const revision = runtime.getRevision(restored);
      rmSync(previousPath, { force: true });
      return { restored: true as const, name, revision };
    } catch (error) {
      runtime.closeDatabase();
      rmSync(path, { force: true });
      if (existsSync(previousPath)) renameSync(previousPath, path);
      runtime.getDatabase();
      throw error;
    } finally {
      rmSync(temporaryPath, { force: true });
    }
  });

  return {
    deleteSnapshot: (name: string) => enqueueOperation(async () => {
      const path = snapshotPathForName(name);
      if (!existsSync(path)) throw new Error("Snapshot not found.");
      rmSync(path);
    }),
    createManualSnapshot,
    ensureScheduledSnapshot,
    listSnapshots,
    restoreSnapshot,
    startScheduler,
    status,
  };
}
