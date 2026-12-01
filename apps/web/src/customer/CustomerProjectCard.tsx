import { Link } from "@tanstack/react-router";
import { T, useMessages } from "gt-react";

import { cn } from "../lib/utils";
import { useThreadDiscoveredPorts } from "../portDiscoveryState";
import { useEnvironment } from "../state/environments";
import { customerStatusLine } from "./customerProjects.logic";
import { ProjectCover } from "./ProjectCover";
import type { FaceProject } from "@t3tools/client-runtime/supersteward/teamProjects";
import { useNowMs } from "./useFaceData";

const STATUS_TONE = {
  working: "text-info",
  "needs-answer": "text-warning-foreground",
  blocked: "text-warning-foreground",
  failed: "text-error-foreground",
  idle: "text-muted-foreground",
} as const;

/**
 * One project, the same card in both faces. The operator's also names whose project it is and
 * marks the ones that need them.
 */
export function CustomerProjectCard({
  project,
  showOwner = false,
  attention = null,
}: {
  project: FaceProject;
  showOwner?: boolean;
  attention?: "urgent" | "waiting" | null;
}) {
  const messages = useMessages();
  const now = useNowMs();
  // A page the front desk's own workstation serves is not the team's work, so it is no trial version.
  const desk =
    useEnvironment(project.latestThread.environmentId)?.serverConfig?.environment.employee?.role ===
    "desk";
  const ports = useThreadDiscoveredPorts({
    environmentId: project.latestThread.environmentId,
    threadId: project.latestThread.id,
  });
  const hasPreview = !desk && ports.length > 0;
  return (
    <Link
      to="/c/$environmentId/$projectId"
      params={project.projectRef}
      className="overflow-hidden rounded-2xl bg-card shadow-(--customer-shadow-line) transition-shadow hover:shadow-(--customer-shadow-card)"
      data-testid="customer-project-card"
    >
      <div className="relative">
        <ProjectCover project={project} team={project.team} />
        {attention !== null ? (
          <span
            className={cn(
              "absolute top-2.5 right-2.5 size-2.25 rounded-full ring-3 ring-card",
              attention === "urgent" ? "bg-error" : "bg-warning",
            )}
          />
        ) : null}
      </div>
      <div className="flex items-center gap-2 px-3.5 py-3">
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{project.title}</div>
          {showOwner ? (
            <div className="truncate text-(length:--customer-note) text-muted-foreground">
              {project.latestThread.owner ?? <T>No owner</T>}
            </div>
          ) : null}
          <div
            className={cn("truncate text-(length:--customer-note)", STATUS_TONE[project.status])}
          >
            {customerStatusLine(project, now, messages)}
          </div>
        </div>
        {hasPreview ? (
          <span className="inline-flex shrink-0 items-center gap-1.5 text-(length:--customer-note) text-warning-foreground">
            <span className="size-1.5 rounded-full bg-warning" />
            <T context="badge: an early version of the customer's page, not published yet">
              Trial version
            </T>
          </span>
        ) : null}
      </div>
    </Link>
  );
}
