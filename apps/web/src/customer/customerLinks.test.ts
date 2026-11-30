import { describe, expect, it } from "vite-plus/test";

import { chipLinkTarget } from "./customerLinks";

describe("chipLinkTarget", () => {
  it("reads the target of a file chip's markdown link", () => {
    expect(
      chipLinkTarget(
        "[AIBOX官网设计需求.md](/home/agent/.supersteward/projects/1/AIBOX官网设计需求.md)",
      ),
    ).toBe("/home/agent/.supersteward/projects/1/AIBOX官网设计需求.md");
    expect(chipLinkTarget("plain text")).toBeNull();
  });
});
