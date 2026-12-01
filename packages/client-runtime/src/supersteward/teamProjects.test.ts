import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { scopeProjectRef } from "../environment/index.ts";
import { describe, expect, it } from "vite-plus/test";

import type { CustomerProject } from "./customerProjects.ts";
import type { OpsProject } from "./teamOverview.ts";
import { joinTeamProjects, type EnvironmentPart } from "./teamProjects.ts";

const here = EnvironmentId.make("here");
const iris = EnvironmentId.make("iris");
const polaris = EnvironmentId.make("polaris");

const project = (
  environmentId: EnvironmentId,
  id: string,
  title: string,
  updatedAt: string,
  status: CustomerProject["status"] = "idle",
): CustomerProject =>
  ({
    projectRef: scopeProjectRef(environmentId, ProjectId.make(id)),
    title,
    latestThread: { id: ThreadId.make(`thread-${id}`), environmentId } as never,
    status,
    updatedAt,
  }) as CustomerProject;

const parts = new Map<EnvironmentId, EnvironmentPart>([
  [here, { role: null }],
  [iris, { role: "desk" }],
  [polaris, { role: "worker" }],
]);

const aibox = {
  name: "aibox-site",
  id: "p-7f3a2c",
  title: "AI BOX 官网",
  desk_threads: ["thread-ask"],
  environment: { address: "https://g/p/p-7f3a2c/", state: "live", serving: true },
} as unknown as OpsProject;

describe("joinTeamProjects", () => {
  const projects = [
    project(iris, "ask", "1.首页，产品理念", "2026-11-27T13:00:00Z"),
    project(polaris, "repo", "aibox-site", "2026-11-27T13:20:00Z", "working"),
    project(iris, "folder", "aibox-site", "2026-11-27T12:00:00Z"),
    project(polaris, "notes", "notes", "2026-11-25T00:00:00Z"),
    project(here, "mine", "我自己的项目", "2026-11-26T00:00:00Z"),
  ];

  it("makes the desk's conversation and the employees' folders of one project a single card", () => {
    const cards = joinTeamProjects({
      projects,
      environments: parts,
      teamProjects: [aibox],
      customer: false,
    });
    const card = cards.find((entry) => entry.team?.name === "aibox-site")!;
    expect(card.projectRef.projectId).toBe("ask");
    expect(card.title).toBe("AI BOX 官网");
    expect(card.team?.address).toBe("https://g/p/p-7f3a2c/");
    // An engineer at work on it shows on the card, and its time is the latest of all of them.
    expect(card.updatedAt).toBe("2026-11-27T13:20:00Z");
    expect(card.status).toBe("working");
    expect(card.members.map((member) => member.projectRef.projectId)).toEqual([
      "ask",
      "folder",
      "repo",
    ]);
    expect(cards.map((entry) => entry.title)).toEqual(["AI BOX 官网", "我自己的项目", "notes"]);
  });

  it("does not show a customer what only an employee's workstation holds", () => {
    const cards = joinTeamProjects({
      projects,
      environments: parts,
      teamProjects: [aibox],
      customer: true,
    });
    expect(cards.map((entry) => entry.title)).toEqual(["AI BOX 官网", "我自己的项目"]);
  });

  it("keeps the project's own name when the team names it no differently, or has no record", () => {
    const cards = joinTeamProjects({
      projects,
      environments: parts,
      teamProjects: [{ ...aibox, title: null, desk_threads: [] } as unknown as OpsProject],
      customer: false,
    });
    const card = cards.find((entry) => entry.team !== null)!;
    // Without the link, the desk's own folder of the project opens the card.
    expect(card.projectRef.projectId).toBe("folder");
    expect(card.title).toBe("aibox-site");
    expect(cards.map((entry) => entry.title)).toContain("1.首页，产品理念");
  });

  it("keeps a card for each conversation the desk put into one project", () => {
    const game = {
      name: "fps-game",
      id: "p-48c738",
      title: "小型第一人称枪战游戏",
      desk_threads: ["thread-game", "thread-hud"],
    } as unknown as OpsProject;
    const cards = joinTeamProjects({
      projects: [
        project(iris, "hud", "设计枪战游戏对局界面", "2026-12-01T08:40:00Z"),
        project(iris, "game", "做一个枪战游戏", "2026-12-01T08:35:00Z"),
        project(polaris, "repo", "fps-game", "2026-12-01T08:50:00Z", "working"),
        project(iris, "other", "活动报名页", "2026-12-01T08:20:00Z"),
      ],
      environments: parts,
      teamProjects: [game],
      customer: true,
    });
    expect(cards.map((card) => [card.projectRef.projectId, card.title, card.status])).toEqual([
      ["hud", "设计枪战游戏对局界面", "working"],
      ["game", "小型第一人称枪战游戏", "working"],
      ["other", "活动报名页", "idle"],
    ]);
    // Each opens on its own conversation and still reaches the project's folders behind it.
    expect(cards[0]!.members.map((member) => member.projectRef.projectId)).toEqual(["hud", "repo"]);
    expect(cards[1]!.members.map((member) => member.projectRef.projectId)).toEqual([
      "game",
      "repo",
    ]);
    expect(cards[0]!.team?.name).toBe("fps-game");
  });
});
