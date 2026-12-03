import {
  createHash,
  createHmac,
  randomBytes,
  scrypt as scryptCallback,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { capacityError, registrationEligibility } from "@/lib/server/registration";
import { promisify } from "node:util";
import type { DatabaseSync } from "node:sqlite";
import type { Person } from "@/lib/model";
import { getDatabase } from "@/lib/database";

const scrypt = promisify(scryptCallback);
const SCRYPT_KEY_LENGTH = 64;
const SESSION_LIFETIME_SECONDS = 30 * 24 * 60 * 60;
const SESSION_REFRESH_AFTER_SECONDS = 7 * 24 * 60 * 60;
const LOGIN_WINDOW_SECONDS = 10 * 60;
const LOGIN_LOCKOUT_SECONDS = 5 * 60;
const MAX_LOGIN_FAILURES = 5;

type AuthUserRow = {
  username: string;
  person: Person;
  password_hash: string;
  must_change_password: number;
  disabled: number;
  is_admin: number;
};

type SessionRow = AuthUserRow & {
  created_at: number;
  last_seen_at: number;
  expires_at: number;
};

export type AuthUser = {
  username: string;
  person: Person;
  mustChangePassword: boolean;
  isAdmin: boolean;
};

export type AuthSession = {
  user: AuthUser;
  refreshCookie: boolean;
};

export type AdminAccount = AuthUser & {
  disabled: boolean;
};

const DEFAULT_PASSWORD_META_KEY = "auth_default_password_hash";

function normalizeUsername(username: string) {
  return username.trim().toLocaleLowerCase("en-US");
}

function passwordHash(password: string) {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, SCRYPT_KEY_LENGTH);
  return `scrypt$${salt.toString("base64url")}$${derived.toString("base64url")}`;
}

const DUMMY_PASSWORD_HASH = passwordHash("not-a-real-splittrip-password");

