import { describe, expect, it } from "vite-plus/test";

import { docTree } from "./customerDocs.ts";

describe("docTree", () => {
  it("nests paths under docs/ by folder, folders before files and a README first", () => {
    expect(
      docTree([
        "docs/需求/2026-11-29-烟花.md",
        "docs/设计/产品现状.md",
        "docs/需求/2026-11-28-音乐.md",
        "docs/说明.md",
        "docs/README.md",
      ]),
    ).toEqual([
      {
        kind: "folder",
        path: "docs/设计",
        name: "设计",
        children: [{ kind: "file", path: "docs/设计/产品现状.md", name: "产品现状" }],
      },
      {
        kind: "folder",
        path: "docs/需求",
        name: "需求",
        children: [
          { kind: "file", path: "docs/需求/2026-11-28-音乐.md", name: "2026-11-28-音乐" },
          { kind: "file", path: "docs/需求/2026-11-29-烟花.md", name: "2026-11-29-烟花" },
        ],
      },
      { kind: "file", path: "docs/README.md", name: "README" },
      { kind: "file", path: "docs/说明.md", name: "说明" },
    ]);
  });
});
