import assert from "node:assert/strict";
import test from "node:test";
import {
  allocateCents,
  allocationStatus,
  distributeWholeUnits,
  rebalanceUnitCounts,
  unitAllocationsAreAutomatic,
} from "../lib/allocations.ts";

const empty = () => ({ Yara: 0, Drew: 0, Tess: 0, Finn: 0, Sage: 0 });

const people = ["Yara", "Drew", "Tess", "Finn", "Sage"];

function unitItem(units, quantity = 5, totalCents = 1000) {
  return {
    id: "unit-item",
    original: "FIVE ITEMS",
    english: "Five items",
    quantity,
    unitCents: 200,
    totalCents,
    mode: "units",
    included: ["Yara", "Drew", "Tess"],
    percentages: empty(),
    units: { ...empty(), ...units },
  };
}

test("allocates a line by each person's item count", () => {
  const item = unitItem({ Yara: 2, Drew: 1, Tess: 2 });
  assert.deepEqual(allocationStatus(item), { total: 5, valid: true });
  assert.deepEqual(allocateCents(item), {
    Yara: 400,
    Drew: 200,
    Tess: 400,
    Finn: 0,
    Sage: 0,
  });
});

test("requires assigned units to match the receipt-line quantity", () => {
  assert.deepEqual(
    allocationStatus(unitItem({ Yara: 2, Drew: 1, Tess: 1 })),
    { total: 4, valid: false },
  );
});

test("unit allocation preserves every cent when prices do not divide evenly", () => {
  const shares = allocateCents(unitItem({ Yara: 2, Drew: 1, Tess: 2 }, 5, 999));
  assert.equal(Object.values(shares).reduce((sum, cents) => sum + cents, 0), 999);
  assert.deepEqual(shares, { Yara: 400, Drew: 200, Tess: 399, Finn: 0, Sage: 0 });
});

test("automatically distributes whole item counts until someone edits a count", () => {
  assert.deepEqual(distributeWholeUnits(2, ["Yara", "Drew"], people), {
    Yara: 1,
    Drew: 1,
    Tess: 0,
    Finn: 0,
    Sage: 0,
  });
  assert.deepEqual(distributeWholeUnits(2, ["Yara"], people), {
    Yara: 2,
    Drew: 0,
    Tess: 0,
    Finn: 0,
    Sage: 0,
  });

  const automatic = unitItem({ Yara: 2, Drew: 2, Tess: 1 });
  assert.equal(unitAllocationsAreAutomatic(automatic), true);
  automatic.units.Drew = 1;
  assert.equal(unitAllocationsAreAutomatic(automatic), false);
});

test("editing an item count rebalances the remaining whole items", () => {
  const starting = distributeWholeUnits(2, ["Yara", "Drew"], people);
  assert.deepEqual(
    rebalanceUnitCounts(["Yara", "Drew"], starting, 2, "Yara", 2, ["Yara"]),
    { Yara: 2, Drew: 0, Tess: 0, Finn: 0, Sage: 0 },
  );

  const fiveItems = distributeWholeUnits(5, ["Yara", "Drew", "Tess"], people);
  assert.deepEqual(fiveItems, { Yara: 2, Drew: 2, Tess: 1, Finn: 0, Sage: 0 });
  assert.deepEqual(
    rebalanceUnitCounts(["Yara", "Drew", "Tess"], fiveItems, 5, "Drew", 1, ["Drew"]),
    { Yara: 2, Drew: 1, Tess: 2, Finn: 0, Sage: 0 },
  );
});

test("rejects fractional item counts", () => {
  assert.deepEqual(
    allocationStatus(unitItem({ Yara: 1.5, Drew: 1.5, Tess: 2 })),
    { total: 5, valid: false },
  );
});
