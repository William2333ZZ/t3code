import { describe, expect, it } from "vite-plus/test";

import { documentLinkPath, documentName } from "./documentLinks.ts";

describe("documentLinkPath", () => {
  it("takes workspace, absolute and file: links to documents, without the line part", () => {
    expect(
      documentLinkPath("docs/AIBOX%E5%AE%98%E7%BD%91%E8%AE%BE%E8%AE%A1%E9%9C%80%E6%B1%82.md"),
    ).toBe("docs/AIBOX官网设计需求.md");
    expect(documentLinkPath("/home/agent/repos/x/README.md#L4")).toBe(
      "/home/agent/repos/x/README.md",
    );
    expect(documentLinkPath("file:///home/agent/notes.txt")).toBe("/home/agent/notes.txt");
    expect(documentLinkPath("docs/参考/界面.html#top")).toBe("docs/参考/界面.html");
    expect(documentLinkPath("/home/agent/AIBOX官网设计需求.md:12:3")).toBe(
      "/home/agent/AIBOX官网设计需求.md",
    );
  });

  it("leaves web links and other files alone", () => {
    expect(documentLinkPath("https://example.com/a.md")).toBeNull();
    expect(documentLinkPath("src/app.tsx")).toBeNull();
    expect(documentLinkPath(null)).toBeNull();
    expect(documentLinkPath("%E0%A4%A.md")).toBeNull();
  });

  it("names a document by its file", () => {
    expect(documentName("docs/需求/001-AIBOX官网.md")).toBe("001-AIBOX官网.md");
  });
});
