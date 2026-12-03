export const themeKey = "splittrip-theme";
export type ThemePreference = "system" | "light" | "dark";

export function parseTheme(value: unknown): ThemePreference {
  return value === "light" || value === "dark" ? value : "system";
}
