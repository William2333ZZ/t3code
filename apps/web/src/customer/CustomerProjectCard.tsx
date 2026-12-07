import { Link } from "@tanstack/react-router";
import { T, useMessages } from "gt-react";

import { cn } from "../lib/utils";
import { useThreadDiscoveredPorts } from "../portDiscoveryState";
import { useEnvironment } from "../state/environments";
import { VIEW_ONLY_LABEL } from "./looks";
import { cardLine, projectTask } from "./projectBackstage.logic";
import { ProjectCover, useCoverPage } from "./ProjectCover";
import { TaskBar } from "./TeamProgress";
import { useTeamOverview } from "./teamSource";
import type { FaceProject } from "@t3tools/client-runtime/supersteward/teamProjects";
import { useNowMs } from "./useFaceData";

const DOT = "size-1.75 shrink-0 rounded-full";
/** Covers with a name and a line under each, wherever projects are listed. */
export const PROJECT_SHELF =
  "grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-x-5 gap-y-6.5";

/**
 * One project, the same in both faces: its page, its name, and one line on where it stands. The
 * operator's also names whose project it is and marks the ones that need them.
 */
export function CustomerProjectCard({
  project,
  showOwner = false,
  attention = false,
}: {
  project: FaceProject;
  showOwner?: boolean;
  /** Something in it waits for the operator looking at it. */
  attention?: boolean;
}) {
  const messages = useMessages();
  const now = useNowMs();
  const ops = useTeamOverview();
  const overview = ops.status === "ready" || ops.status === "lost" ? ops.overview : null;
  const { team } = project;
  const task = overview !== null && team !== null ? projectTask(overview.tasks, team.name) : null;
  const page = useCoverPage(project);
  // A page the front desk's own workstation serves is not the team's work, so it is no trial version.
  const desk =
    useEnvironment(project.latestThread.environmentId)?.serverConfig?.environment.employee?.role ===
    "desk";
  const ports = useThreadDiscoveredPorts({
    environmentId: project.latestThread.environmentId,
    threadId: project.latestThread.id,
  });
  const stand = cardLine(
    {
      status: project.status,
      updatedAt: project.updatedAt,
      task,
      live: page?.kind === "live" ? { publishedAt: team?.publishedAt ?? null } : null,
    },
    now,
    messages,
  );
  const turn = attention || stand.mark === "turn";
  // With nothing going on, the line says how the page is before how long ago it changed.
  const settled = !turn && (stand.mark === "live" || stand.mark === "none");
  const word =
    page?.kind === "live" ? (
      <T context="badge: the project's site is published and anyone with the link can open it">
        Live
      </T>
    ) : page?.kind === "draft" ? (
      <T context="badge: a page made on this computer, not published">Draft</T>
    ) : !desk && ports.length > 0 ? (
      <T context="badge: an early version of the customer's page, not published yet">
        Trial version
      </T>
    ) : null;
  return (
    <Link
      to="/c/$environmentId/$projectId"
      params={project.projectRef}
      className="group flex min-w-0 flex-col outline-none"
      data-testid="customer-project-card"
    >
      {/* The cover would hide a ring drawn on the link, so the ring lies over the cover. */}
      <div className="relative transition-opacity duration-150 group-hover:opacity-90 after:pointer-events-none after:absolute after:inset-0 after:rounded-lg group-focus-visible:after:ring-2 group-focus-visible:after:ring-ring group-focus-visible:after:ring-inset">
        <ProjectCover
          title={project.title}
          page={page}
          task={task}
          employees={overview?.employees ?? []}
          base={ops.status === "none" ? "" : ops.base}
        />
      </div>
      <div className="mt-2.75 flex items-baseline gap-2 px-0.5">
        <span className="min-w-0 flex-1 truncate text-sm/5 font-semibold">{project.title}</span>
        {project.viewOnly ? (
          <span className={VIEW_ONLY_LABEL}>
            <T context="label on a project someone was invited to look at: they can read it and cannot ask for changes">
              View only
            </T>
          </span>
        ) : null}
        {showOwner ? (
          <span className="max-w-2/5 shrink-0 truncate text-xs text-muted-foreground">
            {project.latestThread.owner ?? <T>No owner</T>}
          </span>
        ) : null}
      </div>
      <div
        className={cn(
          "mt-0.5 flex items-center gap-1.75 px-0.5 text-(length:--customer-note)",
          turn ? "font-medium text-warning-foreground" : "text-muted-foreground",
        )}
        data-mark={turn ? "turn" : stand.mark}
      >
        {turn ? (
          <span aria-hidden="true" className={cn(DOT, "bg-warning")} />
        ) : stand.mark === "bar" && task !== null ? (
          <TaskBar task={task} className="w-10 shrink-0" />
        ) : stand.mark === "busy" ? (
          <span aria-hidden="true" className={cn(DOT, "bg-foreground")} />
        ) : stand.mark === "live" ? (
          <span aria-hidden="true" className={cn(DOT, "bg-success")} />
        ) : null}
        <span className="min-w-0 truncate">
          {/* Ink, not orange: a note to read is not a question waiting on them. */}
          {project.fresh && !turn ? (
            <span className="font-medium text-foreground" data-testid="customer-project-fresh">
              <T context="mark on a project card: its conversation has a message the person has not opened">
                New message
              </T>
              {" · "}
            </span>
          ) : null}
          {settled && word !== null ? (
            <>
              {word}
              {" · "}
            </>
          ) : null}
          {stand.line}
        </span>
      </div>
    </Link>
  );
}
