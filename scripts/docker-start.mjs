import { randomBytes, randomUUID } from "node:crypto";
import { linkSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";

// Publish a complete secret atomically, even if a container stops during first boot.
function volumeSecret(path) {
  try {
    return readFileSync(path, "utf8").trim();
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const temporary = path + "." + randomUUID();
  writeFileSync(temporary, randomBytes(32).toString("hex") + "\n", { mode: 0o600, flag: "wx" });
  try {
    linkSync(temporary, path);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  } finally { unlinkSync(temporary); }
  return readFileSync(path, "utf8").trim();
}

process.env.SPLITTRIP_SESSION_SECRET ||= volumeSecret("/data/session-secret");
process.env.SPLITTRIP_INITIAL_PASSWORD ||= volumeSecret("/data/setup-code");
await import("./server.js");
