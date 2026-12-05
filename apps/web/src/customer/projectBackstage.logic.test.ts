import { describe, expect, it } from "vite-plus/test";

import type { OpsTask } from "./opsOverview.logic";
import {
  cardLine,
  conversationTasks,
  newlySettled,
  projectTask,
  taskNow,
  taskSteps,
  teamHands,
  versionLine,
} from "./projectBackstage.logic";

const resolve = (message: string) => message;
const task = (over: Partial<OpsTask>): OpsTask => ({
  id: "0bad26be",
  title: "AIBOX 官网",
  project: "aibox-site",
  customer: null,
  state: "merged",
  summary: null,
  worker: "Polaris",
  reviewer: "Argus",
  asked_by: "Iris",
  live: true,
  check: "passed",
  round: 1,
  at: {
    queued: "2026-11-27T12:57:24Z",
    working: "2026-11-27T12:57:24Z",
    verifying: "2026-11-27T13:17:36Z",
    merged: "2026-11-27T13:23:51Z",
  },
  ...over,
});
const states = (t: OpsTask) =>
  taskSteps(t, Date.parse("2026-11-27T14:00:00Z"), resolve as never).map((s) => s.state);

describe("taskSteps", () => {
  it("walks a request that went live through every step", () => {
    expect(states(task({}))).toEqual(["done", "done", "done", "done", "done", "done"]);
  });

  it("shows where a request is under way", () => {
    expect(
      states(
        task({ state: "queued", live: false, check: null, at: { queued: "2026-11-27T12:57:24Z" } }),
      ),
    ).toEqual(["done", "active", "pending", "pending", "pending", "pending"]);
    expect(states(task({ state: "verifying", live: false, check: "running" }))).toEqual([
      "done",
      "done",
      "done",
      "active",
      "active",
      "pending",
    ]);
    expect(states(task({ live: false }))).toEqual([
      "done",
      "done",
      "done",
      "done",
      "done",
      "active",
    ]);
  });

  it("marks the step a failed request stopped at", () => {
    const failed = task({
      state: "failed",
      live: false,
      check: "failed",
      at: { queued: "a", working: "a", verifying: "b" },
    });
    expect(states(failed)).toEqual(["done", "done", "done", "failed", "failed", "pending"]);
  });
});

describe("versionLine", () => {
  it("says what a version brought, or what it went back to", () => {
    const release = { version: 2, commit: "d5c702e", published_at: "x", tasks: [], serving: true };
    expect(versionLine({ ...release, rollback_of: 1 })).toBe("back to version 1");
    expect(versionLine({ ...release, tasks: ["a", "b"] })).toBe("2 requests");
  });
});

describe("taskNow", () => {
  const now = (t: OpsTask) => {
    const { line, who, tone } = taskNow(t);
    return [line, who, tone];
  };
  it("names who holds a request and what they do with it", () => {
    expect(now(task({}))).toEqual(["Live", null, "done"]);
    expect(now(task({ state: "queued", live: false }))).toEqual([
      "Waiting for a free engineer",
      null,
      "waiting",
    ]);
    expect(now(task({ state: "working", live: false }))).toEqual([
      "Polaris is making it",
      "Polaris",
      "working",
    ]);
    expect(now(task({ state: "verifying", live: false, round: 2 }))).toEqual([
      "Argus is verifying it, round 2",
      "Argus",
      "working",
    ]);
    expect(now(task({ state: "verifying", live: false, with: "author" }))[1]).toBe("Polaris");
    expect(now(task({ state: "failed", live: false }))[2]).toBe("asking");
  });
});

describe("conversationTasks", () => {
  it("takes what the conversation asked for, and a linked project's unattributed requests", () => {
    const asked = task({ id: "a", desk_thread: "t1" });
    const elsewhere = task({ id: "b", desk_thread: "t2" });
    const older = task({ id: "c", desk_thread: null, at: { queued: "2026-11-26T00:00:00Z" } });
    const other = task({ id: "d", project: "guestbook" });
    const all = [older, asked, elsewhere, other];
    expect(conversationTasks(all, [], "t1").map((t) => t.id)).toEqual(["a"]);
    expect(
      conversationTasks(all, [{ name: "aibox-site", desk_threads: ["t1"] }], "t1").map((t) => t.id),
    ).toEqual(["a", "c"]);
  });
});

