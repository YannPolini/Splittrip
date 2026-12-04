import { createFixtureTrip, fixtureFetch as fetch, travelers as people } from "./fixture-trip.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { profilesForTrip } from "../lib/account-profile.ts";

const INITIAL_PASSWORD = "starter-password-4826";
const PERSONAL_PASSWORD = "personal-password-4826";

// One receipt for the original edit and five others for the concurrent clients.
const zeroShares = Object.fromEntries(people.map(person => [person, 0]));
const seedReceipts = Array.from({ length: 6 }, (_, index) => {
  const cents = 1250 + index;
  return {
    id: `test-receipt-${index}`, merchant: `Test shop ${index}`, date: "2026-01-01",
    payer: "Yara", totalCents: cents, note: "",
    items: [{
      id: `test-item-${index}`, english: "Train ticket", original: "Ticket", quantity: 1,
      unitCents: cents, totalCents: cents, mode: "equal", included: people,
      percentages: zeroShares, units: zeroShares,
    }],
  };
});

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function startApp(port, databasePath, { empty = false } = {}) {
  const child = spawn(process.execPath, ["dist/standalone/server.js"], {
    cwd: new URL("..", import.meta.url),
    env: {
      ...process.env,
      OPENAI_API_KEY: "",
      HOST: "127.0.0.1",
      PORT: String(port),
      NODE_ENV: "production",
      SPLITTRIP_INITIAL_PASSWORD: INITIAL_PASSWORD,
      SPLITTRIP_SESSION_SECRET: "test-session-secret-that-is-longer-than-32-characters",
      SPLITTRIP_DB_PATH: databasePath,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  child.stdout.on("data", (chunk) => (logs += chunk));
  child.stderr.on("data", (chunk) => (logs += chunk));

  const origin = `http://127.0.0.1:${port}`;
  const url = `${origin}/api/receipts`;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`App exited before becoming ready:\n${logs}`);
    try {
      const response = await fetch(`${origin}/api/health`);
      if (response.ok) {
        if (empty) return { child, origin, url };
        const created = createFixtureTrip(databasePath, INITIAL_PASSWORD);
        const rejected = await fetch(`${origin}/api/auth/login`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: "Yara", password: "wrong-password" }),
        });
        assert.equal(rejected.status, 401);
        let login = await fetch(`${origin}/api/auth/login`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: "Yara", password: PERSONAL_PASSWORD }),
        });
        if (login.status === 401) {
          login = await fetch(`${origin}/api/auth/login`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ username: "Yara", password: INITIAL_PASSWORD }),
          });
        }
        assert.equal(login.status, 200);
        const setCookie = login.headers.get("set-cookie") ?? "";
        assert.match(setCookie, /HttpOnly/i);
        assert.match(setCookie, /SameSite=Strict/i);
        assert.match(setCookie, /Max-Age=2592000/i);
        let cookie = setCookie.split(";", 1)[0];
        assert.ok(cookie);
        const loginResult = await login.json();
        if (loginResult.user.mustChangePassword) {
          const changed = await fetch(`${origin}/api/auth/change-password`, {
            method: "POST",
            headers: { Cookie: cookie, "content-type": "application/json" },
            body: JSON.stringify({ currentPassword: INITIAL_PASSWORD, newPassword: PERSONAL_PASSWORD }),
          });
          assert.equal(changed.status, 200);
          cookie = changed.headers.get("set-cookie")?.split(";", 1)[0] ?? "";
          assert.ok(cookie);
        }
        if (created) {
          const seeded = await fetch(url, { method: "PUT", headers: { Cookie: cookie, "content-type": "application/json" },
            body: JSON.stringify({ expectedRevision: 0, receipts: seedReceipts }) });
          assert.equal(seeded.status, 200);
        }
        return { cookie, child, origin, url };
      }
    } catch {
      // The server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  child.kill();
  throw new Error(`App did not become ready:\n${logs}`);
}

