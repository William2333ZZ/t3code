import { AuthOrchestrationOperateScope, AuthOrchestrationReadScope } from "@t3tools/contracts";
import * as Config from "effect/Config";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import {
  HttpBody,
  HttpClient,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";
import { confinedPerson, makeThreadConfinement } from "../orchestration-v2/threadConfinement.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";

const TEAM_OVERVIEW_ROUTE = "/api/team/overview";
const TEAM_DOC_ROUTE = "/api/team/doc";
const TEAM_REVIEW_ROUTE = "/api/team/review";
const TEAM_SECRET_ROUTE = "/api/team/secret";
const TEAM_DEVICE_ROUTE = "/api/team/device";
const TEAM_WORKSTATION_ROUTE = "/api/team/workstation";
const TEAM_PEOPLE_ROUTE = "/api/team/people";
const TEAM_SHARE_ROUTE = "/api/team/share";
const TEAM_UNSHARE_ROUTE = "/api/team/unshare";
const NO_STORE = { "cache-control": "no-store" };
const STEWARD_TIMEOUT = Duration.seconds(15);

const refusal = (status: number, error: string) =>
  HttpServerResponse.jsonUnsafe({ error }, { status, headers: NO_STORE });

interface DeskTask {
  readonly id?: string;
  readonly desk_thread?: string | null;
  readonly project?: string;
}
interface DeskProject {
  readonly name: string;
  readonly id?: string;
  readonly desk_threads?: ReadonlyArray<string>;
  /** The conversations of people invited to look at the project: they ask for nothing in it. */
  readonly viewer_threads?: ReadonlyArray<string>;
}
interface DeskEmployee {
  readonly projects?: ReadonlyArray<string>;
}
interface DeskOverview {
  readonly tasks: ReadonlyArray<DeskTask>;
  readonly projects: ReadonlyArray<DeskProject>;
  readonly employees: ReadonlyArray<DeskEmployee>;
  readonly queue: ReadonlyArray<{ readonly project?: string }>;
  /** What the team put out for everyone on it: all of it is shown, whoever is asking. */
  readonly showcase?: ReadonlyArray<{ readonly id?: string }>;
}

const isOverview = (value: unknown): value is DeskOverview =>
  typeof value === "object" &&
  value !== null &&
  ["tasks", "projects", "employees", "queue"].every((key) =>
    Array.isArray((value as Record<string, unknown>)[key]),
  );

/**
 * One person's share of a desk's overview, when several people talk to the same front desk: the
 * requests asked in their own conversations, and only the projects those conversations are about.
 * In a project they were invited to look at they see every request, shown in their own
 * conversation and marked as not theirs to answer.
 */
export const confineOverview = Effect.fn("team.confineOverview")(function* (
  overview: DeskOverview,
  mayOpen: (threadId: string) => Effect.Effect<boolean>,
) {
  const own = new Set<string>();
  const threads = new Set<string>([
    ...overview.tasks.flatMap((task) => (task.desk_thread ? [task.desk_thread] : [])),
    ...overview.projects.flatMap((project) => project.desk_threads ?? []),
  ]);
  for (const thread of threads) {
    if (yield* mayOpen(thread)) own.add(thread);
  }
  const viewing = new Map<string, string>();
  for (const project of overview.projects) {
    const mine = (project.viewer_threads ?? []).findLast((thread) => own.has(thread));
    if (mine !== undefined) viewing.set(project.name, mine);
  }
  const tasks = overview.tasks.flatMap((task) => {
    if (task.desk_thread && own.has(task.desk_thread)) return [task];
    const shownIn = task.project === undefined ? undefined : viewing.get(task.project);
    return shownIn === undefined ? [] : [{ ...task, desk_thread: shownIn, view_only: true }];
  });
  const projects = overview.projects
    .filter(
      (project) =>
        (project.desk_threads ?? []).some((thread) => own.has(thread)) ||
        tasks.some((task) => task.project === project.name),
    )
    .map((project) => ({
      ...project,
      desk_threads: (project.desk_threads ?? []).filter((thread) => own.has(thread)),
      ...(project.viewer_threads === undefined
        ? {}
        : { viewer_threads: project.viewer_threads.filter((thread) => own.has(thread)) }),
    }));
  const names = new Set(projects.map((project) => project.name));
  const ids = new Set(projects.flatMap((project) => (project.id ? [project.id] : [])));
  return {
    ...overview,
    // Everyone sees the whole shelf; which entries are this person's own to change is theirs alone.
    showcase: (overview.showcase ?? []).map((entry) => ({
      ...entry,
      mine: entry.id !== undefined && ids.has(entry.id),
    })),
    tasks,
    projects,
    queue: overview.queue.filter(
      (entry) => entry.project !== undefined && names.has(entry.project),
    ),
    employees: overview.employees.map((employee) => ({
      ...employee,
      projects: (employee.projects ?? []).filter((name) => names.has(name)),
    })),
  };
});

type Asked =
  | { readonly _tag: "answer"; readonly result: unknown }
  | { readonly _tag: "refused"; readonly response: HttpServerResponse.HttpServerResponse };

/**
 * Ask the team's service something through the desk's own door, for a customer of this front desk:
 * the service answers the desk with the desk's own credential, so a customer's app needs no
 * operator's link that runs out. Only a workstation the team's service provisioned has one.
 */
const askTeam = Effect.fn("team.ask")(function* (path: string, body: Record<string, string>) {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const auth = yield* EnvironmentAuth.EnvironmentAuth;
  const refused = (status: number, error: string): Asked => ({
    _tag: "refused",
    response: refusal(status, error),
  });
  // A client that signs each request cannot sign a plain fetch here; it brings a media ticket instead.
  const session = yield* auth.authenticateHttpRequest(request).pipe(
    Effect.catch(() => auth.authenticateWebSocketUpgrade(request, "media")),
    Effect.option,
  );
  if (Option.isNone(session)) return refused(401, "unauthorized");
  if (!session.value.scopes.includes(AuthOrchestrationReadScope)) {
    return refused(403, "scope_required");
  }
  const receiver = yield* Config.all({
    url: Config.String("T3CODE_AWARENESS_URL").pipe(Config.option),
    token: Config.String("T3CODE_AWARENESS_TOKEN").pipe(Config.option),
  }).pipe(Effect.orElseSucceed(() => ({ url: Option.none(), token: Option.none() })));
  if (Option.isNone(receiver.url) || Option.isNone(receiver.token)) {
    return refused(404, "no_team");
  }
  const base = receiver.url.value.replace(/\/+$/, "");
  const token = receiver.token.value;
  const httpClient = yield* HttpClient.HttpClient;
  const call = (route: string, payload: Record<string, string>) =>
    httpClient
      .post(`${base}${route}`, {
        body: HttpBody.text(JSON.stringify(payload), "application/json"),
        headers: { authorization: `Bearer ${token}` },
      })
      .pipe(
        Effect.flatMap((response) =>
          response.json.pipe(Effect.map((answer) => ({ status: response.status, answer }))),
        ),
        Effect.timeout(STEWARD_TIMEOUT),
        Effect.option,
      );
  const resultOf = (answer: unknown) =>
    typeof answer === "object" && answer !== null
      ? (answer as { result?: unknown }).result
      : undefined;
  const overviewAnswer = yield* call("/desk/overview", {});
  if (Option.isNone(overviewAnswer)) return refused(502, "team_unreachable");
  // Only a front desk is answered; any other employee's workstation has no team to show its customers.
  if (overviewAnswer.value.status === 403) return refused(404, "no_team");
  const overview = resultOf(overviewAnswer.value.answer);
  if (overviewAnswer.value.status !== 200 || !isOverview(overview)) {
    return refused(502, "team_unreadable");
  }
  const person = confinedPerson(session.value);
  let shown: DeskOverview = overview;
  if (person !== undefined) {
    const threads = yield* ThreadManagement.ThreadManagementService;
    const confinement = makeThreadConfinement({ person, getThreadShell: threads.getThreadShell });
    shown = yield* confineOverview(overview, confinement.mayOpen);
  }
  if (path === "/desk/overview") return { _tag: "answer", result: shown } as Asked;
  if (path === "/desk/contacts") {
    // Whose list it is comes from the session alone: the service answers for that person.
    if (!session.value.person) return refused(404, "no_person");
    const listed = yield* call(path, { person: session.value.person });
    if (Option.isNone(listed)) return refused(502, "team_unreachable");
    if (listed.value.status !== 200) return refused(404, "not_found");
    return { _tag: "answer", result: resultOf(listed.value.answer) } as Asked;
  }
  if (path === "/desk/device" || path === "/desk/workstation") {
    const who = devicePayload(session.value);
    if (who === null) return refused(403, "scope_required");
    // Whose link it is comes from the session alone; the request only names the workstation.
    const made = yield* call(path, { ...body, ...who });
    if (Option.isNone(made)) return refused(502, "team_unreachable");
    if (made.value.status !== 200) return refused(404, "not_found");
    return { _tag: "answer", result: resultOf(made.value.answer) } as Asked;
  }
  // Anything else is about one project, which must be one this person is shown. The shelf names a
  // project by its id, since the whole team reads it.
  const shares = path === "/desk/share" || path === "/desk/unshare";
  const ownCodeHost = isOwnCodeHostKey(path, body.project);
  if (
    !ownCodeHost &&
    !shown.projects.some((project) => (shares ? project.id : project.name) === body.project)
  ) {
    return refused(404, "no_such_project");
  }
  // A review is of one request, which must be one this person is shown.
  if (path === "/desk/review" && !shown.tasks.some((task) => task.id === body.id)) {
    return refused(404, "no_such_task");
  }
  // A key, or a project put out for the team, is whoever sends it: the service checks the project
  // is that person's before it takes either.
  const payload =
    path === "/desk/secret" || shares
      ? session.value.scopes.includes(AuthOrchestrationOperateScope)
        ? { ...body, person: session.value.person ?? "" }
        : null
      : body;
  if (payload === null) return refused(403, "scope_required");
  const answer = yield* call(path, payload);
  if (Option.isNone(answer)) return refused(502, "team_unreachable");
  if (answer.value.status !== 200) return refused(404, "not_found");
  return { _tag: "answer", result: resultOf(answer.value.answer) } as Asked;
});

/**
 * What the service is asked for a link to another device: for the person signed in here, never for
 * anyone a request names, and only for a session that may do work.
 */
export const devicePayload = (session: {
  readonly scopes: ReadonlyArray<string>;
  readonly person?: string | undefined;
}): { readonly person: string } | null =>
  session.scopes.includes(AuthOrchestrationOperateScope) && session.person
    ? { person: session.person }
    : null;

const respond = (asked: Asked) =>
  asked._tag === "refused"
    ? asked.response
    : HttpServerResponse.jsonUnsafe(asked.result, { headers: NO_STORE });

/** The team this front desk works with, as its customers may see it. */
export const layer = HttpRouter.add(
  "GET",
  TEAM_OVERVIEW_ROUTE,
  askTeam("/desk/overview", {}).pipe(Effect.map(respond)),
);

/** One document from a team project's docs folder, as it is on the project's main branch. */
export const docLayer = HttpRouter.add(
  "GET",
  TEAM_DOC_ROUTE,
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const query = new URL(request.url, "http://local").searchParams;
    const project = query.get("project") ?? "";
    const path = query.get("path") ?? "";
    if (project === "" || !path.startsWith("docs/") || path.includes("..")) {
      return refusal(400, "bad_request");
    }
    return respond(yield* askTeam("/desk/doc", { project, path }));
  }),
);

