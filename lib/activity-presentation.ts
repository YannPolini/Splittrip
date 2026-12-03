import type { ActivityLogEntry, Person } from "./model.ts";

export type ActivityPart = string | { person: Person };
const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

// Stored summaries contain internal identities alongside free-form merchant and item names.
// Only interpret the person slots in the sentence formats written by the activity logger.
function participants(text: string, people: Person[], terminator: string) {
  const parts: ActivityPart[] = [];
  let rest = text;
  while (rest) {
    const person = people.find(name => rest.startsWith(name) &&
      [terminator, ", ", " and "].some(separator => rest.startsWith(separator, name.length)));
    if (!person) break;
    parts.push({ person });
    rest = rest.slice(person.length);
    if (rest.startsWith(terminator)) return [...parts, rest];
    const separator = rest.startsWith(", ") ? ", " : " and ";
    parts.push(separator);
    rest = rest.slice(separator.length);
  }
  return null;
}

function detailParts(detail: string, people: Person[]): ActivityPart[] {
  for (const [prefix, terminator] of [["removed ", " from "], ["added ", " to "]] as const) {
    if (!detail.startsWith(prefix)) continue;
    const parts = participants(detail.slice(prefix.length), people, terminator);
    if (parts) return [capitalize(prefix), ...parts];
  }
  if (detail.startsWith("changed payer from ")) {
    const rest = detail.slice("changed payer from ".length);
    for (const name of [...people, "unknown"]) {
      if (!rest.startsWith(name + " to ")) continue;
      const next = rest.slice(name.length + 4);
      if (next === "unknown" || people.includes(next)) return ["Payer changed from ", people.includes(name) ? { person: name } : name,
        " to ", people.includes(next) ? { person: next } : next];
    }
  }
  const shares = /^changed ([\s\S]+) (shares|item counts): ([\s\S]+)$/.exec(detail);
  if (shares) {
    const parts: ActivityPart[] = [shares[1] + (shares[2] === "shares" ? " share · " : " item count · ")];
    let rest = shares[3];
    while (rest) {
      const person = people.find(name => rest.startsWith(name + " "));
      if (!person) break;
      const amounts = /^ ((?:[\d.-]+|undefined)%? → (?:[\d.-]+|undefined)%?)(, |$)/.exec(rest.slice(person.length));
      if (!amounts) break;
      parts.push({ person }, " " + amounts[1] + amounts[2]);
      rest = rest.slice(person.length + amounts[0].length);
      if (!rest) return parts;
    }
  }
  return [capitalize(detail)];
}

export function activityPresentation(entry: ActivityLogEntry, members: readonly Person[]) {
  const people = [...new Set([...entry.affectedPeople, ...members, ...(entry.actor ? [entry.actor] : [])])].filter(Boolean).sort((a,b) => b.length - a.length);
  let lines: ActivityPart[][] = [[entry.summary]];
  let heading: string | null = null;
  const name = entry.receiptName ?? "Untitled receipt";
  const prefix = "Updated " + name + ": ";
  if (entry.action === "receipt_updated" && entry.summary.startsWith(prefix)) {
    heading = name;
    lines = entry.summary.slice(prefix.length).replace(/\.$/, "").split(/; (?=added |removed |changed |deleted |restored |set |renamed |updated |marked |confirmed |locked |unlocked )/).map(detail => detailParts(detail, people));
  } else if (entry.action === "settlement_paid" || entry.action === "settlement_unpaid") {
    const payment = /^(Recorded|Removed) (.+)'s (recorded )?payment of (.+?) to (.+)\.$/.exec(entry.summary);
    if (payment && people.includes(payment[2]) && people.includes(payment[5])) {
      lines = [[payment[1] + " payment of " + payment[4] + " from ", { person: payment[2] }, " to ", { person: payment[5] }]];
    }
  }
  const mentioned = new Set(lines.flat().flatMap(part => typeof part === "string" ? [] : [part.person]));
  return { heading, lines, others: entry.affectedPeople.filter(person => !mentioned.has(person)) };
}
