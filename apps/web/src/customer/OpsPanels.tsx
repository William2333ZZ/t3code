import { Link } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import { ArrowUpRightIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Tooltip, TooltipPopup, TooltipTrigger } from "../components/ui/tooltip";
import { cn } from "../lib/utils";
import { formatElapsedDurationLabel } from "../timestampFormat";
import { OpsCompanion } from "./OpsCompanion";
import { HOME_COLUMN, HOME_PAGE, HomeHeading, HomeStart } from "./CustomerHome";
import { PROJECT_SHELF } from "./CustomerProjectCard";
import { button, CARD, EMPTY, FIELD, LIST, MORE } from "./looks";
import {
  lastFinished,
  movingAlong,
  needsYou,
  opsEmployeeBusy,
  projectStatus,
  projectsByStatus,
  type NeedsYou,
  type OpsEmployee,
  type OpsOverview,
  type OpsProject,
  type OpsProjectStatus,
} from "./opsOverview.logic";
import { connectOps, disconnectOps, dropOpsTask, type OpsState } from "./opsSource";
import { ProjectCover } from "./ProjectCover";
import { RemoveProject } from "./RemoveProject";
import { TaskBar } from "./TeamProgress";
import { useFaceProjects, useNowMs } from "./useFaceData";

const HOME_NEEDS_COUNT = 5;
const HOME_PROJECT_COUNT = 8;

function SectionTitle(props: { title: ReactNode; note?: ReactNode; more?: ReactNode }) {
  return (
    <div className="flex items-baseline gap-2">
      <h2 className="text-base font-semibold">{props.title}</h2>
      {props.note ? (
        <span className="text-(length:--customer-note) text-muted-foreground">{props.note}</span>
      ) : null}
      <span className="flex-1" />
      {props.more}
    </div>
  );
}

/** Asks for a console link once and spends it for a token the app keeps. */
export function OpsConnectCard(props: { lost?: boolean }) {
  const gt = useGT();
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const connect = async () => {
    setBusy(true);
    setFailed(false);
    const connected = await connectOps(link).then(
      () => true,
      () => false,
    );
    setBusy(false);
    if (connected) setLink("");
    else setFailed(true);
  };
  return (
    <div className={cn(CARD, "flex flex-col gap-3 p-5")}>
      <div>
        <div className="text-(length:--customer-body) font-semibold">
          {props.lost ? (
            <T>The operations data stopped answering</T>
          ) : (
            <T>Connect your team's operations</T>
          )}
        </div>
        <div className="text-(length:--customer-note) text-muted-foreground">
          {props.lost ? (
            <T>The sign-in may have run out. Paste a new console link from your service.</T>
          ) : (
            <T>
              Paste the console link your SuperSteward service gave you. Requests, customers, checks
              and launches then show here.
            </T>
          )}
        </div>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void connect();
        }}
      >
        <input
          value={link}
          onChange={(event) => setLink(event.target.value)}
          placeholder="https://…/ops/enter/…"
          aria-label={gt("Console link")}
          className={cn(FIELD, "flex-1")}
        />
        <button
          type="submit"
          disabled={busy || link.trim() === ""}
          className={cn(button("ink"), "h-9")}
        >
          <T context="button: connect to the operations data">Connect</T>
        </button>
      </form>
      {failed ? (
        <div className="text-(length:--customer-note) text-error-foreground">
          <T>
            That link did not work. Links open once and run out after a while; ask for a new one.
          </T>
        </div>
      ) : null}
    </div>
  );
}

function useGreeting(): string {
  const gt = useGT();
  const hour = new Date(useNowMs()).getHours();
  if (hour < 5 || hour >= 18) return gt("Good evening.");
  if (hour < 12) return gt("Good morning.");
  return gt("Good afternoon.");
}

/** A project of the service as the t3 project of the same name, when one is open here. */
function useLocalProject(name: string) {
  const { projects } = useFaceProjects();
  // The service names a project by its repository; here it goes by the title the customer gave it.
  return (
    projects.find((project) => project.team?.name === name) ??
    projects.find((project) => project.title === name) ??
    null
  );
}

