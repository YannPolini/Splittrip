export const ACTIVE_TRIP_STORAGE_KEY = "splittrip-active-trip";

export function chooseActiveTrip<T extends { id: string }>(
  trips: readonly T[],
  requestedId: string | null,
  rememberedId: string | null,
) {
  if (requestedId !== null) return trips.find(trip => trip.id === requestedId) ?? null;
  return trips.find((trip) => trip.id === rememberedId)
    ?? trips[0]
    ?? null;
}
