import { standingOf } from "@t3tools/client-runtime/supersteward/taskProgress";
import { msg } from "gt-react";

import { m, type MessageResolver } from "../i18n/messages";
import { formatElapsedDurationLabel, formatRelativeTimeLabel } from "../timestampFormat";
import { customerStatusLine, type CustomerProjectStatus } from "./customerProjects.logic";
import type { OpsEmployee, OpsProject, OpsRelease, OpsTask } from "./opsOverview.logic";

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

/** `asking` waits for the customer's decision; `dropped` did not get done and was left at that. */
export type TaskTone = "waiting" | "working" | "done" | "asking" | "dropped";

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
      // One try that did not get done is not the end of the request: only while nobody has said
      // what to do about it does it wait for the customer.
      return task.redone_by
        ? { line: resolve(msg("Being done again")), who: null, tone: "dropped" }
        : task.dropped
          ? { line: resolve(msg("Not done")), who: null, tone: "dropped" }
          : { line: resolve(msg("Needs your decision")), who: null, tone: "asking" };
    case "queued":
      return {
        line: task.paused
          ? resolve(msg("Paused until you say to go on"))
          : task.stopped
            ? resolve(msg("Set aside until its engineer is free again"))
            : task.waits === "customer"
              ? resolve(msg("Waiting for your decision on the piece before it"))
              : task.after
                ? resolve(msg("Starts when the piece before it is done"))
                : resolve(msg("Waiting for a free engineer")),
        who: null,
        tone: "waiting",
      };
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

/** Why a request did not get done, as the service recorded it; null when it gave no reason. */
export function whyLine(task: OpsTask, resolve: MessageResolver = m): string | null {
  switch (task.why) {
    case "rounds":
      return resolve(
        msg("Didn't pass verification after {round, plural, one {# round} other {# rounds}}", {
          round: task.round ?? 1,
        }),
      );
    case "stuck":
      return resolve(msg("The engineer couldn't fix what verification found"));
    case "stalled":
      return resolve(msg("The engineer stopped without delivering"));
    case "handover":
      return resolve(msg("Couldn't be handed to an engineer"));
    case "closed":
      return resolve(msg("Closed before it was finished"));
    default:
      return null;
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

/**
 * What a project's card says the team is doing: the newest request that waits for the customer,
 * else the newest unfinished one, else the newest.
 */
export function projectTask(tasks: ReadonlyArray<OpsTask>, project: string): OpsTask | null {
  const own = tasks.filter((task) => task.project === project).toSorted(newestFirst);
  return (
    own.find((task) => standingOf(task) === "asking") ??
    own.find((task) => !task.live && task.state !== "failed") ??
    own[0] ??
    null
  );
}

/** What a project's card draws beside its line: orange waits for the reader, a bar is the team at work. */
export type CardMark = "turn" | "bar" | "busy" | "live" | "none";

/**
 * Where a project stands, in the one line its card has: what waits for the reader first, then what
 * the team is doing, then how long ago it changed.
 */
export function cardLine(
  card: {
    readonly status: CustomerProjectStatus;
    readonly updatedAt: string;
    /** The request the card speaks for, when the team holds the project. */
    readonly task: OpsTask | null;
    /** When the site being served went up; null while there is none. */
    readonly live: { readonly publishedAt: string | null } | null;
  },
  nowMs: number,
  resolve: MessageResolver = m,
): { readonly mark: CardMark; readonly line: string } {
  const { task } = card;
  const standing = task === null ? null : standingOf(task);
  const said = () => customerStatusLine(card, nowMs, resolve);
  if (card.status === "needs-answer" || card.status === "blocked") {
    return { mark: "turn", line: said() };
  }
  if (task !== null && standing === "asking") {
    return { mark: "turn", line: taskNow(task, resolve).line };
  }
  if (card.status === "failed") return { mark: "turn", line: said() };
  if (task !== null && standing === "active") {
    return { mark: "bar", line: taskNow(task, resolve).line };
  }
  if (card.status === "working") return { mark: "busy", line: said() };
  if (task !== null && standing === "waiting") {
    return { mark: "bar", line: taskNow(task, resolve).line };
  }
  if (card.live === null) return { mark: "none", line: said() };
  // A live site changed when its version went up, whatever was said in the conversation since.
  const when = formatRelativeTimeLabel(card.live.publishedAt ?? card.updatedAt, nowMs, resolve);
  return { mark: "live", line: resolve(msg("Updated {when}", { when })) };
}

/**
 * A request that went live, or stopped and now waits for the customer, since the last look. One
 * that is already being done again is not worth telling about.
 */
export function newlySettled(
  before: ReadonlyArray<OpsTask>,
  after: ReadonlyArray<OpsTask>,
): ReadonlyArray<{ task: OpsTask; outcome: "live" | "asking" }> {
  const earlier = new Map(before.map((task) => [task.id, task]));
  const settled: { task: OpsTask; outcome: "live" | "asking" }[] = [];
  for (const task of after) {
    const was = earlier.get(task.id);
    if (was === undefined) continue;
    if (task.live && !was.live) settled.push({ task, outcome: "live" });
    else if (was.state !== "failed" && standingOf(task) === "asking") {
      settled.push({ task, outcome: "asking" });
    }
  }
  return settled;
}

/**
 * Who on the team is at work on these requests now, once each: the front desk handed the work on,
 * so they, not the desk, are the ones working for the customer.
 */
export function teamHands(
  tasks: ReadonlyArray<OpsTask>,
  employees: ReadonlyArray<OpsEmployee>,
  resolve: MessageResolver = m,
): ReadonlyArray<{ readonly name: string; readonly employee: OpsEmployee | undefined }> {
  const hands = new Map<string, OpsEmployee | undefined>();
  for (const task of tasks) {
    const now = taskNow(task, resolve);
    if (now.who === null || now.tone !== "working" || hands.has(now.who)) continue;
    const who = now.who;
    hands.set(
      who,
      employees.find((employee) => employee.name === who),
    );
  }
  return [...hands].map(([name, employee]) => ({ name, employee }));
}
