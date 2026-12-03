import assert from "node:assert/strict";
import test from "node:test";
import { activityPresentation } from "../lib/activity-presentation.ts";

const entry = { action: "receipt_updated", receiptName: "Ski bus", actor: "Yara", affectedPeople: ["Yara", "Sage"] };
const traveler = person => ({ person });

test("old grouped entries distinguish a removed traveler from a traveler whose share increased", () => {
  const view = activityPresentation({ ...entry, summary: "Updated Ski bus: removed Yara from Bus tickets; changed Bus tickets shares: Sage 50% → 100%; changed Bus tickets split from custom percentages to equal shares." }, []);
  assert.equal(view.heading, "Ski bus");
  assert.deepEqual(view.lines[0], ["Removed ", traveler("Yara"), " from Bus tickets"]);
  assert.deepEqual(view.lines[1], ["Bus tickets share · ", traveler("Sage"), " 50% → 100%"]);
  assert.deepEqual(view.others, []);
});

test("profile mentions are confined to identity fields, including similar and multi-word names", () => {
  const people = ["Ann", "Ann Lee", "Sage"];
  const view = activityPresentation({ ...entry, receiptName: "Ann", affectedPeople: people,
    summary: "Updated Ann: added Ann Lee and Ann to Sage; changed payer from unknown to Ann; changed Sage item counts: Ann 1 → 2, Ann Lee 0 → 1." }, people);
  assert.deepEqual(view.lines[0], ["Added ", traveler("Ann Lee"), " and ", traveler("Ann"), " to Sage"]);
  assert.deepEqual(view.lines[1], ["Payer changed from ", "unknown", " to ", traveler("Ann")]);
  assert.deepEqual(view.lines[2], ["Sage item count · ", traveler("Ann"), " 1 → 2, ", traveler("Ann Lee"), " 0 → 1"]);
  assert.deepEqual(view.others, ["Sage"]);
  const shopping = "Added Sage to the shopping list.";
  assert.deepEqual(activityPresentation({ ...entry, action: "shopping_item_added", summary: shopping }, people).lines, [[shopping]]);
});

test("payment history identifies both endpoints of the transfer", () => {
  const view = activityPresentation({ ...entry, action: "settlement_unpaid", summary: "Removed Yara's recorded payment of €4.00 to Sage." }, []);
  assert.deepEqual(view.lines, [["Removed payment of €4.00 from ", traveler("Yara"), " to ", traveler("Sage")]]);
});
