import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  confineOverview,
  devicePayload,
  isOwnCodeHostKey,
  secretRequest,
  shareRequest,
} from "./teamOverviewHttp.ts";

it.effect(
  "a customer of a shared front desk sees only the work asked in their own conversations",
  () =>
    Effect.gen(function* () {
      const overview = {
        tasks: [
          { id: "a", project: "site", desk_thread: "mine" },
          { id: "b", project: "shop", desk_thread: "theirs" },
          { id: "c", project: "site", desk_thread: null },
        ],
        projects: [
          { name: "site", id: "p-000001", desk_threads: ["mine", "theirs"] },
          { name: "shop", id: "p-000002", desk_threads: ["theirs"] },
        ],
        showcase: [
          { id: "p-000002", mine: true },
          { id: "p-000001", mine: true },
        ],
        employees: [{ id: "nova", projects: ["site", "shop"] }],
        queue: [{ project: "shop" }, { project: "site" }],
      };
      const seen = yield* confineOverview(overview, (thread) => Effect.succeed(thread === "mine"));
      expect(seen.tasks.map((task) => task.desk_thread)).toEqual(["mine"]);
      expect(seen.projects).toEqual([{ name: "site", id: "p-000001", desk_threads: ["mine"] }]);
      // The whole shelf is shown; only their own project is theirs to take down.
      expect(seen.showcase).toEqual([
        { id: "p-000002", mine: false },
        { id: "p-000001", mine: true },
      ]);
      expect(seen.queue).toEqual([{ project: "site" }]);
      expect(seen.employees).toEqual([{ id: "nova", projects: ["site"] }]);
    }),
);

it.effect("someone invited to look at a project sees its requests, marked as not theirs", () =>
  Effect.gen(function* () {
    const overview = {
      tasks: [
        { id: "a", project: "site", desk_thread: "owners" },
        { id: "b", project: "shop", desk_thread: "owners-shop" },
      ],
      projects: [
        { name: "site", desk_threads: ["owners", "mine"], viewer_threads: ["mine", "another"] },
        { name: "shop", desk_threads: ["owners-shop"], viewer_threads: [] },
      ],
      employees: [],
      queue: [],
    };
    const seen = yield* confineOverview(overview, (thread) => Effect.succeed(thread === "mine"));
    expect(seen.tasks).toEqual([
      { id: "a", project: "site", desk_thread: "mine", view_only: true },
    ]);
    expect(seen.projects).toEqual([
      { name: "site", desk_threads: ["mine"], viewer_threads: ["mine"] },
    ]);
  }),
);

it("takes a key only as a project, a short system name and one value", () => {
  expect(secretRequest({ project: "todo-list", name: "crm", value: "sk-1" })).toEqual({
    project: "todo-list",
    name: "crm",
    value: "sk-1",
  });
  for (const bad of [
    null,
    { project: "todo-list", name: "CRM", value: "sk-1" },
    { project: "todo-list", name: "crm", value: "  " },
    { project: "", name: "crm", value: "sk-1" },
    { project: "todo-list", name: "crm", value: "x".repeat(4097) },
  ]) {
    expect(secretRequest(bad)).toBeNull();
  }
  expect(isOwnCodeHostKey("/desk/secret", "code-host")).toBe(true);
  expect(isOwnCodeHostKey("/desk/share", "code-host")).toBe(false);
  expect(isOwnCodeHostKey("/desk/secret", "pipeline")).toBe(false);
});

it("asks for a phone link only for the person signed in, and only for a session that may work", () => {
  expect(
    devicePayload({ scopes: ["orchestration:read", "orchestration:operate"], person: "wang" }),
  ).toEqual({
    person: "wang",
  });
  expect(devicePayload({ scopes: ["orchestration:read"], person: "wang" })).toBeNull();
  expect(devicePayload({ scopes: ["orchestration:operate"] })).toBeNull();
});

it("takes a share only as a project id, a title and a short line about it", () => {
  expect(shareRequest({ project: "p-0a1b2c", title: " Sign-up ", note: " for the fair " })).toEqual(
    {
      project: "p-0a1b2c",
      title: "Sign-up",
      note: "for the fair",
    },
  );
  for (const bad of [
    null,
    { project: "todo-list", title: "Sign-up", note: "" },
    { project: "p-0a1b2c", title: "  ", note: "" },
    { project: "p-0a1b2c", title: "x".repeat(81), note: "" },
    { project: "p-0a1b2c", title: "Sign-up", note: "x".repeat(281) },
    { project: "p-0a1b2c", title: "Sign-up" },
  ]) {
    expect(shareRequest(bad)).toBeNull();
  }
});
