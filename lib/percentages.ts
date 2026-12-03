/**
 * Changes one participant's percentage and splits the remainder equally across
 * the other included participants that have not already been edited.
 */
export function rebalancePercentages<Person extends string>(
  included: readonly Person[],
  current: Record<Person, number>,
  changedPerson: Person,
  requestedPercentage: number,
  lockedPeople: readonly Person[] = [],
): Record<Person, number> {
  if (!included.includes(changedPerson)) return { ...current };

  const next = { ...current };
  for (const person of Object.keys(next) as Person[]) next[person] = 0;

  if (included.length === 1) {
    next[changedPerson] = 100;
    return next;
  }

  const locked = included.filter(
    (person) => person !== changedPerson && lockedPeople.includes(person),
  );
  const lockedPoints = locked.reduce(
    (sum, person) => sum + Math.max(0, Math.round((current[person] || 0) * 100)),
    0,
  );
  const availablePoints = Math.max(0, 10_000 - lockedPoints);
  const adjustable = included.filter(
    (person) => person !== changedPerson && !locked.includes(person),
  );
  const requestedPoints = Math.min(
    availablePoints,
    Math.max(0, Math.round(requestedPercentage * 100)),
  );
  // Once every other value has been set explicitly, the last field is simply
  // the remainder needed to keep the split at exactly 100%.
  const changedPoints = adjustable.length ? requestedPoints : availablePoints;
  const remainingPoints = availablePoints - changedPoints;
  const equalPoints = adjustable.length ? Math.floor(remainingPoints / adjustable.length) : 0;
  let extraPoints = adjustable.length ? remainingPoints % adjustable.length : 0;

  next[changedPerson] = changedPoints / 100;
  for (const person of locked) next[person] = Math.max(0, Math.round((current[person] || 0) * 100)) / 100;
  for (const person of adjustable) {
    next[person] = (equalPoints + (extraPoints > 0 ? 1 : 0)) / 100;
    if (extraPoints > 0) extraPoints -= 1;
  }
  return next;
}
