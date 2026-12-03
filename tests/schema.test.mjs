import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { initializeDatabaseSchema } from "../lib/server/database-schema.ts";

test("the release schema initializes once with an empty library", () => {
  const db = new DatabaseSync(":memory:");
  try {
    initializeDatabaseSchema(db);
    initializeDatabaseSchema(db);
    for (const table of ["trips", "auth_users", "receipts", "receipt_images", "trip_payments"]) {
      assert.equal(db.prepare("SELECT COUNT(*) AS count FROM " + table).get().count, 0);
    }
    assert.equal(db.prepare("SELECT value FROM app_meta WHERE key = 'first_run'").get().value, "pending");
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally { db.close(); }
});

test("an unsupported database is preserved", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("CREATE TABLE app_meta(key TEXT PRIMARY KEY, value TEXT); INSERT INTO app_meta VALUES ('schema_version','99')");
    assert.throws(() => initializeDatabaseSchema(db), /Unsupported Splittrip database version/);
    assert.equal(db.prepare("SELECT value FROM app_meta WHERE key='schema_version'").get().value, "99");
    assert.equal(db.prepare("SELECT 1 FROM sqlite_schema WHERE name='auth_users'").get(), undefined);
  } finally { db.close(); }
});

test("existing v1 trips keep their amounts and acquire EUR on upgrade", () => {
  const db = new DatabaseSync(":memory:");
  try {
    initializeDatabaseSchema(db);
    db.exec(`ALTER TABLE trips DROP COLUMN currency;
      UPDATE app_meta SET value = '1' WHERE key = 'schema_version';
      INSERT INTO trips(id, name, created_at) VALUES ('old','Old trip','2026-01-01');
      INSERT INTO trip_payments(trip_id, from_person, to_person, cents, paid_at)
        VALUES ('old','A','B',1250,'2026-01-02')`);
    initializeDatabaseSchema(db);
    initializeDatabaseSchema(db);
    assert.equal(db.prepare("SELECT currency FROM trips WHERE id = 'old'").get().currency, "EUR");
    assert.equal(db.prepare("SELECT cents FROM trip_payments WHERE trip_id = 'old'").get().cents, 1250);
  } finally { db.close(); }
});
