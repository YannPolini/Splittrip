"use client";
import { watchSessionChanges } from "./web-session";

import { useRouter, useServerInsertedHTML } from "next/navigation";
import { useEffect, useRef } from "react";
import { StyleSheet } from "react-native";

// Keep auth transitions as document loads so a session change starts with fresh state.
const screens = new Set(["/", "/trips", "/account", "/admin", "/logs"]);

// A phone keyboard can shrink the visible viewport while the document keeps its full height.
function trackKeyboard() {
  const viewport = window.visualViewport;
  if (!viewport || !window.matchMedia("(pointer: coarse)").matches) return;
  const root = document.documentElement;
  let frame = 0;
  let beforeKeyboard = window.scrollY;
  let lastKeyboardScroll: number | null = null;
  let open = false;

  function update() {
    if (!viewport) return;
    const field = document.activeElement;
    const editing = (field instanceof HTMLInputElement && !["checkbox", "radio", "file", "button", "range", "submit"].includes(field.type))
      || field instanceof HTMLTextAreaElement;
    const inset = Math.round(window.innerHeight - viewport.height);
    if (!editing || inset < 80 || viewport.scale !== 1) {
      root.style.removeProperty("--keyboard-inset");
      if (open && lastKeyboardScroll !== null && Math.abs(window.scrollY - lastKeyboardScroll) < 3) {
        window.scrollTo({ top: beforeKeyboard, behavior: "instant" });
      }
      open = false;
      lastKeyboardScroll = null;
      return;
    }
    open = true;
    root.style.setProperty("--keyboard-inset", inset + "px");
    if (field.closest("#library-shell")) {
      field.scrollIntoView({ block: "nearest", behavior: "instant" });
      return;
    }
    const below = field.getBoundingClientRect().bottom + 12 - (viewport.offsetTop + viewport.height);
    if (below > 0) {
      window.scrollBy({ top: below, behavior: "instant" });
      lastKeyboardScroll = window.scrollY;
    }
  }
  function schedule() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(update);
  }
  function focus() {
    if (!open) beforeKeyboard = window.scrollY;
    schedule();
  }
  document.addEventListener("focusin", focus);
  document.addEventListener("focusout", schedule);
  viewport.addEventListener("resize", schedule);
  return () => {
    document.removeEventListener("focusin", focus);
    document.removeEventListener("focusout", schedule);
    viewport.removeEventListener("resize", schedule);
    cancelAnimationFrame(frame);
    root.style.removeProperty("--keyboard-inset");
  };
}

export function WebNavigation() {
  useEffect(trackKeyboard, []);
  useEffect(watchSessionChanges, []);
  const router = useRouter();
  const inserted = useRef(false);
  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    const sheet = (StyleSheet as typeof StyleSheet & {
      getSheet(): { id: string; textContent: string };
    }).getSheet();
    return <style id={sheet.id} dangerouslySetInnerHTML={{ __html: sheet.textContent }} />;
  });
  useEffect(() => {
    function follow(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.hasAttribute("data-trip-home") || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const target = new URL(link.href);
      if (target.origin !== window.location.origin || !screens.has(target.pathname) || target.hash) return;
      event.preventDefault();
      if (target.href !== window.location.href) router.push(target.pathname + target.search);
    }
    // React Native Web pressables stop bubbling. Capture ordinary link activations
    // while leaving browser shortcuts, downloads, and new tabs to the browser.
    document.addEventListener("click", follow, true);
    return () => document.removeEventListener("click", follow, true);
  }, [router]);
  return null;
}