async function stopApp(child) {
  if (child.exitCode !== null) return;
  child.kill();
  await Promise.race([
    new Promise((resolve) => child.once("exit", resolve)),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);
}

test("first-run setup, invitations, recovery, removal, log access and backup deletion", async () => {
  const directory = await mkdtemp(join(tmpdir(), "splittrip-first-run-"));
  const running = await startApp(await freePort(), join(directory, "app.sqlite"), { empty: true });
  const call = (path, method = "GET", data, cookie = "") => fetch(running.origin + "/api/" + path, {
    method, headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(data),
  });
  const cookieOf = response => response.headers.get("set-cookie")?.split(";", 1)[0] ?? "";
  const login = { username: "host", password: PERSONAL_PASSWORD, action: "setup", setupKey: INITIAL_PASSWORD };
  try {
    assert.equal((await (await call("auth/register")).json()).setupRequired, true);
    assert.equal((await call("auth/login", "POST", { ...login, setupKey: "wrong" })).status, 400);
    const setup = await call("auth/login", "POST", login);
    assert.equal(setup.status, 200);
    const admin = cookieOf(setup);
    assert.equal((await (await call("account/profile", "GET", undefined, admin)).json()).profile.displayName, "host");
    assert.equal((await call("auth/login", "POST", login)).status, 400);
    assert.equal((await (await call("auth/register")).json()).setupRequired, false);
    assert.deepEqual((await (await call("trips", "GET", undefined, admin)).json()).trips, []);
    assert.equal((await (await call("admin/accounts", "GET", undefined, admin)).json()).accounts.length, 1);
    const invitation = await (await call("admin/registration", "POST", { label: "Friday", maxUses: 2, expiresAt: Date.now() + 600000 }, admin)).json();
    const adminPage = await fetch(running.origin + "/admin", { headers: { Cookie: admin } });
    assert.equal(adminPage.status, 200);
    assert.match(await adminPage.text(), /<nav[^>]+aria-label="Administration sections"/);
    const guest = { username: "guest", person: "Guest", password: PERSONAL_PASSWORD, token: invitation.token };
    assert.equal((await call("auth/register", "POST", guest)).status, 201);
    // Even the old administrator's display name is an ordinary traveler on a fresh instance.
    const namesake = { ...guest, person: "Yara", username: "namesake" };
    assert.equal((await call("auth/register", "POST", namesake)).status, 201);
    const namesakeCookie = cookieOf(await call("auth/login", "POST", namesake));
    assert.equal((await call("admin/accounts", "GET", undefined, namesakeCookie)).status, 403);
    assert.equal((await call("admin/accounts", "DELETE", { person: namesake.person }, admin)).status, 200);
    const guestCookie = cookieOf(await call("auth/login", "POST", guest));
    assert.equal((await (await call("auth/me", "GET", undefined, admin)).json()).user.isAdmin, true);
    assert.equal((await (await call("auth/me", "GET", undefined, guestCookie)).json()).user.isAdmin, false);
    assert.equal((await call("admin/accounts", "DELETE", { person: "host" }, guestCookie)).status, 403);
    assert.equal((await call("admin/accounts", "DELETE", { person: "host" }, admin)).status, 400);
    const portrait = "/portraits/hare.jpg";
    const setPhoto = (cookie, photo) => call("account/profile", "PUT", { displayName: cookie === admin ? "host" : "Guest", photo }, cookie);
    // Disjoint travelers can pick the same character before forming a trip.
    assert.equal((await setPhoto(admin, portrait)).status, 200);
    assert.deepEqual((await (await call("account/profile?portraits=1", "GET", undefined, guestCookie)).json()).taken, []);
    assert.equal((await setPhoto(guestCookie, portrait)).status, 200);
    const created = await call("trips", "POST", { name: "Friday", members: ["Guest"] }, admin);
    assert.equal(created.status, 201);
    const { trip, profiles } = await created.json();
    const inTrip = profilesForTrip(trip, profiles);
    assert.ok(inTrip.host.photo);
    assert.equal(inTrip.Guest.photo, null);
    assert.ok(profiles.Guest.photo);
    assert.deepEqual((await (await call("account/profile?portraits=1", "GET", undefined, guestCookie)).json()).taken, [portrait]);
    assert.equal((await setPhoto(guestCookie, null)).status, 200);
    assert.equal((await setPhoto(guestCookie, portrait)).status, 409);
    assert.equal((await setPhoto(admin, null)).status, 200);
    const claims = await Promise.all([setPhoto(admin, portrait), setPhoto(guestCookie, portrait)]);
    assert.deepEqual(claims.map(response => response.status).sort(), [200, 409]);
    const reset = await (await call("admin/accounts", "POST", { action: "reset-temporary", person: guest.person }, admin)).json();
    assert.ok(reset.temporaryPassword);
    assert.equal((await call("trips", "GET", undefined, guestCookie)).status, 401);
    assert.equal((await call("auth/login", "POST", guest)).status, 401);
    const recovered = await call("auth/login", "POST", { ...guest, password: reset.temporaryPassword });
    assert.equal((await recovered.json()).user.mustChangePassword, true);
    const changed = await call("auth/change-password", "POST", { currentPassword: reset.temporaryPassword, newPassword: "updated-guest-password" }, cookieOf(recovered));
    assert.equal(changed.status, 200);
    const restoredGuest = cookieOf(changed);
    assert.equal((await call("admin/log-pattern", "PUT", { pattern: "R" }, restoredGuest)).status, 403);
    assert.equal((await call("admin/log-pattern", "PUT", { pattern: "R" }, admin)).status, 200);
    for (const sequence of [undefined, "L"]) {
      const wrong = await call("logs/unlock", "POST", { sequence }, restoredGuest);
      assert.equal((await wrong.json()).unlocked, false);
      assert.equal(wrong.headers.get("set-cookie"), null);
    }
    assert.ok(cookieOf(await call("logs/unlock", "POST", { sequence: "R" }, restoredGuest)));
    const snapshots = await (await call("admin/snapshots", "POST", undefined, admin)).json();
    const name = snapshots.snapshots.find(row => row.kind === "manual").name;
    assert.equal((await call("admin/snapshots", "DELETE", { name }, restoredGuest)).status, 403);
    const remaining = await (await call("admin/snapshots", "DELETE", { name }, admin)).json();
    assert.ok(!remaining.snapshots.some(row => row.name === name));
    assert.equal((await call("admin/accounts", "DELETE", { person: "Guest" }, admin)).status, 200);
    assert.equal((await call("trips", "GET", undefined, restoredGuest)).status, 401);
    assert.equal((await call("auth/register", "POST", { ...guest, person: "guest", username: "newguest" })).status, 400);
    const data = await (await call("trips", "GET", undefined, admin)).json();
    assert.ok(data.trips[0].members.includes("Guest"));
    assert.deepEqual((await (await call("admin/accounts", "GET", undefined, admin)).json()).accounts.map(row => row.username), ["host"]);
  } finally { await stopApp(running.child); await rm(directory, { recursive: true, force: true }); }
});

test("profile edits persist without changing the trip or authentication identity", async () => {
  const directory = await mkdtemp(join(tmpdir(), "splittrip-profile-"));
  const path = join(directory, "app.sqlite");
  let running;
  try {
    running = await startApp(await freePort(), path);
    const endpoint = () => running.origin + "/api/account/profile";
    const update = (profile) => fetch(endpoint(), {
      method: "PUT", headers: { Cookie: running.cookie, "Content-Type": "application/json" }, body: JSON.stringify(profile),
    });
    assert.equal((await fetch(endpoint())).status, 401);
    const preference = await fetch(endpoint(), {
      method: "PATCH", headers: { Cookie: running.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ showShoppingList: false }),
    });
    assert.equal(preference.status, 200);
    const changed = await update({ displayName: "  Jay  ", photo: null });
    assert.equal(changed.status, 200);
    assert.deepEqual((await changed.json()).profile, { displayName: "Jay", photo: null });
    assert.equal((await update({ displayName: " ", photo: null })).status, 400);
    assert.equal((await update({ displayName: "Jay", photo: "data:image/jpeg;base64,AAAA" })).status, 400);
    await stopApp(running.child);
    running = await startApp(await freePort(), path);
    const headers = { Cookie: running.cookie };
    const upgraded = await (await fetch(running.origin + "/api/admin/accounts", { headers })).json();
    assert.deepEqual(upgraded.accounts.filter(account => account.isAdmin).map(account => account.person), ["Yara"]);
    const result = await (await fetch(endpoint(), { headers })).json();
    assert.equal(result.user.person, "Yara");
    assert.equal(result.profile.displayName, "Jay");
    assert.equal(result.showShoppingList, false);
    const library = await (await fetch(running.origin + "/api/trips", { headers })).json();
    assert.equal(library.displayNames.Yara, "Jay");
    assert.deepEqual(library.profiles.Yara, { ...result.profile, username: result.user.username });
    assert.ok(library.trips.some(trip => trip.members.includes("Yara")));
    const portrait = "/portraits/duck.jpg";
    assert.equal((await update({ displayName: "Jay", photo: portrait })).status, 200);
    assert.equal((await (await fetch(endpoint(), { headers })).json()).profile.photo, portrait);
    const shared = await (await fetch(running.origin + "/api/trips", { headers })).json();
    const image = await fetch(running.origin + shared.profiles.Yara.photo, { headers });
    assert.equal(image.status, 200);
    assert.match(image.headers.get("content-type"), /^image\/jpeg/);
    const jpeg = Buffer.from(await image.arrayBuffer());
    assert.deepEqual([...jpeg.subarray(0, 3)], [255, 216, 255]);
    assert.equal((await update({ displayName: "Jay", photo: "/portraits/missing.jpg" })).status, 400);
    const upload = "data:image/jpeg;base64," + jpeg.toString("base64");
    assert.equal((await update({ displayName: "Jay", photo: upload })).status, 200);
    const uploaded = await fetch(running.origin + shared.profiles.Yara.photo, { headers });
    assert.deepEqual(Buffer.from(await uploaded.arrayBuffer()), jpeg);
    assert.equal((await update({ displayName: "Jay", photo: null })).status, 200);
  } finally {
    if (running) await stopApp(running.child);
    await rm(directory, { recursive: true, force: true });
  }
});

