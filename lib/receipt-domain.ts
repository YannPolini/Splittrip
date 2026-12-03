import {
  allocateCents,
  allocationStatus,
  distributeWholeUnits,
} from "./allocations.ts";
import { DEFAULT_RECEIPT_EMOJI, type Item, type Person, type Receipt } from "./model.ts";

export const blankPersonValues = (people: readonly Person[] = []): Record<Person, number> =>
  Object.fromEntries(people.map((person) => [person, 0])) as Record<Person, number>;

export const equalItem = (
  id: string,
  original: string,
  english: string,
  totalCents: number,
  included: Person[],
  quantity = 1,
  unitCents = totalCents,
  people: readonly Person[] = included,
): Item => ({
  id,
  deleted: false,
  original,
  english,
  totalCents,
  included,
  quantity,
  unitCents,
  mode: "equal",
  percentages: blankPersonValues(people),
  units: blankPersonValues(people),
});

export function normalizeReceipts(receipts: Receipt[], people: readonly Person[] = []): Receipt[] {
  return receipts.map((receipt) => {
    const currentReceipt = { ...receipt } as Receipt & { addedToTricount?: boolean };
    delete currentReceipt.addedToTricount;
    if (currentReceipt.emoji === undefined) currentReceipt.emoji = DEFAULT_RECEIPT_EMOJI;
    if (currentReceipt.payer !== null && !people.includes(currentReceipt.payer)) currentReceipt.payer = null;
    currentReceipt.needsReview = Boolean(currentReceipt.needsReview);
    currentReceipt.locked = Boolean(currentReceipt.locked);
    currentReceipt.items = currentReceipt.items.map((item) => {
      const percentages = { ...blankPersonValues(people), ...(item.percentages ?? {}) };
      const units = { ...blankPersonValues(people), ...(item.units ?? {}) };
      const hasWholeQuantity = Number.isSafeInteger(item.quantity) && item.quantity > 0;
      const hasWholeUnits = people.every((person) => Number.isSafeInteger(units[person]));
      return {
        ...item,
        deleted: Boolean(item.deleted),
        mode: item.mode === "units" && !hasWholeQuantity ? "equal" : item.mode,
        percentages,
        units: item.mode === "units" && hasWholeQuantity && !hasWholeUnits
          ? distributeWholeUnits(item.quantity, item.included, people)
          : units,
      };
    });
    return currentReceipt;
  });
}

export function receiptShares(receipt: Receipt, people: readonly Person[] = []) {
  const totals = blankPersonValues(people);
  receipt.items.filter((item) => !item.deleted).forEach((item) => {
    const shares = allocateCents(item);
    people.forEach((person) => (totals[person] += shares[person] ?? 0));
  });
  return totals;
}

export function receiptIssues(receipt: Receipt): string[] {
  const issues = new Set<string>();
  const items = receipt.items.filter(item => !item.deleted);
  if (!receipt.payer) issues.add("Assign payer");
  if (items.reduce((sum, item) => sum + item.totalCents, 0) !== receipt.totalCents) issues.add("Total mismatch");
  for (const item of items) {
    if (allocationStatus(item).valid) continue;
    if (!item.included.length) issues.add("Assign items");
    else if (item.mode === "custom") issues.add("Check percentages");
    else if (item.mode === "units") issues.add("Check quantities");
  }
  return [...issues];
}

export function receiptSplitIsComplete(receipt: Receipt) {
  return receiptIssues(receipt).length === 0;
}

export function receiptNeedsAttention(receipt: Receipt) {
  return !receiptSplitIsComplete(receipt);
}

export function tripPeopleTotals(receipts: readonly Receipt[], people: readonly Person[]) {
  const paid = blankPersonValues(people);
  const share = blankPersonValues(people);
  for (const receipt of receipts) {
    if (receipt.payer) paid[receipt.payer] += receipt.totalCents;
    const amounts = receiptShares(receipt, people);
    for (const person of people) share[person] += amounts[person];
  }
  const offset = Object.fromEntries(people.map(person => [person, paid[person] - share[person]]));
  return { paid, share, offset };
}
