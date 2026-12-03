const sessionChangeKey = "splittrip-session-change";

export function finishSessionChange(path: string) {
  try {
    localStorage.setItem(sessionChangeKey, String(Date.now()));
  } catch {
    // Navigation still works when browser storage is unavailable.
  }
  window.location.replace(path);
}

export function watchSessionChanges() {
  const changed = (event: StorageEvent) => {
    if (event.key === sessionChangeKey) window.location.reload();
  };
  const restored = (event: PageTransitionEvent) => {
    if (event.persisted) window.location.reload();
  };
  window.addEventListener("storage", changed);
  window.addEventListener("pageshow", restored);
  return () => {
    window.removeEventListener("storage", changed);
    window.removeEventListener("pageshow", restored);
  };
}