test("SQLite snapshot persists across restart and rejects stale writes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "splittrip-persistence-"));
  const databasePath = join(directory, "splittrip.sqlite");
  const port = await freePort();
  let running;

  try {
    running = await startApp(port, databasePath);
    const unauthenticated = await fetch(running.url);
    assert.equal(unauthenticated.status, 401);

    const unauthenticatedPage = await fetch(running.origin, { redirect: "manual" });
    assert.ok([302, 307].includes(unauthenticatedPage.status));
    assert.equal(unauthenticatedPage.headers.get("location"), "/login?next=%2F");

    for (const asset of ["/splittrip-lockup.png", "/splittrip-wordmark.png", "/icon-192.png"]) {
      const branding = await fetch(new URL(asset, running.origin), { redirect: "manual" });
      assert.equal(branding.status, 200, asset);
      assert.match(branding.headers.get("content-type") ?? "", /^image\/png\b/);
    }

    const pageResponse = await fetch(new URL("/", running.origin), {
      headers: { Cookie: `${running.cookie}; splittrip-theme=dark` },
    });
    const html = await pageResponse.text();
    assert.equal(pageResponse.status, 200);
    assert.match(pageResponse.headers.get("content-type") ?? "", /^text\/html\b/i);
    assert.match(html, /<title>Splittrip — Put it on the trip\.<\/title>/i);
    assert.match(html, /Loading trips/);
    assert.match(html, /<html\b[^>]*\bdata-theme="dark"/);
    const head = html.slice(0, html.indexOf("</head>"));
    assert.match(head, /<style[^>]+id="react-native-stylesheet"[^>]*>[^<]+<\/style>/);
    assert.match(head, /@media\(prefers-color-scheme:dark\).*?--screen-canvas:#18231f/);
    assert.doesNotMatch(html, /Pepe La Sal|Casa Lili|Mercadona Benitachell|1,132\.70/);

    const directLogsPage = await fetch(new URL("/logs?trip=test-trip", running.origin), {
      headers: { Cookie: running.cookie },
      redirect: "manual",
    });
    assert.ok([302, 307].includes(directLogsPage.status));
    assert.equal(new URL(directLogsPage.headers.get("location"), running.origin).pathname, "/");

    const directLogsApi = await fetch(new URL("/api/logs", running.origin), {
      headers: { Cookie: running.cookie },
    });
    assert.equal(directLogsApi.status, 403);

    const logsUnlock = await fetch(new URL("/api/logs/unlock", running.origin), {
      method: "POST", body: JSON.stringify({ sequence: "RRRLLRLL" }),
      headers: { Cookie: running.cookie },
    });
    assert.equal(logsUnlock.status, 200);
    const logsSetCookie = logsUnlock.headers.get("set-cookie") ?? "";
    assert.match(logsSetCookie, /splittrip_logs_access=/);
    assert.match(logsSetCookie, /HttpOnly/i);
    assert.match(logsSetCookie, /SameSite=Strict/i);
    assert.match(logsSetCookie, /Max-Age=300/i);
    const logsCookie = logsSetCookie.split(";", 1)[0];
    const unlockedCookies = `${running.cookie}; ${logsCookie}`;

    const unlockedLogsPage = await fetch(new URL("/logs?trip=test-trip", running.origin), {
      headers: { Cookie: unlockedCookies },
    });
    assert.equal(unlockedLogsPage.status, 200);
    assert.match(await unlockedLogsPage.text(), /Activity log/i);

    const unlockedLogsApi = await fetch(new URL("/api/logs", running.origin), {
      headers: { Cookie: unlockedCookies },
    });
    assert.equal(unlockedLogsApi.status, 200);
    assert.ok(Array.isArray((await unlockedLogsApi.json()).entries));

    const initialResponse = await fetch(running.url, {
      headers: { Cookie: running.cookie },
    });
    const initial = await initialResponse.json();
    assert.equal(initialResponse.status, 200);
    assert.equal(initial.receipts.length, seedReceipts.length);
    assert.equal(initial.receipts.reduce((sum, receipt) => sum + receipt.totalCents, 0), seedReceipts.reduce((sum, receipt) => sum + receipt.totalCents, 0));

    const invalid = structuredClone(initial.receipts);
    invalid[0].items[0].included.push(invalid[0].items[0].included[0]);
    const invalidResponse = await fetch(running.url, {
      method: "PUT",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: initial.revision, receipts: invalid }),
    });
    assert.equal(invalidResponse.status, 400);
    assert.match((await invalidResponse.json()).error, /invalid participants/i);

    const invalidUnits = structuredClone(initial.receipts);
    invalidUnits[0].items[0].mode = "units";
    invalidUnits[0].items[0].units.Yara = -1;
    const invalidUnitsResponse = await fetch(running.url, {
      method: "PUT",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: initial.revision, receipts: invalidUnits }),
    });
    assert.equal(invalidUnitsResponse.status, 400);
    assert.match((await invalidUnitsResponse.json()).error, /invalid unit allocations/i);

    const fractionalUnits = structuredClone(initial.receipts);
    fractionalUnits[0].items[0].mode = "units";
    fractionalUnits[0].items[0].quantity = 2;
    fractionalUnits[0].items[0].units.Yara = 0.5;
    const fractionalUnitsResponse = await fetch(running.url, {
      method: "PUT",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: initial.revision, receipts: fractionalUnits }),
    });
    assert.equal(fractionalUnitsResponse.status, 400);
    assert.match((await fractionalUnitsResponse.json()).error, /invalid unit allocations/i);

    const invalidDeletedState = structuredClone(initial.receipts);
    invalidDeletedState[0].items[0].deleted = "yes";
    const invalidDeletedStateResponse = await fetch(running.url, {
      method: "PUT",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: initial.revision, receipts: invalidDeletedState }),
    });
    assert.equal(invalidDeletedStateResponse.status, 400);
    assert.match((await invalidDeletedStateResponse.json()).error, /invalid deleted state/i);

    const changed = structuredClone(initial.receipts);
    changed[0].note = `${changed[0].note} [persistence-test]`;
    assert.equal(initial.receipts[0].emoji, "🧾");
    changed[0].emoji = null;
    changed[0].payer = null;
    changed[0].totalCents += 1;
    changed[0].items[0].quantity = 5;
    changed[0].items[0].emoji = "🚕";
    changed[0].items[0].mode = "units";
    changed[0].items[0].deleted = true;
    changed[0].items[0].included = ["Yara", "Drew", "Tess"];
    changed[0].items[0].units = { Yara: 2, Drew: 1, Tess: 2, Finn: 0, Sage: 0 };
    const writeResponse = await fetch(running.url, {
      method: "PUT",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: initial.revision, receipts: changed }),
    });
    const write = await writeResponse.json();
    assert.equal(writeResponse.status, 200);
    assert.equal(write.revision, initial.revision + 1);
    assert.equal(write.receipts[0].items[0].emoji, "🚕");
    assert.equal(write.receipts[0].emoji, null);
    assert.equal(write.receipts[0].lastChangedBy, "Yara");
    assert.match(write.receipts[0].lastChangedAt, /^\d{4}-\d{2}-\d{2}T/);
    const receiptLogsResponse = await fetch(`${running.origin}/api/logs`, {
      headers: { Cookie: unlockedCookies },
    });
    const receiptLogs = await receiptLogsResponse.json();
    assert.equal(receiptLogsResponse.status, 200);
    assert.equal(receiptLogs.entries[0].actor, "Yara");
    assert.equal(receiptLogs.entries[0].receiptId, changed[0].id);
    assert.ok((await readdir(join(directory, "snapshots"))).some((name) => name.endsWith(".sqlite")));

    const staleResponse = await fetch(running.url, {
      method: "PUT",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: initial.revision, receipts: initial.receipts }),
    });
    const stale = await staleResponse.json();
    assert.equal(staleResponse.status, 409);
    assert.equal(stale.snapshot.revision, write.revision);

    const deviceDrafts = Array.from({ length: 5 }, (_, index) => {
      const draft = structuredClone(changed);
      delete draft[0].emoji; // Older clients omit the receipt-level icon.
      draft[index + 1].note = `${draft[index + 1].note} [device-${index + 1}]`;
      return draft;
    });
    const deviceResponses = await Promise.all(
      deviceDrafts.map((draft) => fetch(running.url, {
        method: "PUT",
        headers: { Cookie: running.cookie, "content-type": "application/json" },
        body: JSON.stringify({
          expectedRevision: write.revision,
          baseReceipts: changed,
          receipts: draft,
        }),
      })),
    );
    const deviceSaves = await Promise.all(deviceResponses.map((response) => response.json()));
    assert.ok(deviceResponses.every((response) => response.status === 200));
    const mergedDevices = deviceSaves.reduce((latest, saved) =>
      saved.revision > latest.revision ? saved : latest,
    );
    assert.equal(mergedDevices.merged, true);
    for (let index = 0; index < deviceDrafts.length; index += 1) {
      assert.match(mergedDevices.receipts[index + 1].note, new RegExp(`\\[device-${index + 1}\\]$`));
    }

    const sameReceiptBase = mergedDevices.receipts;
    const sameReceiptFirst = structuredClone(sameReceiptBase);
    const sameReceiptSecond = structuredClone(sameReceiptBase);
    sameReceiptFirst[3].merchant = "First device merchant";
    sameReceiptSecond[3].merchant = "Second device merchant";
    const sameReceiptFirstResponse = await fetch(running.url, {
      method: "PUT",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({
        expectedRevision: mergedDevices.revision,
        baseReceipts: sameReceiptBase,
        receipts: sameReceiptFirst,
      }),
    });
    const sameReceiptFirstSaved = await sameReceiptFirstResponse.json();
    assert.equal(sameReceiptFirstResponse.status, 200);

    const sameReceiptSecondResponse = await fetch(running.url, {
      method: "PUT",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({
        expectedRevision: mergedDevices.revision,
        baseReceipts: sameReceiptBase,
        receipts: sameReceiptSecond,
      }),
    });
    const sameReceiptConflict = await sameReceiptSecondResponse.json();
    assert.equal(sameReceiptSecondResponse.status, 409);
    assert.deepEqual(sameReceiptConflict.conflictIds, [sameReceiptBase[3].id]);
    assert.equal(sameReceiptConflict.snapshot.revision, sameReceiptFirstSaved.revision);

    const receiptImageBytes = Uint8Array.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const missingReceiptImageForm = new FormData();
    missingReceiptImageForm.append("image", new File([receiptImageBytes], "orphan.png", {
      type: "image/png",
    }));
    const missingReceiptImageResponse = await fetch(
      `${running.origin}/api/receipts/receipt-that-does-not-exist/image`,
      { method: "POST", headers: { Cookie: running.cookie }, body: missingReceiptImageForm },
    );
    assert.equal(missingReceiptImageResponse.status, 404);
    assert.match((await missingReceiptImageResponse.json()).error, /receipt not found/i);

    const receiptImageForm = new FormData();
    receiptImageForm.append("image", new File([receiptImageBytes], "market-receipt.png", {
      type: "image/png",
    }));
    const imageUploadResponse = await fetch(
      `${running.origin}/api/receipts/${encodeURIComponent(sameReceiptBase[0].id)}/image`,
      { method: "POST", headers: { Cookie: running.cookie }, body: receiptImageForm },
    );
    const imageUpload = await imageUploadResponse.json();
    assert.equal(imageUploadResponse.status, 200);
    assert.equal(imageUpload.image.fileName, "market-receipt.png");
    assert.equal(imageUpload.image.mimeType, "image/png");
    assert.equal(imageUpload.lastChangedBy, "Yara");

    const imageResponse = await fetch(
      `${running.origin}/api/receipts/${encodeURIComponent(sameReceiptBase[0].id)}/image`,
      { headers: { Cookie: running.cookie } },
    );
    assert.equal(imageResponse.status, 200);
    assert.equal(imageResponse.headers.get("content-type"), "image/png");
    assert.deepEqual(new Uint8Array(await imageResponse.arrayBuffer()), receiptImageBytes);

    await stopApp(running.child);
    const icons = new DatabaseSync(databasePath);
    try {
      icons.prepare("UPDATE receipts SET emoji = '☕' WHERE id = ?").run(initial.receipts[2].id);
    } finally { icons.close(); }
    running = await startApp(port, databasePath);
    const restarted = await (
      await fetch(running.url, { headers: { Cookie: running.cookie } })
    ).json();
    assert.equal(restarted.revision, imageUpload.revision);
    assert.match(restarted.receipts[0].note, /\[persistence-test\]$/);
    assert.equal(restarted.receipts[0].payer, null);
    assert.equal(restarted.receipts[0].image.fileName, "market-receipt.png");
    assert.equal(restarted.receipts[0].lastChangedBy, "Yara");
    assert.equal(restarted.receipts[0].emoji, null);
    assert.equal(restarted.receipts[1].emoji, "🧾");
    assert.equal(restarted.receipts[2].emoji, "☕");
    assert.equal(restarted.receipts[0].items[0].mode, "units");
    assert.equal(restarted.receipts[0].items[0].deleted, true);
    assert.deepEqual(restarted.receipts[0].items[0].units, { Yara: 2, Drew: 1, Tess: 2, Finn: 0, Sage: 0 });
    const restartedImage = await fetch(
      `${running.origin}/api/receipts/${encodeURIComponent(restarted.receipts[0].id)}/image`,
      { headers: { Cookie: running.cookie } },
    );
    assert.equal(restartedImage.status, 200);
    assert.deepEqual(new Uint8Array(await restartedImage.arrayBuffer()), receiptImageBytes);
    assert.notEqual(
      restarted.receipts[0].items.reduce((sum, item) => sum + item.totalCents, 0),
      restarted.receipts[0].totalCents,
    );
  } finally {
    if (running) await stopApp(running.child);
    await rm(directory, { recursive: true, force: true });
  }
});

