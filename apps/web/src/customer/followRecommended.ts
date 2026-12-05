import { useSyncExternalStore } from "react";

const KEY = "supersteward:follow-recommended";
const listeners = new Set<() => void>();

function read(): ReadonlySet<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return new Set(Array.isArray(stored) ? stored.filter((key) => typeof key === "string") : []);
  } catch {
    return new Set();
  }
}

let following = read();

/** Whether the questions of one piece of work are answered with the front desk's own advice. */
export function setFollowsRecommended(work: string, next: boolean): void {
  const keys = new Set(following);
  if (next) keys.add(work);
  else keys.delete(work);
  following = keys;
  try {
    localStorage.setItem(KEY, JSON.stringify([...keys]));
  } catch {
    // Kept for this window only.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useFollowsRecommended(work: string): boolean {
  return useSyncExternalStore(subscribe, () => following.has(work));
}