/** What was kept of one round of a request's verification: what the reviewer was asked, ran and said. */
export const reviewLayer = HttpRouter.add(
  "GET",
  TEAM_REVIEW_ROUTE,
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const query = new URL(request.url, "http://local").searchParams;
    const project = query.get("project") ?? "";
    const id = query.get("task") ?? "";
    const round = query.get("round") ?? "";
    if (project === "" || !/^[0-9a-f]{8}$/.test(id) || !/^[1-9][0-9]?$/.test(round)) {
      return refusal(400, "bad_request");
    }
    return respond(yield* askTeam("/desk/review", { project, id, round }));
  }),
);

const KEY_NAME = /^[a-z][a-z0-9-]{0,30}$/;

/** A key the customer typed for one of their project's outside systems; null when the request is not one. */
/**
 * A key for the person's own code host names no project of theirs: the service takes it only for a
 * host this person connected.
 */
export const isOwnCodeHostKey = (path: string, project: string | undefined): boolean =>
  path === "/desk/secret" && project === "code-host";

export const secretRequest = (
  raw: unknown,
): { readonly project: string; readonly name: string; readonly value: string } | null => {
  if (typeof raw !== "object" || raw === null) return null;
  const { project, name, value } = raw as Record<string, unknown>;
  if (typeof project !== "string" || project.length === 0 || project.length > 100) return null;
  if (typeof name !== "string" || !KEY_NAME.test(name)) return null;
  if (typeof value !== "string" || value.trim() === "" || value.length > 4096) return null;
  return { project, name, value };
};

