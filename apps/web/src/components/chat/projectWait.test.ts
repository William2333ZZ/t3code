import { expect, it } from "vitest";
import { canWaitForProject, hasActiveProjectSibling } from "./projectWait";

it("does not label ordinary provider startup as project waiting", () => {
  const self = {
    id: "b",
    environmentId: "local",
    projectId: "project",
    lineage: { parentThreadId: null },
    delegatedFrom: null,
    latestRun: { status: "starting", startedAt: null },
  };
  const active = { ...self, id: "a", latestRun: { status: "running", startedAt: "now" } };
  expect(canWaitForProject(self)).toBe(true);
  expect(hasActiveProjectSibling(self, [active])).toBe(true);
  expect(
    hasActiveProjectSibling(self, [
      self,
      { ...active, id: self.id },
      { ...active, environmentId: "remote" },
      { ...active, projectId: "other" },
      { ...active, lineage: { parentThreadId: "parent" } },
      { ...active, delegatedFrom: {} },
      { ...active, latestRun: self.latestRun },
    ]),
  ).toBe(false);
  expect(canWaitForProject({ ...self, latestRun: { status: "starting", startedAt: "now" } })).toBe(
    false,
  );
});
