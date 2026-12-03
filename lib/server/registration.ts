import { createHash, randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Invitation, RegistrationMode, RegistrationSettings } from "@/lib/registration-types";

export function registrationSettings(db: DatabaseSync): RegistrationSettings {
  return db.prepare(`SELECT mode, account_limit AS accountLimit,
    (SELECT COUNT(*) FROM auth_users WHERE disabled = 0) AS activeAccounts
    FROM registration_settings WHERE id = 1`).get() as RegistrationSettings;
}

export function capacityError(db: DatabaseSync) {
  const { activeAccounts, accountLimit } = registrationSettings(db);
  return accountLimit !== null && activeAccounts >= accountLimit ? "The instance has reached its active account limit." : null;
}

export const positiveInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 1;

export function saveSettings(db: DatabaseSync, mode: RegistrationMode, limit: number | null) {
  db.prepare("UPDATE registration_settings SET mode = ?, account_limit = ? WHERE id = 1").run(mode, limit);
}

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export function createInvitation(db: DatabaseSync, label: string, maxUses: number, expiresAt: number) {
  const token = randomBytes(32).toString("base64url");
  db.prepare(`INSERT INTO registration_invites(label, max_uses, expires_at, token_hash)
    VALUES (?, ?, ?, ?)`).run(label, maxUses, expiresAt, hash(token));
  return token;
}

export function adminRegistrationState(db: DatabaseSync) {
  const invitations = db.prepare(`SELECT id, label, max_uses AS maxUses, used, expires_at AS expiresAt, revoked
    FROM registration_invites ORDER BY id DESC`).all() as Invitation[];
  return { ...registrationSettings(db), invitations: invitations.map((invite) => ({ ...invite })) };
}

export function registrationEligibility(db: DatabaseSync, token: string | null): { inviteId: number | null } | { error: string } {
  const full = capacityError(db);
  if (full) return { error: full } as const;
  if (token !== null) {
    const invite = /^[A-Za-z0-9_-]{43}$/.test(token) && db.prepare(`SELECT id FROM registration_invites
      WHERE token_hash = ? AND revoked = 0 AND used < max_uses AND expires_at > ?`).get(hash(token), Date.now());
    if (!invite) return { error: "This invitation is invalid, expired, revoked or fully used." } as const;
    return { inviteId: Number(invite.id) } as const;
  }
  if (registrationSettings(db).mode !== "open") return { error: "An invitation is required to create an account." } as const;
  return { inviteId: null } as const;
}
