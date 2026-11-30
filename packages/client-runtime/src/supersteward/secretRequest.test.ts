import { describe, expect, it } from "vite-plus/test";

import { secretLinkTarget } from "./secretRequest.ts";

describe("secretLinkTarget", () => {
  it("reads the project and the system from the desk's key link, and nothing else", () => {
    expect(secretLinkTarget("#ss-secret/todo-list/crm")).toEqual({
      project: "todo-list",
      name: "crm",
    });
    expect(secretLinkTarget("#ss-secret/todo-list/CRM")).toBeNull();
    expect(secretLinkTarget("#ss-secret/../crm")).toBeNull();
    expect(secretLinkTarget("https://x/#ss-secret/a/b")).toBeNull();
    expect(secretLinkTarget(null)).toBeNull();
  });
});
