import { msg } from "gt-react";

import { m, type MessageResolver } from "../i18n/messages";
import { formatElapsedDurationLabel } from "../timestampFormat";
import type {
  OpsEmployee,
  OpsOverview,
  OpsProject,
  OpsRelease,
  OpsTask,
} from "./opsOverview.logic";

export type StepState = "done" | "active" | "pending" | "failed";

export interface LifeStep {
  readonly key: "asked" | "line" | "made" | "check" | "review" | "live";
  readonly label: string;
  /** Who, how long, or what came of it. */
  readonly detail: string | null;
  readonly state: StepState;
}

const ORDER: ReadonlyArray<OpsTask["state"]> = ["queued", "working", "verifying", "merged"];

function reached(task: OpsTask, state: OpsTask["state"]): boolean {
  if (task.state === "failed") return task.at[state] !== undefined;
  return ORDER.indexOf(task.state) >= ORDER.indexOf(state);
}

function between(
  from: string | undefined,
  to: string | undefined,
  nowMs: number,
  resolve: MessageResolver,
) {
  if (from === undefined) return null;
  const end = to === undefined ? nowMs : Date.parse(to);
  return Number.isFinite(end) ? formatElapsedDurationLabel(from, end, resolve) : null;
}

/**
 * One request's life on the team, step by step: the front desk writes it up, it waits for a free
 * writer, the writer makes it, the automatic check runs, another employee verifies it, and it goes
 * live. Each step says who and how long, from what the team's service recorded.
 */
export function taskSteps(
  task: OpsTask,
  nowMs: number,
  resolve: MessageResolver = m,
): ReadonlyArray<LifeStep> {
  const failed = task.state === "failed";
  const working = reached(task, "working");
  const verifying = reached(task, "verifying");
  const merged = reached(task, "merged");
  const waited = between(task.at.queued, task.at.working, nowMs, resolve);
  const made = between(task.at.working, task.at.verifying, nowMs, resolve);
  const checked = task.check ?? null;
  const backToAuthor = task.state === "verifying" && task.with === "author";
  const steps: LifeStep[] = [
    {
      key: "asked",
      label: resolve(msg("Written up")),
      detail: task.asked_by ? resolve(msg("by {name}", { name: task.asked_by })) : null,
      state: "done",
    },
    {
      key: "line",
      label: resolve(msg("Handed out")),
      detail: !working
        ? resolve(msg("Waiting for a free engineer"))
        : waited && task.at.queued !== task.at.working
          ? resolve(msg("waited {time}", { time: waited }))
          : resolve(msg("taken at once")),
      state: working ? "done" : failed ? "failed" : "active",
    },
    {
      key: "made",
      label: task.worker
        ? resolve(msg("{name} makes it", { name: task.worker }))
        : resolve(msg("Made")),
      detail: made
        ? verifying
          ? resolve(msg("took {time}", { time: made }))
          : resolve(msg("for {time} so far", { time: made }))
        : null,
      state: verifying ? "done" : working ? (failed ? "failed" : "active") : "pending",
    },
    {
      key: "check",
      label: resolve(msg("Automatic check")),
      detail:
        checked === "passed"
          ? resolve(msg("passed"))
          : checked === "failed"
            ? resolve(msg("did not pass"))
            : checked === null
              ? null
              : resolve(msg("running")),
      state:
        checked === "passed"
          ? "done"
          : checked === "failed"
            ? "failed"
            : verifying
              ? "active"
              : "pending",
    },
    {
      key: "review",
      label: task.reviewer
        ? resolve(msg("{name} verifies it", { name: task.reviewer }))
        : resolve(msg("Verified")),
      detail: backToAuthor
        ? resolve(msg("sent back, round {round}", { round: task.round ?? 1 }))
        : task.round && task.round > 1
          ? resolve(msg("round {round}", { round: task.round }))
          : null,
      state: merged ? "done" : verifying ? (failed ? "failed" : "active") : "pending",
    },
    {
      key: "live",
      label: resolve(msg("Live")),
      detail: task.live ? null : merged ? resolve(msg("being put up")) : null,
      state: task.live ? "done" : merged ? "active" : "pending",
    },
  ];
  return steps;
}

/** The versions as they are listed: newest first, the one serving marked. */
export function versionLine(release: OpsRelease, resolve: MessageResolver = m): string {
  const tasks = release.tasks.length;
  return release.rollback_of
    ? resolve(msg("back to version {version}", { version: release.rollback_of }))
    : tasks === 0
      ? resolve(msg("first version"))
      : resolve(msg("{count, plural, one {# request} other {# requests}}", { count: tasks }));
}

export type TaskTone = "waiting" | "working" | "done" | "failed";

