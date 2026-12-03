import {
  timelineEntries,
  usageWords,
  type TimelineEntry,
} from "@t3tools/client-runtime/supersteward/taskProgress";
import { msg } from "gt-react";

import { m, type MessageResolver } from "../i18n/messages";
import type { OpsTask } from "./opsOverview.logic";

export {
  progressGroups,
  timelineOpen,
  usageOf,
  type ProgressGroup,
  type TimelineEntry,
  type TimelineTone,
} from "@t3tools/client-runtime/supersteward/taskProgress";

/**
 * Usage in a few words: the tokens rounded the way the reader's language counts them, and the
 * estimated cost, which is never shown as nothing for work that was done.
 */
export function usageText(
  usage: { readonly tokens: number; readonly cost: number } | null,
  resolve: MessageResolver = m,
  locale?: string,
): string | null {
  const words = usageWords(usage, locale);
  return words === null ? null : resolve(msg("{tokens} tokens, about ${cost}", words));
}

/** What happened to a request, oldest first, in the words of this app. */
export function taskTimeline(
  task: OpsTask,
  resolve: MessageResolver = m,
): ReadonlyArray<TimelineEntry> {
  return timelineEntries(task, {
    started: (name) =>
      name ? resolve(msg("{name} started on it", { name })) : resolve(msg("Work started")),
    review: (round, extra) =>
      extra
        ? resolve(
            msg("Round {round} of verification: one more, since each round found less", { round }),
          )
        : resolve(msg("Sent for verification, round {round}", { round })),
    checkFailed: () => resolve(msg("The automatic check did not pass")),
    noTests: () => resolve(msg("Sent back: the change came without tests")),
    returned: (round, count) =>
      count === 0
        ? resolve(msg("Round {round} came back for changes", { round }))
        : resolve(
            msg(
              "Round {round} came back with {count, plural, one {# problem} other {# problems}}",
              { round, count },
            ),
          ),
    quiet: (again) =>
      again
        ? resolve(msg("The reviewer stopped without a verdict. Asked again"))
        : resolve(msg("The reviewer stopped twice without a verdict: it needs a person")),
    awaiting: () => resolve(msg("Verified. Waiting for the owner to approve the merge")),
    gaveUp: (round) =>
      resolve(msg("Stopped after {round} rounds: it needs your decision", { round })),
    merged: () => resolve(msg("Verified and merged")),
    live: () => resolve(msg("Live")),
  });
}
