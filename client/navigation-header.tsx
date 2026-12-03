"use client";
import type { AccountProfile } from "@/lib/account-profile";
import type { Trip } from "@/lib/model";
import { Avatar } from "./avatar";
import { LineIcon } from "./line-icon";

type Props = { profile?: AccountProfile; current?: "account" | "trips"; trip?: Trip; onTripHome?: () => void };

export function NavigationHeader({ current, profile, trip, onTripHome }: Props) {
  const tripHome = trip ? "/?trip=" + encodeURIComponent(trip.id) : "/trips";
  return <header className="trip-mast">
    <nav className="trip-mast-inner" aria-label="Header navigation">
      <a className="brand" href={tripHome} data-trip-home={trip ? true : undefined}
        onClick={event => {
          if (!onTripHome || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
          event.preventDefault();
          onTripHome();
        }} aria-label={trip ? "Splittrip — " + trip.name + " overview" : "Splittrip home"}>
        <span className="trip-wordmark" aria-hidden="true" />
      </a>
      <a className="trip-library-link" href="/trips" aria-label="All trips" aria-current={current === "trips" ? "page" : undefined}>
        <LineIcon name="trips" size={17} color="currentColor" /><span>Trips</span>
      </a>
      <a className="sidebar-account-button" href={trip ? "/account?trip=" + encodeURIComponent(trip.id) : "/account"}
        aria-current={current === "account" ? "page" : undefined} aria-label={profile ? `Open ${profile.displayName}'s account` : "Open account"}
        title={profile?.displayName ?? "Account"}>
        {profile ? <Avatar profile={profile} size={36} /> : <LineIcon name="accounts" size={20} color="currentColor" />}
      </a>
    </nav>
  </header>;
}
