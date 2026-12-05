import { readReviewRecord } from "@t3tools/client-runtime/supersteward/taskProgress";
import { describe, expect, it } from "vite-plus/test";

import type { OpsTask } from "./opsOverview.logic";
import { taskNow, whyLine } from "./projectBackstage.logic";
import {
  progressOf,
  taskTimeline,
  teamRequests,
  usageOf,
  usageText,
  type RequestPart,
} from "./taskTimeline.logic";

const resolve = (message: string) => message;
const task = (over: Partial<OpsTask>): OpsTask => ({
  id: "t1",
  title: "三张地图",
  project: "fps-game",
  customer: null,
  state: "working",
  summary: null,
  worker: "Polaris",
  live: false,
  at: { queued: "2026-12-02T07:40:32+0000", working: "2026-12-02T07:40:34+0000" },
  ...over,
});
const piece = (id: string, n: number, over: Partial<OpsTask> = {}): OpsTask =>
  task({ id, plan: { id: "p1", title: "大扩展", piece: n, of: 3 }, ...over });
const live = { state: "merged", live: true } as const;
const only = (asked: OpsTask): RequestPart => teamRequests([asked]).requests[0]!.parts[0]!;

describe("teamRequests", () => {
  const shape = (tasks: ReadonlyArray<OpsTask>, kept?: number) => {
    const { requests, earlier } = teamRequests(tasks, kept);
    return {
      requests: requests.map((request) => [request.title, request.standing]),
      earlier: earlier.map((request) => request.title),
    };
  };

  it("shows a plan as the one request it is, and where the whole of it stands", () => {
    const { requests } = teamRequests([
      piece("p-3", 3, { state: "queued", after: "p-2" }),
      piece("p-2", 2, { state: "verifying" }),
      task({ id: "a", title: "改标题", ...live }),
      piece("p-1", 1, live),
    ]);
    expect(requests.map((request) => [request.title, request.of, request.standing])).toEqual([
      ["大扩展", 3, "active"],
      ["改标题", null, "done"],
    ]);
    const plan = requests[0]!;
    expect(plan.parts.map((part) => [part.asked.id, part.standing])).toEqual([
      ["p-1", "done"],
      ["p-2", "active"],
      ["p-3", "waiting"],
    ]);
    expect(plan.current?.asked.id).toBe("p-2");
    // One piece live, one being verified, one not begun.
    expect(plan.progress).toBeCloseTo((1 + 0.65 + 0.04) / 3);
    expect(progressOf(piece("p-2", 2, { state: "verifying" }))).toBe(0.65);
  });

  it("takes a request done again as the same request, and its newest try as how it stands", () => {
    const first = task({ id: "a", title: "商店", state: "failed", why: "rounds", redone_by: "b" });
    const second = task({ id: "b", title: "商店：返修", state: "failed", redone_by: "c" });
    const third = task({ id: "c", title: "商店：再返修", ...live });
    const { requests } = teamRequests([third, second, first]);
    expect(requests).toHaveLength(1);
    expect([requests[0]!.title, requests[0]!.standing, requests[0]!.current]).toEqual([
      "商店",
      "done",
      null,
    ]);
    expect(requests[0]!.parts[0]!.attempts.map((attempt) => attempt.id)).toEqual(["a", "b", "c"]);
    // A piece of a plan done again: the plan's piece stands as its redo does, and no row is added.
    const redone = teamRequests([
      task({ id: "r", title: "地图：返修", state: "working" }),
      piece("p-2", 2, { state: "queued", waits: "piece", after: "r" }),
      piece("p-1", 1, { state: "failed", redone_by: "r" }),
    ]).requests;
    expect(redone.map((request) => [request.title, request.standing])).toEqual([
      ["大扩展", "active"],
    ]);
    expect(redone[0]!.current?.now.id).toBe("r");
    // The request it names is not among these, or names itself: it stands as left, and nothing loops.
    expect(shape([task({ id: "a", state: "failed", redone_by: "gone" })]).requests).toEqual([
      ["三张地图", "dropped"],
    ]);
    expect(shape([task({ id: "a", state: "failed", redone_by: "a" })]).requests).toEqual([
      ["三张地图", "dropped"],
    ]);
  });

  it("asks the customer only about what nobody has answered, and puts that first", () => {
    const asking = task({ id: "ask", title: "排行榜", state: "failed", why: "stalled" });
    const left = task({ id: "left", title: "成就", state: "failed", dropped: true });
    const made = task({ id: "made", title: "皮肤" });
    expect(shape([made, left, asking])).toEqual({
      requests: [
        ["排行榜", "asking"],
        ["皮肤", "active"],
        ["成就", "dropped"],
      ],
      earlier: [],
    });
    // A plan stands as asking while one piece does, and settles as left once the customer went on.
    const stuck = [piece("p-1", 1, live), piece("p-2", 2, { state: "failed", why: "rounds" })];
    expect(teamRequests(stuck).requests[0]!.standing).toBe("asking");
    const settled = teamRequests([stuck[0]!, { ...stuck[1]!, dropped: true }]).requests[0]!;
    expect([settled.standing, settled.current, settled.progress]).toEqual(["dropped", null, 2 / 3]);
    // Where it stopped is how far it got: one that reached verification stands further along.
    expect(progressOf(asking)).toBe(0.3);
    expect(
      progressOf({ ...asking, at: { ...asking.at, verifying: "2026-12-02T08:00:00+0000" } }),
    ).toBe(0.65);
  });

  it("keeps everything unsettled and only the newest of what is settled", () => {
    const done = ["a", "b", "c", "d"].map((id) => task({ id, title: id, ...live }));
    expect(shape([done[0]!, task({ id: "w", title: "w" }), ...done.slice(1)], 2)).toEqual({
      requests: [
        ["w", "active"],
        ["a", "done"],
        ["b", "done"],
      ],
      earlier: ["c", "d"],
    });
  });
});

