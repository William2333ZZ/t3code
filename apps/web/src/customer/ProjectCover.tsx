import { ThreadId } from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import { useEffect, useRef, useState } from "react";

import { useAssetUrlState } from "../assets/assetUrls";
import { observeResize } from "../lib/observeResize";
import { cn } from "../lib/utils";
import { useProject } from "../state/entities";
import { projectEnvironment } from "../state/projects";
import { useEnvironmentQuery } from "../state/query";
import { customerHue } from "./CustomerAvatar";
import type { CustomerProject } from "./customerProjects.logic";
import { projectTask, taskNow } from "./projectBackstage.logic";
import { NOW_TONE, StepBar, TaskHolder } from "./TeamProgress";
import type { TeamProject } from "@t3tools/client-runtime/supersteward/teamProjects";
import { useTeamOverview } from "./teamSource";
import { useNowMs } from "./useFaceData";

const PAGE_WIDTH = 1280;
const COVER_HEIGHT = 144;
/** The page an agent writes for a site with no build step. */
const PAGE_FILE = "index.html";

/** A page itself, drawn at desktop width and shrunk to the card. */
function PageThumbnail({ src, badge }: { src: string; badge: React.ReactNode }) {
  const gt = useGT();
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the page is drawn at desktop width and scaled to whatever width the grid gives the card
  useEffect(() => {
    const frame = frameRef.current;
    if (frame === null) return;
    const fit = () => setScale(frame.clientWidth / PAGE_WIDTH);
    fit();
    return observeResize(frame, fit);
  }, []);
  return (
    <div ref={frameRef} className="relative h-36 overflow-hidden bg-white">
      {scale > 0 ? (
        <iframe
          src={src}
          title={gt("The page")}
          loading="lazy"
          tabIndex={-1}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 origin-top-left border-0"
          style={{
            width: PAGE_WIDTH,
            height: Math.ceil(COVER_HEIGHT / scale),
            transform: `scale(${scale})`,
          }}
          // oxlint-disable-next-line react/iframe-missing-sandbox -- the page is served from another origin than the app, so its own origin gives it nothing of the app's; without it the page's scripts and styles do not load
          sandbox="allow-scripts allow-same-origin"
        />
      ) : null}
      {badge}
    </div>
  );
}

function Badge(props: { tone: "live" | "draft"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full bg-card/95 px-2.5 py-0.5 text-xs font-medium shadow-(--customer-shadow-line)",
        props.tone === "live" ? "text-success-foreground" : "text-muted-foreground",
      )}
    >
      <span
        className={cn("size-1.5 rounded-full", props.tone === "live" ? "bg-success" : "bg-border")}
      />
      {props.children}
    </span>
  );
}

/** The page a project's own folder holds, when its agent wrote one there. */
function useFolderPage(project: CustomerProject): string | null {
  const messages = useMessages();
  const cwd = useProject(project.projectRef)?.workspaceRoot ?? null;
  const read = useEnvironmentQuery(
    cwd === null
      ? null
      : projectEnvironment.readFile({
          environmentId: project.projectRef.environmentId,
          input: { cwd, relativePath: PAGE_FILE },
        }),
    messages,
  );
  // A missing file is an error; `exists` is only ever false for an optional one.
  const exists = read.error === null && read.data != null && read.data.exists !== false;
  const url = useAssetUrlState(
    project.projectRef.environmentId,
    exists
      ? {
          _tag: "workspace-file",
          threadId: ThreadId.make(project.latestThread.id),
          path: PAGE_FILE,
        }
      : null,
  );
  return url._tag === "Success" ? url.url : null;
}

/** What the team is doing, or where the project stands, when there is no page to show yet. */
function WorkCover({ project, team }: { project: CustomerProject; team: TeamProject | null }) {
  const messages = useMessages();
  const nowMs = useNowMs();
  const ops = useTeamOverview();
  const overview = ops.status === "ready" || ops.status === "lost" ? ops.overview : null;
  const [main, tint] = customerHue(project.projectRef.projectId);
  const task = overview !== null && team !== null ? projectTask(overview.tasks, team.name) : null;
  const now = task === null ? null : taskNow(task, messages);
  const holder =
    now?.who && overview !== null
      ? overview.employees.find((entry) => entry.name === now.who)
      : undefined;
  const initial = [...project.title.trim()][0]?.toUpperCase() ?? "";
  return (
    <div
      className="relative flex h-36 items-center gap-3.5 overflow-hidden px-4"
      style={{ background: `linear-gradient(135deg, ${tint} 0%, #fff 85%)` }}
    >
      {task !== null && now !== null ? (
        <>
          {ops.status !== "none" && holder !== undefined ? (
            <TaskHolder
              base={ops.base}
              employee={holder}
              label={holder.name}
              tone={now.tone}
              seed={holder.id}
              size={52}
            />
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span
              className={cn(
                "truncate text-(length:--customer-note) font-medium",
                NOW_TONE[now.tone],
              )}
            >
              {now.line}
            </span>
            <span className="line-clamp-2 text-xs text-foreground/70">{task.title}</span>
            <StepBar task={task} nowMs={nowMs} />
          </div>
        </>
      ) : (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-2 -bottom-8 text-9xl leading-none font-bold opacity-15 select-none"
            style={{ color: main }}
          >
            {initial}
          </span>
          <span className="relative text-(length:--customer-note) font-medium text-foreground/70">
            {project.status === "working" ? (
              <T>Working on it</T>
            ) : project.status === "needs-answer" ? (
              <T>Waiting for your answer</T>
            ) : (
              <T>No page yet</T>
            )}
          </span>
        </>
      )}
    </div>
  );
}

function FolderOrWork({ project, team }: { project: CustomerProject; team: TeamProject | null }) {
  const page = useFolderPage(project);
  return page !== null ? (
    <PageThumbnail
      src={page}
      badge={
        <Badge tone="draft">
          <T context="badge: a page made on this computer, not published">Draft</T>
        </Badge>
      }
    />
  ) : (
    <WorkCover project={project} team={team} />
  );
}

/**
 * The top of a project's card: the live site when there is one, else what the team is doing with
 * it; only a project the team does not hold shows the page its folder holds.
 */
export function ProjectCover(props: { project: CustomerProject; team: TeamProject | null }) {
  return props.team?.address ? (
    <PageThumbnail
      key={`${props.team.address}@${props.team.publishedAt ?? ""}`}
      src={props.team.address}
      badge={
        <Badge tone="live">
          <T context="badge: the project's site is published and anyone with the link can open it">
            Live
          </T>
        </Badge>
      }
    />
  ) : props.team !== null ? (
    // A team project's folder is its source on a workstation: its index.html is the build's entry, not a page.
    <WorkCover project={props.project} team={props.team} />
  ) : (
    <FolderOrWork project={props.project} team={props.team} />
  );
}
