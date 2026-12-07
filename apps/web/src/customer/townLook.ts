import { useSyncExternalStore } from "react";

export type TownLook = "tiles" | "first";

const KEY = "supersteward:town-look";
const listeners = new Set<() => void>();

function read(): TownLook {
  try {
    return localStorage.getItem(KEY) === "first" ? "first" : "tiles";
  } catch {
    return "tiles";
  }
}

let look = read();

/** Which drawing of the team's town this browser shows: the town map, or the older isometric office. */
export function setTownLook(next: TownLook): void {
  look = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // Kept for this window only.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTownLook(): TownLook {
  return useSyncExternalStore(subscribe, () => look);
}
