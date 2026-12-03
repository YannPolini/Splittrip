import type { Plugin } from "vite";

// Keep React's original target normalization (including SVG <use> and text nodes).
// Firefox touch emulation may also deliver events from browser-owned editing UI.
const eventTargetGuard = `function isDeniedDomRead(error) {
  return error?.name === "SecurityError" ||
    (typeof error?.message === "string" && error.message.startsWith("Permission denied to access property "));
}
function getEventTarget(nativeEvent) {
  try {
    return readReactEventTarget(nativeEvent);
  } catch (error) {
    if (!isDeniedDomRead(error)) throw error;
  }

  // An exposed form control may be on the event path even if the inner target is private.
  for (const node of nativeEvent.composedPath?.() ?? []) {
    try {
      if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement) {
        return readReactEventTarget({ target: node });
      }
    } catch (error) {
      if (!isDeniedDomRead(error)) throw error;
    }
  }
  // React already uses window for a native event with no DOM target.
  return window;
}
function readReactEventTarget(nativeEvent) {`;

const hydrationGuard = `function getParentHydrationBoundary(targetInstance) {
  try {
    return scanParentHydrationBoundary(targetInstance);
  } catch (error) {
    if (isDeniedDomRead(error)) return null;
    throw error;
  }
}
function scanParentHydrationBoundary(targetInstance) {`;

export function guardReactDomReads(): Plugin {
  return {
    name: "splittrip-readable-dom-events",
    enforce: "pre",
    transform: {
      filter: { id: /[/\\]react-dom[/\\]cjs[/\\]react-dom-client\.(development|production)\.js$/ },
      handler(source) {
        const eventSignature = "function getEventTarget(nativeEvent) {";
        const hydrationSignature = "function getParentHydrationBoundary(targetInstance) {";
        if (!source.includes(eventSignature) || !source.includes(hydrationSignature)) return null;
        return source.replace(eventSignature, eventTargetGuard).replace(hydrationSignature, hydrationGuard);
      },
    },
  };
}
