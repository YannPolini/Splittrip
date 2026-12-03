import type { Person, Receipt, SettlementPayment } from "./model.ts";
import { receiptIssues, tripPeopleTotals } from "./receipt-domain.ts";
import { applySettlementPayments, settleBalances } from "./settlement.ts";

export function tripSettlement(receipts: readonly Receipt[], people: readonly Person[], payments: readonly SettlementPayment[]) {
  const included: Receipt[] = [];
  const unfinished: { receipt: Receipt; issues: string[] }[] = [];
  for (const receipt of receipts) {
    const issues = receiptIssues(receipt);
    if (issues.length) unfinished.push({ receipt, issues });
    else included.push(receipt);
  }
  const totals = tripPeopleTotals(included, people);
  const remaining = applySettlementPayments(people, totals.offset, payments);
  const transfers = settleBalances(people, remaining);
  return { totals, remaining, transfers, unfinished, includedCount: included.length, receiptCount: receipts.length };
}

export type TripSettlement = ReturnType<typeof tripSettlement>;
