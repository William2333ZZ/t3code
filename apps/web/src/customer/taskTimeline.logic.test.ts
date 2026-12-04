import { readReviewRecord } from "@t3tools/client-runtime/supersteward/taskProgress";
import { describe, expect, it } from "vite-plus/test";

import type { OpsTask } from "./opsOverview.logic";
import {
  progressGroups,
  taskTimeline,
  timelineOpen,
  usageOf,
  usageText,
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

describe("progressGroups", () => {
  it("keeps every piece of a plan together in the plan's order, and cuts the rest", () => {
    const alone = ["a", "b", "c", "d"].map((id) => task({ id }));
    const { groups, earlier } = progressGroups([
      piece("p-3", 3, { state: "queued", after: "p-2" }),
      piece("p-2", 2),
      alone[0]!,
      piece("p-1", 1, { state: "merged", live: true }),
      ...alone.slice(1),
    ]);
    expect(groups.map((group) => group.tasks.map((entry) => entry.id))).toEqual([
      ["p-1", "p-2", "p-3"],
      ["a"],
      ["b"],
      ["c"],
    ]);
    expect(groups[0]!.plan).toEqual({ title: "大扩展", of: 3, live: 1 });
    expect(groups[1]!.plan).toBeNull();
    expect(earlier).toBe(1);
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
    const entries = taskTimeline(stuck, resolve as never);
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
    expect(taskTimeline(done, resolve as never).map((entry) => entry.key)).toEqual([
      "started",
      "merged",
      "live",
    ]);
    expect(
      taskTimeline(task({ state: "queued", at: { queued: "2026-12-02T07:40:32+0000" } })),
    ).toEqual([]);
  });

  it("opens by itself only when a request came back or stopped", () => {
    expect(timelineOpen(stuck)).toBe(true);
    expect(timelineOpen(task({ state: "verifying", with: "author" }))).toBe(true);
    expect(timelineOpen(task({ state: "verifying", with: "reviewer" }))).toBe(false);
    expect(timelineOpen(task({}))).toBe(false);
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
