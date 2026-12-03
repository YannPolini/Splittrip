import { useSyncExternalStore } from "react";
import { Dimensions } from "react-native";

function subscribe(onChange: () => void) {
  const subscription = Dimensions.addEventListener("change", onChange);
  return () => subscription.remove();
}

const getWidth = () => Dimensions.get("window").width;
// React uses the same snapshot for SSR and hydration, then reads the actual viewport.
const getServerWidth = () => 375;

export function useViewportWidth() {
  return useSyncExternalStore(subscribe, getWidth, getServerWidth);
}
