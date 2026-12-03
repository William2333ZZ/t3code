import { useSyncExternalStore } from "react";

const KEY = "supersteward:companions";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

let shown = read();

/** Whether the team is drawn as animated companions; off, everyone is a plain round mark. */
export function setCompanionsShown(next: boolean): void {
  shown = next;
  try {
    localStorage.setItem(KEY, next ? "on" : "off");
  } catch {
    // Kept for this window only.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useCompanionsShown(): boolean {
  return useSyncExternalStore(subscribe, () => shown);
}
