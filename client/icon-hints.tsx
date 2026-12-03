"use client";

import { useEffect } from "react";

const controls = "button, a[href], [role=button], [role=checkbox], [role=option]";

function hintAt(target: EventTarget | null) {
  if (!(target instanceof Element)) return null;
  const marked = target.closest("[data-icon-hint]");
  if (marked) return { anchor: marked, label: marked.getAttribute("data-icon-hint") || "" };
  const control = target.closest(controls);
  if (!control) {
    const icon = target.closest("[data-line-icon]");
    return icon ? { anchor: icon, label: icon.getAttribute("data-line-icon") || "" } : null;
  }
  const inside = control.querySelector("[data-icon-hint]");
  const icon = target.closest("[data-line-icon]") || control.querySelector("[data-line-icon]");
  const label = control.getAttribute("aria-label") || inside?.getAttribute("data-icon-hint") ||
    control.textContent?.trim() || icon?.getAttribute("data-line-icon");
  return label && (icon || inside || control.matches("[aria-label]")) ? { anchor: control, label } : null;
}

export function IconHints() {
  useEffect(() => {
    const tip = document.createElement("div");
    tip.className = "icon-hint";
    tip.setAttribute("popover", "manual");
    tip.setAttribute("aria-hidden", "true");
    let timer: number | undefined;
    let active: Element | null = null;
    let held: Element | null = null;
    function hide() {
      window.clearTimeout(timer);
      tip.remove();
      active = null;
    }
    function schedule(target: EventTarget | null, delay: number, touch = false) {
      const match = hintAt(target);
      if (!match) { hide(); return; }
      if (active === match.anchor) return;
      hide();
      active = match.anchor;
      timer = window.setTimeout(() => {
        if (!match.anchor.isConnected) { hide(); return; }
        if (touch) held = match.anchor.closest(controls) || match.anchor;
        tip.textContent = match.label;
        (match.anchor.closest("dialog[open]") || document.body).append(tip);
        tip.showPopover?.();
        const rect = match.anchor.getBoundingClientRect();
        const left = Math.min(innerWidth - tip.offsetWidth - 8, Math.max(8, rect.left + (rect.width - tip.offsetWidth) / 2));
        const top = rect.top >= tip.offsetHeight + 10 ? rect.top - tip.offsetHeight - 6 : Math.min(innerHeight - tip.offsetHeight - 4, rect.bottom + 6);
        tip.style.left = left + "px";
        tip.style.top = top + "px";
      }, delay);
    }
    function over(event: PointerEvent) { if (event.pointerType !== "touch") schedule(event.target, 320); }
    function out(event: PointerEvent) {
      if (event.pointerType !== "touch" && (!(event.relatedTarget instanceof Node) || !active?.contains(event.relatedTarget))) hide();
    }
    function focus(event: FocusEvent) {
      if (event.target instanceof Element && event.target.matches(":focus-visible")) schedule(event.target, 0);
    }
    function down(event: PointerEvent) {
      held = null;
      hide();
      if (event.pointerType === "touch") schedule(event.target, 550, true);
    }
    function up() { window.clearTimeout(timer); }
    function click(event: MouseEvent) {
      if (held && event.target instanceof Node && held.contains(event.target)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      } else hide();
      held = null;
    }
    function key(event: KeyboardEvent) { if (event.key === "Escape" && active) hide(); }
    const stop = new AbortController();
    const options = { capture: true, signal: stop.signal };
    document.addEventListener("pointerover", over, options);
    document.addEventListener("pointerout", out, options);
    document.addEventListener("focusin", focus, options);
    document.addEventListener("focusout", hide, options);
    document.addEventListener("pointerdown", down, options);
    document.addEventListener("pointerup", up, options);
    document.addEventListener("pointercancel", hide, options);
    document.addEventListener("click", click, options);
    document.addEventListener("keydown", key, options);
    document.addEventListener("scroll", hide, options);
    window.addEventListener("resize", hide, options);
    return () => { stop.abort(); hide(); };
  }, []);
  return null;
}
