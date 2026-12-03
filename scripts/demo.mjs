import { randomBytes } from "node:crypto";
import { access, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { demoPassword, makeReceipts, travelers, trips } from "./demo-trips.mjs";

const project = fileURLToPath(new URL("../", import.meta.url));
const { createServer, loadEnv } = await import("vite");
for (const [key, value] of Object.entries(loadEnv("development", project, ""))) {
  if (process.env[key] === undefined) process.env[key] = value;
}
const exportPath = process.argv[2] === "--export" ? process.argv[3] : null;
const root = exportPath ? await mkdtemp(join(tmpdir(), "splittrip-fixtures-")) : join(homedir(), ".splittrip-demo");
await mkdir(root, { recursive: true, mode: 0o700 });
const marker = join(root, "postcard-release-v1");
const saved = await readFile(marker, "utf8").catch(error => {
  if (error.code !== "ENOENT") throw error;
  return null;
});
if (saved !== null && !/^trips-[a-zA-Z0-9]+$/.test(saved)) throw new Error("Unrecognized demo directory.");
const directory = saved ? join(root, saved) : await mkdtemp(join(root, "trips-"));
const database = join(directory, "demo.sqlite");
if (saved) await access(database);
const temporaryPassword = randomBytes(24).toString("hex");
Object.assign(process.env, {
  NODE_ENV: "development", SPLITTRIP_DB_PATH: database,
  SPLITTRIP_SNAPSHOT_DIR: join(directory, "snapshots"),
  SPLITTRIP_AUTH_DISABLED: "0", SPLITTRIP_SESSION_SECRET: randomBytes(32).toString("hex"),
  SPLITTRIP_INITIAL_PASSWORD: temporaryPassword,
});

const host = "127.0.0.1";
const port = Number(process.env.SPLITTRIP_DEMO_PORT || 3010);
const server = await createServer({ root: project, server: { host, port, strictPort: true } });
await server.listen();
const origin = "http://" + host + ":" + port;
const cookies = new Map();
async function request(person, path, method, data) {
  const response = await fetch(origin + path, { method, redirect: "error", headers: {
    "Content-Type": "application/json", Cookie: cookies.get(person) ?? "",
  }, body: JSON.stringify(data) });
  const result = await response.json();
  if (!response.ok) throw new Error(method + " " + path + ": " + (result.error ?? response.status));
  const cookie = response.headers.getSetCookie().find(value => value.startsWith("splittrip_session="));
  if (cookie) cookies.set(person, cookie.split(";")[0]);
  return result;
}

try {
  if (!saved) {
    await request("mira", "/api/auth/login", "POST", { action: "setup", username: "mira", password: demoPassword, setupKey: temporaryPassword });
    const { token } = await request("mira", "/api/admin/registration", "POST", {
      label: "Postcard travelers", maxUses: travelers.length - 1, expiresAt: Date.now() + 600000,
    });
    for (const { person, name, portrait } of travelers) {
      if (person !== "mira") {
        const account = { username: name.toLowerCase(), person, password: demoPassword };
        await request(person, "/api/auth/register", "POST", { ...account, token });
        await request(person, "/api/auth/login", "POST", account);
      }
      await request(person, "/api/account/profile", "PUT", { displayName: name, photo: "/portraits/" + portrait + ".jpg" });
    }
    for (const trip of trips) {
      const { name, cover, members, emoji } = trip;
      const tripId = (await request("mira", "/api/trips", "POST", { name, cover, members })).trip.id;
      const query = "?tripId=" + encodeURIComponent(tripId);
      await request("mira", "/api/trips", "PATCH", { tripId, emoji });
      await request("mira", "/api/receipts" + query, "PUT", { expectedRevision: 0, receipts: makeReceipts(trip) });
      for (const [text, icon, author, completedBy] of trip.shopping) {
        const { item } = await request(author, "/api/shopping-list" + query, "POST", { text, emoji: icon });
        if (completedBy) await request(completedBy, "/api/shopping-list" + query, "DELETE", { id: item.id });
      }
      for (const [from, to, cents] of trip.payments ?? []) {
        await request(from, "/api/settlements" + query, "POST", { to, cents });
      }
    }
    await writeFile(marker, basename(directory), { flag: "wx", mode: 0o600 });
  }
  console.log("Demo ready at " + origin + "/trips\nDatabase: " + database);
  console.log("Demo accounts: mira (administrator), rowan, leila and theo");
  if (exportPath) {
    await server.close();
    const db = new DatabaseSync(database);
    try {
      db.exec("DELETE FROM auth_sessions");
      db.prepare("VACUUM INTO ?").run(exportPath);
    } finally { db.close(); }
  }
} catch (error) {
  await server.close();
  throw error;
}
