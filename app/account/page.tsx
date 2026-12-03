import AccountClient from "./account-client";
import { pageUser } from "@/lib/server/page-user";
import { readViewer } from "@/lib/server/read-viewer";

export const dynamic = "force-dynamic";
export default async function AccountPage({ searchParams }: { searchParams: Promise<{ trip?: string }> }) {
  const { trip } = await searchParams;
  const user = await pageUser(trip ? "/account?trip=" + encodeURIComponent(trip) : "/account");
  return <AccountClient initialViewer={user ? readViewer(user) : undefined} tripId={trip} />;
}
