import TripsClient from "./trips-client";
import { pageUser } from "@/lib/server/page-user";
import { tripState } from "@/lib/server/trip-library";

export const dynamic = "force-dynamic";
export default async function TripsPage() {
  const user = await pageUser("/trips");
  return <TripsClient initialLibrary={user ? tripState(user.person) : undefined} />;
}
