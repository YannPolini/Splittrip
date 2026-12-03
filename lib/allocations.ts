import { type Item, type Person } from "./model.ts";

const uniquePeople = (...groups: readonly Person[][]) => [...new Set(groups.flat())];
const itemPeople = (item: Item) => uniquePeople(
  item.included,
  Object.keys(item.percentages ?? {}),
  Object.keys(item.units ?? {}),
);

export function distributeWholeUnits(
  quantity: number,
  included: Person[],
  people: readonly Person[] = [],
) {
  const units = Object.fromEntries(uniquePeople([...people], included).map((person) => [person, 0])) as Record<Person, number>;
  if (!included.length || !Number.isSafeInteger(quantity) || quantity <= 0) return units;
  const each = Math.floor(quantity / included.length);
  let remainder = quantity % included.length;
  included.forEach((person) => {
    units[person] = each + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
  });
  return units;
}

export function unitAllocationsAreAutomatic(item: Item) {
  if (item.mode !== "units") return false;
  const people = itemPeople(item);
  const automatic = distributeWholeUnits(item.quantity, item.included, people);
  return people.every((person) => Math.abs((item.units?.[person] ?? 0) - automatic[person]) < 0.0001);
}

export function redistributeUnitCounts(
  included: Person[],
  current: Record<Person, number>,
  quantity: number,
  lockedPeople: readonly Person[] = [],
  people: readonly Person[] = Object.keys(current),
) {
  if (!Number.isSafeInteger(quantity) || quantity <= 0 || !included.length) {
    return Object.fromEntries(uniquePeople([...people], included).map((person) => [person, 0])) as Record<Person, number>;
  }
  const locked = included.filter((person) => lockedPeople.includes(person));
  if (!locked.length) return distributeWholeUnits(quantity, included, people);

  const next = Object.fromEntries(uniquePeople([...people], included).map((person) => [person, 0])) as Record<Person, number>;
  let remaining = quantity;
  for (const person of locked) {
    const units = Math.min(remaining, Math.max(0, Math.round(current[person] || 0)));
    next[person] = units;
    remaining -= units;
  }
  const adjustable = included.filter((person) => !locked.includes(person));
  if (!adjustable.length) {
    next[locked[locked.length - 1]] += remaining;
    return next;
  }
  const distributed = distributeWholeUnits(remaining, adjustable, people);
  adjustable.forEach((person) => (next[person] = distributed[person]));
  return next;
}

export function rebalanceUnitCounts(
  included: Person[],
  current: Record<Person, number>,
  quantity: number,
  changedPerson: Person,
  requestedUnits: number,
  lockedPeople: readonly Person[] = [],
  people: readonly Person[] = Object.keys(current),
) {
  const locked = included.filter(
    (person) => person !== changedPerson && lockedPeople.includes(person),
  );
  const next = redistributeUnitCounts(included, current, quantity, locked, people);
  const lockedTotal = locked.reduce((sum, person) => sum + next[person], 0);
  const available = Math.max(0, quantity - lockedTotal);
  const adjustable = included.filter(
    (person) => person !== changedPerson && !locked.includes(person),
  );
  const changedUnits = adjustable.length
    ? Math.min(available, Math.max(0, Math.round(requestedUnits)))
    : available;
  next[changedPerson] = changedUnits;
  const distributed = distributeWholeUnits(available - changedUnits, adjustable, people);
  adjustable.forEach((person) => (next[person] = distributed[person]));
  return next;
}

export function allocationStatus(item: Item) {
  if (item.mode === "equal") {
    return { total: item.included.length ? 100 : 0, valid: item.included.length > 0 };
  }
  if (item.mode === "units") {
    const total = item.included.reduce((sum, person) => sum + Math.max(0, item.units?.[person] ?? 0), 0);
    return {
      total,
      valid:
        item.included.length > 0 &&
        Number.isSafeInteger(item.quantity) &&
        item.quantity > 0 &&
        item.included.every((person) => Number.isSafeInteger(item.units?.[person] ?? 0)) &&
        total === item.quantity,
    };
  }
  const total = item.included.reduce((sum, person) => sum + (item.percentages[person] || 0), 0);
  return { total, valid: Math.abs(total - 100) < 0.01 && item.included.length > 0 };
}

export function allocateCents(item: Item): Record<Person, number> {
  const result = Object.fromEntries(itemPeople(item).map((person) => [person, 0])) as Record<Person, number>;
  if (!item.included.length || item.totalCents <= 0) return result;

  const weights = item.included.map((person) => ({
    person,
    weight: item.mode === "equal"
      ? 1
      : item.mode === "units"
        ? Math.max(0, item.units?.[person] ?? 0)
        : Math.max(0, item.percentages[person] || 0),
  }));
  const totalWeight = weights.reduce((sum, entry) => sum + entry.weight, 0);
  if (!totalWeight) return result;

  const raw = weights.map((entry) => ({
    person: entry.person,
    exact: (item.totalCents * entry.weight) / totalWeight,
  }));
  let remainder = item.totalCents;
  raw.forEach((entry) => {
    result[entry.person] = Math.floor(entry.exact);
    remainder -= result[entry.person];
  });
  raw
    .sort((a, b) => b.exact - Math.floor(b.exact) - (a.exact - Math.floor(a.exact)))
    .forEach((entry) => {
      if (remainder > 0) {
        result[entry.person] += 1;
        remainder -= 1;
      }
    });
  return result;
}
