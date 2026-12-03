"use client";

import { useEffect, useId, useRef, type CSSProperties, type ReactNode, type PointerEvent as ReactPointerEvent } from "react";
import { Avatar } from "@/client/avatar";
import { memberProfile, type MemberProfiles } from "@/lib/account-profile";
import { colorForPerson } from "@/lib/person-color";
import { useTripMoney } from "@/client/trip-currency";
import { type Person } from "@/lib/model";
import { appendSpin, spinGestureDirection } from "@/lib/spin-unlock";

import { dragDegrees, recordSpinPosition, releaseSpeed, spinCoast, type SpinSample } from "@/lib/pie-motion";

type PieSpinState = {
  absoluteDegrees: number;
  dragged: boolean;
  dragging: boolean;
  centerX: number;
  centerY: number;
  hubRadius: number;
  lastX: number;
  lastY: number;
  samples: SpinSample[];
  pointerId: number;
  rotation: number;
  signedDegrees: number;
  startX: number;
  startY: number;
};

type SpendingChartProps = {
  children: ReactNode;
  tripTotal: number;
  onSelectPerson: (person: Person) => void;
  people?: readonly Person[];
  shares: Record<Person, number>;
  tripId?: string;
  profiles: MemberProfiles;
};

function ringPoint(fraction: number) {
  const angle = fraction * 2 * Math.PI;
  return { x: Math.sin(angle), y: -Math.cos(angle) };
}