test("locked receipts reject changes until they are explicitly unlocked", async () => {
  const directory = await mkdtemp(join(tmpdir(), "splittrip-locks-"));
  const databasePath = join(directory, "splittrip.sqlite");
  const port = await freePort();
  let running;

  try {
    running = await startApp(port, databasePath);
    const initial = await (await fetch(running.url, {
      headers: { Cookie: running.cookie },
    })).json();
    assert.equal(initial.receipts[0].locked, false);

    const locked = structuredClone(initial.receipts);
    locked[0].locked = true;
    const lockResponse = await fetch(running.url, {
      method: "PUT",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: initial.revision, receipts: locked }),
    });
    const lockResult = await lockResponse.json();
    assert.equal(lockResponse.status, 200);
    assert.equal(lockResult.receipts[0].locked, true);

    const changed = structuredClone(lockResult.receipts);
    changed[0].note = "A locked change must not be saved";
    const changeResponse = await fetch(running.url, {
      method: "PUT",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: lockResult.revision, receipts: changed }),
    });
    assert.equal(changeResponse.status, 400);
    assert.match((await changeResponse.json()).error, /locked.*unlock/i);

    const deleted = lockResult.receipts.slice(1);
    const deleteResponse = await fetch(running.url, {
      method: "PUT",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: lockResult.revision, receipts: deleted }),
    });
    assert.equal(deleteResponse.status, 400);
    assert.match((await deleteResponse.json()).error, /locked.*unlock/i);

    const receiptImageBytes = Uint8Array.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const receiptImageForm = new FormData();
    receiptImageForm.append("image", new File([receiptImageBytes], "locked.png", {
      type: "image/png",
    }));
    const imageResponse = await fetch(
      `${running.origin}/api/receipts/${encodeURIComponent(locked[0].id)}/image`,
      { method: "POST", headers: { Cookie: running.cookie }, body: receiptImageForm },
    );
    assert.equal(imageResponse.status, 400);
    assert.match((await imageResponse.json()).error, /locked.*unlock/i);

    const imageDeleteResponse = await fetch(
      `${running.origin}/api/receipts/${encodeURIComponent(locked[0].id)}/image`,
      { method: "DELETE", headers: { Cookie: running.cookie } },
    );
    assert.equal(imageDeleteResponse.status, 400);
    assert.match((await imageDeleteResponse.json()).error, /locked.*unlock/i);

    const unlocked = structuredClone(lockResult.receipts);
    unlocked[0].locked = false;
    const unlockResponse = await fetch(running.url, {
      method: "PUT",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: lockResult.revision, receipts: unlocked }),
    });
    const unlockResult = await unlockResponse.json();
    assert.equal(unlockResponse.status, 200, JSON.stringify(unlockResult));
    assert.equal(unlockResult.receipts[0].locked, false);

    const editable = structuredClone(unlockResult.receipts);
    editable[0].note = "Unlocked and editable";
    const editResponse = await fetch(running.url, {
      method: "PUT",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: unlockResult.revision, receipts: editable }),
    });
    assert.equal(editResponse.status, 200);
  } finally {
    if (running) await stopApp(running.child);
    await rm(directory, { recursive: true, force: true });
  }
});

