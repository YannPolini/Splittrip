import assert from "node:assert/strict";
import test from "node:test";
import { chooseActiveTrip } from "../lib/active-trip.ts";

const trips = [{ id: "recent" }, { id: "remembered" }, { id: "requested" }];

test("an explicitly requested trip becomes active", () => {
  assert.equal(chooseActiveTrip(trips, "requested", "remembered")?.id, "requested");
});

test("the remembered trip is used when a logo links to the app root", () => {
  assert.equal(chooseActiveTrip(trips, null, "remembered")?.id, "remembered");
});

test("the most recently active accessible trip is the safe fallback", () => {
  assert.equal(chooseActiveTrip(trips, null, "missing")?.id, "recent");
  assert.equal(chooseActiveTrip([], null, null), null);
});

test("an unavailable direct link never opens a different trip", () => {
  assert.equal(chooseActiveTrip(trips, "elsewhere", "remembered"), null);
});