async function passwordMatches(password: string, encoded: string) {
  const [algorithm, saltText, hashText] = encoded.split("$");
  if (algorithm !== "scrypt" || !saltText || !hashText) return false;
  try {
    const expected = Buffer.from(hashText, "base64url");
    if (expected.length !== SCRYPT_KEY_LENGTH) return false;
    const actual = await scrypt(password, Buffer.from(saltText, "base64url"), expected.length) as Buffer;
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function userFromRow(row: AuthUserRow): AuthUser {
  return {
    username: row.username,
    isAdmin: Boolean(row.is_admin),
    person: row.person,
    mustChangePassword: Boolean(row.must_change_password),
  };
}

function findUser(db: DatabaseSync, username: string) {
  return db.prepare(`SELECT username, person, password_hash, must_change_password, disabled, is_admin
    FROM auth_users WHERE username = ? COLLATE NOCASE`).get(normalizeUsername(username)) as
    | AuthUserRow
    | undefined;
}

function findUserByPerson(db: DatabaseSync, person: Person) {
  return db.prepare(`SELECT username, person, password_hash, must_change_password, disabled, is_admin
    FROM auth_users WHERE person = ? COLLATE NOCASE`).get(person.trim()) as AuthUserRow | undefined;
}

export function firstRunRequired(db = getDatabase()) {
  return db.prepare("SELECT 1 FROM app_meta WHERE key = 'first_run' AND value = 'pending' AND NOT EXISTS (SELECT 1 FROM auth_users)").get() !== undefined;
}

export function setupAdministrator(username: string, password: string, key: string, db = getDatabase()) {
  if (!firstRunRequired(db)) return { error: "Setup is already complete." } as const;
  const expected = process.env.SPLITTRIP_INITIAL_PASSWORD ?? "";
  if (expected.length < 12) return { error: "Set a host setup code of at least 12 characters in SPLITTRIP_INITIAL_PASSWORD." } as const;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(digest(key), digest(expected))) return { error: "The host setup code is incorrect." } as const;
  if (password.length < 8 || password.length > 128 || password === expected) return { error: "Choose an 8–128 character password different from the setup code." } as const;
  const identity = accountIdentity(normalizeUsername(username), username);
  if ("error" in identity) return identity;
  return accountWrite(db, () => {
    if (!firstRunRequired(db)) return { error: "Setup is already complete." } as const;
    const result = insertAccount(db, identity.person, identity.username, passwordHash(password), false, true);
    if (!("error" in result)) {
      db.prepare("INSERT INTO account_profiles(username, display_name) VALUES (?, ?)").run(identity.username, identity.username);
      db.prepare("UPDATE app_meta SET value = 'complete' WHERE key = 'first_run'").run();
    }
    return result;
  });
}

export function listAdminAccounts(db = getDatabase()) {
  const rows = db.prepare(`SELECT username, person, password_hash, must_change_password, disabled, is_admin
    FROM auth_users ORDER BY disabled, person COLLATE NOCASE`).all() as AuthUserRow[];
  return rows.map((row) => ({ ...userFromRow(row), disabled: Boolean(row.disabled) })) satisfies AdminAccount[];
}

function accountIdentity(personInput: string, usernameInput: string): { person: string; username: string } | { error: string } {
  const person = personInput.trim().replace(/\s+/g, " ");
  const username = normalizeUsername(usernameInput);
  if (person.length < 1 || person.length > 60 || [...person].some((character) => {
    const point = character.codePointAt(0) ?? 0;
    return point <= 31 || point === 127;
  })) {
    return { error: "Choose a name between 1 and 60 characters." } as const;
  }
  if (username.length < 2 || username.length > 40 || !/^[a-z0-9][a-z0-9._-]*$/.test(username)) {
    return { error: "Use 2–40 lowercase letters, numbers, dots, dashes, or underscores for the username." } as const;
  }
  if (!person.isWellFormed() || person in Object.prototype || person === "all") return { error: "Choose another display name." } as const;
  return { person, username } as const;
}

function accountWrite<T>(db: DatabaseSync, write: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = write();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function insertAccount(db: DatabaseSync, person: Person, username: string, encoded: string, mustChangePassword: boolean, isAdmin = false) {
  const full = capacityError(db);
  if (full) return { error: full } as const;
  const retired = db.prepare("SELECT value FROM app_meta WHERE key GLOB 'retired_person:*'").all();
  if (retired.some(row => person.localeCompare(String(row.value), undefined, { sensitivity: "accent" }) === 0)
      || findUser(db, username) || findUserByPerson(db, person)) {
    return { error: "That name or username is already in use." } as const;
  }
  const now = Math.floor(Date.now() / 1000);
  db.prepare(`INSERT INTO auth_users(username, person, password_hash, must_change_password, disabled, created_at, updated_at, is_admin)
    VALUES (?, ?, ?, ?, 0, ?, ?, ?)`).run(username, person, encoded, Number(mustChangePassword), now, now, Number(isAdmin));
  return { user: { username, person, mustChangePassword, isAdmin, disabled: false } satisfies AdminAccount } as const;
}

export function createAccount(personInput: string, usernameInput: string, db = getDatabase()) {
  const identity = accountIdentity(personInput, usernameInput);
  if ("error" in identity) return identity;
  return accountWrite(db, () => {
    const recovery = db.prepare("SELECT value FROM app_meta WHERE key = ?").get(DEFAULT_PASSWORD_META_KEY);
    if (!recovery?.value) return { error: "Set the default password before creating an account." } as const;
    return insertAccount(db, identity.person, identity.username, String(recovery.value), true);
  });
}

export async function registerAccount(personInput: string, usernameInput: string, password: string, token: string | null) {
  const identity = accountIdentity(personInput, usernameInput);
  if ("error" in identity) return identity;
  if (password.length < 8 || password.length > 128) return { error: "Choose a password between 8 and 128 characters." };
  let db = getDatabase();
  if (!db.prepare("SELECT 1 FROM auth_users LIMIT 1").get()) return { error: "The host must initialize the administrator account first." };
  const initial = registrationEligibility(db, token);
  if ("error" in initial) return initial;

  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, SCRYPT_KEY_LENGTH) as Buffer;
  const encoded = `scrypt$${salt.toString("base64url")}$${derived.toString("base64url")}`;
  // A restore or policy change can occur while scrypt runs.
  db = getDatabase();
  return accountWrite(db, () => {
    const access = registrationEligibility(db, token);
    if ("error" in access) return access;
    // Membership checks treat canonically equivalent and case-equivalent names alike.
    const identities = db.prepare("SELECT person FROM auth_users UNION SELECT person FROM trip_members").all();
    if (identities.some(row => identity.person.localeCompare(String(row.person), undefined, { sensitivity: "accent" }) === 0)) {
      return { error: "That display name is already in use." };
    }
    const result = insertAccount(db, identity.person, identity.username, encoded, false);
    if (!("error" in result) && access.inviteId !== null) {
      db.prepare("UPDATE registration_invites SET used = used + 1 WHERE id = ?").run(access.inviteId);
    }
    return result;
  });
}

export function setAccountDisabled(person: Person, disabled: boolean, db = getDatabase()) {
  return accountWrite(db, () => {
    const user = findUserByPerson(db, person);
    if (!user) return { error: "Account not found." } as const;
    if (user.is_admin && disabled) return { error: "The administrator account cannot be deactivated." } as const;
    if (user.disabled && !disabled) {
      const full = capacityError(db);
      if (full) return { error: full } as const;
    }
    const now = Math.floor(Date.now() / 1000);
    db.prepare("UPDATE auth_users SET disabled = ?, updated_at = ? WHERE username = ?").run(Number(disabled), now, user.username);
    if (disabled) db.prepare("DELETE FROM auth_sessions WHERE username = ?").run(user.username);
    return { user: { ...userFromRow(user), disabled } satisfies AdminAccount } as const;
  });
}

export function defaultRecoveryPasswordIsConfigured(db = getDatabase()) {
  const row = db.prepare("SELECT value FROM app_meta WHERE key = ?")
    .get(DEFAULT_PASSWORD_META_KEY) as { value: string } | undefined;
  return Boolean(row?.value);
}

export function setDefaultRecoveryPassword(password: string, db = getDatabase()) {
  if (password.length < 8 || password.length > 128) {
    return { error: "Choose a default password between 8 and 128 characters." } as const;
  }
  db.prepare(`INSERT INTO app_meta(key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
    .run(DEFAULT_PASSWORD_META_KEY, passwordHash(password));
  return { configured: true as const };
}

export function deleteAccount(person: string, db = getDatabase()) {
  return accountWrite(db, () => {
    const user = findUserByPerson(db, person);
    if (!user || user.is_admin) return { error: "Select a traveler account to delete." } as const;
    db.prepare("INSERT INTO app_meta(key, value) VALUES (?, ?)").run("retired_person:" + user.person, user.person);
    db.prepare("DELETE FROM auth_users WHERE username = ?").run(user.username);
    return { deleted: true } as const;
  });
}

export function resetTravelerPassword(person: string, db = getDatabase()) {
  const user = findUserByPerson(db, person);
  if (!user || user.is_admin) return { error: "Select a traveler account to reset." } as const;
  const temporaryPassword = randomBytes(15).toString("base64url");
  replaceAccountPassword(db, user, passwordHash(temporaryPassword));
  return { temporaryPassword } as const;
}

export function resetAccountToDefaultPassword(person: Person, db = getDatabase()) {
  const defaultPassword = db.prepare("SELECT value FROM app_meta WHERE key = ?")
    .get(DEFAULT_PASSWORD_META_KEY) as { value: string } | undefined;
  if (!defaultPassword?.value) {
    return { error: "Set the default password before resetting an account." } as const;
  }
  const user = findUserByPerson(db, person);
  if (!user) return { error: "Account not found." } as const;

  replaceAccountPassword(db, user, defaultPassword.value);
  return { user: { ...userFromRow(user), mustChangePassword: true } } as const;
}

function replaceAccountPassword(db: DatabaseSync, user: AuthUserRow, encoded: string) {
  accountWrite(db, () => {
    db.prepare(`UPDATE auth_users SET password_hash = ?, must_change_password = 1, updated_at = ?
      WHERE username = ?`).run(encoded, Math.floor(Date.now() / 1000), user.username);
    db.prepare("DELETE FROM auth_sessions WHERE username = ?").run(user.username);
  });
}

export async function verifyUserPassword(username: string, password: string, db = getDatabase()) {
  if (!username || username.length > 40 || !password || password.length > 128) {
    await passwordMatches("invalid-password", DUMMY_PASSWORD_HASH);
    return null;
  }
  const user = findUser(db, username);
  const matches = await passwordMatches(password, user?.password_hash ?? DUMMY_PASSWORD_HASH);
  if (!user || !matches) return null;
  const current = findUser(db, username);
  if (!current || current.disabled || current.password_hash !== user.password_hash) return null;
  return userFromRow(current);
}

function tokenHash(token: string) {
  const secret = process.env.SPLITTRIP_SESSION_SECRET ?? "splittrip-development-session-key";
  return createHmac("sha256", secret).update(token).digest("hex");
}

export function createAuthSession(user: AuthUser, db = getDatabase(), now = Date.now()) {
  const token = randomBytes(32).toString("base64url");
  const nowSeconds = Math.floor(now / 1000);
  db.prepare("DELETE FROM auth_sessions WHERE expires_at <= ?").run(nowSeconds);
  db.prepare(`INSERT INTO auth_sessions(
    token_hash, username, created_at, last_seen_at, expires_at
  ) VALUES (?, ?, ?, ?, ?)`).run(
    tokenHash(token),
    user.username,
    nowSeconds,
    nowSeconds,
    nowSeconds + SESSION_LIFETIME_SECONDS,
  );
  return token;
}

export function authenticateSession(token: string | undefined, db = getDatabase(), now = Date.now()) {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const nowSeconds = Math.floor(now / 1000);
  const row = db.prepare(`SELECT
      auth_sessions.created_at, auth_sessions.last_seen_at, auth_sessions.expires_at,
      auth_users.username, auth_users.person, auth_users.password_hash,
      auth_users.must_change_password, auth_users.disabled, auth_users.is_admin
    FROM auth_sessions
    JOIN auth_users ON auth_users.username = auth_sessions.username
    WHERE auth_sessions.token_hash = ?`).get(tokenHash(token)) as SessionRow | undefined;

  if (!row || row.disabled) return null;
  if (row.expires_at <= nowSeconds) {
    db.prepare("DELETE FROM auth_sessions WHERE token_hash = ?").run(tokenHash(token));
    return null;
  }

  const refreshCookie = nowSeconds - row.last_seen_at >= SESSION_REFRESH_AFTER_SECONDS;
  if (refreshCookie) {
    db.prepare(`UPDATE auth_sessions SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?`).run(
      nowSeconds,
      nowSeconds + SESSION_LIFETIME_SECONDS,
      tokenHash(token),
    );
  }
  return { user: userFromRow(row), refreshCookie } satisfies AuthSession;
}

export function deleteAuthSession(token: string | undefined, db = getDatabase()) {
  if (token) db.prepare("DELETE FROM auth_sessions WHERE token_hash = ?").run(tokenHash(token));
}

export async function changeUserPassword(
  username: string,
  currentPassword: string,
  nextPassword: string,
  db = getDatabase(),
) {
  if (!currentPassword || currentPassword.length > 128) {
    return { error: "The current password is not correct." } as const;
  }
  if (nextPassword.length < 8 || nextPassword.length > 128) {
    return { error: "Choose a password between 8 and 128 characters." } as const;
  }
  if (currentPassword === nextPassword) {
    return { error: "Choose a new password that is different from the current one." } as const;
  }
  const user = findUser(db, username);
  if (!user || user.disabled || !(await passwordMatches(currentPassword, user.password_hash))) {
    return { error: "The current password is not correct." } as const;
  }

  const now = Math.floor(Date.now() / 1000);
  db.exec("BEGIN IMMEDIATE");
  try {
    const changed = db.prepare(`UPDATE auth_users
      SET password_hash = ?, must_change_password = 0, updated_at = ?
      WHERE username = ? AND password_hash = ? AND disabled = 0`).run(passwordHash(nextPassword), now, user.username, user.password_hash);
    if (!changed.changes) {
      db.exec("ROLLBACK");
      return { error: "The account changed. Sign in again." } as const;
    }
    db.prepare("DELETE FROM auth_sessions WHERE username = ?").run(user.username);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return {
    user: { ...userFromRow(user), mustChangePassword: false },
  } as const;
}

function attemptKey(username: string, address: string) {
  return createHash("sha256").update(`${normalizeUsername(username)}\0${address}`).digest("hex");
}

export function loginRetryAfter(username: string, address: string, db = getDatabase(), now = Date.now()) {
  const nowSeconds = Math.floor(now / 1000);
  const key = attemptKey(username, address);
  const row = db.prepare(`SELECT failures, first_failure_at, blocked_until
    FROM auth_login_attempts WHERE attempt_key = ?`).get(key) as
    | { failures: number; first_failure_at: number; blocked_until: number }
    | undefined;
  if (!row) return 0;
  if (row.blocked_until > nowSeconds) return row.blocked_until - nowSeconds;
  if (nowSeconds - row.first_failure_at >= LOGIN_WINDOW_SECONDS) {
    db.prepare("DELETE FROM auth_login_attempts WHERE attempt_key = ?").run(key);
  }
  return 0;
}

export function recordLoginFailure(username: string, address: string, db = getDatabase(), now = Date.now()) {
  const nowSeconds = Math.floor(now / 1000);
  const key = attemptKey(username, address);
  const row = db.prepare(`SELECT failures, first_failure_at, blocked_until
    FROM auth_login_attempts WHERE attempt_key = ?`).get(key) as
    | { failures: number; first_failure_at: number; blocked_until: number }
    | undefined;
  const stillInWindow = row && nowSeconds - row.first_failure_at < LOGIN_WINDOW_SECONDS;
  const failures = stillInWindow ? row.failures + 1 : 1;
  const firstFailureAt = stillInWindow ? row.first_failure_at : nowSeconds;
  const blockedUntil = failures >= MAX_LOGIN_FAILURES ? nowSeconds + LOGIN_LOCKOUT_SECONDS : 0;
  db.prepare(`INSERT INTO auth_login_attempts(attempt_key, failures, first_failure_at, blocked_until)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(attempt_key) DO UPDATE SET
      failures = excluded.failures,
      first_failure_at = excluded.first_failure_at,
      blocked_until = excluded.blocked_until`).run(key, failures, firstFailureAt, blockedUntil);
  return blockedUntil ? LOGIN_LOCKOUT_SECONDS : 0;
}

export function clearLoginFailures(username: string, address: string, db = getDatabase()) {
  db.prepare("DELETE FROM auth_login_attempts WHERE attempt_key = ?").run(attemptKey(username, address));
}

export { SESSION_LIFETIME_SECONDS };
