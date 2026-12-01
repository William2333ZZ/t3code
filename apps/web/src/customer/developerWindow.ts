import { gatewayPrefixOf } from "@t3tools/shared/url";

const FLAG_KEY = "supersteward:developer-window";
const WINDOW_NAME = "supersteward-developer";
const WINDOW_PARAM = "window";
const WINDOW_VALUE = "developer";

// The opening URL marks the window; session storage is per window, so the mark survives reloads.
function readDeveloperWindow(): boolean {
  if (typeof window === "undefined") return false;
  const marked = new URLSearchParams(window.location.search).get(WINDOW_PARAM) === WINDOW_VALUE;
  try {
    if (marked) window.sessionStorage.setItem(FLAG_KEY, "1");
    return marked || window.sessionStorage.getItem(FLAG_KEY) === "1";
  } catch {
    return marked;
  }
}

const developerWindow = readDeveloperWindow();

/** Whether this window shows the developer UI rather than SuperSteward, for its whole life. */
export function isDeveloperWindow(): boolean {
  return developerWindow;
}

/**
 * The URL a developer window opens on: this app's root, under its gateway prefix when it has one.
 * The desktop shell recognises it to allow the window.
 */
function developerWindowUrl(current: string): string {
  const url = new URL(`${gatewayPrefixOf(new URL(current))}/`, current);
  url.searchParams.set(WINDOW_PARAM, WINDOW_VALUE);
  return url.toString();
}

/** Opens the developer UI in its own window, or brings the one already open forward. */
export function openDeveloperWindow(): void {
  window.open(developerWindowUrl(window.location.href), WINDOW_NAME);
}

/** From a developer window: close it when SuperSteward opened it, otherwise turn it into SuperSteward. */
export function returnToSuperSteward(): void {
  if (window.opener !== null) {
    window.close();
    return;
  }
  try {
    window.sessionStorage.removeItem(FLAG_KEY);
  } catch {
    // Without storage the mark was never kept, so the plain URL below is already SuperSteward.
  }
  window.location.assign("/c");
}
