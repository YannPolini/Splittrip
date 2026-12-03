"use client";
import { finishSessionChange } from "@/client/web-session";
import type { Viewer } from "@/client/viewer";
import { AccountScreen } from "@/client/account-screen";
import { ApiError } from "@/client/api";

function handleAuthError(error: unknown) {
  if (!(error instanceof ApiError)) return;
  if (error.status === 401) window.location.replace("/login?next=%2Faccount");
  else if (error.code === "password_change_required") window.location.replace("/change-password?next=%2Faccount");
}

export default function AccountClient({ initialViewer, tripId }: { initialViewer?: Viewer; tripId?: string }) {
  return <AccountScreen initialViewer={initialViewer} onSignedOut={() => finishSessionChange("/login")} onAuthError={handleAuthError}
    returnHref={tripId ? `/?trip=${encodeURIComponent(tripId)}` : undefined} />;
}
