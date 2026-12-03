import { redirect } from "next/navigation";
import { parseNavigationSearch } from "@/lib/navigation";
import TripPage from "@/features/trip/trip-page";
import { getDatabase, readSnapshot } from "@/lib/database";
import { profilesForTrip } from "@/lib/account-profile";
import { accountDirectory } from "@/lib/server/account-directory";
import { pageUser } from "@/lib/server/page-user";
import { requireTripAccess, TripAccessError } from "@/lib/server/trip-repository";
import { readViewer } from "@/lib/server/read-viewer";

export const dynamic = "force-dynamic";
export default async function Home({ searchParams }: { searchParams: Promise<{ trip?: string; section?: string; receipt?: string; person?: string }> }) {
  const params = await searchParams;
  const { trip: id, section } = params;
  if (!id) return <TripPage />;
  const user = await pageUser("/?trip=" + encodeURIComponent(id));
  if (!user) return <TripPage />;
  const db = getDatabase();
  let trip;
  try { trip = requireTripAccess(db, id, user.person); }
  catch (error) { if (error instanceof TripAccessError) redirect("/trips"); throw error; }
  const profiles = profilesForTrip(trip, Object.fromEntries(accountDirectory(db, user.person).map(row => [row.person, row.profile])));
  const query = new URLSearchParams();
  if (typeof params.receipt === "string") query.set("receipt", params.receipt);
  if (typeof params.person === "string") query.set("person", params.person);
  const target = parseNavigationSearch(query.toString(), trip.members);
  const snapshot = readSnapshot(db, id);
  const validTarget = target.view === "receipt" && !snapshot.receipts.some(row => row.id === target.receiptId) ? { view: "home" as const } : target;
  return <TripPage key={trip.id} start={{ trip, profiles, viewer: { ...readViewer(user), profile: profiles[user.person] }, snapshot, target: validTarget,
    section: section === "receipts" || section === "settle" ? section : "home" }} />;
}