export function SpendingChart({ onSelectPerson, people = [], profiles, shares, tripId, tripTotal, children }: SpendingChartProps) {
  const { money } = useTripMoney();
  const dialog = useRef<HTMLDialogElement>(null);
  const infoButton = useRef<HTMLButtonElement>(null);
  const sheenId = useId();
  const pieRef = useRef<HTMLDivElement | null>(null);
  const spinFrameRef = useRef<number | null>(null);
  const unlockRef = useRef({ sequence: "", lastActionAt: 0 });
  const unlockedRef = useRef(false);
  const spinRef = useRef<PieSpinState>({
    absoluteDegrees: 0,
    dragged: false,
    dragging: false,
    centerX: 0, centerY: 0, hubRadius: 1,
    lastX: 0, lastY: 0, samples: [],
    pointerId: -1,
    rotation: 0,
    signedDegrees: 0,
    startX: 0,
    startY: 0,
  });

  useEffect(() => () => {
    if (spinFrameRef.current !== null) window.cancelAnimationFrame(spinFrameRef.current);
  }, []);

  const total = people.reduce((sum, person) => sum + shares[person], 0);
  const formattedTotal = money(tripTotal);
  const percentage = (person: Person) => total ? (shares[person] / total) * 100 : 0;
  const contributors = people.filter(person => shares[person] > 0);
  let assigned = 0;
  const slices = [];
  for (const person of contributors) {
    const start = assigned / total;
    assigned += shares[person];
    const end = assigned / total;
    const first = ringPoint(start);
    const last = ringPoint(end);
    // The path follows the outer and inner rims, with a transparent hole.
    const largeArc = end - start > .5 ? 1 : 0;
    const path = [
      `M ${first.x * 99} ${first.y * 99}`,
      `A 99 99 0 ${largeArc} 1 ${last.x * 99} ${last.y * 99}`,
      `L ${last.x * 58} ${last.y * 58}`,
      `A 58 58 0 ${largeArc} 0 ${first.x * 58} ${first.y * 58} Z`,
    ].join(" ");
    slices.push({ person, path, first, midAngle: (start + end) * 180 - 90 });
  }
  const ranking = [...people].sort((a, b) => shares[b] - shares[a]);

  const setRotation = (rotation: number) => {
    pieRef.current?.style.setProperty("--pie-angle", `${rotation}deg`);
  };

  const openUnlockedLogs = async (sequence: string) => {
    try {
      const response = await fetch("/api/logs/unlock", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sequence }),
      });
      if (!response.ok || !(await response.json()).unlocked || unlockedRef.current) return;
      unlockedRef.current = true;
      window.location.assign(`/logs${tripId ? `?trip=${encodeURIComponent(tripId)}` : ""}`);
    } catch {
      // A later gesture can retry when connectivity returns.
    }
  };

  const trackUnlock = (direction: 1 | -1, now: number) => {
    if (unlockedRef.current) return;
    unlockRef.current = appendSpin(unlockRef.current, direction, now);
    void openUnlockedLogs(unlockRef.current.sequence);
  };

  function startSpin(event: ReactPointerEvent<HTMLDivElement>) {
    const spin = spinRef.current;
    if (event.button !== 0 || !event.isPrimary || spin.dragging) return;
    if (spinFrameRef.current !== null) {
      window.cancelAnimationFrame(spinFrameRef.current);
      spinFrameRef.current = null;
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    spin.centerX = bounds.left + bounds.width / 2;
    spin.centerY = bounds.top + bounds.height / 2;
    spin.hubRadius = Math.max(1, Math.min(bounds.width, bounds.height) * .22);
    spin.startX = spin.lastX = event.clientX;
    spin.startY = spin.lastY = event.clientY;
    spin.signedDegrees = spin.absoluteDegrees = 0;
    spin.samples = [{ time: event.timeStamp, angle: spin.rotation }];
    spin.pointerId = event.pointerId;
    spin.dragged = false;
    spin.dragging = true;
    delete event.currentTarget.dataset.spinning;
    event.currentTarget.classList.add("dragging");
    // Capture on the label for a tap, so its normal click still reaches the traveller.
    const target = event.target instanceof Element ? event.target.closest("button") : null;
    (target ?? event.currentTarget).setPointerCapture(event.pointerId);
  }

  function moveSpin(event: ReactPointerEvent<HTMLDivElement>) {
    const spin = spinRef.current;
    if (!spin.dragging || spin.pointerId !== event.pointerId) return;
    if (!spin.dragged) {
      if (Math.hypot(event.clientX - spin.startX, event.clientY - spin.startY) <= 5) return;
      spin.dragged = true;
      event.currentTarget.dataset.spinning = "true";
    }
    const delta = dragDegrees(spin.lastX - spin.centerX, spin.lastY - spin.centerY,
      event.clientX - spin.centerX, event.clientY - spin.centerY, spin.hubRadius);
    spin.rotation += delta;
    spin.absoluteDegrees += Math.abs(delta);
    spin.signedDegrees += delta;
    spin.lastX = event.clientX;
    spin.lastY = event.clientY;
    recordSpinPosition(spin.samples, event.timeStamp, spin.rotation);
    setRotation(spin.rotation);
  }

  function endSpin(event: ReactPointerEvent<HTMLDivElement>, cancelled = false) {
    const spin = spinRef.current;
    if (!spin.dragging || spin.pointerId !== event.pointerId) return;
    if (!cancelled) moveSpin(event);
    spin.dragging = false;
    event.currentTarget.classList.remove("dragging");
    const direction = spinGestureDirection(spin.signedDegrees, spin.absoluteDegrees);
    if (!cancelled && spin.dragged && direction) trackUnlock(direction, event.timeStamp);

    const speed = releaseSpeed(spin.samples);
    if (cancelled || !spin.dragged || window.matchMedia("(prefers-reduced-motion: reduce)").matches || Math.abs(speed) < .008) {
      delete event.currentTarget.dataset.spinning;
      return;
    }
    const startAngle = spin.rotation;
    const releasedAt = performance.now();
    const coastPie = (now: number) => {
      const { distance, stopped } = spinCoast(speed, now - releasedAt);
      spin.rotation = startAngle + distance;
      setRotation(spin.rotation);
      if (stopped) {
        spinFrameRef.current = null;
        if (pieRef.current) delete pieRef.current.dataset.spinning;
      } else {
        spinFrameRef.current = window.requestAnimationFrame(coastPie);
      }
    };
    spinFrameRef.current = window.requestAnimationFrame(coastPie);
  }

  const selectPerson = (person: Person) => {
    onSelectPerson(person);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <section className="spending-chart-section" aria-labelledby="spending-chart-title">
      <header className="spending-header">
        <h2 className="spending-chart-heading" id="spending-chart-title">Spending by traveller</h2>
        <button ref={infoButton} type="button" className="balance-info" aria-haspopup="dialog" aria-label="How balances are calculated"
          onClick={() => {
            dialog.current?.setAttribute("closedby", "any");
            dialog.current?.showModal();
          }}><span aria-hidden="true">i</span></button>
      </header>
      <dialog ref={dialog} className="balance-dialog" aria-labelledby="balance-dialog-title"
        onClose={() => infoButton.current?.focus({ preventScroll: true })}>
        <div className="balance-dialog-header"><h2 id="balance-dialog-title">How balances are calculated</h2>
          <button type="button" aria-label="Close balance details" onClick={() => dialog.current?.close()}>×</button></div>
        {children}
      </dialog>
      <div className="spending-chart-layout">
        <div className="spending-pie-wrap">
          <div
            className="spending-pie" ref={pieRef}
            onPointerCancel={event => endSpin(event, true)}
            onLostPointerCapture={event => endSpin(event, true)}
            onDragStart={event => event.preventDefault()}
            onPointerDown={startSpin}
            onPointerMove={moveSpin}
            onPointerUp={endSpin}
            role="group"
            aria-label={`Total allocated spending ${money(total)}. ${ranking.map((person) => `${memberProfile(profiles, person).displayName} ${money(shares[person])}`).join(", ")}.`}
          >
            <div className="spending-pie-rotor">
              <svg className="spending-ring" viewBox="-100 -100 200 200" aria-hidden="true" focusable="false">
                <defs>
                  <linearGradient id={sheenId} x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
                    <stop stopColor="white" stopOpacity=".30" />
                    <stop offset=".42" stopColor="white" stopOpacity=".04" />
                    <stop offset=".68" stopColor="#172140" stopOpacity="0" />
                    <stop offset="1" stopColor="#172140" stopOpacity=".17" />
                  </linearGradient>
                </defs>
                {slices.length <= 1
                  ? <circle r="78.5" strokeWidth="41" fill="none" stroke={slices.length ? colorForPerson(slices[0].person) : "var(--screen-line)"} />
                  : slices.map(({ person, path }) => <path key={person} fill={colorForPerson(person)} d={path} />)}
                {slices.length > 0 && <circle r="78.5" strokeWidth="41" fill="none" stroke={`url(#${sheenId})`} />}
                {slices.length > 1 && slices.map(({ person, first }) => <line key={person}
                  x1={first.x * 58} y1={first.y * 58} x2={first.x * 99} y2={first.y * 99}
                  stroke="var(--screen-paper)" strokeWidth="1.25" />)}
              </svg>
            </div>
            <div className="spending-label-layer">
              {slices.filter(({ person }) => percentage(person) >= 6).map(({ person, midAngle }) => (
                <button
                  className="pie-person-label"
                  key={person}
                  style={{ "--slice-angle": `${midAngle}deg`, color: colorForPerson(person) } as CSSProperties}
                  onClick={event => { if (!event.detail || !spinRef.current.dragged) selectPerson(person); }}
                  type="button"
                  aria-label={`${memberProfile(profiles, person).displayName}'s slice — view spending breakdown`}
                >
                  <Avatar profile={memberProfile(profiles, person)} size={24} />
                </button>
              ))}
            </div>
            <span className="spending-total"><small>Trip total</small>
              <strong style={{ fontSize: `min(34px, ${155 / formattedTotal.length}cqi)` }}>{formattedTotal}</strong>
            </span>
          </div>
        </div>
        <ol className="spending-legend">
          {ranking.map(person => (
            <li key={person}>
              <button
                className="spending-person-button"
                onClick={() => selectPerson(person)}
                type="button"
                aria-label={`View ${memberProfile(profiles, person).displayName}'s spending breakdown`}
              >
                <div className="legend-avatar" style={{ borderColor: colorForPerson(person) }}><Avatar profile={memberProfile(profiles, person)} size={28} /></div>
                <span><strong>{memberProfile(profiles, person).displayName}</strong><small>{percentage(person).toFixed(1)}%</small></span>
                <strong>{money(shares[person])}</strong>
              </button>
            </li>
          ))}
        </ol>
      </div>
      {total !== tripTotal && <p className="allocation-note">{money(total)} assigned to travellers · {money(Math.abs(tripTotal - total))} {tripTotal > total ? "still to split" : "over the receipt total"}</p>}
    </section>
  );
}
