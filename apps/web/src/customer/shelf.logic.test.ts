import { describe, expect, it } from "vite-plus/test";

import type { OpsProject, OpsShared } from "@t3tools/client-runtime/supersteward/teamOverview";
import { ownShareable, pickable, shelfMatches, shelfRows } from "./shelf.logic";

const shared = (id: string, picked: boolean): OpsShared => ({
  id,
  title: `title of ${id}`,
  note: "",
  by: "wang",
  by_name: "Wang",
  shared_at: "2026-12-06T10:00:00+0800",
  picked,
  address: `https://team.example/p/${id}/`,
  published_at: null,
});

const team = (id: string | null, address: string | null, title: string | null = null) => ({
  name: "repo",
  id,
  title,
  address,
  publishedAt: null,
  members: [],
});

const project = (id: string, serving: boolean, title: string | null): OpsProject => ({
  name: `repo-${id}`,
  customers: [],
  workers: [],
  counts: { queued: 0, working: 0, verifying: 0, merged: 0, failed: 0 },
  environment: { address: `https://team.example/p/${id}/`, state: "live", serving },
  id,
  title,
});

describe("the team's shelf", () => {
  it("shows the managers' picks in a row of their own", () => {
    const rows = shelfRows([shared("p-1", true), shared("p-2", false), shared("p-3", true)]);
    expect(rows.picked.map((entry) => entry.id)).toEqual(["p-1", "p-3"]);
    expect(rows.rest.map((entry) => entry.id)).toEqual(["p-2"]);
  });

  it("finds a shared project by its title, its introduction or who made it", () => {
    const shown = [
      { ...shared("p-1", true), title: "Sign-up form", note: "for the spring event" },
      { ...shared("p-2", false), by_name: "Li Na" },
    ];
    const found = (query: string) => shelfMatches(shown, query).map((entry) => entry.id);
    expect(found("  ")).toEqual(["p-1", "p-2"]);
    expect(found("SPRING form")).toEqual(["p-1"]);
    expect(found("li na")).toEqual(["p-2"]);
    expect(found("form li")).toEqual([]);
  });

  it("offers a person only their own live projects that are not shared yet, each once", () => {
    const offered = ownShareable(
      [
        { title: "Sign-up form", team: team("p-1", "https://team.example/p/p-1/") },
        { title: "Sign-up form again", team: team("p-1", "https://team.example/p/p-1/") },
        { title: "Already out", team: team("p-2", "https://team.example/p/p-2/") },
        { title: "Not live", team: team("p-3", null) },
        { title: "On this computer", team: null },
        { title: "card", team: team("p-4", "https://team.example/p/p-4/", "The team's name") },
      ],
      [shared("p-2", false)],
    );
    expect(offered).toEqual([
      { id: "p-1", title: "Sign-up form", address: "https://team.example/p/p-1/" },
      { id: "p-4", title: "The team's name", address: "https://team.example/p/p-4/" },
    ]);
  });

  it("lets a manager pick any live project with a title, shared or not, that is not picked", () => {
    const offered = pickable(
      [
        project("p-1", true, "Nobody shared it"),
        project("p-2", true, null),
        project("p-3", false, "Off the air"),
        project("p-4", true, "Picked already"),
        project("p-5", true, "The project's name"),
      ],
      [shared("p-4", true), shared("p-5", false)],
    );
    expect(offered.map((entry) => [entry.id, entry.title])).toEqual([
      ["p-1", "Nobody shared it"],
      ["p-5", "title of p-5"],
    ]);
  });
});
