import { describe, expect, it } from "vite-plus/test";

import type { ThreadFeedEntry } from "../../lib/threadActivity";
import { toCustomerRows } from "./customerFeed.logic";

const message = (id: string, role: "user" | "assistant", text: string, streaming = false) =>
  ({
    type: "message",
    id,
    createdAt: "2026-11-30T00:00:00.000Z",
    message: { id, role, text, attachments: [], runId: null, streaming },
  }) as unknown as ThreadFeedEntry;

const entry = (value: Record<string, unknown>) =>
  ({ createdAt: "2026-11-30T00:00:00.000Z", runId: null, ...value }) as unknown as ThreadFeedEntry;

describe("toCustomerRows", () => {
  it("keeps what was said, a line per finished run, and turns team notices into notices", () => {
    expect(
      toCustomerRows([
        message("m1", "user", "做一个待办清单"),
        entry({ type: "activity-group", id: "a1", activities: [] }),
        entry({ type: "run-fold", id: "f1", label: "Worked for 49s", expanded: false }),
        message("m2", "assistant", "收到"),
        message("m3", "user", "【团队通知】「待办清单」已经上线\n给前台的说明"),
        message("m4", "assistant", ""),
      ]),
    ).toEqual([
      { kind: "user", id: "m1", text: "做一个待办清单", queued: false, attachments: [] },
      { kind: "summary", id: "f1", label: "Worked for 49s" },
      { kind: "assistant", id: "m2", text: "收到", streaming: false },
      { kind: "notice", id: "m3", text: "「待办清单」已经上线" },
    ]);
  });

  it("ends with one working row while a run is under way", () => {
    expect(
      toCustomerRows([
        message("m1", "user", "改一下颜色"),
        entry({
          type: "run-fold",
          id: "f1",
          label: "Working",
          expanded: false,
          workingSince: "2026-11-30T00:00:00.000Z",
        }),
        entry({ type: "thinking", id: "t1" }),
      ]).map((row) => row.kind),
    ).toEqual(["user", "working"]);
  });
});
