import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

test("client bundles do not contain private trip records", async () => {
  const directory = new URL("../dist/client/_next/static/", import.meta.url);
  const entries = await readdir(directory, { recursive: true });
  const javascript = entries.filter((entry) => entry.endsWith(".js"));
  const source = (
    await Promise.all(javascript.map((entry) => readFile(new URL(entry, directory), "utf8")))
  ).join("\n");

  assert.doesNotMatch(source, /Pepe La Sal|Casa Lili Asian Restaurant|Mercadona Benitachell/);
});
