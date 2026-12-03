import { aiCapabilities } from "./ai-provider";
import { getDatabase } from "@/lib/database";
import { accountDirectory } from "./account-directory";
import { canDeleteTrip, listAvailableTripMembers, listTripsForPerson } from "./trip-repository";

export function tripState(person: string) {
  const db = getDatabase();
  const accounts = accountDirectory(db, person);
  return {
    currentPerson: person,
    canSuggestEmoji: aiCapabilities().choices,
    trips: listTripsForPerson(db, person).map((trip) => ({
      ...trip,
      canDelete: canDeleteTrip(db, trip, person),
    })),
    availableMembers: listAvailableTripMembers(db),
    displayNames: Object.fromEntries(accounts.map(account => [account.person, account.profile.displayName])),
    profiles: Object.fromEntries(accounts.map(account => [account.person, { ...account.profile, username: account.username }])),
  };
}
