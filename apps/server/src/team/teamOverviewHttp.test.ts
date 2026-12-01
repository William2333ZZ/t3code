import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { confineOverview, devicePayload, secretRequest } from "./teamOverviewHttp.ts";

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
          { name: "site", desk_threads: ["mine", "theirs"] },
          { name: "shop", desk_threads: ["theirs"] },
        ],
        employees: [{ id: "nova", projects: ["site", "shop"] }],
        queue: [{ project: "shop" }, { project: "site" }],
      };
      const seen = yield* confineOverview(overview, (thread) => Effect.succeed(thread === "mine"));
      expect(seen.tasks.map((task) => task.desk_thread)).toEqual(["mine"]);
      expect(seen.projects).toEqual([{ name: "site", desk_threads: ["mine"] }]);
      expect(seen.queue).toEqual([{ project: "site" }]);
      expect(seen.employees).toEqual([{ id: "nova", projects: ["site"] }]);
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
