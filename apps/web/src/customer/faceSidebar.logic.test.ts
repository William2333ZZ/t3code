import { describe, expect, it } from "vite-plus/test";

import {
  customerDocPaths,
  docTitle,
  hasDocsFolder,
  projectDocFiles,
  projectDocFolders,
} from "@t3tools/client-runtime/supersteward/customerDocs";
import { activeSidebarItem, projectOfPath, sidebarCollapsed } from "./faceSidebar.logic";

describe("sidebar location", () => {
  it.each([
    ["/c", "home", null],
    ["/c/attention", "attention", null],
    ["/c/projects", "projects", null],
    ["/c/team", "team", null],
    ["/c/env-1/project-1", null, { environmentId: "env-1", projectId: "project-1" }],
    ["/settings", null, null],
  ] as const)("%s", (pathname, item, project) => {
    expect(activeSidebarItem(pathname)).toBe(item);
    expect(projectOfPath(pathname)).toEqual(project);
  });

  it("folds inside a project unless opened there, and opens elsewhere unless folded", () => {
    expect(sidebarCollapsed(true, null)).toBe(true);
    expect(sidebarCollapsed(true, "project")).toBe(false);
    expect(sidebarCollapsed(true, "page")).toBe(true);
    expect(sidebarCollapsed(false, null)).toBe(false);
    expect(sidebarCollapsed(false, "page")).toBe(true);
    expect(sidebarCollapsed(false, "project")).toBe(false);
  });
});

describe("projectDocFiles", () => {
  it("lists Markdown and pictures under docs/, a README first", () => {
    expect(
      projectDocFiles([
        { path: "docs/zeta.md", kind: "file" },
        { path: "docs/guide", kind: "directory" },
        { path: "docs/guide/setup.markdown", kind: "file" },
        { path: "docs/README.md", kind: "file" },
        { path: "docs/logo.png", kind: "file" },
        { path: "README.md", kind: "file" },
        { path: "docs/notes.txt", kind: "file" },
        { path: "src/docs/x.md", kind: "file" },
      ]),
    ).toEqual(["docs/README.md", "docs/guide/setup.markdown", "docs/logo.png", "docs/zeta.md"]);
    expect(
      projectDocFolders([
        { path: "docs/guide", kind: "directory" },
        { path: "docs/api", kind: "directory" },
        { path: "docs/zeta.md", kind: "file" },
      ]),
    ).toEqual(["docs/api", "docs/guide"]);
    expect(docTitle("docs/guide/setup.markdown")).toBe("setup");
  });

  it("tells a project without a docs folder from one with it", () => {
    expect(hasDocsFolder([{ path: "src", kind: "directory" }])).toBe(false);
    expect(hasDocsFolder([{ path: "docs", kind: "file" }])).toBe(false);
    expect(hasDocsFolder([{ path: "docs", kind: "directory" }])).toBe(true);
  });
});

describe("customerDocPaths", () => {
  it("keeps what was asked, how the product stands, the references and what was delivered", () => {
    expect(
      customerDocPaths([
        "docs/README.md",
        "docs/上线.md",
        "docs/决定.md",
        "docs/设计/产品现状.md",
        "docs/需求/001-新年倒计时.md",
        "docs/需求/README.md",
        "docs/需求/_模板.md",
        "docs/参考/001-倒计时.md",
        "docs/参考/002-界面.html",
        "docs/参考/README.md",
        "docs/调研/睡眠App市场调研报告.md",
        "docs/使用说明-现场验证单页.md",
        "docs/调研/数据.json",
        "docs/验证/001/结论.md",
        "docs/evidence-slide/frame.png",
        "docs/evidence/说明.md",
        "docs/截图/2026-12-07/说明.md",
        "docs/设计/技术选型.md",
        "docs/验收记录.md",
      ]),
    ).toEqual([
      "docs/设计/产品现状.md",
      "docs/需求/001-新年倒计时.md",
      "docs/参考/001-倒计时.md",
      "docs/参考/002-界面.html",
      "docs/调研/睡眠App市场调研报告.md",
      "docs/使用说明-现场验证单页.md",
    ]);
  });
});
