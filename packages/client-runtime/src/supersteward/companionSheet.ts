import type { OpsEmployeeState } from "./teamOverview.ts";

/** A row of a Petdex spritesheet; `waving` is only ever a greeting. */
export type CompanionAnimation =
  | "idle"
  | "running"
  | "review"
  | "waiting"
  | "failed"
  | "jumping"
  | "waving";

export const COMPANION_FRAME_WIDTH = 192;
export const COMPANION_FRAME_HEIGHT = 208;
export const COMPANION_COLUMNS = 8;

// Frame counts are what Petdex sheets hold in practice; the rows are fixed by the format.
export const COMPANION_ANIMATIONS: Record<
  CompanionAnimation,
  { readonly row: number; readonly frames: number; readonly durationMs: number }
> = {
  idle: { row: 0, frames: 6, durationMs: 1200 },
  waving: { row: 3, frames: 4, durationMs: 900 },
  jumping: { row: 4, frames: 5, durationMs: 1000 },
  failed: { row: 5, frames: 8, durationMs: 1300 },
  waiting: { row: 6, frames: 6, durationMs: 1300 },
  running: { row: 7, frames: 6, durationMs: 900 },
  review: { row: 8, frames: 6, durationMs: 1100 },
};

/** Every animation plays this many times, then rests on its row's first frame: no screen keeps repainting. */
export const COMPANION_PLAYS = 3;

const ANIMATION_BY_OPS_STATE: Record<OpsEmployeeState, CompanionAnimation> = {
  making: "running",
  fixing: "running",
  busy: "running",
  verifying: "review",
  awaiting: "waiting",
  idle: "idle",
  paused: "idle",
  down: "failed",
  unknown: "idle",
};

export function opsEmployeeAnimation(state: OpsEmployeeState): CompanionAnimation {
  return ANIMATION_BY_OPS_STATE[state] ?? "idle";
}

/**
 * The sheet URL a client may draw: an absolute https address, a loopback http address (local
 * gateways), or a data image. A relative one would resolve against whichever client draws it, not
 * the environment. Anything else gets the robot.
 */
export function companionSheetUrl(raw: string | undefined): string | null {
  if (raw === undefined || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  if (url.protocol === "https:") return url.href;
  if (
    url.protocol === "http:" &&
    (url.hostname === "127.0.0.1" || url.hostname === "localhost" || url.hostname === "[::1]")
  ) {
    return url.href;
  }
  return url.protocol === "data:" && /^data:image\//i.test(url.href) ? url.href : null;
}

/** How many rows a loaded image has if it is a Petdex sheet of this version (or of either), else null. */
export function companionSheetRows(width: number, height: number, version?: 1 | 2): number | null {
  if (width <= 0 || height <= 0) return null;
  const rows = version === undefined ? [9, 11] : [version === 2 ? 11 : 9];
  return (
    rows.find(
      (count) =>
        Math.abs(
          width / height -
            (COMPANION_COLUMNS * COMPANION_FRAME_WIDTH) / (count * COMPANION_FRAME_HEIGHT),
        ) < 0.01,
    ) ?? null
  );
}

/** Whether a loaded image has the shape of a Petdex sheet of this version, or of either without one. */
export function companionSheetFits(width: number, height: number, version?: 1 | 2): boolean {
  return companionSheetRows(width, height, version) !== null;
}

/**
 * Which frame of an animation shows `elapsedMs` after it began: it plays `COMPANION_PLAYS` times
 * and then rests on its first frame. `done` says no later moment shows anything else.
 */
export function companionFrame(
  animation: CompanionAnimation,
  elapsedMs: number,
): { readonly frame: number; readonly done: boolean } {
  const { frames, durationMs } = COMPANION_ANIMATIONS[animation];
  const step = Math.floor(Math.max(0, elapsedMs) / (durationMs / frames));
  return step >= frames * COMPANION_PLAYS
    ? { frame: 0, done: true }
    : { frame: step % frames, done: false };
}