test("settlement payments form an attributed, reversible ledger", async () => {
  const directory = await mkdtemp(join(tmpdir(), "splittrip-settlements-"));
  const databasePath = join(directory, "splittrip.sqlite");
  const port = await freePort();
  let running;

  try {
    running = await startApp(port, databasePath);
    const initial = await (await fetch(running.url, {
      headers: { Cookie: running.cookie },
    })).json();
    assert.deepEqual(initial.settlementPayments, []);
    const payment = { from: "Finn", to: "Drew", cents: 1234 };

    const paidResponse = await fetch(`${running.origin}/api/settlements`, {
      method: "POST",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify(payment),
    });
    const paid = await paidResponse.json();
    assert.equal(paidResponse.status, 200);
    assert.equal(paid.revision, initial.revision + 1);
    assert.deepEqual(
      paid.settlementPayments.map(({ from, to, cents, recordedBy }) => ({ from, to, cents, recordedBy })),
      [{ from: "Yara", to: "Drew", cents: 1234, recordedBy: "Yara" }],
    );

    const repeatedResponse = await fetch(`${running.origin}/api/settlements`, {
      method: "POST",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify(payment),
    });
    const repeated = await repeatedResponse.json();
    assert.equal(repeatedResponse.status, 200);
    assert.equal(repeated.revision, paid.revision + 1);
    assert.equal(repeated.settlementPayments.length, 2);

    await stopApp(running.child);
    running = await startApp(port, databasePath);
    const restarted = await (await fetch(running.url, {
      headers: { Cookie: running.cookie },
    })).json();
    assert.equal(restarted.settlementPayments.length, 2);
    assert.equal(restarted.settlementPayments[0].from, "Yara");
    assert.equal(restarted.receipts.length, initial.receipts.length);

    const unpaidResponse = await fetch(`${running.origin}/api/settlements`, {
      method: "DELETE",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ id: restarted.settlementPayments[0].id }),
    });
    const unpaid = await unpaidResponse.json();
    assert.equal(unpaidResponse.status, 200);
    assert.equal(unpaid.settlementPayments.length, 1);

    const invalidResponse = await fetch(`${running.origin}/api/settlements`, {
      method: "POST",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ to: "Yara", cents: 1234 }),
    });
    assert.equal(invalidResponse.status, 400);

    const shoppingAddResponse = await fetch(`${running.origin}/api/shopping-list`, {
      method: "POST",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ text: "Coffee filters", emoji: "☕" }),
    });
    const shoppingAdd = await shoppingAddResponse.json();
    assert.equal(shoppingAddResponse.status, 201);
    assert.equal(shoppingAdd.item.addedBy, "Yara");
    assert.equal(shoppingAdd.item.emoji, "☕");
    const shoppingCompleteResponse = await fetch(`${running.origin}/api/shopping-list`, {
      method: "DELETE",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ id: shoppingAdd.item.id }),
    });
    const shoppingComplete = await shoppingCompleteResponse.json();
    assert.equal(shoppingCompleteResponse.status, 200);
    assert.equal(shoppingComplete.item.completedBy, "Yara");
    assert.match(shoppingComplete.item.completedAt, /^\d{4}-\d{2}-\d{2}T/);
    const completedList = await (await fetch(`${running.origin}/api/shopping-list`, {
      headers: { Cookie: running.cookie },
    })).json();
    assert.equal(completedList.items.find((item) => item.id === shoppingAdd.item.id)?.completedBy, "Yara");

    const shoppingReopenResponse = await fetch(`${running.origin}/api/shopping-list`, {
      method: "PATCH",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ id: shoppingAdd.item.id }),
    });
    const shoppingReopen = await shoppingReopenResponse.json();
    assert.equal(shoppingReopenResponse.status, 200);
    assert.equal(shoppingReopen.item.emoji, "☕");
    assert.equal(shoppingReopen.item.completedAt, null);
    assert.equal(shoppingReopen.item.completedBy, null);
    const deleted = await fetch(`${running.origin}/api/shopping-list`, {
      method: "DELETE", headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ id: shoppingAdd.item.id, permanent: true }),
    });
    assert.equal(deleted.status, 200);
    assert.equal((await deleted.json()).deletedId, shoppingAdd.item.id);
    const afterDelete = await (await fetch(`${running.origin}/api/shopping-list`, { headers: { Cookie: running.cookie } })).json();
    assert.ok(!afterDelete.items.some(item => item.id === shoppingAdd.item.id));

    const logsUnlock = await fetch(`${running.origin}/api/logs/unlock`, {
      method: "POST", body: JSON.stringify({ sequence: "RRRLLRLL" }),
      headers: { Cookie: running.cookie },
    });
    assert.equal(logsUnlock.status, 200);
    const logsCookie = logsUnlock.headers.get("set-cookie")?.split(";", 1)[0] ?? "";
    assert.ok(logsCookie);
    const logResponse = await fetch(`${running.origin}/api/logs`, {
      headers: { Cookie: `${running.cookie}; ${logsCookie}` },
    });
    const log = await logResponse.json();
    assert.equal(logResponse.status, 200);
    for (const action of [
      "settlement_paid",
      "settlement_unpaid",
      "shopping_item_added",
      "shopping_item_completed",
      "shopping_item_reopened",
      "shopping_item_deleted",
    ]) {
      assert.equal(log.entries.find((entry) => entry.action === action)?.actor, "Yara");
    }
  } finally {
    if (running) await stopApp(running.child);
    await rm(directory, { recursive: true, force: true });
  }
});

