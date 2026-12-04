"use client";
import { useEffect, useMemo, useState } from "react";
import { AppSelect } from "@/app/app-select";
import { AppShell } from "@/client/app-shell";
import { Avatar } from "@/client/avatar";
import { Action } from "@/client/ui";
import type { AccountProfile } from "@/lib/account-profile";
import type { ActivityLogEntry, Person } from "@/lib/model";

import { activityPresentation, type ActivityPart } from "@/lib/activity-presentation";

function Traveler({ person, profiles, author = false }: { person: Person; profiles: Record<string, AccountProfile>; author?: boolean }) {
  const profile = profiles[person] ?? { displayName: person, photo: null };
  return <div className={author ? "log-author" : "log-traveler"}>
    <div aria-hidden="true"><Avatar profile={profile} size={author ? 30 : 21} /></div><span>{profile.displayName}</span>
  </div>;
}

function Parts({ parts, profiles }: { parts: ActivityPart[]; profiles: Record<string, AccountProfile> }) {
  return <>{parts.map((part, i) => typeof part === "string" ? part : <Traveler key={i} person={part.person} profiles={profiles} />)}</>;
}

const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: "Europe/Vienna" });
const time = new Intl.DateTimeFormat("en-GB", { timeStyle: "short", timeZone: "Europe/Vienna" });

export function ActivityLogList({ entries: initialEntries, people, profiles, viewerProfile, tripId, tripName }: {
  viewerProfile?: AccountProfile;
  entries: ActivityLogEntry[]; people: readonly Person[]; profiles: Record<string, AccountProfile>; tripId: string; tripName: string;
}) {
  const [entries, setEntries] = useState(initialEntries);
  const [person, setPerson] = useState("all");
  const [expired, setExpired] = useState(false);
  const tripLink = "/?trip=" + encodeURIComponent(tripId);
  const groups = useMemo(() => {
    const days = new Map<string, ActivityLogEntry[]>();
    for (const entry of entries) {
      if (person !== "all" && person !== entry.actor) continue;
      const date = day.format(new Date(entry.createdAt));
      if (!days.has(date)) days.set(date, []);
      days.get(date)!.push(entry);
    }
    return days;
  }, [entries, person]);

  useEffect(() => {
    let active = true;
    if (expired) return;
    let requestInFlight = false;
    const refresh = async () => {
      if (!active || requestInFlight || document.visibilityState === "hidden") return;
      requestInFlight = true;
      try {
        const response = await fetch(`/api/logs?tripId=${encodeURIComponent(tripId)}`, { cache: "no-store" });
        const result = await response.json() as { entries?: ActivityLogEntry[] };
        if (active && [401,403].includes(response.status)) setExpired(true);
        if (active && response.ok && Array.isArray(result.entries)) setEntries(result.entries);
      } catch {
        // Keep the last available log while the connection is unavailable.
      } finally {
        requestInFlight = false;
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(() => void refresh(), 2_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", handleVisibility);
    void refresh();
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [tripId, expired]);

  return <AppShell profile={viewerProfile} current="trips" contentWidth={840} title="Activity log" action={<Action quiet href={tripLink}>Back to trip</Action>}>
    <div className="log-sheet"><header className="log-toolbar"><div><h2>{tripName}</h2><small>Times in Vienna</small></div>
      <AppSelect id="log-traveler" ariaLabel="Filter by traveler" value={person} onChange={setPerson}
        options={[{ value: "all", label: "All travelers" }, ...people.map(name => ({ value: name, label: profiles[name]?.displayName ?? name, profile: profiles[name] ?? { displayName: name, photo: null } }))]} /></header>
      {expired ? <p role="status">Your log session has ended. Return to the trip and spin the chart to reopen it.</p> :
      groups.size ? Array.from(groups, ([date, rows]) => <section className="log-day" key={date}><h3>{date}</h3>
        <ol>{rows.map(entry => {
          const { heading, lines, others } = activityPresentation(entry, people);
          const receiptLink = entry.receiptId && entry.action !== "receipt_deleted" ? tripLink + "&receipt=" + encodeURIComponent(entry.receiptId) : null;
          return <li className="log-event" key={entry.id}>
            <div className="log-byline">{entry.actor ? <Traveler person={entry.actor} profiles={profiles} author /> : <small>Before account tracking</small>}
              <time dateTime={entry.createdAt}>{time.format(new Date(entry.createdAt))}</time></div>
            {heading && <div className="log-entry-title">Updated {receiptLink ? <a href={receiptLink}>{heading}</a> : heading}</div>}
            {heading ? <ul className="log-changes">{lines.map((parts, i) => <li key={i}><Parts parts={parts} profiles={profiles} /></li>)}</ul> :
              receiptLink ? <a className="log-receipt" href={receiptLink}><Parts parts={lines[0]} profiles={profiles} /></a> : <div><Parts parts={lines[0]} profiles={profiles} /></div>}
            {!!others.length && <div className="log-affected"><small>Affected</small>{others.map(name => <Traveler key={name} person={name} profiles={profiles} />)}</div>}
          </li>;
        })}</ol></section>) : <p>{person === "all" ? "The first trip edit will appear here." : "No changes from this traveler yet."}</p>}
    </div>
  </AppShell>;
}
