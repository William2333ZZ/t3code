import { File, Paths } from "expo-file-system";
import { useSyncExternalStore } from "react";

const settingFile = () => new File(Paths.document, "supersteward-companions");

function read(): boolean {
  try {
    const file = settingFile();
    return !(file.exists && file.textSync().trim() === "off");
  } catch {
    return true;
  }
}

let shown = read();
const listeners = new Set<() => void>();

/** Whether the team is drawn as animated companions; off, everyone is a plain round mark. */
export function setCompanionsShown(next: boolean): void {
  shown = next;
  try {
    settingFile().write(next ? "on" : "off");
  } catch {
    // Kept for this session only.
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