function NeedsYouRow(props: { item: NeedsYou }) {
  const gt = useGT();
  const messages = useMessages();
  const { item } = props;
  const local = useLocalProject(item.project);
  const nowMs = useNowMs();
  const [dismissing, setDismissing] = useState<"busy" | "failed" | null>(null);
  const since =
    item.kind === "stuck"
      ? item.since === null
        ? null
        : formatElapsedDurationLabel(item.since, nowMs, messages)
      : gt("{minutes} min", { minutes: item.minutes });
  const body = (
    <>
      <span aria-hidden="true" className="size-1.75 shrink-0 rounded-full bg-warning" />
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">
          {local?.title ?? item.project}
          {item.title ? `：${item.title}` : ""}
        </div>
        <div className="truncate text-(length:--customer-note) text-muted-foreground">
          <span className="font-medium text-warning-foreground">
            {item.kind === "stuck"
              ? gt("Stuck", { $context: "badge: work failed and needs a person" })
              : gt("Customer waiting")}
          </span>
          {" · "}
          {item.kind === "stuck"
            ? (item.reason ?? gt("It did not go through"))
            : item.customer
              ? gt("{customer} is waiting, number {place} in line", {
                  customer: item.customer,
                  place: item.place,
                })
              : gt("Number {place} in line", { place: item.place })}
        </div>
      </div>
      {since ? (
        <span className="shrink-0 text-(length:--customer-note) text-muted-foreground tabular-nums">
          {since}
        </span>
      ) : null}
    </>
  );
  // The whole row opens the conversation the request came from; one not open in this app only reads.
  const row =
    local === null ? (
      <div className="flex min-w-0 flex-1 items-center gap-3 py-3">{body}</div>
    ) : (
      <Link
        to="/c/$environmentId/$projectId"
        params={local.projectRef}
        search={
          item.thread === null ? { view: "backstage" } : { view: "backstage", thread: item.thread }
        }
        className="-mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-3 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        data-testid="needs-you-row"
      >
        {body}
      </Link>
    );
  const putDown =
    item.kind !== "stuck"
      ? null
      : item.task !== null
        ? { task: item.task }
        : item.pull !== null
          ? { pull: item.pull }
          : null;
  return (
    <div className="flex items-center gap-3">
      {row}
      {putDown === null ? null : (
        <button
          type="button"
          disabled={dismissing === "busy"}
          onClick={() => {
            setDismissing("busy");
            dropOpsTask(putDown).catch(() => setDismissing("failed"));
          }}
          className="shrink-0 cursor-pointer rounded-sm text-(length:--customer-note) text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:opacity-50"
          data-testid="needs-you-dismiss"
        >
          {dismissing === "failed"
            ? gt("Did not work, try again")
            : gt("Dismiss", {
                $context: "button: stop showing a failed request as needing a look",
              })}
        </button>
      )}
    </div>
  );
}

export function NeedsYouList(props: { items: ReadonlyArray<NeedsYou> }) {
  return (
    <div className={LIST}>
      {props.items.length === 0 ? (
        <div className="py-3.5 text-muted-foreground">
          <T>Nothing needs you. Everything under way is moving.</T>
        </div>
      ) : (
        props.items.map((item) => <NeedsYouRow key={item.key} item={item} />)
      )}
    </div>
  );
}

function useStatusLabel(): Record<OpsProjectStatus, string> {
  const gt = useGT();
  return {
    stuck: gt("Stuck, needs you"),
    queued: gt("Waiting its turn"),
    working: gt("Being made"),
    checking: gt("Being checked"),
    live: gt("Live"),
    quiet: gt("Quiet"),
  };
}

