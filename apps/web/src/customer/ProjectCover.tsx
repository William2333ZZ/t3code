import { ThreadId } from "@t3tools/contracts";
import { useGT, useMessages } from "gt-react";
import { useEffect, useRef, useState } from "react";

import { useAssetUrlState } from "../assets/assetUrls";
import { observeResize } from "../lib/observeResize";
import { cn, isWindowsPlatform } from "../lib/utils";
import { useProject } from "../state/entities";
import { projectEnvironment } from "../state/projects";
import { useEnvironmentQuery } from "../state/query";
import type { CustomerProject } from "./customerProjects.logic";
import type { OpsEmployee, OpsTask } from "./opsOverview.logic";
import { taskNow } from "./projectBackstage.logic";
import { TaskHolder } from "./TeamProgress";
import type { FaceProject } from "@t3tools/client-runtime/supersteward/teamProjects";

const PAGE_WIDTH = 1280;
// A cover is 16:10, so a page drawn 1280 wide shows its first 800.
const PAGE_HEIGHT = 800;
/** The page an agent writes for a site with no build step. */
const PAGE_FILE = "index.html";

const FRAME = "relative aspect-16/10 overflow-hidden rounded-lg shadow-(--customer-shadow-card)";

/**
 * Whether a cover runs the page itself. Not on Windows: a screenful of covers is that many live
 * sites running at once, a game or a 3D scene among them, and the app's window there stopped
 * answering with them up. A cover there is the project's initial; the page opens when asked for.
 */
const LIVE_COVERS = typeof navigator === "undefined" || !isWindowsPlatform(navigator.platform);

/** The cover of something with no page to draw: its initial. */
function InitialCover({ title }: { title: string }) {
  return (
    <div className={cn(FRAME, "flex items-center justify-center bg-muted")}>
      <span
        aria-hidden="true"
        className="text-6xl leading-none font-semibold text-foreground/10 select-none"
      >
        {[...title.trim()][0]?.toUpperCase() ?? ""}
      </span>
    </div>
  );
}

/** A page itself, drawn at desktop width and shrunk to the cover; where covers do not run pages, its initial. */
export function PageThumbnail(props: { src: string; title: string }) {
  return LIVE_COVERS ? <LivePage src={props.src} /> : <InitialCover title={props.title} />;
}

function LivePage({ src }: { src: string }) {
  const gt = useGT();
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the page is drawn at desktop width and scaled to whatever width the grid gives the cover
  useEffect(() => {
    const frame = frameRef.current;
    if (frame === null) return;
    const fit = () => setScale(frame.clientWidth / PAGE_WIDTH);
    fit();
    return observeResize(frame, fit);
  }, []);
  return (
    <div ref={frameRef} className={cn(FRAME, "bg-white")}>
      {scale > 0 ? (
        <iframe
          src={src}
          title={gt("The page")}
          loading="lazy"
          tabIndex={-1}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 origin-top-left border-0"
          style={{ width: PAGE_WIDTH, height: PAGE_HEIGHT, transform: `scale(${scale})` }}
          // oxlint-disable-next-line react/iframe-missing-sandbox -- the page is served from another origin than the app, so its own origin gives it nothing of the app's; without it the page's scripts and styles do not load
          sandbox="allow-scripts allow-same-origin"
        />
      ) : null}
    </div>
  );
}

/** The page a project's own folder holds, when its agent wrote one there and it is `wanted`. */
function useFolderPage(project: CustomerProject, wanted: boolean): string | null {
  const messages = useMessages();
  const cwd = useProject(wanted ? project.projectRef : null)?.workspaceRoot ?? null;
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

export interface CoverPage {
  /** `live` is the published site; `draft` is a page made on this computer. */
  readonly kind: "live" | "draft";
  readonly src: string;
  /** Changes when the page should be loaded again. */
  readonly version: string;
}

/**
 * The page a project has to show: its live site, else the page its own folder holds. A team
 * project's folder is its source on a workstation, whose index.html is the build's entry, not a page.
 */
export function useCoverPage(project: FaceProject): CoverPage | null {
  const { team } = project;
  const folder = useFolderPage(project, team === null);
  if (team?.address) {
    return { kind: "live", src: team.address, version: team.publishedAt ?? "" };
  }
  return folder === null ? null : { kind: "draft", src: folder, version: "" };
}

/**
 * The top of a project's card: its page when it has one, else who on the team has it in hand and
 * what they are making, else its initial.
 */
export function ProjectCover(props: {
  title: string;
  page: CoverPage | null;
  /** The request the card speaks for, when the team holds the project. */
  task: OpsTask | null;
  employees: ReadonlyArray<OpsEmployee>;
  base: string;
}) {
  const messages = useMessages();
  const { page, task } = props;
  if (page !== null && LIVE_COVERS) {
    return <PageThumbnail key={`${page.src}@${page.version}`} src={page.src} title={props.title} />;
  }
  const now = task === null ? null : taskNow(task, messages);
  if (task !== null && now !== null && now.tone !== "done" && now.tone !== "dropped") {
    const holder =
      now.who === null ? undefined : props.employees.find((entry) => entry.name === now.who);
    return (
      <div className={cn(FRAME, "flex flex-col items-center justify-center gap-2.5 bg-muted px-6")}>
        <TaskHolder
          base={props.base}
          employee={holder}
          label={now.who}
          tone={now.tone}
          seed={holder?.id ?? task.id}
          size={48}
          surface
        />
        <span className="line-clamp-2 text-center text-(length:--customer-note)/4.5 text-muted-foreground">
          {task.title}
        </span>
      </div>
    );
  }
  return <InitialCover title={props.title} />;
}