describe("teamHands", () => {
  it("names who holds the unfinished work, once each, not the finished", () => {
    const making = task({
      id: "a",
      desk_thread: "t1",
      state: "working",
      live: false,
      worker: "Polaris",
    });
    const again = task({
      id: "b",
      desk_thread: "t1",
      state: "working",
      live: false,
      worker: "Polaris",
    });
    const done = task({ id: "c", desk_thread: "t1", worker: "Vega" });
    const hands = teamHands([making, again, done], []);
    expect(hands.map((hand) => hand.name)).toEqual(["Polaris"]);
  });
});

describe("projectTask", () => {
  it("shows the request under way before the newest finished one", () => {
    const done = task({ id: "a", at: { queued: "2026-11-28T00:00:00Z" } });
    const busy = task({ id: "b", state: "working", live: false });
    expect(projectTask([busy, done], "aibox-site")?.id).toBe("b");
    expect(projectTask([done], "aibox-site")?.id).toBe("a");
    expect(projectTask([done], "guestbook")).toBeNull();
    // What waits for the customer comes before what is under way; what was left does not.
    const stopped = task({
      id: "c",
      state: "failed",
      live: false,
      at: { queued: "2026-11-26T00:00:00Z" },
    });
    expect(projectTask([busy, done, stopped], "aibox-site")?.id).toBe("c");
    expect(projectTask([busy, done, { ...stopped, dropped: true }], "aibox-site")?.id).toBe("b");
  });
});

describe("cardLine", () => {
  it("says what waits for the reader before what the team is doing, and that before the page", () => {
    const card = {
      status: "idle" as const,
      updatedAt: "2026-11-27T13:00:00Z",
      task: null,
      live: null,
    };
    const mark = (over: Partial<Parameters<typeof cardLine>[0]>) =>
      cardLine({ ...card, ...over }, Date.parse("2026-11-27T14:00:00Z"), resolve as never).mark;
    const live = { publishedAt: null };
    const busy = task({ state: "working", live: false });
    const queued = task({ state: "queued", live: false, worker: null });
    const stopped = task({ state: "failed", live: false });
    expect(mark({})).toBe("none");
    expect(mark({ live })).toBe("live");
    expect(mark({ live, task: task({}) })).toBe("live");
    expect(mark({ live, task: queued })).toBe("bar");
    expect(mark({ task: queued, status: "working" })).toBe("busy");
    expect(mark({ task: busy, status: "working" })).toBe("bar");
    expect(mark({ task: busy, status: "failed" })).toBe("turn");
    expect(mark({ task: stopped, status: "working" })).toBe("turn");
    expect(mark({ task: busy, status: "needs-answer" })).toBe("turn");
    // A try that was left asks nothing of the reader, so the card says how its page is.
    expect(mark({ live, task: { ...stopped, dropped: true } })).toBe("live");
  });
});

describe("newlySettled", () => {
  it("tells of a request once, when it goes live or stops for the customer, and not on first sight", () => {
    const busy = task({ id: "a", state: "verifying", live: false });
    const other = task({ id: "b", state: "working", live: false });
    expect(newlySettled([busy, other], [task({ id: "a" }), { ...other, state: "failed" }])).toEqual(
      [
        { task: task({ id: "a" }), outcome: "live" },
        { task: { ...other, state: "failed" }, outcome: "asking" },
      ],
    );
    expect(newlySettled([task({ id: "a" })], [task({ id: "a" })])).toEqual([]);
    expect(newlySettled([], [task({ id: "a" })])).toEqual([]);
    // One that is already being done again, or was left, asks nothing of the customer.
    expect(newlySettled([other], [{ ...other, state: "failed", redone_by: "c" }])).toEqual([]);
    expect(newlySettled([other], [{ ...other, state: "failed", dropped: true }])).toEqual([]);
  });
});
