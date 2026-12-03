import assert from "node:assert/strict";
import test from "node:test";
import { rebalancePercentages } from "../lib/percentages.ts";

const PEOPLE = ["A", "B", "C", "D", "E"];

test("rebalances the other included people to exactly 100 percent", () => {
  const result = rebalancePercentages(
    PEOPLE,
    { A: 20, B: 20, C: 20, D: 20, E: 20 },
    "A",
    40,
  );

  assert.deepEqual(result, { A: 40, B: 15, C: 15, D: 15, E: 15 });
  assert.equal(Object.values(result).reduce((sum, value) => sum + value, 0), 100);
});

test("splits the remainder equally instead of preserving prior differences", () => {
  const result = rebalancePercentages(
    ["A", "B", "C"],
    { A: 50, B: 30, C: 20, D: 0, E: 0 },
    "A",
    60,
  );

  assert.deepEqual(result, { A: 60, B: 20, C: 20, D: 0, E: 0 });
});

test("removes tiny historical differences from a three-person split", () => {
  const result = rebalancePercentages(
    ["A", "B", "C"],
    { A: 40, B: 29.99, C: 30.01, D: 0, E: 0 },
    "A",
    50,
  );

  assert.deepEqual(result, { A: 50, B: 25, C: 25, D: 0, E: 0 });
});

test("handles rounding and a single included person", () => {
  const rounded = rebalancePercentages(
    ["A", "B", "C"],
    { A: 0, B: 0, C: 0, D: 0, E: 0 },
    "A",
    33,
  );
  assert.deepEqual(rounded, { A: 33, B: 33.5, C: 33.5, D: 0, E: 0 });

  const single = rebalancePercentages(
    ["C"],
    { A: 0, B: 0, C: 10, D: 0, E: 0 },
    "C",
    25,
  );
  assert.deepEqual(single, { A: 0, B: 0, C: 100, D: 0, E: 0 });
});

test("keeps previously edited percentages fixed during later edits", () => {
  const first = rebalancePercentages(
    PEOPLE,
    { A: 20, B: 20, C: 20, D: 20, E: 20 },
    "A",
    40,
    ["A"],
  );
  const second = rebalancePercentages(PEOPLE, first, "B", 30, ["A", "B"]);

  assert.deepEqual(second, { A: 40, B: 30, C: 10, D: 10, E: 10 });
});

test("limits a new edit to the percentage left after locked values", () => {
  const first = rebalancePercentages(
    PEOPLE,
    { A: 20, B: 20, C: 20, D: 20, E: 20 },
    "A",
    80,
    ["A"],
  );
  const second = rebalancePercentages(PEOPLE, first, "B", 50, ["A", "B"]);

  assert.deepEqual(second, { A: 80, B: 20, C: 0, D: 0, E: 0 });
});
