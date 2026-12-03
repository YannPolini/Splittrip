"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Avatar } from "@/client/avatar";
import { LineIcon } from "@/client/line-icon";
import type { AccountProfile } from "@/lib/account-profile";

export type AppSelectOption = { value: string; label: string; emoji?: string; profile?: AccountProfile };
type Props = {
  ariaLabel: string; id: string; value: string; options: AppSelectOption[];
  disabled?: boolean; onChange: (value: string) => void;
};

export function AppSelect({ ariaLabel, id, value, options, disabled, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const search = useRef({ term: "", time: 0 });
  const selected = options.find(option => option.value === value) ?? options[0];
  const visible = open && !disabled;

  useLayoutEffect(() => {
    const field = trigger.current;
    const list = menu.current;
    if (!visible || !field || !list) return;
    list.showPopover?.();
    function place() {
      if (!field || !list) return;
      const rect = field.getBoundingClientRect();
      list.style.width = Math.min(Math.max(rect.width, 126), window.innerWidth - 16) + "px";
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const up = below < Math.min(256, list.scrollHeight) && above > below;
      list.style.maxHeight = Math.min(300, Math.max(50, up ? above : below)) + "px";
      list.style.top = (up ? rect.top - list.offsetHeight - 4 : rect.bottom + 4) + "px";
      list.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - list.offsetWidth - 8)) + "px";
    }
    function dismiss(event: Event) {
      if (!list?.contains(event.target as Node) && !field?.contains(event.target as Node)) setOpen(false);
    }
    place();
    const active = list.querySelector<HTMLButtonElement>('[aria-selected="true"]') ?? list.querySelector("button");
    active?.focus({ preventScroll: true });
    if (active) list.scrollTop = Math.max(0, active.offsetTop - list.clientHeight / 2);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [visible]);

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (event.key === "Tab") { close(); return; }
    let next = index;
    if (event.key === "ArrowDown") next = Math.min(index + 1, options.length - 1);
    else if (event.key === "ArrowUp") next = Math.max(index - 1, 0);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = options.length - 1;
    else if (event.key.length === 1 && event.key !== " " && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const now = event.timeStamp;
      search.current.term = (now - search.current.time < 700 ? search.current.term : "") + event.key.toLowerCase();
      search.current.time = now;
      next = options.findIndex(option => option.label.toLowerCase().startsWith(search.current.term));
    } else return;
    event.preventDefault();
    menu.current?.querySelectorAll("button")[next]?.focus();
  }
  if (!selected) return null;
  return <div className="receipt-select">
    <button ref={trigger} id={id} type="button" className="receipt-select-trigger" aria-label={ariaLabel + ": " + selected.label}
      aria-haspopup="listbox" aria-controls={visible ? id + "-options" : undefined} aria-expanded={visible} disabled={disabled}
      onClick={() => setOpen(!open)} onKeyDown={event => {
        if (event.key === "ArrowUp" || event.key === "ArrowDown") { event.preventDefault(); setOpen(true); }
      }}>
      {selected.profile && <Avatar profile={selected.profile} size={28} />}<span>{selected.emoji && <span aria-hidden="true">{selected.emoji} </span>}{selected.label}</span><LineIcon name="down" size={14} color="currentColor" />
    </button>
    {visible && <div ref={menu} className="receipt-option-list" popover="manual" id={id + "-options"} role="listbox" aria-label={ariaLabel}>
      {options.map((option, index) => <button key={option.value} type="button" role="option" aria-selected={value === option.value}
        aria-label={option.label} tabIndex={-1} onKeyDown={event => navigate(event, index)}
        onClick={() => { onChange(option.value); close(); }}>
        {option.profile && <Avatar profile={option.profile} size={28} />}<span>{option.emoji && <span aria-hidden="true">{option.emoji} </span>}{option.label}</span>
        {value === option.value && <LineIcon name="check" size={16} color="currentColor" />}
      </button>)}
    </div>}
  </div>;
}
