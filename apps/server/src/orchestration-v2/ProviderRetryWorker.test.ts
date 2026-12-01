import { assert, describe, it } from "@effect/vitest";
import {
  MessageId,
  RunId,
  ThreadId,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2ServerCommand,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import * as Scheduler from "../scheduling/Scheduler.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ProviderRetryWorker from "./ProviderRetryWorker.ts";
import { providerRetryDecision } from "./ProviderRetryWorker.ts";
import * as ThreadManagement from "./ThreadManagementService.ts";

const nowMs = Date.parse("2026-11-28T12:00:00.000Z");

const failed = (
  failedAgoMs: number,
  overrides: Partial<ProjectionStore.ProjectionProviderRetryCandidate> = {},
): ProjectionStore.ProjectionProviderRetryCandidate => ({
  id: ThreadId.make("thread:flaky"),
  latestRunId: RunId.make("run:flaky:1"),
  latestRunCompletedAt: DateTime.makeUnsafe(nowMs - failedAgoMs),
  latestRunMessageId: "message:customer",
  failureClass: "unknown",
  retryable: null,
  ...overrides,
});

describe("providerRetryDecision", () => {
  it("resumes a turn the provider could not start, once the first delay has passed", () => {
    assert.deepEqual(providerRetryDecision(failed(10_000), nowMs), {
      type: "wait",
      dueAtMs: nowMs + 20_000,
    });
    const decision = providerRetryDecision(failed(30_000), nowMs);
    assert.equal(decision?.type, "dispatch");
    const command = decision?.type === "dispatch" ? decision.command : null;
    assert.deepInclude(command, {
      type: "message.dispatch",
      threadId: ThreadId.make("thread:flaky"),
      messageId: MessageId.make("provider-retry:run:flaky:1:1"),
      manualContinuationOfRunId: RunId.make("run:flaky:1"),
      createdBy: "agent",
      creationSource: "server",
    });
  });

  it("counts tries back to the first failure and stops after the last delay", () => {
    const second = providerRetryDecision(
      failed(120_000, {
        latestRunId: RunId.make("run:flaky:2"),
        latestRunMessageId: "provider-retry:run:flaky:1:1",
      }),
      nowMs,
    );
    assert.include(
      second?.type === "dispatch" && second.command.type === "message.dispatch"
        ? second.command
        : {},
      { messageId: "provider-retry:run:flaky:1:2", manualContinuationOfRunId: "run:flaky:2" },
    );
    assert.deepEqual(
      providerRetryDecision(
        failed(60_000, { latestRunMessageId: "provider-retry:run:flaky:1:2" }),
        nowMs,
      ),
      { type: "wait", dueAtMs: nowMs + 240_000 },
    );
    assert.isNull(
      providerRetryDecision(
        failed(3_600_000 - 1, { latestRunMessageId: "provider-retry:run:flaky:1:3" }),
        nowMs,
      ),
    );
  });

  it("leaves usage limits, refusals and requests that cannot succeed to others", () => {
    for (const failureClass of ["usage_limit", "permission_error", "validation_error"] as const) {
      assert.isNull(providerRetryDecision(failed(60_000, { failureClass }), nowMs));
    }
    assert.isNull(providerRetryDecision(failed(60_000, { retryable: false }), nowMs));
    for (const failureClass of ["provider_error", "transport_error"] as const) {
      assert.equal(
        providerRetryDecision(failed(60_000, { failureClass }), nowMs)?.type,
        "dispatch",
      );
    }
  });

  it("never revives a failure older than an hour", () => {
    assert.isNull(providerRetryDecision(failed(60 * 60 * 1000 + 1), nowMs));
    assert.isNull(providerRetryDecision(failed(4 * 24 * 60 * 60 * 1000), nowMs));
  });
});

it.effect("a sweep dispatches due retries and sleeps until the next one is due", () =>
  Effect.gen(function* () {
    yield* TestClock.setTime(nowMs);
    const queries = yield* Queue.unbounded<number>();
    const dispatched = yield* Queue.unbounded<OrchestrationV2ServerCommand>();
    const events = yield* Queue.unbounded<OrchestrationV2DomainEvent>();
    const layer = ProviderRetryWorker.layer.pipe(
      Layer.provide(
        Layer.mergeAll(
          Scheduler.layer,
          Layer.mock(ProjectionStore.ProjectionStoreV2)({
            getProviderRetryCandidates: (since) =>
              Effect.gen(function* () {
                const at = DateTime.toEpochMillis(since) + 60 * 60 * 1000;
                yield* Queue.offer(queries, at - nowMs);
                // Failed at the start; the first retry is due 30s later.
                return [failed(at - nowMs)];
              }),
          }),
          Layer.mock(ThreadManagement.ThreadManagementService)({
            dispatch: (command) => Queue.offer(dispatched, command).pipe(Effect.as({}) as never),
          }),
          Layer.mock(Orchestrator.OrchestratorV2)({
            streamDomainEvents: Stream.fromQueue(events),
          }),
        ),
      ),
    );
    yield* Effect.gen(function* () {
      assert.equal(yield* Queue.take(queries), 0);
      // Idle ticks before the due time skip SQL; the 30s tick finds the retry due.
      yield* TestClock.adjust("30 seconds");
      assert.equal(yield* Queue.take(queries), 30_000);
      const command = yield* Queue.take(dispatched);
      assert.equal(
        command.type === "message.dispatch" ? command.messageId : null,
        "provider-retry:run:flaky:1:1",
      );
    }).pipe(Effect.provide(layer));
  }),
);
