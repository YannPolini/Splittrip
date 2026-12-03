"use client";

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { AppSelect } from "./app-select";
import { LineIcon } from "@/client/line-icon";

const fullDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "full" });
const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const months = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat("en-GB", { month: "long" }).format(new Date(2000, i, 1)));

function dateValue(date: Date) {
  return [String(date.getFullYear()).padStart(4, "0"), String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")].join("-");
}

function readDate(value: string) {
  const date = new Date(value + "T12:00:00");
  return Number.isFinite(date.getTime()) && dateValue(date) === value ? date : null;
}

function changeMonth(date: Date, year: number, month: number) {
  const last = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(last, date.getDate()), 12);
}

type Props = { label?: string; disabled?: boolean; onChange: (value: string) => void; value: string };

export function ReceiptDatePicker({ disabled, onChange, value, label = "Receipt date" }: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const focusDay = useRef(false);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(() => readDate(value) ?? new Date());
  const selected = readDate(value);
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const count = Math.ceil((offset + new Date(year, month + 1, 0).getDate()) / 7) * 7;
  const today = new Date();
  const firstYear = Math.min(today.getFullYear() - 80, year);
  const lastYear = Math.max(today.getFullYear() + 10, year);

  useLayoutEffect(() => {
    const popup = dialog.current;
    const field = trigger.current;
    if (!open || disabled || !popup || !field) return;
    popup.showModal();
    function position() {
      if (!popup || !field) return;
      const rect = field.getBoundingClientRect();
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - popup.offsetWidth - 8));
      const below = rect.bottom + 5;
      const top = below + popup.offsetHeight <= window.innerHeight - 8 ? below : Math.max(8, rect.top - popup.offsetHeight - 5);
      popup.style.left = left + "px";
      popup.style.top = top + "px";
    }
    function dismissOutside(event: PointerEvent) {
      if (!popup || event.target !== popup) return;
      const rect = popup.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) setOpen(false);
    }
    popup.addEventListener("pointerdown", dismissOutside);
    position();
    const observer = new ResizeObserver(position);
    observer.observe(popup);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      popup.removeEventListener("pointerdown", dismissOutside);
      popup.close();
      if (field.isConnected && !field.disabled) field.focus({ preventScroll: true });
    };
  }, [open, disabled]);

  useLayoutEffect(() => {
    if (open && focusDay.current) {
      dialog.current?.querySelector<HTMLButtonElement>('[data-cursor="true"]')?.focus({ preventScroll: true });
      focusDay.current = false;
    }
  }, [cursor, open]);

  function choose(next: string) {
    onChange(next);
    setOpen(false);
  }

  function move(event: KeyboardEvent<HTMLButtonElement>, date: Date) {
    const day = (date.getDay() + 6) % 7;
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -day, End: 6 - day };
    let next;
    if (Object.hasOwn(step, event.key)) next = new Date(year, month, date.getDate() + step[event.key], 12);
    else if (event.key === "PageUp" || event.key === "PageDown") next = changeMonth(date, year, month + (event.key === "PageUp" ? -1 : 1));
    else return;
    event.preventDefault();
    focusDay.current = true;
    setCursor(next);
  }

  return <div className="receipt-date-field">
    <button ref={trigger} type="button" className="receipt-date-trigger" aria-label={`${label}: ${selected ? shortDate.format(selected) : "Choose date"}`}
      aria-haspopup="dialog" aria-controls={open ? id : undefined} aria-expanded={open && !disabled} disabled={disabled}
      onClick={() => { focusDay.current = true; setCursor(selected ?? new Date()); setOpen(true); }}>
      <LineIcon name="calendar" color="currentColor" /><span>{selected ? shortDate.format(selected) : "Choose date"}</span>
      <LineIcon name="down" color="currentColor" size={16} />
    </button>
    {open && !disabled && <dialog id={id} ref={dialog} className="receipt-calendar" aria-label={"Choose " + label.toLowerCase()}
      onCancel={event => { event.preventDefault(); setOpen(false); }}>
      <div className="month-controls">
        <button type="button" aria-label="Previous month" onClick={() => setCursor(changeMonth(cursor, year, month - 1))}>‹</button>
        <AppSelect id={id + "-month"} ariaLabel="Month" value={String(month)}
          options={months.map((label, index) => ({ value: String(index), label }))}
          onChange={value => setCursor(changeMonth(cursor, year, Number(value)))} />
        <AppSelect id={id + "-year"} ariaLabel="Year" value={String(year)}
          options={Array.from({ length: lastYear - firstYear + 1 }, (_, i) => ({ value: String(firstYear + i), label: String(firstYear + i) }))}
          onChange={value => setCursor(changeMonth(cursor, Number(value), month))} />
        <button type="button" aria-label="Next month" onClick={() => setCursor(changeMonth(cursor, year, month + 1))}>›</button>
      </div>
      <div className="receipt-calendar-grid">
        {["Mo","Tu","We","Th","Fr","Sa","Su"].map(day => <span aria-hidden="true" key={day}>{day}</span>)}
        {Array.from({ length: count }, (_, i) => {
          const day = new Date(year, month, i - offset + 1, 12);
          const iso = dateValue(day);
          const current = iso === dateValue(cursor);
          return <button key={iso} type="button" aria-label={fullDate.format(day)} aria-pressed={iso === value}
            aria-current={iso === dateValue(today) ? "date" : undefined} data-outside={day.getMonth() !== month}
            data-cursor={current} tabIndex={current ? 0 : -1}
            onKeyDown={event => move(event, day)} onClick={() => choose(iso)}>{day.getDate()}</button>;
        })}
      </div>
      <div className="receipt-calendar-actions">
        <button type="button" onClick={() => choose("")}>Clear</button>
        <button type="button" onClick={() => choose(dateValue(today))}>Today</button>
      </div>
    </dialog>}
  </div>;
}
