import assert from "node:assert/strict";
import test from "node:test";
import { parseFlexibleDecimal } from "../lib/flexible-number.ts";

test("accepts commas and dots as equivalent decimal separators", () => {
  assert.equal(parseFlexibleDecimal("12.34"), 12.34);
  assert.equal(parseFlexibleDecimal("12,34"), 12.34);
  assert.equal(parseFlexibleDecimal(",5"), 0.5);
  assert.equal(parseFlexibleDecimal(" 8,00 "), 8);
});

test("rejects ambiguous or non-numeric decimal input", () => {
  assert.equal(Number.isNaN(parseFlexibleDecimal("1,2.3")), true);
  assert.equal(Number.isNaN(parseFlexibleDecimal("12 euros")), true);
  assert.equal(Number.isNaN(parseFlexibleDecimal("")), true);
});
