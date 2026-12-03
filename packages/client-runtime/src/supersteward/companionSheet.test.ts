import { describe, expect, it } from "vite-plus/test";

import {
  COMPANION_PLAYS,
  companionFrame,
  companionSheetFits,
  companionSheetRows,
  opsEmployeeAnimation,
} from "./companionSheet.ts";

describe("companion sheets", () => {
  it("tells how many rows a sheet has from its shape, and refuses other pictures", () => {
    expect(companionSheetRows(1536, 1872)).toBe(9);
    expect(companionSheetRows(1536, 2288)).toBe(11);
    expect(companionSheetRows(1536, 2288, 1)).toBeNull();
    expect(companionSheetRows(512, 512)).toBeNull();
    expect(companionSheetFits(0, 0)).toBe(false);
  });

  it("plays an animation a few times and then rests on its first frame", () => {
    // running: 6 frames in 900 ms, so 150 ms a frame.
    expect(companionFrame("running", 0)).toEqual({ frame: 0, done: false });
    expect(companionFrame("running", 160)).toEqual({ frame: 1, done: false });
    expect(companionFrame("running", 900 + 310)).toEqual({ frame: 2, done: false });
    expect(companionFrame("running", 900 * COMPANION_PLAYS)).toEqual({ frame: 0, done: true });
  });

  it("acts out what the service says an employee is doing", () => {
    expect(opsEmployeeAnimation("verifying")).toBe("review");
    expect(opsEmployeeAnimation("making")).toBe("running");
    expect(opsEmployeeAnimation("down")).toBe("failed");
  });
});
