import type { DatabaseSync } from "node:sqlite";

export const DATABASE_SCHEMA_VERSION = 2;
const PENDING_IMAGE_MAX_AGE_MS = 24 * 60 * 60 * 1_000;

const schemaSql = `
CREATE TABLE account_profiles (
  username TEXT PRIMARY KEY COLLATE NOCASE REFERENCES auth_users(username) ON DELETE CASCADE,
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 64),
  photo TEXT,
  show_shopping_list INTEGER NOT NULL DEFAULT 1 CHECK (show_shopping_list IN (0,1)),
  photo_revision INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE account_split_exclusions (
  username TEXT NOT NULL COLLATE NOCASE REFERENCES auth_users(username) ON DELETE CASCADE,
  category TEXT NOT NULL,
  PRIMARY KEY (username, category)
);

CREATE TABLE activity_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ( 'receipt_added', 'receipt_updated', 'receipt_deleted', 'image_attached', 'image_removed', 'settlement_paid', 'settlement_unpaid', 'shopping_item_added', 'shopping_item_completed', 'shopping_item_reopened', 'shopping_item_deleted' )),
  summary TEXT NOT NULL,
  receipt_id TEXT,
  receipt_name TEXT,
  actor_person TEXT,
  affected_people TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE auth_login_attempts (
  attempt_key TEXT PRIMARY KEY,
  failures INTEGER NOT NULL,
  first_failure_at INTEGER NOT NULL,
  blocked_until INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE auth_sessions (
  token_hash TEXT PRIMARY KEY,
  username TEXT NOT NULL REFERENCES auth_users(username) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE auth_users (
  username TEXT PRIMARY KEY COLLATE NOCASE,
  person TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 1 CHECK (must_change_password IN (0, 1)),
  disabled INTEGER NOT NULL DEFAULT 0 CHECK (disabled IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0,1))
);

CREATE TABLE item_allocations (
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  person TEXT NOT NULL,
  included INTEGER NOT NULL CHECK (included IN (0, 1)),
  percentage REAL NOT NULL DEFAULT 0 CHECK (percentage >= 0),
  units REAL NOT NULL DEFAULT 0 CHECK (units >= 0),
  PRIMARY KEY (item_id, person)
);

CREATE TABLE items (
  id TEXT PRIMARY KEY,
  receipt_id TEXT NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
  original_name TEXT NOT NULL,
  english_name TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity >= 0),
  unit_cents INTEGER NOT NULL CHECK (unit_cents >= 0),
  total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
  split_mode TEXT NOT NULL CHECK (split_mode IN ('equal', 'custom', 'units')),
  deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1)),
  position INTEGER NOT NULL,
  emoji TEXT,
  category TEXT,
  use_category_defaults INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE receipt_images (
  receipt_id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif')),
  byte_size INTEGER NOT NULL CHECK (byte_size > 0 AND byte_size <= 15000000),
  image_bytes BLOB NOT NULL,
  pending INTEGER NOT NULL DEFAULT 0 CHECK (pending IN (0, 1)),
  updated_at TEXT NOT NULL
);

CREATE TABLE receipt_scan_usage (
  scan_date TEXT PRIMARY KEY,
  scan_count INTEGER NOT NULL CHECK (scan_count >= 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE receipts (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  merchant TEXT NOT NULL,
  receipt_date TEXT NOT NULL,
  payer TEXT,
  total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
  note TEXT NOT NULL DEFAULT '',
  needs_review INTEGER NOT NULL DEFAULT 0 CHECK (needs_review IN (0, 1)),
  locked INTEGER NOT NULL DEFAULT 0 CHECK (locked IN (0, 1)),
  position INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT,
  emoji TEXT
);

CREATE TABLE registration_invites (
  id INTEGER PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  max_uses INTEGER NOT NULL CHECK (max_uses > 0),
  used INTEGER NOT NULL DEFAULT 0 CHECK (used >= 0 AND used <= max_uses),
  expires_at INTEGER NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0,1))
);

CREATE TABLE registration_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  mode TEXT NOT NULL CHECK (mode IN ('invite-only','open')),
  account_limit INTEGER CHECK (account_limit IS NULL OR account_limit >= 1)
);

CREATE TABLE shopping_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  item_text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT,
  completed_at TEXT,
  completed_by TEXT,
  emoji TEXT,
  emoji_pending INTEGER NOT NULL DEFAULT 0 CHECK (emoji_pending IN (0, 1))
);

CREATE TABLE trip_members (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  person TEXT NOT NULL,
  added_at TEXT NOT NULL,
  PRIMARY KEY (trip_id, person)
);

CREATE TABLE trip_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  from_person TEXT NOT NULL,
  to_person TEXT NOT NULL,
  cents INTEGER NOT NULL CHECK (cents > 0),
  paid_at TEXT NOT NULL,
  recorded_by TEXT,
  CHECK (from_person != to_person)
);

CREATE TABLE trip_revisions (
  trip_id TEXT PRIMARY KEY REFERENCES trips(id) ON DELETE CASCADE,
  value INTEGER NOT NULL DEFAULT 0 CHECK (value >= 0)
);

CREATE TABLE trips (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  created_at TEXT NOT NULL,
  created_by TEXT,
  cover TEXT,
  currency TEXT NOT NULL DEFAULT 'EUR',
  emoji TEXT
);

CREATE INDEX idx_activity_logs_trip_created_at ON activity_logs(trip_id, created_at DESC, id DESC);

CREATE INDEX idx_auth_sessions_expires_at ON auth_sessions(expires_at);

CREATE INDEX idx_items_receipt_position ON items(receipt_id, position);

CREATE INDEX idx_receipts_trip_date_position ON receipts(trip_id, receipt_date DESC, position);

CREATE INDEX idx_shopping_items_trip_created_at ON shopping_items(trip_id, created_at, id);

CREATE INDEX idx_trip_members_person ON trip_members(person, trip_id);

CREATE INDEX idx_trip_payments_trip_paid_at ON trip_payments(trip_id, paid_at DESC, id DESC);

CREATE UNIQUE INDEX one_administrator ON auth_users(is_admin) WHERE is_admin = 1;
`;

export function initializeDatabaseSchema(db: DatabaseSync) {
  db.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL");
  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' LIMIT 1").get();
    if (existing) {
      const hasMeta = db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'app_meta'").get();
      const version = hasMeta && db.prepare("SELECT value FROM app_meta WHERE key = 'schema_version'").get()?.value;
      if (version === "1") {
        db.exec("ALTER TABLE trips ADD COLUMN currency TEXT NOT NULL DEFAULT 'EUR'");
        db.prepare("UPDATE app_meta SET value = ? WHERE key = 'schema_version'").run(String(DATABASE_SCHEMA_VERSION));
      } else if (version !== String(DATABASE_SCHEMA_VERSION)) {
        throw new Error("Unsupported Splittrip database version. Use a fresh data volume for this release.");
      }
    } else {
      db.exec(schemaSql);
      db.prepare("INSERT INTO app_meta(key, value) VALUES ('schema_version', ?), ('first_run', 'pending')").run(String(DATABASE_SCHEMA_VERSION));
      db.exec("INSERT INTO registration_settings(id, mode) VALUES (1, 'invite-only')");
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function cleanupOrphanedPendingReceiptImages(db: DatabaseSync, now = Date.now()) {
  const cutoff = new Date(now - PENDING_IMAGE_MAX_AGE_MS).toISOString();
  return db.prepare(`DELETE FROM receipt_images
    WHERE pending = 1
      AND receipt_id NOT IN (SELECT id FROM receipts)
      AND updated_at < ?`).run(cutoff).changes;
}
