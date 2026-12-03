import { profilesForTrip } from "@/lib/account-profile";
import { accountDirectory } from "@/lib/server/account-directory";
import { ActivityLogList } from "@/app/logs/activity-log-list";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import { requireTripPerson } from "@/lib/server/trip-request";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDatabase, readActivityLogs } from "@/lib/database";
import { requireTripAccess } from "@/lib/server/trip-repository";

export const dynamic = "force-dynamic";

export default async function LogsPage({ searchParams }: { searchParams: Promise<{ trip?: string }> }) {
  const tripId = (await searchParams).trip;
  if (!tripId) redirect("/trips");
  const db = getDatabase();
  let trip;
  let viewer;
  try {
    viewer = requireTripPerson((await cookies()).get(SESSION_COOKIE_NAME)?.value, db);
    trip = requireTripAccess(db, tripId, viewer);
  } catch {
    redirect("/trips");
  }
  const entries = readActivityLogs(db, 1_000, trip.id);
  const profiles = profilesForTrip(trip, Object.fromEntries(accountDirectory(db, viewer).map(row => [row.person, row.profile])));
  return <ActivityLogList viewerProfile={profiles[viewer]} profiles={profiles} entries={entries} people={trip.members} tripId={trip.id} tripName={trip.name} />;
}
