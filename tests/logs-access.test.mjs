import assert from "node:assert/strict";
import test from "node:test";
import { createLogsAccessToken, hasLogsAccess } from "../lib/logs-access.ts";

test("logs access grants are signed, account-bound, and short-lived", () => {
  const now = Date.UTC(2026, 7, 18, 8, 0, 0);
  const token = createLogsAccessToken("yara", now);

  assert.equal(hasLogsAccess(token, "yara", now + 60_000), true);
  assert.equal(hasLogsAccess(token, "drew", now + 60_000), false);
  assert.equal(hasLogsAccess(token, "yara", now + 6 * 60_000), false);
  assert.equal(hasLogsAccess(`${token.slice(0, -1)}x`, "yara", now + 60_000), false);
});
