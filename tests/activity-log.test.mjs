import assert from "node:assert/strict";
import test from "node:test";

import { groupActivityLogEntries, receiptActivityChanges } from "../lib/activity-log.ts";

const percentages = { Yara: 0, Drew: 0, Tess: 0, Finn: 0, Sage: 0 };
const units = { Yara: 0, Drew: 0, Tess: 0, Finn: 0, Sage: 0 };

function receipt(overrides = {}) {
  return {
    id: "receipt-1",
    merchant: "Market",
    date: "2026-08-11",
    payer: "Yara",
    totalCents: 1200,
    note: "",
    items: [{
      id: "item-1",
      original: "Bread",
      english: "Bread",
      quantity: 1,
      unitCents: 1200,
      totalCents: 1200,
      mode: "equal",
      included: ["Yara", "Drew"],
      percentages: { ...percentages },
      units: { ...units },
    }],
    ...overrides,
  };
}

test("receipt changes produce a concise entry with all involved people", () => {
  const previous = receipt();
  const next = structuredClone(previous);
  next.payer = "Tess";
  next.totalCents = 1500;
  next.items[0].included = ["Drew", "Sage"];

  const [change] = receiptActivityChanges([previous], [next]);
  assert.equal(change.action, "receipt_updated");
  assert.match(change.summary, /changed payer from Yara to Tess/);
  assert.match(change.summary, /changed total from €12\.00 to €15\.00/);
  assert.match(change.summary, /removed Yara from Bread/);
  assert.match(change.summary, /added Sage to Bread/);
  assert.deepEqual(change.affectedPeople, ["Yara", "Tess", "Drew", "Sage"]);
});

test("item logs name precise price, quantity, split, and share changes", () => {
  const previous = receipt();
  previous.items[0].mode = "custom";
  previous.items[0].percentages.Yara = 50;
  previous.items[0].percentages.Drew = 50;
  const next = structuredClone(previous);
  next.items[0].english = "Orange juice";
  next.items[0].quantity = 2;
  next.items[0].unitCents = 700;
  next.items[0].totalCents = 1400;
  next.items[0].percentages.Yara = 25;
  next.items[0].percentages.Drew = 75;

  const [change] = receiptActivityChanges([previous], [next]);
  assert.match(change.summary, /renamed Bread to Orange juice/);
  assert.match(change.summary, /changed Orange juice quantity from 1 to 2/);
  assert.match(change.summary, /changed Orange juice unit price from €12\.00 to €7\.00/);
  assert.match(change.summary, /changed Orange juice total from €12\.00 to €14\.00/);
  assert.match(change.summary, /changed Orange juice shares: Yara 50% → 25%, Drew 50% → 75%/);
});

test("receipt additions and deletions retain affected-person metadata", () => {
  const added = receiptActivityChanges([], [receipt()]);
  assert.equal(added[0].action, "receipt_added");
  assert.deepEqual(added[0].affectedPeople, ["Yara", "Drew"]);

  const deleted = receiptActivityChanges([receipt()], []);
  assert.equal(deleted[0].action, "receipt_deleted");
  assert.match(deleted[0].summary, /Deleted Market/);
});

test("removing one participant tags only that participant", () => {
  const previous = receipt();
  const next = structuredClone(previous);
  next.items[0].included = ["Drew"];

  const [change] = receiptActivityChanges([previous], [next]);
  assert.match(change.summary, /removed Yara from Bread/);
  assert.deepEqual(change.affectedPeople, ["Yara"]);
});