test("multiple trips keep receipts, shopping, payments, and history isolated", async () => {
  const directory = await mkdtemp(join(tmpdir(), "splittrip-multiple-trips-"));
  const databasePath = join(directory, "splittrip.sqlite");
  const port = await freePort();
  let running;

  try {
    running = await startApp(port, databasePath);
    const initialTripsResponse = await fetch(`${running.origin}/api/trips`, { headers: { Cookie: running.cookie } });
    const initialTrips = await initialTripsResponse.json();
    assert.equal(initialTripsResponse.status, 200);
    assert.equal(initialTrips.trips.length, 1);
    assert.equal(initialTrips.trips[0].id, "test-trip");

    const createTripResponse = await fetch(`${running.origin}/api/trips`, {
      method: "POST",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ name: "Weekend away", members: ["Yara", "Drew"], cover: "tyrol", currency: "USD" }),
    });
    const created = await createTripResponse.json();
    assert.equal(initialTrips.trips[0].currency, "EUR");
    assert.equal(created.trip.currency, "USD");
    const invalidCurrency = await fetch(running.origin + "/api/trips", {
      method: "POST", headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ name: "Invalid currency", currency: "bogus" }),
    });
    assert.equal(invalidCurrency.status, 400);
    assert.equal(created.trip.cover, "tyrol");
    const tripStyle = await fetch(running.origin + "/api/trips", {
      method: "PATCH", headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ tripId: created.trip.id, emoji: "⛷️" }),
    });
    assert.equal(tripStyle.status, 200);
    const library = await (await fetch(running.origin + "/api/trips", { headers: { Cookie: running.cookie } })).json();
    assert.equal(library.trips.find(entry => entry.id === created.trip.id).emoji, "⛷️");
    assert.equal(createTripResponse.status, 201, JSON.stringify(created));
    assert.equal(created.trip.name, "Weekend away");
    assert.deepEqual(created.trip.members, ["Yara", "Drew"]);
    const tripId = created.trip.id;
    const tripQuery = `tripId=${encodeURIComponent(tripId)}`;

    const emptyResponse = await fetch(`${running.origin}/api/receipts?${tripQuery}`, { headers: { Cookie: running.cookie } });
    const empty = await emptyResponse.json();
    assert.equal(emptyResponse.status, 200);
    assert.equal(empty.revision, 0);
    assert.deepEqual(empty.receipts, []);

    const receipt = {
      id: "weekend-receipt",
      merchant: "Train station",
      date: "2026-08-18",
      payer: "Yara",
      totalCents: 1200,
      note: "Trip-specific receipt",
      needsReview: false,
      items: [{
        id: "weekend-item",
        original: "Tickets",
        english: "Tickets",
        quantity: 1,
        unitCents: 1200,
        totalCents: 1200,
        mode: "equal",
        deleted: false,
        included: ["Yara", "Drew"],
        percentages: { Yara: 0, Drew: 0 },
        units: { Yara: 0, Drew: 0 },
      }],
    };
    const saveResponse = await fetch(`${running.origin}/api/receipts?${tripQuery}`, {
      method: "PUT",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: 0, receipts: [receipt] }),
    });
    const saved = await saveResponse.json();
    assert.equal(saveResponse.status, 200, JSON.stringify(saved));
    assert.equal(saved.receipts.length, 1);

    const shoppingResponse = await fetch(`${running.origin}/api/shopping-list?${tripQuery}`, {
      method: "POST",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ text: "Weekend snacks" }),
    });
    assert.equal(shoppingResponse.status, 201);
    const weekendItem = (await shoppingResponse.json()).item;
    assert.equal(weekendItem.emoji, "🛒");
    const weekendShoppingId = weekendItem.id;
    const wrongTripDelete = await fetch(`${running.origin}/api/shopping-list?tripId=test-trip`, {
      method: "DELETE", headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ id: weekendShoppingId, permanent: true }),
    });
    assert.equal(wrongTripDelete.status, 200);
    const paymentResponse = await fetch(`${running.origin}/api/settlements?${tripQuery}`, {
      method: "POST",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ to: "Drew", cents: 300 }),
    });
    assert.equal(paymentResponse.status, 200);

    const firstTrip = await (await fetch(running.url, { headers: { Cookie: running.cookie } })).json();
    assert.equal(firstTrip.receipts.length, seedReceipts.length);
    assert.deepEqual(firstTrip.settlementPayments, []);
    const firstTripShopping = await (await fetch(`${running.origin}/api/shopping-list`, { headers: { Cookie: running.cookie } })).json();
    assert.deepEqual(firstTripShopping.items, []);

    await new Promise((resolve) => setTimeout(resolve, 5));
    const firstTripActivity = await fetch(`${running.origin}/api/shopping-list`, {
      method: "POST",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ text: "Most recent trip activity" }),
    });
    assert.equal(firstTripActivity.status, 201);
    const orderedTrips = await (await fetch(`${running.origin}/api/trips`, { headers: { Cookie: running.cookie } })).json();
    assert.equal(orderedTrips.trips[0].id, "test-trip");

    const weekend = await (await fetch(`${running.origin}/api/receipts?${tripQuery}`, { headers: { Cookie: running.cookie } })).json();
    assert.equal(weekend.receipts[0].merchant, "Train station");
    assert.equal(weekend.settlementPayments.length, 1);
    const weekendShopping = await (await fetch(`${running.origin}/api/shopping-list?${tripQuery}`, { headers: { Cookie: running.cookie } })).json();
    assert.equal(weekendShopping.items[0].text, "Weekend snacks");

    const unlockResponse = await fetch(`${running.origin}/api/logs/unlock`, { method: "POST", body: JSON.stringify({ sequence: "RRRLLRLL" }), headers: { Cookie: running.cookie } });
    const logsCookie = unlockResponse.headers.get("set-cookie")?.split(";", 1)[0] ?? "";
    const logs = await (await fetch(`${running.origin}/api/logs?${tripQuery}`, {
      headers: { Cookie: `${running.cookie}; ${logsCookie}` },
    })).json();
    assert.ok(logs.entries.some(entry => entry.action === "settlement_paid" && entry.summary.includes("$3.00")));
    assert.ok(logs.entries.some(entry => entry.action === "receipt_added" && entry.summary.includes("$12.00")));
    assert.ok(logs.entries.some((entry) => entry.summary.includes("Weekend snacks")));
    const firstTripLogs = await (await fetch(`${running.origin}/api/logs`, {
      headers: { Cookie: `${running.cookie}; ${logsCookie}` },
    })).json();
    assert.ok(!firstTripLogs.entries.some((entry) => entry.summary.includes("Weekend snacks")));

    const rejectedDeletionResponse = await fetch(`${running.origin}/api/trips`, {
      method: "DELETE",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ tripId, confirmation: "wrong name" }),
    });
    assert.equal(rejectedDeletionResponse.status, 400);
    const stillPresent = await fetch(`${running.origin}/api/receipts?${tripQuery}`, { headers: { Cookie: running.cookie } });
    assert.equal(stillPresent.status, 200);

    const deleteResponse = await fetch(`${running.origin}/api/trips`, {
      method: "DELETE",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ tripId, confirmation: "Weekend away" }),
    });
    const deleted = await deleteResponse.json();
    assert.equal(deleteResponse.status, 200, JSON.stringify(deleted));
    assert.equal(deleted.safetySnapshotCreated, true);
    assert.equal(deleted.deletedTrip.id, tripId);
    assert.ok(!deleted.trips.some((trip) => trip.id === tripId));
    assert.ok(deleted.trips.some((trip) => trip.id === "test-trip"));
    assert.equal((await fetch(`${running.origin}/api/receipts?${tripQuery}`, { headers: { Cookie: running.cookie } })).status, 404);
    const snapshotNames = await readdir(join(directory, "snapshots"));
    assert.ok(snapshotNames.some((name) => name.endsWith("-manual.sqlite")));
  } finally {
    if (running) await stopApp(running.child);
    await rm(directory, { recursive: true, force: true });
  }
});

test("accounts are created through registration and admins can deactivate them", async () => {
  const directory = await mkdtemp(join(tmpdir(), "splittrip-dynamic-accounts-"));
  const databasePath = join(directory, "splittrip.sqlite");
  const port = await freePort();
  let running;

  try {
    running = await startApp(port, databasePath);
    const createResponse = await fetch(`${running.origin}/api/admin/accounts`, {
      method: "POST",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ action: "create", person: "Anna", username: "anna" }),
    });
    const created = await createResponse.json();
    assert.equal(createResponse.status, 400, JSON.stringify(created));
    const directoryResponse = await fetch(running.origin + "/api/admin/accounts", { headers: { Cookie: running.cookie } });
    assert.ok(!(await directoryResponse.json()).accounts.some(account => account.person === "Anna"));
    const invitation = await fetch(running.origin + "/api/admin/registration", {
      method: "POST", headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ label: "Anna", maxUses: 1, expiresAt: Date.now() + 600000 }),
    });
    const registration = await fetch(running.origin + "/api/auth/register", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ person: "Anna", username: "anna", password: PERSONAL_PASSWORD, token: (await invitation.json()).token }),
    });
    assert.equal(registration.status, 201);

    const annaLogin = await fetch(`${running.origin}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "anna", password: PERSONAL_PASSWORD }),
    });
    assert.equal(annaLogin.status, 200);

    const deactivateResponse = await fetch(`${running.origin}/api/admin/accounts`, {
      method: "PATCH",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ person: "Anna", disabled: true }),
    });
    const deactivated = await deactivateResponse.json();
    assert.equal(deactivateResponse.status, 200);
    assert.ok(deactivated.accounts.some((account) => account.person === "Anna" && account.disabled));

    const rejectedLogin = await fetch(`${running.origin}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "anna", password: PERSONAL_PASSWORD }),
    });
    assert.equal(rejectedLogin.status, 401);

    const restoredResponse = await fetch(`${running.origin}/api/admin/accounts`, {
      method: "PATCH",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ person: "Anna", disabled: false }),
    });
    assert.equal(restoredResponse.status, 200);
    const tripState = await (await fetch(`${running.origin}/api/trips`, { headers: { Cookie: running.cookie } })).json();
    assert.ok(tripState.availableMembers.includes("Anna"));
  } finally {
    if (running) await stopApp(running.child);
    await rm(directory, { recursive: true, force: true });
  }
});