/** One project of the service: its page, or who has it in hand, then its name and how it stands. */
function OpsProjectCard(props: {
  base: string;
  overview: OpsOverview;
  project: OpsProject;
  onDelete?: (() => void) | undefined;
}) {
  const gt = useGT();
  const labels = useStatusLabel();
  const { project } = props;
  const { status, task } = projectStatus(props.overview, project);
  const recent = lastFinished(props.overview, project);
  const address = project.environment?.serving ? project.environment.address : null;
  const local = useLocalProject(project.name);
  const head = (
    <>
      {/* The cover would hide a ring drawn on the link, so the ring lies over the cover. */}
      <div className="relative transition-opacity duration-150 group-hover:opacity-90 after:pointer-events-none after:absolute after:inset-0 after:rounded-lg group-focus-visible:after:ring-2 group-focus-visible:after:ring-ring group-focus-visible:after:ring-inset">
        <ProjectCover
          title={project.name}
          page={
            address
              ? { kind: "live", src: address, version: project.environment?.published_at ?? "" }
              : null
          }
          task={task}
          employees={props.overview.employees}
          base={props.base}
        />
      </div>
      <div className="mt-2.75 flex items-baseline gap-2 px-0.5">
        <span className="min-w-0 flex-1 truncate text-sm/5 font-semibold">{project.name}</span>
        <span className="max-w-2/5 shrink-0 truncate text-xs text-muted-foreground">
          {project.customers.length > 0 ? project.customers.join("、") : <T>No customer yet</T>}
        </span>
      </div>
      <div className="mt-0.5 flex items-center gap-1.75 px-0.5 text-(length:--customer-note) text-muted-foreground">
        {status === "stuck" ? (
          <span aria-hidden="true" className="size-1.75 shrink-0 rounded-full bg-warning" />
        ) : task !== null ? (
          <TaskBar task={task} className="w-10 shrink-0" />
        ) : status === "live" ? (
          <span aria-hidden="true" className="size-1.75 shrink-0 rounded-full bg-success" />
        ) : null}
        <span className="min-w-0 truncate">
          <span className={status === "stuck" ? "font-medium text-warning-foreground" : undefined}>
            {labels[status]}
          </span>
          {task?.summary ? ` · ${task.summary}` : ""}
        </span>
      </div>
      {task === null && recent !== null ? (
        <div className="mt-0.5 truncate px-0.5 text-(length:--customer-note) text-muted-foreground">
          {gt("Last: {title}, {summary}", { title: recent.title, summary: recent.summary ?? "" })}
        </div>
      ) : null}
    </>
  );
  // The card opens the project's conversations where it is open in this app; else its site, if it has one.
  const opening = "group flex min-w-0 flex-col outline-none";
  return (
    <div className="flex min-w-0 flex-col" data-testid="ops-project-card" data-status={status}>
      {local !== null ? (
        <Link
          to="/c/$environmentId/$projectId"
          params={local.projectRef}
          search={{ view: "backstage" }}
          className={opening}
          data-testid="ops-project-open"
        >
          {head}
        </Link>
      ) : address ? (
        <a href={address} target="_blank" rel="noreferrer" className={opening}>
          {head}
        </a>
      ) : (
        head
      )}
      {address ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <a
                href={address}
                target="_blank"
                rel="noreferrer"
                className="mt-0.5 flex items-center gap-0.5 self-start px-0.5 text-(length:--customer-note) text-muted-foreground underline decoration-foreground/20 underline-offset-3 hover:text-foreground"
              />
            }
          >
            <T>Open the site</T>
            <ArrowUpRightIcon aria-hidden="true" className="size-3.5" />
          </TooltipTrigger>
          <TooltipPopup side="bottom">{address.replace(/^https?:\/\//, "")}</TooltipPopup>
        </Tooltip>
      ) : null}
      {props.onDelete ? (
        <button
          type="button"
          onClick={props.onDelete}
          className="mt-0.5 self-start rounded-sm px-0.5 text-(length:--customer-note) text-muted-foreground underline decoration-foreground/20 underline-offset-3 outline-none hover:text-error-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          data-testid="ops-project-delete"
        >
          <T context="button on a project card: delete this project for good">Delete</T>
        </button>
      ) : null}
    </div>
  );
}

export function OpsProjectGrid(props: {
  base: string;
  overview: OpsOverview;
  limit?: number;
  /** A manager's page: each project can be deleted from its card. */
  manage?: boolean;
}) {
  const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(null);
  const shown = projectsByStatus(props.overview).slice(0, props.limit);
  if (shown.length === 0) {
    return (
      <div className={EMPTY}>
        <T>No projects yet.</T>
      </div>
    );
  }
  return (
    <div className={PROJECT_SHELF}>
      {shown.map((project) => (
        <OpsProjectCard
          key={project.name}
          base={props.base}
          overview={props.overview}
          project={project}
          onDelete={
            props.manage && project.id
              ? () => setDeleting({ id: project.id ?? "", name: project.name })
              : undefined
          }
        />
      ))}
      {props.manage ? <RemoveProject project={deleting} onDone={() => setDeleting(null)} /> : null}
    </div>
  );
}

function useRoleLabel(): (role: string) => string {
  const gt = useGT();
  return (role) =>
    role === "reviewer"
      ? gt("Checks the work")
      : role === "desk"
        ? gt("Front desk")
        : gt("Engineer", { $context: "an employee who writes the software" });
}

