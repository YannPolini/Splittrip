import { redirect } from "next/navigation";
import AdminClient from "./admin-client";
import { getDatabase } from "@/lib/database";
import { listAdminAccounts } from "@/lib/auth-store";
import { accountDirectory } from "@/lib/server/account-directory";
import { adminRegistrationState } from "@/lib/server/registration";
import { readLogPattern } from "@/lib/server/log-pattern";
import { pageUser } from "@/lib/server/page-user";

export const dynamic = "force-dynamic";
export default async function AdminPage() {
  const user = await pageUser("/admin");
  if (user && !user.isAdmin) redirect("/account");
  const db = getDatabase();
  const accounts = listAdminAccounts(db);
  const profiles = Object.fromEntries(accountDirectory(db, null).map(row => [row.person, row.profile]));
  // Pass one request timestamp to SSR and hydration for the initial invitation deadline.
  // eslint-disable-next-line react-hooks/purity
  const openedAt = Date.now();
  return <AdminClient openedAt={openedAt} registration={adminRegistrationState(db)} signInDisabled={!user} logPattern={readLogPattern()} profile={user ? profiles[user.person] : undefined} initialMembers={accounts} initialProfiles={profiles} />;
}