test("Yara can create and safely restore full snapshots while other accounts are denied", async () => {
  const directory = await mkdtemp(join(tmpdir(), "splittrip-snapshot-restore-"));
  const databasePath = join(directory, "splittrip.sqlite");
  const port = await freePort();
  let running;

  try {
    running = await startApp(port, databasePath);
    const initialResponse = await fetch(running.url, { headers: { Cookie: running.cookie } });
    const initial = await initialResponse.json();
    assert.equal(initialResponse.status, 200);

    const adminPage = await fetch(`${running.origin}/admin`, {
      headers: { Cookie: running.cookie },
      redirect: "manual",
    });
    assert.equal(adminPage.status, 200);

    const createdResponse = await fetch(`${running.origin}/api/admin/snapshots`, {
      method: "POST",
      headers: { Cookie: running.cookie },
    });
    const created = await createdResponse.json();
    assert.equal(createdResponse.status, 201);
    const manual = created.snapshots.find((snapshot) => snapshot.kind === "manual");
    assert.ok(manual);
    assert.equal(manual.revision, initial.revision);
    assert.equal(manual.receiptCount, initial.receipts.length);

    const changed = structuredClone(initial.receipts);
    changed[0].note = `${changed[0].note} [after-manual-snapshot]`;
    const changedResponse = await fetch(running.url, {
      method: "PUT",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: initial.revision, receipts: changed }),
    });
    const changedResult = await changedResponse.json();
    assert.equal(changedResponse.status, 200);
    assert.equal(changedResult.revision, initial.revision + 1);

    const traversalResponse = await fetch(`${running.origin}/api/admin/snapshots/restore`, {
      method: "POST",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ name: "../splittrip.sqlite" }),
    });
    assert.equal(traversalResponse.status, 400);

    const restoredResponse = await fetch(`${running.origin}/api/admin/snapshots/restore`, {
      method: "POST",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ name: manual.name }),
    });
    const restoredResult = await restoredResponse.json();
    assert.equal(restoredResponse.status, 200);
    assert.equal(restoredResult.revision, initial.revision);

    const afterRestoreResponse = await fetch(running.url, { headers: { Cookie: running.cookie } });
    const afterRestore = await afterRestoreResponse.json();
    assert.equal(afterRestoreResponse.status, 200);
    assert.equal(afterRestore.revision, initial.revision);
    assert.equal(afterRestore.receipts[0].note, initial.receipts[0].note);

    const afterRestoreSnapshots = await (await fetch(`${running.origin}/api/admin/snapshots`, {
      headers: { Cookie: running.cookie },
    })).json();
    assert.ok(afterRestoreSnapshots.snapshots.some((snapshot) => snapshot.kind === "pre-restore"));

    const drewLogin = await fetch(`${running.origin}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "Drew", password: INITIAL_PASSWORD }),
    });
    assert.equal(drewLogin.status, 200);
    let drewCookie = drewLogin.headers.get("set-cookie")?.split(";", 1)[0] ?? "";
    const drewUser = await drewLogin.json();
    if (drewUser.user.mustChangePassword) {
      const changedPassword = await fetch(`${running.origin}/api/auth/change-password`, {
        method: "POST",
        headers: { Cookie: drewCookie, "content-type": "application/json" },
        body: JSON.stringify({
          currentPassword: INITIAL_PASSWORD,
          newPassword: "drew-personal-password-4826",
        }),
      });
      assert.equal(changedPassword.status, 200);
      drewCookie = changedPassword.headers.get("set-cookie")?.split(";", 1)[0] ?? "";
    }

    const drewAdminPage = await fetch(`${running.origin}/admin`, {
      headers: { Cookie: drewCookie },
      redirect: "manual",
    });
    assert.ok([302, 307].includes(drewAdminPage.status));
    assert.equal(new URL(drewAdminPage.headers.get("location"), running.origin).pathname, "/account");
    const drewAdminApi = await fetch(`${running.origin}/api/admin/snapshots`, {
      headers: { Cookie: drewCookie },
    });
    assert.equal(drewAdminApi.status, 403);
  } finally {
    if (running) await stopApp(running.child);
    await rm(directory, { recursive: true, force: true });
  }
});

test("account recovery only accepts an explicit individual temporary-password reset", async () => {
  const directory = await mkdtemp(join(tmpdir(), "splittrip-account-recovery-"));
  const databasePath = join(directory, "splittrip.sqlite");
  const port = await freePort();
  const drewPassword = "drew-original-password-4826";
  const drewNextPassword = "drew-recovered-password-4826";
  let running;

  try {
    running = await startApp(port, databasePath);

    const initialAccountsResponse = await fetch(`${running.origin}/api/admin/accounts`, {
      headers: { Cookie: running.cookie },
    });
    const initialAccounts = await initialAccountsResponse.json();
    assert.equal(initialAccountsResponse.status, 200);
    assert.equal(initialAccounts.accounts.length, 5);

    const obsoleteConfig = await fetch(running.origin + "/api/admin/accounts", {
      method: "PUT", headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ password: "obsolete-shared-password" }),
    });
    assert.equal(obsoleteConfig.status, 405);
    for (const body of [{ person: "Drew" }, { action: "other", person: "Drew" }]) {
      const rejected = await fetch(running.origin + "/api/admin/accounts", {
        method: "POST", headers: { Cookie: running.cookie, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      assert.equal(rejected.status, 400);
    }

    const drewInitialLogin = await fetch(`${running.origin}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "Drew", password: INITIAL_PASSWORD }),
    });
    assert.equal(drewInitialLogin.status, 200);
    let drewCookie = drewInitialLogin.headers.get("set-cookie")?.split(";", 1)[0] ?? "";
    const drewPasswordChange = await fetch(`${running.origin}/api/auth/change-password`, {
      method: "POST",
      headers: { Cookie: drewCookie, "content-type": "application/json" },
      body: JSON.stringify({ currentPassword: INITIAL_PASSWORD, newPassword: drewPassword }),
    });
    assert.equal(drewPasswordChange.status, 200);
    drewCookie = drewPasswordChange.headers.get("set-cookie")?.split(";", 1)[0] ?? "";

    const drewAdminResponse = await fetch(`${running.origin}/api/admin/accounts`, {
      headers: { Cookie: drewCookie },
    });
    assert.equal(drewAdminResponse.status, 403);

    const resetResponse = await fetch(`${running.origin}/api/admin/accounts`, {
      method: "POST",
      headers: { Cookie: running.cookie, "content-type": "application/json" },
      body: JSON.stringify({ action: "reset-temporary", person: "Drew" }),
    });
    const reset = await resetResponse.json();
    assert.equal(resetResponse.status, 200);
    const recoveryPassword = reset.temporaryPassword;
    assert.ok(recoveryPassword);

    const revokedSession = await fetch(`${running.origin}/api/auth/me`, {
      headers: { Cookie: drewCookie },
    });
    assert.equal(revokedSession.status, 401);

    const oldPasswordLogin = await fetch(`${running.origin}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "Drew", password: drewPassword }),
    });
    assert.equal(oldPasswordLogin.status, 401);

    const recoveryLogin = await fetch(`${running.origin}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "Drew", password: recoveryPassword, next: "/" }),
    });
    const recoveryLoginResult = await recoveryLogin.json();
    assert.equal(recoveryLogin.status, 200);
    assert.equal(recoveryLoginResult.user.mustChangePassword, true);
    assert.match(recoveryLoginResult.redirectTo, /^\/change-password\?/);
    drewCookie = recoveryLogin.headers.get("set-cookie")?.split(";", 1)[0] ?? "";

    const recoveredPasswordChange = await fetch(`${running.origin}/api/auth/change-password`, {
      method: "POST",
      headers: { Cookie: drewCookie, "content-type": "application/json" },
      body: JSON.stringify({ currentPassword: recoveryPassword, newPassword: drewNextPassword }),
    });
    const recovered = await recoveredPasswordChange.json();
    assert.equal(recoveredPasswordChange.status, 200);
    assert.equal(recovered.user.mustChangePassword, false);
  } finally {
    if (running) await stopApp(running.child);
    await rm(directory, { recursive: true, force: true });
  }
});

test("login cooldown follows the account across requests and expires", async () => {
  const directory = await mkdtemp(join(tmpdir(), "splittrip-login-cooldown-"));
  const path = join(directory, "app.sqlite");
  const server = await startApp(await freePort(), path);
  const login = (username, password, address) => fetch(server.origin + "/api/auth/login", {
    method: "POST", headers: { "content-type": "application/json", "x-real-ip": address },
    body: JSON.stringify({ username, password }),
  });
  try {
    for (let i = 1; i <= 4; i++) {
      assert.equal((await login("Drew", "wrong", "192.0.2.1")).status, 401);
    }
    assert.equal((await login("drew", INITIAL_PASSWORD, "192.0.2.2")).status, 200);
    for (let i = 1; i <= 5; i++) {
      assert.equal((await login("Drew", "wrong", "192.0.2." + i)).status, i === 5 ? 429 : 401);
    }
    const blocked = await login(" DREW ", INITIAL_PASSWORD, "192.0.2.6");
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get("retry-after")) > 0);
    assert.equal((await login("Tess", INITIAL_PASSWORD, "192.0.2.6")).status, 200);
    const db = new DatabaseSync(path);
    try { db.exec("UPDATE auth_login_attempts SET blocked_until = unixepoch() - 1 WHERE blocked_until > 0"); }
    finally { db.close(); }
    assert.equal((await login("Drew", INITIAL_PASSWORD, "192.0.2.6")).status, 200);
  } finally {
    await stopApp(server.child);
    await rm(directory, { recursive: true, force: true });
  }
});