/** What an employee is doing, in a word, for when the service does not say what on. */
function useEmployeeStateLabel(): (state: OpsEmployee["state"]) => string {
  const gt = useGT();
  return (state) => {
    switch (state) {
      case "making":
      case "busy":
        return gt("Working", { $context: "an employee's state: doing a piece of work" });
      case "fixing":
        return gt("Fixing", { $context: "an employee's state: fixing what a check found" });
      case "awaiting":
        return gt("Waiting for an answer", { $context: "an employee's state" });
      case "verifying":
        return gt("Checking", { $context: "an employee's state: checking someone's work" });
      case "paused":
        return gt("Paused", { $context: "an employee's state" });
      case "down":
        return gt("Offline", { $context: "an employee's state: its workstation is not running" });
      default:
        return gt("Free");
    }
  };
}

function TeamRow(props: { base: string; employee: OpsEmployee }) {
  const roleLabel = useRoleLabel();
  const stateLabel = useEmployeeStateLabel();
  const { employee } = props;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <OpsCompanion base={props.base} employee={employee} size={40} tile="fill" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-1.5">
          <span className="truncate font-semibold">{employee.name}</span>
          <span className="shrink-0 text-xs text-muted-foreground">{roleLabel(employee.role)}</span>
        </div>
        <div className="truncate text-(length:--customer-note) text-muted-foreground">
          {employee.doing ?? stateLabel(employee.state)}
        </div>
      </div>
    </div>
  );
}

/** The operator's first screen, from the service: how things stand, what needs them, the team and projects. */
export function OpsHome(props: { state: Extract<OpsState, { status: "ready" | "lost" }> }) {
  const gt = useGT();
  const greeting = useGreeting();
  const [prompt, setPrompt] = useState("");
  const { overview } = props.state;
  if (overview === null) return <OpsConnectCard lost />;
  const items = needsYou(overview);
  const moving = movingAlong(overview);
  const busy = overview.employees.filter((employee) => opsEmployeeBusy(employee.state)).length;
  const free = overview.employees.length - busy;
  return (
    <main className={HOME_PAGE}>
      <HomeHeading
        note={gt("{merged} launched today. {busy} of the team busy, {free} free.", {
          merged: overview.counters.merged_today,
          busy,
          free,
        })}
      >
        {greeting}{" "}
        {items.length > 0
          ? moving > 0
            ? gt(
                "{needYou, plural, =1 {1 thing needs you} other {{needYou} things need you}}, {moving} more moving along.",
                { needYou: items.length, moving },
              )
            : gt("{needYou, plural, =1 {1 thing needs you.} other {{needYou} things need you.}}", {
                needYou: items.length,
              })
          : moving > 0
            ? gt("Nothing needs you; {moving} moving along.", { moving })
            : gt("Nothing needs you, and nothing is under way.")}
      </HomeHeading>
      <HomeStart
        prompt={prompt}
        onPrompt={setPrompt}
        placeholder={gt("Ask the team, or start a project for a customer.")}
      />
      <div className={cn(HOME_COLUMN, "mt-11.5 gap-10")}>
        {props.state.status === "lost" ? <OpsConnectCard lost /> : null}
        <section className="flex flex-col gap-3">
          <SectionTitle
            title={<T>Needs you</T>}
            note={items.length > 1 ? <T>Most urgent first</T> : null}
            more={
              items.length > HOME_NEEDS_COUNT ? (
                <Link to="/c/attention" className={MORE}>
                  {gt("All {count} ›", { count: items.length })}
                </Link>
              ) : null
            }
          />
          <NeedsYouList items={items.slice(0, HOME_NEEDS_COUNT)} />
        </section>
        <section className="flex flex-col gap-3.5">
          <SectionTitle
            title={<T>Team</T>}
            more={
              <Link to="/c/team" className={MORE}>
                {gt("All ›")}
              </Link>
            }
          />
          <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-x-5 gap-y-4">
            {overview.employees.map((employee) => (
              <TeamRow key={employee.id} base={props.state.base} employee={employee} />
            ))}
          </div>
        </section>
        <section className="flex flex-col gap-3.5">
          <SectionTitle
            title={<T>All projects</T>}
            more={
              overview.projects.length > HOME_PROJECT_COUNT ? (
                <Link to="/c/projects" className={MORE}>
                  {gt("All {count} ›", { count: overview.projects.length })}
                </Link>
              ) : null
            }
          />
          <OpsProjectGrid base={props.state.base} overview={overview} limit={HOME_PROJECT_COUNT} />
        </section>
        <button
          type="button"
          onClick={disconnectOps}
          className="cursor-pointer self-start text-xs text-muted-foreground hover:text-foreground"
        >
          <T>Disconnect the operations data</T>
        </button>
      </div>
    </main>
  );
}