describe("what a customer reads of a request that did not get done", () => {
  it("says it waits for them, was left, or is being done again, and why", () => {
    const failed = task({ state: "failed", why: "rounds", round: 3 });
    expect(taskNow(failed).tone).toBe("asking");
    expect(taskNow({ ...failed, dropped: true }).tone).toBe("dropped");
    expect(taskNow({ ...failed, redone_by: "b" }).tone).toBe("dropped");
    expect(whyLine(failed)).toContain("3");
    expect(whyLine(task({ state: "failed" }))).toBeNull();
    // A piece held back by the one before it, and one the customer stopped, are not short of an engineer.
    const lines = [
      task({ state: "queued", after: "x", waits: "customer" }),
      task({ state: "queued", paused: true, stopped: true }),
      task({ state: "queued", after: "x", waits: "piece" }),
      task({ state: "queued" }),
    ].map((entry) => taskNow(entry).line);
    expect(new Set(lines).size).toBe(4);
  });
});

describe("taskTimeline", () => {
  const stuck = task({
    state: "failed",
    at: {
      queued: "2026-12-02T07:40:32+0000",
      working: "2026-12-02T07:40:34+0000",
      failed: "2026-12-02T08:37:59+0000",
    },
    events: [
      { at: "2026-12-02T07:53:27+0000", kind: "review", round: 1 },
      {
        at: "2026-12-02T08:01:08+0000",
        kind: "returned",
        why: "review",
        round: 1,
        problems: ["补给可以无限重复捡", "H 键提示对不上"],
      },
      { at: "2026-12-02T08:10:00+0000", kind: "returned", why: "check", detail: "测试失败" },
      { at: "2026-12-02T08:20:00+0000", kind: "quiet", round: 3, again: true },
      { at: "2026-12-02T08:30:03+0000", kind: "review", round: 4, extra: true },
      { at: "2026-12-02T08:37:59+0000", kind: "gave_up", round: 4 },
      { at: "2026-12-02T08:38:00+0000", kind: "something new" },
    ],
  });

  it("tells what happened in order, with what each review found", () => {
    const entries = taskTimeline(only(stuck), resolve as never);
    expect(entries.map((entry) => entry.key)).toEqual([
      "started",
      "review:0",
      "returned:1",
      "returned:2",
      "quiet:3",
      "review:4",
      "gave_up:5",
    ]);
    expect(entries.map((entry) => entry.round)).toEqual([
      undefined,
      1,
      undefined,
      undefined,
      undefined,
      4,
      undefined,
    ]);
    expect(entries[2]!.notes).toEqual(["补给可以无限重复捡", "H 键提示对不上"]);
    expect(entries[3]!.notes).toEqual(["测试失败"]);
    expect(entries.map((entry) => entry.tone)).toEqual([
      "plain",
      "plain",
      "bad",
      "bad",
      "bad",
      "plain",
      "bad",
    ]);
  });

  it("ends with merged and live for one that went through, and has nothing for one not begun", () => {
    const done = task({
      state: "merged",
      live: true,
      at: {
        queued: "2026-12-02T07:40:32+0000",
        working: "2026-12-02T07:40:34+0000",
        merged: "2026-12-02T08:00:00+0000",
        live: "2026-12-02T08:03:00+0000",
      },
    });
    expect(taskTimeline(only(done), resolve as never).map((entry) => entry.key)).toEqual([
      "started",
      "merged",
      "live",
    ]);
    expect(
      taskTimeline(only(task({ state: "queued", at: { queued: "2026-12-02T07:40:32+0000" } }))),
    ).toEqual([]);
  });

  it("tells a request done again as one story: how each try ended, then the newest step by step", () => {
    const again = task({
      id: "b",
      title: "三张地图：返修",
      ...live,
      at: {
        queued: "2026-12-02T09:00:00+0000",
        working: "2026-12-02T09:00:05+0000",
        merged: "2026-12-02T09:30:00+0000",
      },
    });
    const { requests } = teamRequests([again, { ...stuck, why: "rounds", redone_by: "b" }]);
    const entries = taskTimeline(requests[0]!.parts[0]!, resolve as never);
    expect(entries.map((entry) => [entry.key, entry.tone])).toEqual([
      ["ended:t1", "bad"],
      ["again:b", "plain"],
      ["started", "plain"],
      ["merged", "good"],
    ]);
    expect(entries.map((entry) => entry.at)).toEqual(entries.map((entry) => entry.at).toSorted());
  });
});

