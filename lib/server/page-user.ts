import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authenticationIsDisabled, SESSION_COOKIE_NAME } from "@/lib/auth";
import { authenticateSession } from "@/lib/auth-store";

export async function pageUser(path: string) {
  if (authenticationIsDisabled()) return null;
  const session = authenticateSession((await cookies()).get(SESSION_COOKIE_NAME)?.value);
  if (!session) redirect("/login?next=" + encodeURIComponent(path));
  if (session.user.mustChangePassword) redirect("/change-password?next=" + encodeURIComponent(path));
  return session.user;
}
