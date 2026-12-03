import { parseTheme, themeKey, type ThemePreference } from "./theme-preference";

export function getPreference() {
  return parseTheme(document.documentElement.dataset.theme);
}

export function subscribePreference(listener: () => void) {
  window.addEventListener(themeKey, listener);
  return () => window.removeEventListener(themeKey, listener);
}

export async function savePreference(value: ThemePreference) {
  const age = value === "system" ? 0 : 60 * 60 * 24 * 365;
  document.cookie = `${themeKey}=${value}; Path=/; Max-Age=${age}; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  document.documentElement.dataset.theme = value;
  window.dispatchEvent(new Event(themeKey));
}
