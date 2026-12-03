export type Settlement<Person extends string> = {
  from: Person;
  to: Person;
  cents: number;
};

export function settlementKey(settlement: Settlement<string>) {
  return `${settlement.from}|${settlement.to}|${settlement.cents}`;
}

/**
 * Applies money that has already changed hands to the receipt-derived balances.
 * A payer moves toward zero; the recipient's credit is reduced by the same amount.
 */
export function applySettlementPayments<Person extends string>(
  people: readonly Person[],
  balances: Record<Person, number>,
  payments: readonly Settlement<Person>[],
) {
  const next = { ...balances };
  for (const payment of payments) {
    if (
      !people.includes(payment.from) ||
      !people.includes(payment.to) ||
      payment.from === payment.to ||
      !Number.isSafeInteger(payment.cents) ||
      payment.cents <= 0
    ) {
      throw new Error("Invalid recorded settlement payment.");
    }
    next[payment.from] += payment.cents;
    next[payment.to] -= payment.cents;
  }
  return next;
}

/**
 * Turns zero-sum member balances into direct repayments.
 * Negative balances owe money; positive balances should receive money.
 */
export function settleBalances<Person extends string>(
  people: readonly Person[],
  balances: Record<Person, number>,
): Settlement<Person>[] {
  const total = people.reduce((sum, person) => sum + balances[person], 0);
  if (total !== 0) throw new Error(`Balances must add up to zero, but differ by ${total} cents.`);

  const order = new Map(people.map((person, index) => [person, index]));
  const byLargestAmount = (
    a: { person: Person; remaining: number },
    b: { person: Person; remaining: number },
  ) => b.remaining - a.remaining || order.get(a.person)! - order.get(b.person)!;

  const debtors = people
    .filter((person) => balances[person] < 0)
    .map((person) => ({ person, remaining: -balances[person] }))
    .sort(byLargestAmount);
  const creditors = people
    .filter((person) => balances[person] > 0)
    .map((person) => ({ person, remaining: balances[person] }))
    .sort(byLargestAmount);

  const settlements: Settlement<Person>[] = [];
  let debtorIndex = 0;
  let creditorIndex = 0;

  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    const cents = Math.min(debtor.remaining, creditor.remaining);

    settlements.push({ from: debtor.person, to: creditor.person, cents });
    debtor.remaining -= cents;
    creditor.remaining -= cents;

    if (debtor.remaining === 0) debtorIndex += 1;
    if (creditor.remaining === 0) creditorIndex += 1;
  }

  return settlements;
}
