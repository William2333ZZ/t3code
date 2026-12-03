import { msg } from "gt-react";

import { m, type MessageResolver } from "../i18n/messages";
import type { OpsTask } from "./opsOverview.logic";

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
      tasks: group.tasks.toSorted(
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

/**
 * Usage in a few words: the tokens rounded the way the reader's language counts them, and the
 * estimated cost, which is never shown as nothing for work that was done.
 */
export function usageText(
  usage: { readonly tokens: number; readonly cost: number } | null,
  resolve: MessageResolver = m,
  locale?: string,
): string | null {
  if (usage === null || usage.tokens <= 0) return null;
  const tokens = new Intl.NumberFormat(locale, {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(usage.tokens);
  return resolve(
    msg("{tokens} tokens, about ${cost}", {
      tokens,
      cost: Math.max(usage.cost, 0.01).toFixed(2),
    }),
  );
}

export type TimelineTone = "plain" | "good" | "bad";

export interface TimelineEntry {
  readonly key: string;
  readonly at: string;
  readonly line: string;
  readonly tone: TimelineTone;
  /** What a review found, or why a check failed: shown when the line is opened. */
  readonly notes: ReadonlyArray<string>;
}

/**
 * What happened to a request, oldest first: when it was started, each round of verification and
 * what came back, and how it ended. Read from the states the service saw and the steps it wrote down.
 */
export function taskTimeline(
  task: OpsTask,
  resolve: MessageResolver = m,
): ReadonlyArray<TimelineEntry> {
  const entries: TimelineEntry[] = [];
  const add = (
    key: string,
    at: string | undefined,
    line: string,
    tone: TimelineTone = "plain",
    notes: ReadonlyArray<string> = [],
  ) => {
    if (at !== undefined) entries.push({ key, at, line, tone, notes });
  };
  add(
    "started",
    task.at.working,
    task.worker
      ? resolve(msg("{name} started on it", { name: task.worker }))
      : resolve(msg("Work started")),
  );
  (task.events ?? []).forEach((event, index) => {
    const key = `${event.kind}:${index}`;
    const round = event.round ?? 1;
    if (event.kind === "review") {
      add(
        key,
        event.at,
        event.extra
          ? resolve(
              msg("Round {round} of verification: one more, since each round found less", {
                round,
              }),
            )
          : resolve(msg("Sent for verification, round {round}", { round })),
      );
    } else if (event.kind === "returned" && event.why === "check") {
      add(
        key,
        event.at,
        resolve(msg("The automatic check did not pass")),
        "bad",
        event.detail ? [event.detail] : [],
      );
    } else if (event.kind === "returned" && event.why === "tests") {
      add(key, event.at, resolve(msg("Sent back: the change came without tests")), "bad");
    } else if (event.kind === "returned") {
      const count = event.problems?.length ?? 0;
      add(
        key,
        event.at,
        count === 0
          ? resolve(msg("Round {round} came back for changes", { round }))
          : resolve(
              msg(
                "Round {round} came back with {count, plural, one {# problem} other {# problems}}",
                { round, count },
              ),
            ),
        "bad",
        event.problems ?? [],
      );
    } else if (event.kind === "quiet") {
      add(
        key,
        event.at,
        event.again
          ? resolve(msg("The reviewer stopped without a verdict. Asked again"))
          : resolve(msg("The reviewer stopped twice without a verdict: it needs a person")),
        "bad",
      );
    } else if (event.kind === "awaiting") {
      add(key, event.at, resolve(msg("Verified. Waiting for the owner to approve the merge")));
    } else if (event.kind === "gave_up") {
      add(
        key,
        event.at,
        resolve(msg("Stopped after {round} rounds: it needs your decision", { round })),
        "bad",
      );
    }
  });
  add("merged", task.at.merged, resolve(msg("Verified and merged")), "good");
  add("live", task.at.live, resolve(msg("Live")), "good");
  return entries.toSorted((left, right) => Date.parse(left.at) - Date.parse(right.at));
}

/** Whether a request's timeline is open without being asked: when it came back or stopped. */
export function timelineOpen(task: OpsTask): boolean {
  return task.state === "failed" || (task.state === "verifying" && task.with === "author");
}
