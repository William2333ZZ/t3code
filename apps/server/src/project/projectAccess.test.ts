import { assert, describe, it } from "@effect/vitest";

import {
  actorFromSessionPerson,
  canAccessProject,
  canManageProjectMembers,
} from "./projectAccess.ts";

describe("projectAccess ToC policy", () => {
  it("treats sessions without a person as the service provider", () => {
    assert.deepStrictEqual(actorFromSessionPerson(undefined), { kind: "provider" });
    assert.deepStrictEqual(actorFromSessionPerson("alice"), {
      kind: "consumer",
      person: "alice",
    });
  });

  it("allows only the provider to manage members", () => {
    assert.isTrue(canManageProjectMembers({ kind: "provider" }));
    assert.isFalse(canManageProjectMembers({ kind: "consumer", person: "alice" }));
  });

  it("leaves uncontrolled projects open until the first member is added", () => {
    assert.isTrue(canAccessProject({ kind: "consumer", person: "carol" }, []));
    assert.isTrue(canAccessProject({ kind: "provider" }, []));
  });

  it("limits controlled projects to the provider and listed members", () => {
    const members = ["alice", "bob"];
    assert.isTrue(canAccessProject({ kind: "provider" }, members));
    assert.isTrue(canAccessProject({ kind: "consumer", person: "alice" }, members));
    assert.isFalse(canAccessProject({ kind: "consumer", person: "carol" }, members));
  });
});