/**
 * A key for one of the person's projects, typed into the app: it goes to the team's vault through the
 * desk's door and never through a conversation, so neither the assistant nor the team sees it.
 */
export const secretLayer = HttpRouter.add(
  "POST",
  TEAM_SECRET_ROUTE,
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const raw = yield* request.json.pipe(Effect.orElseSucceed(() => null));
    const asked = secretRequest(raw);
    if (asked === null) return refusal(400, "bad_request");
    return respond(yield* askTeam("/desk/secret", asked));
  }),
);

/**
 * A one-time link that joins another device of the person signed in here to this desk, such as their
 * phone: the same person, so the same projects and conversations.
 */
export const deviceLayer = HttpRouter.add(
  "POST",
  TEAM_DEVICE_ROUTE,
  askTeam("/desk/device", {}).pipe(Effect.map(respond)),
);

/**
 * Everyone who works with this front desk, as the person signed in here is shown them: the projects
 * the two share and the projects that person may invite someone to look at.
 */
export const peopleLayer = HttpRouter.add(
  "GET",
  TEAM_PEOPLE_ROUTE,
  askTeam("/desk/contacts", {}).pipe(Effect.map(respond)),
);

const EMPLOYEE_ID = /^[a-z][a-z0-9-]{0,40}$/;

