import type { DatabaseSync } from "node:sqlite";
import type { AccountProfile } from "@/lib/account-profile";

// Active accounts appear in the traveller picker. Former members remain visible to their trip companions.
const visible = `(u.disabled = 0 OR ? IS NULL OR EXISTS (
  SELECT 1 FROM trip_members mine JOIN trip_members theirs ON mine.trip_id = theirs.trip_id
  WHERE mine.person = ? AND theirs.person = u.person))`;

export function accountDirectory(db: DatabaseSync, viewer: string | null) {
  const rows = db.prepare(`SELECT u.person, u.username, u.disabled, coalesce(p.display_name, u.person) AS displayName,
    CASE WHEN p.photo GLOB '/portraits/*' THEN p.photo END AS preset,
    CASE WHEN p.photo IS NOT NULL THEN p.photo_revision END AS revision
    FROM auth_users u LEFT JOIN account_profiles p ON p.username = u.username
    WHERE ${visible} ORDER BY displayName COLLATE NOCASE`).all(viewer, viewer);
  return rows.map(row => ({
    person: String(row.person), username: String(row.username), disabled: !!row.disabled,
    profile: { ...(typeof row.preset === "string" ? { preset: row.preset } : {}), displayName: String(row.displayName), photo: row.revision === null ? null :
      "/api/accounts/photo?username=" + encodeURIComponent(String(row.username)) + "&v=" + row.revision } satisfies AccountProfile,
  }));
}

export function readDirectoryPhoto(db: DatabaseSync, viewer: string | null, username: string) {
  return db.prepare(`SELECT p.photo FROM auth_users u JOIN account_profiles p ON p.username = u.username
    WHERE u.username = ? AND p.photo IS NOT NULL AND ${visible}`).get(username, viewer, viewer)?.photo;
}
