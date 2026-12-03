import AsyncStorage from "@react-native-async-storage/async-storage";
import { Appearance } from "react-native";
import { parseTheme, themeKey, type ThemePreference } from "./theme-preference";

let preference: ThemePreference = "system";
const listeners = new Set<() => void>();

function apply(value: ThemePreference) {
  preference = value;
  Appearance.setColorScheme(value === "system" ? "unspecified" : value);
  listeners.forEach(listener => listener());
}

export async function restorePreference() {
  try {
    apply(parseTheme(await AsyncStorage.getItem(themeKey)));
  } catch {
    apply("system");
  }
}

export function getPreference() {
  return preference;
}

export function subscribePreference(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export async function savePreference(value: ThemePreference) {
  await AsyncStorage.setItem(themeKey, value);
  apply(value);
}
