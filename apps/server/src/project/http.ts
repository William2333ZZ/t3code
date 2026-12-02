import {
  AuthOrchestrationReadScope,
  EnvironmentAuthenticatedPrincipal,
  EnvironmentHttpApi,
  requiredScopesForProjectMutation,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";

import {
  annotateEnvironmentRequest,
  failEnvironmentInternal,
  failEnvironmentInvalidRequest,
  requireEnvironmentScope,
} from "../auth/http.ts";
import { traceLocalHandlerWork } from "../cloud/traceRelayRequest.ts";
import * as ServerRuntimeStartup from "../serverRuntimeStartup.ts";
import * as ProjectCloneTracker from "./ProjectCloneTracker.ts";
import * as ProjectMembers from "./ProjectMembers.ts";
import * as ProjectService from "./ProjectService.ts";
import { mutateProjectWithClone } from "./ProjectMutation.ts";

const failProjectMutation = Effect.fn("environment.projects.failMutation")(function* (
  cause: ProjectService.ProjectServiceError | ServerRuntimeStartup.ServerRuntimeStartupError,
) {
  if (
    cause._tag === "ProjectNotFoundError" ||
    cause._tag === "ProjectConflictError" ||
    cause._tag === "ProjectNotEmptyError" ||
    cause._tag === "ProjectInvalidError"
  ) {
    return yield* failEnvironmentInvalidRequest("invalid_command");
  }
  return yield* failEnvironmentInternal("project_mutation_failed", cause);
});

const projectsHttpHandlers = HttpApiBuilder.group(
  EnvironmentHttpApi,
  "projects",
  Effect.fnUntraced(function* (handlers) {
    const projects = yield* ProjectService.ProjectService;
    const startup = yield* ServerRuntimeStartup.ServerRuntimeStartup;
    const projectClones = yield* ProjectCloneTracker.ProjectCloneTracker;
    const membership = yield* ProjectMembers.ProjectMembers;

    return handlers
      .handle(
        "snapshot",
        Effect.fn("environment.projects.snapshot")(function* (args) {
          yield* annotateEnvironmentRequest(args.endpoint.name);
          yield* requireEnvironmentScope(AuthOrchestrationReadScope);
          const session = yield* EnvironmentAuthenticatedPrincipal;
          const actor = ProjectMembers.actorFromSessionPerson(session.person);
          return yield* projects.snapshot.pipe(
            Effect.flatMap((snapshot) =>
              Effect.gen(function* () {
                const allowed = new Set(
                  yield* membership.filterAccessibleProjectIds(
                    snapshot.projects.map((project) => project.id),
                    actor,
                  ),
                );
                if (allowed.size === snapshot.projects.length) return snapshot;
                return {
                  ...snapshot,
                  projects: snapshot.projects.filter((project) => allowed.has(project.id)),
                };
              }),
            ),
            traceLocalHandlerWork,
            Effect.catch((cause) => failEnvironmentInternal("project_snapshot_failed", cause)),
          );
        }),
      )
      .handle(
        "mutate",
        Effect.fn("environment.projects.mutate")(function* (args) {
          yield* annotateEnvironmentRequest(args.endpoint.name);
          for (const scope of requiredScopesForProjectMutation(args.payload)) {
            yield* requireEnvironmentScope(scope);
          }
          const session = yield* EnvironmentAuthenticatedPrincipal;
          const actor = ProjectMembers.actorFromSessionPerson(session.person);
          const payload = args.payload;
          if (payload.type !== "project.create") {
            const allowed = yield* membership.canAccess(payload.projectId, actor);
            if (!allowed) {
              return yield* failEnvironmentInvalidRequest("invalid_command");
            }
          }
          const operation = mutateProjectWithClone(projects, projectClones, payload).pipe(
            Effect.tap(() =>
              payload.type === "project.create" && session.person !== undefined
                ? membership.addAsProvider(payload.projectId, session.person)
                : Effect.void,
            ),
          );
          return yield* startup
            .enqueueCommand(operation)
            .pipe(traceLocalHandlerWork, Effect.catch(failProjectMutation));
        }),
      );
  }),
);

export const layer = projectsHttpHandlers.pipe(Layer.provideMerge(ProjectMembers.layer));
