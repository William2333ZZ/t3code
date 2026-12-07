import type {
  OpsOverview,
  OpsEmployeeState,
  OpsEmployee,
  OpsTask,
  OpsProject,
} from "@t3tools/client-runtime/supersteward/teamOverview";

export type {
  OpsOverview,
  OpsEmployeeState,
  OpsEmployee,
  OpsQueued,
  OpsTask,
  OpsRelease,
  OpsProject,
  OpsConnection,
  OpsAttention,
} from "@t3tools/client-runtime/supersteward/teamOverview";

/** A customer kept waiting this long without anyone on their request is something to look at. */
const CUSTOMER_WAIT_MINUTES = 30;

export type NeedsYou =
  | {
      readonly kind: "stuck";
      readonly key: string;
      readonly project: string;
      readonly title: string | null;
      readonly reason: string | null;
      readonly since: string | null;
      /** The failed request itself, when it is one; a check that gave up has none. */
      readonly task: string | null;
      /** The change itself, when no request stands behind it; it can be put down like a request. */
      readonly pull: string | null;
      /** The front desk conversation the request came from, when the service knows it. */
      readonly thread: string | null;
    }
  | {
      readonly kind: "customer-waiting";
      readonly key: string;
      readonly project: string;
      readonly title: string;
      readonly customer: string | null;
      readonly minutes: number;
      readonly place: number;
      readonly thread: string | null;
    };

/** What needs a person, stuck work first, then the customers kept waiting longest. */
export function needsYou(overview: OpsOverview): ReadonlyArray<NeedsYou> {
  const threadOf = (task: string | null) =>
    overview.tasks.find((known) => known.id === task)?.desk_thread ?? null;
  const stuck = overview.attention.map((item, index): NeedsYou => ({
    kind: "stuck",
    key: `stuck:${item.task ?? item.pull ?? `${item.project}:${index}`}`,
    project: item.project,
    title: item.title,
    reason: item.reason,
    since: item.since,
    task: item.task,
    pull: item.pull ?? null,
    thread: threadOf(item.task),
  }));
  const waiting = overview.queue
    .filter((item) => (item.waiting_minutes ?? 0) >= CUSTOMER_WAIT_MINUTES)
    .toSorted((left, right) => (right.waiting_minutes ?? 0) - (left.waiting_minutes ?? 0))
    .map((item): NeedsYou => ({
      kind: "customer-waiting",
      key: `waiting:${item.id}`,
      project: item.project,
      title: item.title,
      customer: item.customer,
      minutes: item.waiting_minutes ?? 0,
      place: item.place,
      thread: threadOf(item.id),
    }));
  return [...stuck, ...waiting];
}

/** Requests under way that nobody has to look at: asked for, being made or being checked. */
export function movingAlong(overview: OpsOverview): number {
  const needing = new Set(needsYou(overview).map((item) => item.key));
  return overview.tasks.filter(
    (task) =>
      (task.state === "queued" || task.state === "working" || task.state === "verifying") &&
      !needing.has(`stuck:${task.id}`) &&
      !needing.has(`waiting:${task.id}`),
  ).length;
}

export type OpsProjectStatus = "stuck" | "queued" | "working" | "checking" | "live" | "quiet";

/**
 * A project's state in one word and the request behind it: what is stuck, else what is being
 * checked, made or waiting, else whether it is live.
 */
export function projectStatus(
  overview: OpsOverview,
  project: OpsProject,
): { readonly status: OpsProjectStatus; readonly task: OpsTask | null } {
  const mine = overview.tasks.filter((task) => task.project === project.name);
  const first = (state: OpsTask["state"]) => mine.find((task) => task.state === state) ?? null;
  if (overview.attention.some((item) => item.project === project.name)) {
    return { status: "stuck", task: first("failed") };
  }
  for (const [state, status] of [
    ["verifying", "checking"],
    ["working", "working"],
    ["queued", "queued"],
  ] as const) {
    const task = first(state);
    if (task !== null) return { status, task };
  }
  return { status: project.environment?.serving ? "live" : "quiet", task: null };
}

const STATUS_ORDER: ReadonlyArray<OpsProjectStatus> = [
  "stuck",
  "checking",
  "working",
  "queued",
  "live",
  "quiet",
];

/** Projects with something going on first, in the order a person should look at them. */
export function projectsByStatus(overview: OpsOverview): ReadonlyArray<OpsProject> {
  const rank = (project: OpsProject) =>
    STATUS_ORDER.indexOf(projectStatus(overview, project).status);
  return overview.projects.toSorted((left, right) => rank(left) - rank(right));
}

/** The request of a project that finished last, merged or not. */
export function lastFinished(overview: OpsOverview, project: OpsProject): OpsTask | null {
  const finishedAt = (task: OpsTask) => Date.parse(task.at.merged ?? task.at.failed ?? "") || 0;
  return (
    overview.tasks
      .filter(
        (task) =>
          task.project === project.name && (task.state === "merged" || task.state === "failed"),
      )
      .toSorted((left, right) => finishedAt(right) - finishedAt(left))[0] ?? null
  );
}

export { opsEmployeeAnimation } from "@t3tools/client-runtime/supersteward/companionSheet";

/** Whether an employee is on something now. */
export function opsEmployeeBusy(state: OpsEmployeeState): boolean {
  return (
    state === "making" ||
    state === "fixing" ||
    state === "verifying" ||
    state === "busy" ||
    state === "awaiting"
  );
}

/**
 * The service and the one-time code in a console link, as a manager is sent it:
 * `https://host/ops/enter/<code>`. Only https: the token that comes back is a credential.
 */
export function parseOpsLink(
  link: string,
): { readonly base: string; readonly code: string } | null {
  const text = link.trim();
  if (!URL.canParse(text)) return null;
  const url = new URL(text);
  const match = /^\/ops\/(?:enter|token)\/([A-Za-z0-9_-]{1,128})$/.exec(url.pathname);
  // HTTPS everywhere in production; plain HTTP is accepted only on a loopback host for local gateways.
  const loopback =
    url.hostname === "127.0.0.1" || url.hostname === "localhost" || url.hostname === "[::1]";
  const allowed = url.protocol === "https:" || (url.protocol === "http:" && loopback);
  if (!allowed || match === null) return null;
  return { base: url.origin, code: match[1]! };
}

/**
 * The console link a manager's invitation carries, when it leads to `origin`, the team the person
 * just agreed to join; any page can open an invitation link, so one that leads elsewhere is dropped.
 */
export function consoleLinkOf(appLink: string, origin: string): string | null {
  if (!URL.canParse(appLink)) return null;
  const carried = new URL(appLink).searchParams.get("console");
  if (carried === null) return null;
  return parseOpsLink(carried)?.base === origin ? carried : null;
}

/**
 * The team members a home screen greets with, left to right: the front desk in the middle (it is
 * who you talk to), the others either side. Only those with a companion; at most five.
 */
export function opsHomeCrew(employees: ReadonlyArray<OpsEmployee>): ReadonlyArray<OpsEmployee> {
  const drawn = employees.filter((employee) => (employee.companion ?? "") !== "");
  const desk = drawn.find((employee) => employee.role === "desk");
  const others = drawn.filter((employee) => employee !== desk).slice(0, desk === undefined ? 5 : 4);
  if (desk === undefined) return others;
  const middle = Math.floor(others.length / 2);
  return [...others.slice(0, middle), desk, ...others.slice(middle)];
}
