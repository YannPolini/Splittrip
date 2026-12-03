import { randomBytes, scryptSync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

export const travelers = ["Yara", "Drew", "Tess", "Finn", "Sage"];

export function fixtureFetch(url, options) {
  const target = new URL(url);
  if (/^\/api\/(receipts|shopping-list|settlements|activity-logs|logs)(\/|$)/.test(target.pathname) && !target.searchParams.has("tripId")) {
    target.searchParams.set("tripId", "test-trip");
  }
  return globalThis.fetch(target, options);
}

export function createFixtureTrip(path, password) {
  const db = new DatabaseSync(path);
  try {
    if (db.prepare("SELECT 1 FROM auth_users LIMIT 1").get()) return false;
    const salt = randomBytes(16);
    const hash = ["scrypt", salt.toString("base64url"), scryptSync(password, salt, 64).toString("base64url")].join("$");
    const now = new Date().toISOString();
    db.exec("BEGIN IMMEDIATE");
    db.prepare("UPDATE app_meta SET value = 'complete' WHERE key = 'first_run'").run();
    db.prepare("INSERT INTO app_meta(key, value) VALUES ('auth_default_password_hash', ?)").run(hash);
    const account = db.prepare("INSERT INTO auth_users(username,person,password_hash,created_at,updated_at,is_admin) VALUES (?,?,?,unixepoch(),unixepoch(),?)");
    for (const [index, person] of travelers.entries()) account.run(person.toLowerCase(), person, hash, Number(index === 0));
    db.prepare("INSERT INTO trips(id,name,created_at,created_by) VALUES ('test-trip','Test trip',?,?)").run(now, travelers[0]);
    const member = db.prepare("INSERT INTO trip_members(trip_id,person,added_at) VALUES ('test-trip',?,?)");
    for (const person of travelers) member.run(person, now);
    db.exec("INSERT INTO trip_revisions(trip_id,value) VALUES ('test-trip',0); COMMIT");
    return true;
  } finally { db.close(); }
}