test("nearby updates to one receipt display as one chronological log item", () => {
  const entries = [
    {
      id: 3,
      createdAt: "2026-08-11T11:17:08.000Z",
      action: "receipt_updated",
      summary: "Updated Sucré Salé: removed Drew from Pain au chocolat.",
      receiptId: "receipt-1",
      receiptName: "Sucré Salé",
      affectedPeople: ["Drew"],
    },
    {
      id: 2,
      createdAt: "2026-08-11T11:17:05.000Z",
      action: "receipt_updated",
      summary: "Updated Sucré Salé: removed Tess and Finn from Pain au chocolat.",
      receiptId: "receipt-1",
      receiptName: "Sucré Salé",
      affectedPeople: ["Tess", "Finn"],
    },
    {
      id: 1,
      createdAt: "2026-08-11T11:17:02.000Z",
      action: "receipt_updated",
      summary: "Updated Sucré Salé: removed Sage from Pain au chocolat.",
      receiptId: "receipt-1",
      receiptName: "Sucré Salé",
      affectedPeople: ["Sage"],
    },
  ];

  const grouped = groupActivityLogEntries(entries);
  assert.equal(grouped.length, 1);
  assert.equal(
    grouped[0].summary,
    "Updated Sucré Salé: removed Sage, Tess, Finn and Drew from Pain au chocolat.",
  );
  assert.deepEqual(grouped[0].affectedPeople, ["Sage", "Tess", "Finn", "Drew"]);
});

test("nearby changes to the same receipt form one editing session", () => {
  const entries = [
    {
      id: 3,
      createdAt: "2026-08-11T11:17:08.000Z",
      action: "receipt_updated",
      summary: "Updated Sucré Salé: added Sage to Baguette.",
      receiptId: "receipt-1",
      receiptName: "Sucré Salé",
      affectedPeople: ["Sage"],
    },
    {
      id: 2,
      createdAt: "2026-08-11T11:17:05.000Z",
      action: "receipt_updated",
      summary: "Updated Sucré Salé: removed Drew from Pain au chocolat.",
      receiptId: "receipt-1",
      receiptName: "Sucré Salé",
      affectedPeople: ["Drew"],
    },
    {
      id: 1,
      createdAt: "2026-08-11T11:17:02.000Z",
      action: "receipt_updated",
      summary: "Updated Sucré Salé: unlocked the receipt.",
      receiptId: "receipt-1",
      receiptName: "Sucré Salé",
      affectedPeople: [],
    },
  ];

  const grouped = groupActivityLogEntries(entries);
  assert.equal(grouped.length, 1);
  assert.equal(
    grouped[0].summary,
    "Updated Sucré Salé: unlocked the receipt; removed Drew from Pain au chocolat; added Sage to Baguette.",
  );
});

test("a pause or a different receipt starts a new log item", () => {
  const base = {
    action: "receipt_updated",
    receiptName: "Sucré Salé",
    affectedPeople: [],
  };
  const grouped = groupActivityLogEntries([
    {
      ...base,
      id: 3,
      createdAt: "2026-08-11T11:20:00.000Z",
      summary: "Updated Sucré Salé: locked the receipt.",
      receiptId: "receipt-1",
    },
    {
      ...base,
      id: 2,
      createdAt: "2026-08-11T11:19:30.000Z",
      summary: "Updated Another shop: updated the note.",
      receiptId: "receipt-2",
      receiptName: "Another shop",
    },
    {
      ...base,
      id: 1,
      createdAt: "2026-08-11T11:15:00.000Z",
      summary: "Updated Sucré Salé: unlocked the receipt.",
      receiptId: "receipt-1",
    },
  ]);
  assert.equal(grouped.length, 3);
});

test("nearby receipt edits from different accounts stay separate", () => {
  const common = {
    action: "receipt_updated",
    receiptId: "receipt-1",
    receiptName: "Sucré Salé",
    affectedPeople: [],
  };
  const grouped = groupActivityLogEntries([
    {
      ...common,
      id: 2,
      actor: "Yara",
      createdAt: "2026-08-11T11:17:08.000Z",
      summary: "Updated Sucré Salé: locked the receipt.",
    },
    {
      ...common,
      id: 1,
      actor: "Drew",
      createdAt: "2026-08-11T11:17:05.000Z",
      summary: "Updated Sucré Salé: updated the note.",
    },
  ]);

  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].actor, "Yara");
  assert.equal(grouped[1].actor, "Drew");
});

test("server-managed receipt attribution does not create a receipt change", () => {
  const previous = receipt({ lastChangedAt: "2026-08-11T11:17:00.000Z", lastChangedBy: "Yara" });
  const next = receipt({ lastChangedAt: "2026-08-11T11:18:00.000Z", lastChangedBy: "Drew" });
  assert.deepEqual(receiptActivityChanges([previous], [next]), []);
});
