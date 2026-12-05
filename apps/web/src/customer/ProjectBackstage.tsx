import { Link } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";

import { cn } from "../lib/utils";
import { useEnvironment } from "../state/environments";
import { formatRelativeTimeLabel } from "../timestampFormat";
import type { CustomerProject } from "./customerProjects.logic";
import { LINK, LIST } from "./looks";
import type { OpsOverview, OpsTask } from "./opsOverview.logic";
import { taskSteps, versionLine, type StepState } from "./projectBackstage.logic";
import { standingOf } from "./taskTimeline.logic";
import type { TeamProject } from "@t3tools/client-runtime/supersteward/teamProjects";
import { useNowMs } from "./useFaceData";

// Ink is the step someone is on, green the ones behind it. A step a try stopped at is orange only
// while it waits for a decision; once the request was left or done again it is grey like the rest.
const BAR: Record<Exclude<StepState, "failed">, string> = {
  done: "bg-success",
  active: "bg-foreground",
  pending: "bg-foreground/10",
};

function TaskLife(props: { task: OpsTask; nowMs: number }) {
  const messages = useMessages();
  const steps = taskSteps(props.task, props.nowMs, messages);
  const asking = standingOf(props.task) === "asking";
  const stopped = asking ? "text-warning-foreground" : "text-muted-foreground";
  return (
    <li className="flex flex-col gap-2.5 py-3.5">
      <div className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate font-semibold">{props.task.title}</span>
        {props.task.at.queued ? (
          <span className="shrink-0 text-xs text-muted-foreground">
            {formatRelativeTimeLabel(props.task.at.queued, props.nowMs, messages)}
          </span>
        ) : null}
      </div>
      <ol className="grid grid-cols-6 gap-1.5">
        {steps.map((step) => (
          <li key={step.key} className="flex min-w-0 flex-col gap-1">
            <span
              className={cn(
                "h-0.75 rounded-full",
                step.state === "failed"
                  ? asking
                    ? "bg-warning"
                    : "bg-muted-foreground/35"
                  : BAR[step.state],
              )}
            />
            <span
              className={cn(
                "truncate text-xs",
                step.state === "pending" ? "text-muted-foreground" : "text-foreground",
              )}
            >
              {step.label}
            </span>
            {step.detail ? (
              <span
                className={cn(
                  "truncate text-2xs",
                  step.state === "failed" ? stopped : "text-muted-foreground",
                )}
              >
                {step.detail}
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      {props.task.state === "failed" && props.task.reason ? (
        <div className={cn("text-xs", stopped)}>{props.task.reason}</div>
      ) : null}
    </li>
  );
}

function MemberLink(props: { member: CustomerProject }) {
  const gt = useGT();
  const employee = useEnvironment(props.member.projectRef.environmentId)?.serverConfig?.environment
    .employee;
  return (
    <Link
      to="/c/$environmentId/$projectId"
      params={props.member.projectRef}
      search={{ view: "backstage" }}
      className="flex h-7 items-center rounded-full px-3 text-(length:--customer-note) shadow-(--customer-shadow-line) outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      {employee
        ? gt("{name}'s conversation", { name: employee.name })
        : gt("Conversation on this computer")}
    </Link>
  );
}

function Section(props: { title: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-(length:--customer-note) font-semibold text-muted-foreground">
        {props.title}
      </h3>
      {props.children}
    </section>
  );
}

/**
 * Behind a project: every request's way through the team, the versions that went live, its
 * documents, and the employees' own conversations about it, from what the team's service records.
 */
export function ProjectBackstage(props: {
  team: TeamProject;
  overview: OpsOverview;
  members: ReadonlyArray<CustomerProject>;
  /** The conversation open in front, which needs no link. */
  current: CustomerProject["projectRef"];
}) {
  const messages = useMessages();
  const nowMs = useNowMs();
  const record = props.overview.projects.find((project) => project.name === props.team.name);
  const tasks = props.overview.tasks
    .filter((task) => task.project === props.team.name)
    .toSorted((left, right) => (right.at.queued ?? "").localeCompare(left.at.queued ?? ""));
  const versions = record?.versions ?? [];
  const docs = record?.documents?.docs ?? [];
  const others = props.members.filter(
    (member) =>
      member.projectRef.environmentId !== props.current.environmentId ||
      member.projectRef.projectId !== props.current.projectId,
  );
  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5.5 pt-4.5 pb-6"
      data-testid="project-backstage"
    >
      <div className="flex flex-col gap-0.5">
        <span className="text-xs text-muted-foreground">{props.team.name}</span>
        {props.team.address ? (
          <a
            href={props.team.address}
            target="_blank"
            rel="noreferrer"
            className={cn(LINK, "self-start truncate text-(length:--customer-note)")}
          >
            {props.team.address.replace(/^https?:\/\//, "")}
          </a>
        ) : (
          <span className="text-(length:--customer-note) text-muted-foreground">
            <T>Not published yet</T>
          </span>
        )}
      </div>
      <Section title={<T>Requests</T>}>
        {tasks.length === 0 ? (
          <span className="text-(length:--customer-note) text-muted-foreground">
            <T>Nothing has been handed to the team for this project yet.</T>
          </span>
        ) : (
          <ul className={LIST}>
            {tasks.map((task) => (
              <TaskLife key={task.id} task={task} nowMs={nowMs} />
            ))}
          </ul>
        )}
      </Section>
      {versions.length > 0 ? (
        <Section title={<T>Versions</T>}>
          <ul className={LIST}>
            {versions.map((release) => (
              <li
                key={release.version}
                className="flex items-center gap-3 py-2 text-(length:--customer-note)"
              >
                <span className="w-9 shrink-0 font-semibold">v{release.version}</span>
                <span className="min-w-0 flex-1 truncate">{versionLine(release, messages)}</span>
                <code className="shrink-0 text-xs text-muted-foreground">{release.commit}</code>
                <span className="w-24 shrink-0 text-right text-xs text-muted-foreground">
                  {formatRelativeTimeLabel(release.published_at, nowMs, messages)}
                </span>
                <span className="flex w-16 shrink-0 items-center justify-end gap-1.5 text-xs text-success-foreground">
                  {release.serving ? (
                    <>
                      <span aria-hidden="true" className="size-1.75 rounded-full bg-success" />
                      <T context="badge: this version is the one online now">Serving</T>
                    </>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {docs.length > 0 ? (
        <Section title={<T>Documents</T>}>
          <ul className={cn(LIST, "text-(length:--customer-note)")}>
            {docs.map((doc) => (
              <li key={doc.path} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1 truncate">{doc.path}</span>
                {doc.stale ? (
                  <span className="shrink-0 text-xs text-warning-foreground">
                    <T>may be out of date</T>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {others.length > 0 ? (
        <Section title={<T>The team's conversations</T>}>
          <div className="flex flex-wrap gap-2">
            {others.map((member) => (
              <MemberLink
                key={`${member.projectRef.environmentId}:${member.projectRef.projectId}`}
                member={member}
              />
            ))}
          </div>
        </Section>
      ) : null}
    </div>
  );
}