export interface TaskNow {
  /** Where the request stands, said as who is doing what. */
  readonly line: string;
  /** The team member holding it now, by name, when someone is. */
  readonly who: string | null;
  readonly tone: TaskTone;
}

/** Where one request is now, in a line a customer reads. */
export function taskNow(task: OpsTask, resolve: MessageResolver = m): TaskNow {
  if (task.live) return { line: resolve(msg("Live")), who: null, tone: "done" };
  switch (task.state) {
    case "failed":
      return { line: resolve(msg("Didn't go through")), who: null, tone: "failed" };
    case "queued":
      return task.after
        ? {
            line: resolve(msg("Starts when the piece before it is done")),
            who: null,
            tone: "waiting",
          }
        : { line: resolve(msg("Waiting for a free engineer")), who: null, tone: "waiting" };
    case "working":
      return task.worker
        ? {
            line: resolve(msg("{name} is making it", { name: task.worker })),
            who: task.worker,
            tone: "working",
          }
        : { line: resolve(msg("Being made")), who: null, tone: "working" };
    case "verifying": {
      if (task.with === "author" && task.worker) {
        return {
          line: resolve(msg("{name} is fixing what the review found", { name: task.worker })),
          who: task.worker,
          tone: "working",
        };
      }
      const name = task.reviewer ?? null;
      const round = task.round && task.round > 1 ? task.round : null;
      const line =
        name === null
          ? resolve(msg("Being verified"))
          : round === null
            ? resolve(msg("{name} is verifying it", { name }))
            : resolve(msg("{name} is verifying it, round {round}", { name, round }));
      return { line, who: name, tone: "working" };
    }
    case "merged":
      return { line: resolve(msg("Being put online")), who: null, tone: "working" };
  }
}

function newestFirst(left: OpsTask, right: OpsTask): number {
  return (right.at.queued ?? "").localeCompare(left.at.queued ?? "");
}

/**
 * The requests a front desk conversation handed to the team, newest first. A conversation linked
 * to a project before the service recorded where each request came from also counts that
 * project's unattributed requests.
 */
export function conversationTasks(
  tasks: ReadonlyArray<OpsTask>,
  projects: ReadonlyArray<Pick<OpsProject, "name" | "desk_threads">>,
  threadId: string,
): ReadonlyArray<OpsTask> {
  const linked = new Set(
    projects
      .filter((project) => project.desk_threads?.includes(threadId))
      .map((project) => project.name),
  );
  return tasks
    .filter(
      (task) =>
        task.desk_thread === threadId ||
        ((task.desk_thread ?? null) === null && linked.has(task.project)),
    )
    .toSorted(newestFirst);
}

/** What a project's card says the team is doing: the newest unfinished request, else the newest. */
export function projectTask(tasks: ReadonlyArray<OpsTask>, project: string): OpsTask | null {
  const own = tasks.filter((task) => task.project === project).toSorted(newestFirst);
  return own.find((task) => !task.live && task.state !== "failed") ?? own[0] ?? null;
}

/** A request that went live or did not get done since the last look, worth telling about. */
export function newlySettled(
  before: ReadonlyArray<OpsTask>,
  after: ReadonlyArray<OpsTask>,
): ReadonlyArray<{ task: OpsTask; outcome: "live" | "failed" }> {
  const earlier = new Map(before.map((task) => [task.id, task]));
  const settled: { task: OpsTask; outcome: "live" | "failed" }[] = [];
  for (const task of after) {
    const was = earlier.get(task.id);
    if (was === undefined) continue;
    if (task.live && !was.live) settled.push({ task, outcome: "live" });
    else if (task.state === "failed" && was.state !== "failed") {
      settled.push({ task, outcome: "failed" });
    }
  }
  return settled;
}

/** Someone on the team holding a piece of this conversation's work right now. */
export interface TeamHand {
  readonly name: string;
  readonly line: string;
  readonly employee: OpsEmployee | undefined;
}

/**
 * Who on the team is holding this conversation's work now, once each: the front desk handed it on,
 * so they, not the desk, are the ones working for the customer.
 */
export function teamHands(
  overview: Pick<OpsOverview, "tasks" | "projects" | "employees">,
  threadId: string,
  resolve: MessageResolver = m,
): ReadonlyArray<TeamHand> {
  const hands = new Map<string, TeamHand>();
  for (const task of conversationTasks(overview.tasks, overview.projects, threadId)) {
    const now = taskNow(task, resolve);
    if (now.who === null || now.tone !== "working" || hands.has(now.who)) continue;
    const who = now.who;
    hands.set(who, {
      name: who,
      line: now.line,
      employee: overview.employees.find((employee) => employee.name === who),
    });
  }
  return [...hands.values()];
}
