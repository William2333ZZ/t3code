import {
  partTimeline,
  usageWords,
  type RequestPart,
  type TimelineEntry,
} from "@t3tools/client-runtime/supersteward/taskProgress";
import { msg } from "gt-react";

import { m, type MessageResolver } from "../i18n/messages";
import { whyLine } from "./projectBackstage.logic";

export {
  progressOf,
  standingOf,
  teamRequests,
  usageOf,
  type RequestPart,
  type Standing,
  type TeamRequest,
  type TimelineEntry,
  type TimelineTone,
} from "@t3tools/client-runtime/supersteward/taskProgress";

/**
 * Usage in a few words: the tokens rounded the way the reader's language counts them, and the
 * estimated cost when the service has a price for the model.
 */
export function usageText(
  usage: { readonly tokens: number; readonly cost: number } | null,
  resolve: MessageResolver = m,
  locale?: string,
): string | null {
  const words = usageWords(usage, locale);
  if (words === null) return null;
  return words.cost === null
    ? resolve(msg("{tokens} tokens", { tokens: words.tokens }))
    : resolve(msg("{tokens} tokens, about ${cost}", { tokens: words.tokens, cost: words.cost }));
}

/** What happened to one thing that was asked for, every try of it, oldest first, in this app's words. */
export function taskTimeline(
  part: RequestPart,
  resolve: MessageResolver = m,
): ReadonlyArray<TimelineEntry> {
  return partTimeline(part, {
    notDone: (task) => whyLine(task, resolve) ?? resolve(msg("This try didn't get done")),
    askedAgain: (title) => resolve(msg("Asked again as “{title}”", { title })),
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
