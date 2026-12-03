import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the trip page delegates synchronization instead of owning persistence internals", () => {
  const page = source("features/trip/trip-page.tsx");
  assert.match(page, /useTripSync/);
  assert.doesNotMatch(page, /revisionRef|saveChainRef|splittrip-server-revision/);
  assert.ok(page.split(/\r?\n/).length < 1_500, "keep feature views out of the trip compositor");
});

test("database schema and focused repositories stay outside the facade", () => {
  const database = source("lib/database.ts");
  assert.doesNotMatch(database, /CREATE TABLE/);
  assert.match(database, /initializeDatabaseSchema/);
  assert.match(database, /readShoppingListFromDatabase/);
  assert.ok(database.split(/\r?\n/).length < 900, "keep focused repositories out of the database facade");
});

test("trip screens share traveler colors", () => {
  for (const consumer of [
    "features/trip/trip-page.tsx",
    "features/overview/spending-chart.tsx",
    "client/avatar.tsx",
    "app/shopping-list-card.tsx",
  ]) {
    assert.match(source(consumer), /import \{ colorForPerson \} from "@\/lib\/person-color"/);
  }
});

test("page-level navigation remains usable without Vinext client routing", () => {
  const sidebar = source("client/navigation-header.tsx");
  const trips = source("app/trips/trips-client.tsx");
  const account = source("app/account/page.tsx");
  const admin = source("app/admin/page.tsx");

  for (const page of [sidebar, trips, account, admin]) {
    assert.doesNotMatch(page, /from ["']next\/link["']/);
  }
  assert.match(sidebar, /<a className="brand" href=\{tripHome\}/);
  assert.match(sidebar, /<a className="trip-library-link" href="\/trips"/);
  assert.match(sidebar, /<a\s+className="sidebar-account-button"/);
  assert.match(trips, /tripHref=\{tripHref\}/);
});
