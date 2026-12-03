import { Platform } from "react-native";

export function iconHint(label: string) {
  return Platform.OS === "web" ? { dataSet: { iconHint: label } } : {};
}