test("registration modes, invitation redemption and account capacity are enforced together", async () => {
  const directory = await mkdtemp(join(tmpdir(), "splittrip-registration-"));
  const dbPath = join(directory, "test.sqlite");
  const port = await freePort();
  let server = await startApp(port, dbPath);
  const admin = "/api/admin/registration";
  const signup = "/api/auth/register";
  const accounts = "/api/admin/accounts";
  const password = "registration-test-password";
  const request = (path, method, data, cookie) => fetch(server.origin + path, {
    method,
    headers: { "content-type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const manage = (method, data) => request(admin, method, data, server.cookie);
  const register = (name, token) => request(signup, "POST", { person: name, username: name.toLowerCase(), password, token });
  const invite = (label, maxUses) => manage("POST", { label, maxUses, expiresAt: Date.now() + 86400000 }).then(r => r.json());
  const setPolicy = (mode, accountLimit) => manage("PUT", { mode, accountLimit });
  try {
    assert.equal((await request(admin, "GET")).status, 401);
    assert.deepEqual(await (await request(signup, "GET")).json(), { mode: "invite-only", full: false, setupRequired: false });
    assert.equal((await register("Taylor")).status, 400);
    assert.equal((await manage("POST", { label: "Past", maxUses: 2, expiresAt: Date.now() - 1 })).status, 400);
    assert.equal((await setPolicy("open", 0)).status, 400);
    const group = await invite("Weekend", 2);
    const id = group.invitations[0].id;
    const inspectLink = async token => (await fetch(server.origin + signup, { headers: { "X-SplitTrip-Invite": token } })).json();
    assert.equal((await inspectLink(group.token)).invitationError, undefined);
    assert.equal((await inspectLink(group.token)).invitationError, undefined);
    assert.equal((await (await manage("GET")).json()).invitations[0].used, 0);
    const registerPage = await request("/register", "GET");
    assert.equal(registerPage.status, 200);
    const markup = await registerPage.text();
    assert.match(markup, /<form\b[^>]*>[\s\S]*?id="signup-person"/);
    assert.match(markup, /Already have an account\?\s*<a href="\/login">Sign in<\/a>/);
    assert.equal((await register("Yara", group.token)).status, 400);
    assert.equal((await register("Morgan", group.token)).status, 201);
    const race = await Promise.all(["Casey","Hayden"].map(name => register(name, group.token)));
    assert.deepEqual(race.map(r => r.status).sort(), [201, 400]);
    const used = await (await manage("GET")).json();
    assert.match((await inspectLink(group.token)).invitationError, /fully used/);
    assert.equal(used.invitations.find(row => row.id === id).used, 2);
    assert.ok(!JSON.stringify(used).includes(group.token));
    const signIn = await request("/api/auth/login", "POST", { username: "morgan", password });
    assert.equal(signIn.status, 200);
    assert.equal((await signIn.json()).user.mustChangePassword, false);
    const memberCookie = signIn.headers.get("set-cookie").split(";")[0];
    assert.equal((await request(admin, "PUT", { mode: "open", accountLimit: null }, memberCookie)).status, 403);
    const membership = await (await request("/api/trips", "GET", undefined, memberCookie)).json();
    assert.deepEqual(membership.trips, []);
    const created = await request("/api/trips", "POST", { name: "Morgan's trip", members: [] }, memberCookie);
    assert.equal(created.status, 201);
    const { trip } = await created.json();
    assert.deepEqual(trip.members, ["Morgan"]);
    const adminTrips = await (await request("/api/trips", "GET", undefined, server.cookie)).json();
    assert.ok(!adminTrips.trips.some(entry => entry.id === trip.id));
    const tripPage = "/?trip=" + encodeURIComponent(trip.id);
    const memberPage = await request(tripPage, "GET", undefined, memberCookie);
    assert.equal(memberPage.status, 200);
    assert.match(await memberPage.text(), /aria-label="Trip sections"/);
    const otherPage = await request(tripPage, "GET", undefined, server.cookie);
    assert.equal(otherPage.status, 200);
    assert.doesNotMatch(await otherPage.text(), /aria-label="Trip sections"|Morgan(?:'|&#x27;|&#39;)s trip/);
    const query = "?tripId=" + encodeURIComponent(trip.id);
    assert.equal((await request("/api/receipts" + query, "GET", undefined, memberCookie)).status, 200);
    for (const [path, method] of [["/api/receipts", "GET"], ["/api/receipts", "PUT"],
      ["/api/shopping-list", "POST"], ["/api/settlements", "POST"], ["/api/receipts/import", "GET"]]) {
      const denied = await request(path + query, method, undefined, server.cookie);
      assert.equal(denied.status, 404);
      assert.deepEqual(await denied.json(), { error: "Trip not found." });
    }



    const disabled = await invite("Cancelled", 5);
    assert.equal((await manage("DELETE", { id: disabled.invitations[0].id })).status, 200);
    assert.equal((await register("Taylor", disabled.token)).status, 400);
    const timed = await invite("Timed", 1);
    const db = new DatabaseSync(dbPath);
    try { db.prepare("UPDATE registration_invites SET expires_at = 1 WHERE id = ?").run(timed.invitations[0].id); }
    finally { db.close(); }
    assert.equal((await register("Taylor", timed.token)).status, 400);

    const room = used.activeAccounts + 1;
    assert.equal((await setPolicy("open", room)).status, 200);
    assert.equal((await register("Taylor", disabled.token)).status, 400);
    const lastPlace = await Promise.all(["Ali","Sky"].map(name => register(name)));
    assert.deepEqual(lastPlace.map(r => r.status).sort(), [201, 400]);
    assert.equal((await request(accounts, "POST", { action: "create", person: "Pat", username: "pat" }, server.cookie)).status, 400);
    await request(accounts, "PATCH", { person: "Morgan", disabled: true }, server.cookie);
    assert.equal((await register("Taylor")).status, 201);
    assert.equal((await request(accounts, "PATCH", { person: "Morgan", disabled: false }, server.cookie)).status, 400);
    assert.equal((await setPolicy("invite-only", 1)).status, 200);
    const spare = await invite("Family", 5);
    assert.equal((await register("Robin", spare.token)).status, 400);
    await stopApp(server.child);
    server = await startApp(port, dbPath);
    const persisted = await (await manage("GET")).json();
    assert.equal(persisted.activeAccounts, room);
    assert.equal(persisted.accountLimit, 1);
    assert.equal(persisted.mode, "invite-only");
    assert.equal(persisted.invitations.find(row => row.label === "Family").used, 0);
    assert.equal((await setPolicy("invite-only", null)).status, 200);
    assert.equal((await register("Robin", spare.token)).status, 201);
    const unicode = await request(signup, "POST", { person: "天明", username: "tianming", password, token: spare.token });
    assert.equal(unicode.status, 201);
    const unicodeLogin = await request("/api/auth/login", "POST", { username: "tianming", password });
    const unicodeCookie = unicodeLogin.headers.get("set-cookie").split(";")[0];
    const createdTrip = await request("/api/trips", "POST", { name: "Winter trip", members: [] }, unicodeCookie);
    assert.equal(createdTrip.status, 201);
    assert.deepEqual((await createdTrip.json()).trip.members, ["天明"]);
  } finally {
    await stopApp(server.child);
    await rm(directory, { recursive: true, force: true });
  }
});
