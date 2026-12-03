import assert from "node:assert/strict";
import test from "node:test";
import { applySettlementPayments, settleBalances } from "../lib/settlement.ts";

import { tripSettlement } from "../lib/trip-settlement.ts";
import { equalItem } from "../lib/receipt-domain.ts";

const PEOPLE = ["A", "B", "C", "D"];

test("settles several debtors and creditors exactly", () => {
  const balances = { A: 700, B: 300, C: -400, D: -600 };
  const settlements = settleBalances(PEOPLE, balances);

  assert.deepEqual(settlements, [
    { from: "D", to: "A", cents: 600 },
    { from: "C", to: "A", cents: 100 },
    { from: "C", to: "B", cents: 300 },
  ]);

  for (const settlement of settlements) {
    balances[settlement.from] += settlement.cents;
    balances[settlement.to] -= settlement.cents;
  }
  assert.deepEqual(balances, { A: 0, B: 0, C: 0, D: 0 });
});

test("returns no repayments when everyone is even", () => {
  assert.deepEqual(settleBalances(PEOPLE, { A: 0, B: 0, C: 0, D: 0 }), []);
});

test("recorded payments reduce the remaining debt before recalculating settlements", () => {
  const balances = { A: 700, B: 300, C: -400, D: -600 };
  const afterPayments = applySettlementPayments(PEOPLE, balances, [
    { from: "D", to: "A", cents: 250 },
    { from: "C", to: "B", cents: 100 },
  ]);

  assert.deepEqual(afterPayments, { A: 450, B: 200, C: -300, D: -350 });
  assert.deepEqual(settleBalances(PEOPLE, afterPayments), [
    { from: "D", to: "A", cents: 350 },
    { from: "C", to: "A", cents: 100 },
    { from: "C", to: "B", cents: 200 },
  ]);
});

test("rejects malformed recorded payments", () => {
  assert.throws(
    () => applySettlementPayments(PEOPLE, { A: 0, B: 0, C: 0, D: 0 }, [
      { from: "A", to: "A", cents: 100 },
    ]),
    /invalid recorded/i,
  );
});

test("rejects balances that cannot be settled", () => {
  assert.throws(
    () => settleBalances(PEOPLE, { A: 100, B: 0, C: 0, D: 0 }),
    /add up to zero/,
  );
});

test("an unfinished receipt is excluded without hiding valid transfers and payments", () => {
  const people = ["Yara", "Sage"];
  const meal = { id: "meal", payer: "Yara", totalCents: 1600,
    items: [equalItem("dinner", "", "Dinner", 1600, people)] };
  const draft = { ...meal, id: "draft", payer: null };
  const paid = { from: "Sage", to: "Yara", cents: 400 };
  const summary = tripSettlement([meal, draft], people, [paid]);
  assert.deepEqual(summary.totals.paid, { Yara: 1600, Sage: 0 });
  assert.deepEqual(summary.totals.share, { Yara: 800, Sage: 800 });
  assert.deepEqual(summary.transfers, [{ from: "Sage", to: "Yara", cents: 400 }]);
  assert.deepEqual(summary.unfinished, [{ receipt: draft, issues: ["Assign payer"] }]);
  assert.equal(summary.includedCount, 1);
  assert.deepEqual(tripSettlement([meal, { ...draft, payer: "Sage" }], people, [paid]).transfers,
    [{ from: "Yara", to: "Sage", cents: 400 }]);
  assert.deepEqual(tripSettlement([draft], people, []).transfers, []);
});
