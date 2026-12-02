import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";

import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ProjectMembers from "./ProjectMembers.ts";

const layer = ProjectMembers.layer.pipe(Layer.provideMerge(SqlitePersistence.layerMemory));

describe("ProjectMembers", () => {
  it.effect("lets the provider add and remove members; consumers are refused", () =>
    Effect.gen(function* () {
      const members = yield* ProjectMembers.ProjectMembers;
      const provider = { kind: "provider" as const };
      const alice = { kind: "consumer" as const, person: "alice" };

      yield* members.add("proj-1", "alice", provider);
      yield* members.add("proj-1", "bob", provider);
      assert.deepStrictEqual([...(yield* members.list("proj-1"))], ["alice", "bob"]);

      const consumerAdd = yield* Effect.exit(members.add("proj-1", "carol", alice));
      assert.isTrue(Exit.isFailure(consumerAdd));
      const consumerRemove = yield* Effect.exit(members.remove("proj-1", "bob", alice));
      assert.isTrue(Exit.isFailure(consumerRemove));
      assert.deepStrictEqual([...(yield* members.list("proj-1"))], ["alice", "bob"]);

      yield* members.remove("proj-1", "bob", provider);
      assert.deepStrictEqual([...(yield* members.list("proj-1"))], ["alice"]);
      assert.isTrue(yield* members.isMember("proj-1", "alice"));
      assert.isFalse(yield* members.isMember("proj-1", "bob"));
    }).pipe(Effect.provide(layer)),
  );

  it.effect("filters project ids once membership control is on", () =>
    Effect.gen(function* () {
      const members = yield* ProjectMembers.ProjectMembers;
      const provider = { kind: "provider" as const };

      yield* members.addAsProvider("open", "alice");
      // "open" now controlled; "legacy" stays open with zero members.
      const visible = yield* members.filterAccessibleProjectIds(["open", "legacy", "open"], {
        kind: "consumer",
        person: "bob",
      });
      assert.deepStrictEqual([...visible], ["legacy"]);

      assert.isTrue(yield* members.canAccess("open", { kind: "consumer", person: "alice" }));
      assert.isFalse(yield* members.canAccess("open", { kind: "consumer", person: "bob" }));
      assert.isTrue(yield* members.canAccess("legacy", { kind: "consumer", person: "bob" }));
      assert.isTrue(yield* members.canAccess("open", provider));
    }).pipe(Effect.provide(layer)),
  );
});