/**
 * A one-time link that joins this app to one employee's own workstation, for a manager who talks to
 * that employee past the desk. The team's service decides whether the person signed in is a manager.
 */
export const workstationLayer = HttpRouter.add(
  "POST",
  TEAM_WORKSTATION_ROUTE,
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const raw = yield* request.json.pipe(Effect.orElseSucceed(() => null));
    const employee =
      typeof raw === "object" && raw !== null ? (raw as { employee?: unknown }).employee : null;
    if (typeof employee !== "string" || !EMPLOYEE_ID.test(employee)) {
      return refusal(400, "bad_request");
    }
    return respond(yield* askTeam("/desk/workstation", { employee }));
  }),
);

const PROJECT_ID = /^p-[0-9a-f]{6}$/;
const SHARE_TITLE_LENGTH = 80;
const SHARE_NOTE_LENGTH = 280;

/** A project its owner puts out for the team, with what they say about it; null when the request is not one. */
export const shareRequest = (
  raw: unknown,
): { readonly project: string; readonly title: string; readonly note: string } | null => {
  if (typeof raw !== "object" || raw === null) return null;
  const { project, title, note } = raw as Record<string, unknown>;
  if (typeof project !== "string" || !PROJECT_ID.test(project)) return null;
  if (
    typeof title !== "string" ||
    title.trim() === "" ||
    title.trim().length > SHARE_TITLE_LENGTH
  ) {
    return null;
  }
  if (typeof note !== "string" || note.trim().length > SHARE_NOTE_LENGTH) return null;
  return { project, title: title.trim(), note: note.trim() };
};

/** One of the person's own live projects, put on the team's shelf for everyone on the team to open. */
export const shareLayer = HttpRouter.add(
  "POST",
  TEAM_SHARE_ROUTE,
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const asked = shareRequest(yield* request.json.pipe(Effect.orElseSucceed(() => null)));
    if (asked === null) return refusal(400, "bad_request");
    return respond(yield* askTeam("/desk/share", asked));
  }),
);

/** Taken back off the shelf by the person whose project it is. */
export const unshareLayer = HttpRouter.add(
  "POST",
  TEAM_UNSHARE_ROUTE,
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const raw = yield* request.json.pipe(Effect.orElseSucceed(() => null));
    const project =
      typeof raw === "object" && raw !== null ? (raw as { project?: unknown }).project : null;
    if (typeof project !== "string" || !PROJECT_ID.test(project))
      return refusal(400, "bad_request");
    return respond(yield* askTeam("/desk/unshare", { project }));
  }),
);
