import { File, Paths } from "expo-file-system";
import { useSyncExternalStore } from "react";

/** SuperSteward's own screens, or the developer app underneath them. */
export type MobileFace = "customer" | "developer";

const faceFile = () => new File(Paths.document, "supersteward-face");

function readFace(): MobileFace {
  try {
    const file = faceFile();
    return file.exists && file.textSync().trim() === "developer" ? "developer" : "customer";
  } catch {
    return "customer";
  }
}

let face = readFace();
const listeners = new Set<() => void>();

export function setMobileFace(next: MobileFace): void {
  face = next;
  try {
    faceFile().write(next);
  } catch {
    // Kept for this session only; the next launch opens the customer face.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useMobileFace(): MobileFace {
  return useSyncExternalStore(subscribe, () => face);
}
