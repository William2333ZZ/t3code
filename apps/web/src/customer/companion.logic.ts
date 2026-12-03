import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { CompanionAnimation } from "@t3tools/client-runtime/supersteward/companionSheet";

import type { CustomerProjectStatus } from "./customerProjects.logic";

/** Where an employee is with someone's work, as their companion acts it out. */
export type EmployeeWorkState = "idle" | "working" | "waiting" | "failed" | "finished";

export {
  COMPANION_ANIMATIONS,
  COMPANION_PLAYS,
  companionSheetFits,
  companionSheetUrl,
  type CompanionAnimation,
} from "@t3tools/client-runtime/supersteward/companionSheet";

const ANIMATION_BY_STATE: Record<EmployeeWorkState, CompanionAnimation> = {
  idle: "idle",
  working: "running",
  waiting: "waiting",
  failed: "failed",
  finished: "jumping",
};

export function companionAnimation(state: EmployeeWorkState): CompanionAnimation {
  return ANIMATION_BY_STATE[state];
}

const JUST_FINISHED_MS = 5 * 60_000;

/** One thread's state for its employee. */
export function employeeWorkState(
  status: CustomerProjectStatus,
  latestRun: EnvironmentThreadShell["latestRun"],
  nowMs: number,
): EmployeeWorkState {
  switch (status) {
    case "working":
      return "working";
    case "needs-answer":
    case "blocked":
      return "waiting";
    case "failed":
      return "failed";
    case "idle": {
      const completedAt =
        latestRun?.status === "completed" && latestRun.completedAt !== null
          ? Date.parse(latestRun.completedAt)
          : Number.NaN;
      return nowMs - completedAt < JUST_FINISHED_MS ? "finished" : "idle";
    }
  }
}

const STATE_PRIORITY: ReadonlyArray<EmployeeWorkState> = [
  "working",
  "waiting",
  "failed",
  "finished",
  "idle",
];

/** An employee working on several things shows the most active of them. */
export function busiestWorkState(states: ReadonlyArray<EmployeeWorkState>): EmployeeWorkState {
  return STATE_PRIORITY.find((state) => states.includes(state)) ?? "idle";
}
