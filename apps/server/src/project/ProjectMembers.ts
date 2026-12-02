import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

import {
  actorFromSessionPerson,
  canAccessProject,
  canManageProjectMembers,
  type ProjectAccessActor,
} from "./projectAccess.ts";

/**
 * Flat person membership per project. Created here instead of a numbered migration so this fork
 * does not collide with upstream's migrator (same approach as PersonBindings).
 */
export class ProjectMemberForbiddenError extends Schema.TaggedError<ProjectMemberForbiddenError>()(
  "ProjectMemberForbiddenError",
  {
    operation: Schema.Literals(["add", "remove"]),
    reason: Schema.Literal("consumer_cannot_manage_members"),
  },
) {
  override get message(): string {
    return "Only the service provider can add or remove project members.";
  }
}

export class ProjectMembers extends Context.Service<
  ProjectMembers,
  {
    readonly list: (projectId: string) => Effect.Effect<ReadonlyArray<string>>;
    readonly isMember: (projectId: string, person: string) => Effect.Effect<boolean>;
    readonly add: (
      projectId: string,
      person: string,
      actor: ProjectAccessActor,
    ) => Effect.Effect<void, ProjectMemberForbiddenError>;
    readonly remove: (
      projectId: string,
      person: string,
      actor: ProjectAccessActor,
    ) => Effect.Effect<void, ProjectMemberForbiddenError>;
    /** Provider bypass; used when creating a project as a named person. */
    readonly addAsProvider: (projectId: string, person: string) => Effect.Effect<void>;
    readonly canAccess: (projectId: string, actor: ProjectAccessActor) => Effect.Effect<boolean>;
    readonly filterAccessibleProjectIds: (
      projectIds: ReadonlyArray<string>,
      actor: ProjectAccessActor,
    ) => Effect.Effect<ReadonlyArray<string>>;
  }
>()("t3/project/ProjectMembers") {}

const normalizePerson = (person: string) => person.trim().toLowerCase();

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE IF NOT EXISTS project_members (
      project_id TEXT NOT NULL,
      person TEXT NOT NULL,
      added_at TEXT NOT NULL,
      PRIMARY KEY (project_id, person)
    )
  `.pipe(Effect.orDie);

  const list: ProjectMembers["Service"]["list"] = Effect.fn("ProjectMembers.list")(
    function* (projectId) {
      const rows = yield* sql<{ readonly person: string }>`
        SELECT person FROM project_members WHERE project_id = ${projectId} ORDER BY person
      `.pipe(Effect.orDie);
      return rows.map((row) => row.person);
    },
  );

  const isMember: ProjectMembers["Service"]["isMember"] = Effect.fn("ProjectMembers.isMember")(
    function* (projectId, person) {
      const normalized = normalizePerson(person);
      const rows = yield* sql<{ readonly person: string }>`
        SELECT person FROM project_members
        WHERE project_id = ${projectId} AND person = ${normalized}
      `.pipe(Effect.orDie);
      return rows.length > 0;
    },
  );

  const insert = Effect.fn("ProjectMembers.insert")(function* (projectId: string, person: string) {
    const normalized = normalizePerson(person);
    if (normalized.length === 0) return;
    const addedAt = new Date().toISOString();
    yield* sql`
      INSERT INTO project_members (project_id, person, added_at)
      VALUES (${projectId}, ${normalized}, ${addedAt})
      ON CONFLICT (project_id, person) DO NOTHING
    `.pipe(Effect.orDie);
  });

  const addAsProvider: ProjectMembers["Service"]["addAsProvider"] = Effect.fn(
    "ProjectMembers.addAsProvider",
  )(function* (projectId, person) {
    yield* insert(projectId, person);
  });

  const add: ProjectMembers["Service"]["add"] = Effect.fn("ProjectMembers.add")(
    function* (projectId, person, actor) {
      if (!canManageProjectMembers(actor)) {
        return yield* new ProjectMemberForbiddenError({
          operation: "add",
          reason: "consumer_cannot_manage_members",
        });
      }
      yield* insert(projectId, person);
    },
  );

  const remove: ProjectMembers["Service"]["remove"] = Effect.fn("ProjectMembers.remove")(
    function* (projectId, person, actor) {
      if (!canManageProjectMembers(actor)) {
        return yield* new ProjectMemberForbiddenError({
          operation: "remove",
          reason: "consumer_cannot_manage_members",
        });
      }
      const normalized = normalizePerson(person);
      yield* sql`
        DELETE FROM project_members WHERE project_id = ${projectId} AND person = ${normalized}
      `.pipe(Effect.orDie);
    },
  );

  const canAccess: ProjectMembers["Service"]["canAccess"] = Effect.fn("ProjectMembers.canAccess")(
    function* (projectId, actor) {
      return canAccessProject(actor, yield* list(projectId));
    },
  );

  const filterAccessibleProjectIds: ProjectMembers["Service"]["filterAccessibleProjectIds"] =
    Effect.fn("ProjectMembers.filterAccessibleProjectIds")(function* (projectIds, actor) {
      if (actor.kind === "provider" || projectIds.length === 0) return projectIds;
      const rows = yield* sql<{ readonly project_id: string; readonly person: string }>`
        SELECT project_id, person FROM project_members
        WHERE project_id IN ${sql.in(projectIds)}
      `.pipe(Effect.orDie);
      const byProject = new Map<string, Set<string>>();
      for (const row of rows) {
        const set = byProject.get(row.project_id) ?? new Set<string>();
        set.add(row.person);
        byProject.set(row.project_id, set);
      }
      return projectIds.filter((projectId) =>
        canAccessProject(actor, byProject.get(projectId) ?? new Set()),
      );
    });

  return ProjectMembers.of({
    list,
    isMember,
    add,
    remove,
    addAsProvider,
    canAccess,
    filterAccessibleProjectIds,
  });
});

export const layer = Layer.effect(ProjectMembers, make);

export { actorFromSessionPerson };
export type { ProjectAccessActor };
