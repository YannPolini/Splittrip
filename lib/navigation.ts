import { type Person } from "./model.ts";

export type NavigationTarget =
  | { view: "home" }
  | { view: "receipt"; receiptId: string }
  | { view: "person"; person: Person };

export function parseNavigationSearch(
  search: string,
  people: readonly Person[] = [],
): NavigationTarget {
  const params = new URLSearchParams(search);
  const receiptId = params.get("receipt")?.trim();
  if (receiptId) return { view: "receipt", receiptId };

  const person = params.get("person");
  if (person && people.includes(person)) {
    return { view: "person", person };
  }

  return { view: "home" };
}

export function navigationSearch(target: NavigationTarget, tripId?: string): string {
  const params = new URLSearchParams();
  if (tripId) params.set("trip", tripId);
  if (target.view === "receipt") {
    params.set("receipt", target.receiptId);
  }
  if (target.view === "person") {
    params.set("person", target.person);
  }
  const search = params.toString();
  return search ? `?${search}` : "";
}
