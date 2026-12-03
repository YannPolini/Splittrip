import type { DatabaseSync } from "node:sqlite";

export function personIsAdmin(db: DatabaseSync, person: string | null) {
  return Boolean(person && db.prepare("SELECT 1 FROM auth_users WHERE person = ? AND is_admin = 1 AND disabled = 0").get(person));
}
