import assert from "node:assert/strict";
import test from "node:test";

import { navigationSearch, parseNavigationSearch } from "../lib/navigation.ts";

test("receipt URLs round-trip stable receipt IDs", () => {
  const target = { view: "receipt", receiptId: "33b3e66e-2f2e-47bb-9b1e-a246f0d716fd" };
  assert.deepEqual(parseNavigationSearch(navigationSearch(target)), target);
});

test("person URLs support known people and reject unknown names", () => {
  assert.deepEqual(parseNavigationSearch("?person=Sage", ["Sage"]), { view: "person", person: "Sage" });
  assert.deepEqual(parseNavigationSearch("?person=Unknown"), { view: "home" });
});

test("receipt links take precedence and empty searches open the overview", () => {
  assert.deepEqual(parseNavigationSearch("?person=Yara&receipt=receipt-1"), {
    view: "receipt",
    receiptId: "receipt-1",
  });
  assert.deepEqual(parseNavigationSearch(""), { view: "home" });
  assert.equal(navigationSearch({ view: "home" }), "");
});
