import { CommandId, MessageId, type OrchestrationV2Command } from "@t3tools/contracts";
import type { OrchestrationV2DomainEvent } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as DueHint from "../scheduling/DueHint.ts";
import * as Scheduler from "../scheduling/Scheduler.ts";
import { forkParked } from "../serverActivation.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import { isRetriableProviderFailure } from "./providerRetry.ts";
import * as ThreadManagement from "./ThreadManagementService.ts";

/** How long after each failed try the next starts; there are as many tries as delays. */
const RETRY_DELAYS_MS = [30_000, 120_000, 300_000] as const;
/** A failure older than this is left alone: whoever needed the turn has moved on. */
const RETRY_WINDOW_MS = 60 * 60 * 1000;

const RETRY_PREFIX = "provider-retry:";

/** Which try of which failed run a retry's message is, read back from its id. */
function retryOf(messageId: string): { readonly origin: string; readonly attempt: number } {
  if (!messageId.startsWith(RETRY_PREFIX)) return { origin: "", attempt: 0 };
  const rest = messageId.slice(RETRY_PREFIX.length);
  const cut = rest.lastIndexOf(":");
  const attempt = Number(rest.slice(cut + 1));
  return cut > 0 && Number.isInteger(attempt) && attempt > 0
    ? { origin: rest.slice(0, cut), attempt }
    : { origin: "", attempt: 0 };
}

export type ProviderRetryDecision =
  | { readonly type: "dispatch"; readonly command: OrchestrationV2Command }
  | { readonly type: "wait"; readonly dueAtMs: number }
  | null;

/**
 * The next automatic try of a thread's failed turn: due a while after the failure, resuming that
 * run so the provider gets the unsent message again, and given up after the last delay.
 */
export function providerRetryDecision(
  thread: ProjectionStore.ProjectionProviderRetryCandidate,
  nowMs: number,
): ProviderRetryDecision {
  if (!isRetriableProviderFailure({ class: thread.failureClass, retryable: thread.retryable })) {
    return null;
  }
  const failedAtMs = DateTime.toEpochMillis(thread.latestRunCompletedAt);
  if (nowMs - failedAtMs > RETRY_WINDOW_MS) return null;
  const previous = retryOf(thread.latestRunMessageId);
  const delay = RETRY_DELAYS_MS[previous.attempt];
  if (delay === undefined) return null;
  const dueAtMs = failedAtMs + delay;
  if (dueAtMs > nowMs) return { type: "wait", dueAtMs };
  const attempt = previous.attempt + 1;
  const origin = previous.attempt === 0 ? thread.latestRunId : previous.origin;
  const identity = `${origin}:${attempt}`;
  return {
    type: "dispatch",
    command: {
      type: "message.dispatch",
      commandId: CommandId.make(`${RETRY_PREFIX}${thread.id}:${identity}`),
      messageId: MessageId.make(`${RETRY_PREFIX}${identity}`),
      threadId: thread.id,
      manualContinuationOfRunId: thread.latestRunId,
      text: "",
      attachments: [],
      dispatchMode: { type: "start_immediately" },
      createdBy: "agent",
      creationSource: "server",
    },
  };
}

// A run ending or a thread changing can make one a candidate or settle it; streaming items cannot.
const affectsProviderRetry = (event: OrchestrationV2DomainEvent) =>
  event.type.startsWith("thread.") ||
  event.type === "run.created" ||
  event.type === "run.updated" ||
  event.type === "runtime-request.updated" ||
  (event.type === "turn-item.updated" && event.payload.type === "error");

const makeSweep = Effect.gen(function* () {
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const threads = yield* ThreadManagement.ThreadManagementService;
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const due = DueHint.make();
  yield* forkParked(
    Stream.runForEach(orchestrator.streamDomainEvents, (event) =>
      affectsProviderRetry(event) ? due.invalidate : Effect.void,
    ),
  );
  return Effect.fn("ProviderRetryWorker.sweep")(function* () {
    const now = yield* DateTime.now;
    const nowMs = DateTime.toEpochMillis(now);
    if (yield* due.isIdle(nowMs)) return;
    const readVersion = yield* due.version;
    const candidates = yield* projections.getProviderRetryCandidates(
      DateTime.makeUnsafe(nowMs - RETRY_WINDOW_MS),
    );
    let acted = false;
    let wakeAt = Infinity;
    for (const thread of candidates) {
      const decision = providerRetryDecision(thread, nowMs);
      if (decision === null) continue;
      if (decision.type === "wait") {
        wakeAt = Math.min(wakeAt, decision.dueAtMs);
        continue;
      }
      // A refused retry is not tried again every tick; the next change to the thread wakes it.
      acted =
        (yield* threads.dispatch(decision.command).pipe(
          Effect.as(true),
          Effect.catchCause((cause) =>
            Effect.logWarning("orchestration-v2.provider-retry.dispatch-failed", {
              threadId: thread.id,
              cause,
            }).pipe(Effect.as(false)),
          ),
        )) || acted;
    }
    // A sweep that started a retry re-checks on the next tick.
    if (acted) return;
    yield* due.record(readVersion, wakeAt, nowMs);
  });
});

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const sweep = yield* makeSweep;
    const scheduler = yield* Scheduler.Scheduler;
    yield* scheduler.register("provider-retry", sweep());
  }),
);
