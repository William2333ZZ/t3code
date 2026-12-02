import { AuthOrchestrationOperateScope, AuthOrchestrationReadScope } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";
import * as ProjectMembers from "./ProjectMembers.ts";

/** Fork-only project membership API. Not part of upstream EnvironmentHttpApi. */
const PROJECT_MEMBERS_ROUTE = "/api/project-members";

const NO_STORE = { "cache-control": "no-store" } as const;

const MemberBody = Schema.Struct({
  projectId: Schema.String,
  person: Schema.String,
});

const decodeBody = Schema.decodeUnknownEffect(MemberBody);

const json = (body: unknown, status = 200) =>
  HttpServerResponse.json(body, { status, headers: NO_STORE });

const readSession = Effect.fn("project.members.readSession")(function* (
  requiredScope: typeof AuthOrchestrationReadScope | typeof AuthOrchestrationOperateScope,
) {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const serverAuth = yield* EnvironmentAuth.EnvironmentAuth;
  const session = yield* serverAuth.authenticateHttpRequest(request);
  if (!session.scopes.includes(requiredScope)) {
    return yield* Effect.fail(new Error("forbidden"));
  }
  return session;
});

const listRoute = HttpRouter.add(
  "GET",
  PROJECT_MEMBERS_ROUTE,
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const projectId = new URLSearchParams(request.url.split("?", 2)[1] ?? "").get("projectId");
    if (!projectId) return yield* json({ error: "projectId_required" }, 400);

    const session = yield* readSession(AuthOrchestrationReadScope).pipe(
      Effect.catch((error) =>
        EnvironmentAuth.isServerAuthCredentialError(error)
          ? json({ error: "unauthorized" }, 401)
          : error instanceof Error && error.message === "forbidden"
            ? json({ error: "forbidden" }, 403)
            : Effect.fail(error),
      ),
    );
    if (!("sessionId" in session)) return session;

    const membership = yield* ProjectMembers.ProjectMembers;
    const actor = ProjectMembers.actorFromSessionPerson(session.person);
    if (!(yield* membership.canAccess(projectId, actor))) {
      return yield* json({ error: "forbidden" }, 403);
    }
    return yield* json({ projectId, members: [...(yield* membership.list(projectId))] });
  }).pipe(Effect.catch(() => json({ error: "internal_error" }, 500))),
);

const manageRoute = (method: "PUT" | "DELETE") =>
  HttpRouter.add(
    method,
    PROJECT_MEMBERS_ROUTE,
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const session = yield* readSession(AuthOrchestrationOperateScope).pipe(
        Effect.catch((error) =>
          EnvironmentAuth.isServerAuthCredentialError(error)
            ? json({ error: "unauthorized" }, 401)
            : error instanceof Error && error.message === "forbidden"
              ? json({ error: "forbidden" }, 403)
              : Effect.fail(error),
        ),
      );
      if (!("sessionId" in session)) return session;

      const raw = yield* request.json;
      const body = yield* decodeBody(raw);
      const membership = yield* ProjectMembers.ProjectMembers;
      const actor = ProjectMembers.actorFromSessionPerson(session.person);
      const managed =
        method === "PUT"
          ? yield* Effect.exit(membership.add(body.projectId, body.person, actor))
          : yield* Effect.exit(membership.remove(body.projectId, body.person, actor));
      if (Exit.isFailure(managed)) {
        return yield* json({ error: "consumer_cannot_manage_members" }, 403);
      }
      return yield* json({
        projectId: body.projectId,
        person: body.person.trim().toLowerCase(),
        members: [...(yield* membership.list(body.projectId))],
      });
    }).pipe(Effect.catch(() => json({ error: "bad_request" }, 400))),
  );

export const layer = Layer.mergeAll(listRoute, manageRoute("PUT"), manageRoute("DELETE")).pipe(
  Layer.provideMerge(ProjectMembers.layer),
);