describe("usage", () => {
  const used = (tokens: number, cost: number) => ({
    input: 0,
    output: 0,
    cached: tokens,
    tokens,
    cost,
  });

  it("adds up what is known and says nothing when nothing is", () => {
    expect(usageOf([task({}), task({ usage: null })])).toBeNull();
    expect(
      usageOf([
        task({ usage: used(1_200_000, 0.4) }),
        task({}),
        task({ usage: used(300_000, 0.1) }),
      ]),
    ).toEqual({ tokens: 1_500_000, cost: 0.5 });
    expect(usageText(null)).toBeNull();
    expect(usageText({ tokens: 0, cost: 0 })).toBeNull();
  });

  it("rounds the tokens the way the language counts and never shows work as free", () => {
    expect(usageText({ tokens: 126_501_400, cost: 1.698 }, undefined, "en")).toBe(
      "126.5M tokens, about $1.70",
    );
    expect(usageText({ tokens: 5_100, cost: 0.0004 }, undefined, "en")).toBe(
      "5.1K tokens, about $0.01",
    );
    // A model the service has no price for: the cost is left out, not made up.
    expect(usageText({ tokens: 21_300_000, cost: 0 }, undefined, "en")).toBe("21.3M tokens");
  });
});

describe("a round's verification record", () => {
  it("keeps what the reviewer ran and wrote, and leaves out what it was asked", () => {
    expect(
      readReviewRecord({
        task: "t1",
        round: 1,
        said: [
          { role: "user", at: "t", text: "请验证" },
          { role: "assistant", at: "t", text: "空表会崩" },
          { role: "assistant", at: "t", text: "" },
        ],
        steps: [{ at: "t", what: "跑测试", command: "npm test", ok: false }, "junk"],
      }),
    ).toEqual({
      steps: [{ what: "跑测试", command: "npm test", ok: false }],
      said: ["空表会崩"],
    });
    // A record kept before commands were, and an answer that is not a record.
    expect(readReviewRecord({ said: [] })).toEqual({ steps: [], said: [] });
    expect(readReviewRecord({ error: "not_found" })).toBeNull();
  });
});
