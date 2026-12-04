import type { OpsTask } from "./teamOverview.ts";

/** The requests of one conversation as they are shown: a plan's pieces together, in the plan's order. */
export interface ProgressGroup {
  readonly key: string;
  /** The plan these are pieces of; null for a request handed in by itself. */
  readonly plan: { readonly title: string; readonly of: number; readonly live: number } | null;
  readonly tasks: ReadonlyArray<OpsTask>;
}

/**
 * Groups a conversation's requests, newest first as given. Every piece of a plan is kept, since
 * the plan is what the customer agreed to; requests handed in alone are cut to `alone`.
 */
export function progressGroups(
  tasks: ReadonlyArray<OpsTask>,
  alone = 3,
): { readonly groups: ReadonlyArray<ProgressGroup>; readonly earlier: number } {
  const groups: Array<{ key: string; plan: OpsTask["plan"]; tasks: OpsTask[] }> = [];
  let kept = 0;
  let earlier = 0;
  for (const task of tasks) {
    const plan = task.plan ?? null;
    if (plan === null) {
      if (kept >= alone) {
        earlier += 1;
        continue;
      }
      kept += 1;
      groups.push({ key: task.id, plan: null, tasks: [task] });
      continue;
    }
    const group = groups.find((entry) => entry.plan?.id === plan.id);
    if (group === undefined) groups.push({ key: plan.id, plan, tasks: [task] });
    else group.tasks.push(task);
  }
  return {
    earlier,
    groups: groups.map((group) => ({
      key: group.key,
      plan:
        group.plan == null
          ? null
          : {
              title: group.plan.title,
              of: group.plan.of,
              live: group.tasks.filter((task) => task.live).length,
            },
      tasks: [...group.tasks].sort(
        (left, right) => (left.plan?.piece ?? 0) - (right.plan?.piece ?? 0),
      ),
    })),
  };
}

/** What some requests used together; null when nothing is known of any of them. */
export function usageOf(
  tasks: ReadonlyArray<OpsTask>,
): { readonly tokens: number; readonly cost: number } | null {
  const known = tasks.flatMap((task) => (task.usage ? [task.usage] : []));
  if (known.length === 0) return null;
  return {
    tokens: known.reduce((sum, usage) => sum + usage.tokens, 0),
    cost: known.reduce((sum, usage) => sum + usage.cost, 0),
  };
}

/** Usage as the two things a sentence about it needs; null when there is nothing to say. */
export function usageWords(
  usage: { readonly tokens: number; readonly cost: number } | null,
  locale?: string,
): { readonly tokens: string; readonly cost: string } | null {
  if (usage === null || usage.tokens <= 0) return null;
  return {
    tokens: new Intl.NumberFormat(locale, {
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(usage.tokens),
    // Work that was done is never shown as free.
    cost: Math.max(usage.cost, 0.01).toFixed(2),
  };
}

export type TimelineTone = "plain" | "good" | "bad";

export interface TimelineEntry {
  readonly key: string;
  readonly at: string;
  readonly line: string;
  readonly tone: TimelineTone;
  /** What a review found, or why a check failed: shown when the line is opened. */
  readonly notes: ReadonlyArray<string>;
  /** The round of verification this line began, whose record can be asked for once it ended. */
  readonly round?: number;
}

/** What was kept of one round of verification: what the reviewer ran, and what was said. */
export interface ReviewRecord {
  readonly steps: ReadonlyArray<{
    readonly what: string;
    readonly command: string;
    readonly ok: boolean;
  }>;
  /** What the reviewer wrote, oldest first; what it was asked is left out. */
  readonly said: ReadonlyArray<string>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** A round's record as the service sends it; null when it is not one. */
export function readReviewRecord(raw: unknown): ReviewRecord | null {
  if (!isRecord(raw) || !Array.isArray(raw.said)) return null;
  const steps = Array.isArray(raw.steps) ? raw.steps : [];
  return {
    steps: steps.filter(isRecord).map((step) => ({
      what: typeof step.what === "string" ? step.what : "",
      command: typeof step.command === "string" ? step.command : "",
      ok: step.ok !== false,
    })),
    said: raw.said
      .filter(isRecord)
      .flatMap((message) =>
        message.role === "assistant" && typeof message.text === "string" && message.text !== ""
          ? [message.text]
          : [],
      ),
  };
}

/** The sentences of a timeline, in the language of whichever app shows it. */
export interface TimelineWords {
  readonly started: (name: string | null) => string;
  readonly review: (round: number, extra: boolean) => string;
  readonly checkFailed: () => string;
  readonly noTests: () => string;
  readonly returned: (round: number, count: number) => string;
  readonly quiet: (again: boolean) => string;
  readonly awaiting: () => string;
  readonly gaveUp: (round: number) => string;
  readonly merged: () => string;
  readonly live: () => string;
}

/**
 * What happened to a request, oldest first: when it was started, each round of verification and
 * what came back, and how it ended. Read from the states the service saw and the steps it wrote down.
 */
export function timelineEntries(task: OpsTask, words: TimelineWords): ReadonlyArray<TimelineEntry> {
  const entries: TimelineEntry[] = [];
  const add = (
    key: string,
    at: string | undefined,
    line: string,
    tone: TimelineTone = "plain",
    notes: ReadonlyArray<string> = [],
    round?: number,
  ) => {
    if (at !== undefined) {
      entries.push({ key, at, line, tone, notes, ...(round === undefined ? {} : { round }) });
    }
  };
  add("started", task.at.working, words.started(task.worker ?? null));
  (task.events ?? []).forEach((event, index) => {
    const key = `${event.kind}:${index}`;
    const round = event.round ?? 1;
    if (event.kind === "review") {
      add(key, event.at, words.review(round, event.extra === true), "plain", [], round);
    } else if (event.kind === "returned" && event.why === "check") {
      add(key, event.at, words.checkFailed(), "bad", event.detail ? [event.detail] : []);
    } else if (event.kind === "returned" && event.why === "tests") {
      add(key, event.at, words.noTests(), "bad");
    } else if (event.kind === "returned") {
      add(
        key,
        event.at,
        words.returned(round, event.problems?.length ?? 0),
        "bad",
        event.problems ?? [],
      );
    } else if (event.kind === "quiet") {
      add(key, event.at, words.quiet(event.again === true), "bad");
    } else if (event.kind === "awaiting") {
      add(key, event.at, words.awaiting());
    } else if (event.kind === "gave_up") {
      add(key, event.at, words.gaveUp(round), "bad");
    }
  });
  add("merged", task.at.merged, words.merged(), "good");
  add("live", task.at.live, words.live(), "good");
  return entries.sort((left, right) => Date.parse(left.at) - Date.parse(right.at));
}

/** Whether a request's timeline is open without being asked: when it came back or stopped. */
export function timelineOpen(task: OpsTask): boolean {
  return task.state === "failed" || (task.state === "verifying" && task.with === "author");
}
