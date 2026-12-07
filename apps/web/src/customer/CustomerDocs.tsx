import { ThreadId, type ScopedProjectRef } from "@t3tools/contracts";
import { T, useGT, Var } from "gt-react";
import { ChevronRightIcon, FileTextIcon, FolderIcon, GlobeIcon, ImageIcon } from "lucide-react";
import { Fragment, useEffect, useState, type ReactNode } from "react";

import { useAssetUrlState } from "../assets/assetUrls";
import { Button } from "../components/ui/button";
import ChatMarkdown from "../components/ChatMarkdown";
import {
  useProjectEntriesQuery,
  useProjectFileQuery,
} from "../components/files/projectFilesQueryState";
import { cn } from "../lib/utils";
import { useProject } from "../state/entities";
import { useFilesystemReadAccess } from "../state/filesystem";
import {
  DOCS_DIRECTORY,
  customerDocPaths,
  docTitle,
  docTree,
  type DocNode,
  hasDocsFolder,
  isDocImage,
  isDocPage,
  projectDocFiles,
  projectDocFolders,
} from "@t3tools/client-runtime/supersteward/customerDocs";
import { useCustomerFace } from "./customerFace";
import { blockNonWebLinks } from "./customerLinks";
import { DocHtmlPage } from "./DocHtmlPage";
import { EMPTY } from "./looks";
import { readTeamDoc, useDeskEnvironmentId, useTeamOverview, type TeamDoc } from "./teamSource";
import type { OpsConnection } from "./opsOverview.logic";
import { requestSecret } from "@t3tools/client-runtime/supersteward/secretRequest";
import { useFaceProjects } from "./useFaceData";

/** Which document is open, kept by whoever shows the documents so a link can point at one. */
interface DocChoice {
  readonly selected: string | null;
  readonly onSelect: (path: string) => void;
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="p-4">
      <div className={EMPTY}>{children}</div>
    </div>
  );
}

const indent = (depth: number) => ({ paddingLeft: `${0.5 + depth * 1}rem` });

function FileRow(props: { path: string; name: string; depth: number } & DocChoice) {
  const Icon = isDocImage(props.path)
    ? ImageIcon
    : isDocPage(props.path)
      ? GlobeIcon
      : FileTextIcon;
  return (
    <button
      type="button"
      style={indent(props.depth)}
      aria-current={props.path === props.selected ? "page" : undefined}
      className={cn(
        "flex cursor-pointer items-center gap-2 rounded-lg py-1.5 pr-2.5 text-left",
        props.path === props.selected ? "bg-muted font-semibold" : "hover:bg-muted/60",
      )}
      onClick={() => props.onSelect(props.path)}
    >
      <span aria-hidden className="w-3.5 shrink-0" />
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{props.name}</span>
    </button>
  );
}

function FolderRow(props: { name: string; depth: number; open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      style={indent(props.depth)}
      aria-expanded={props.open}
      className="flex cursor-pointer items-center gap-2 rounded-lg py-1.5 pr-2.5 text-left font-medium hover:bg-muted/60"
      onClick={props.onToggle}
    >
      <ChevronRightIcon
        aria-hidden
        className={cn("size-3.5 shrink-0 text-muted-foreground", props.open && "rotate-90")}
      />
      <FolderIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{props.name}</span>
    </button>
  );
}

/** The file tree beside the open document. */
function TreePane({ children }: { children: ReactNode }) {
  return (
    <nav className="flex w-60 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border p-2">
      <div className="flex items-center gap-2 px-2 pt-1 pb-1.5 text-xs font-medium text-muted-foreground">
        <FolderIcon aria-hidden className="size-3.5" />
        {DOCS_DIRECTORY}
      </div>
      {children}
    </nav>
  );
}

/** The open document, under the folders it sits in. */
function DocPage(props: {
  path: string | null;
  /** When the page last changed, where the team's record says. */
  updatedAt?: string | null;
  /** A web page fills the pane and scrolls itself. */
  page?: boolean;
  children: ReactNode;
}) {
  const changed = props.updatedAt ? new Date(props.updatedAt) : null;
  return (
    <article
      className={cn(
        "min-h-0 min-w-0 flex-1",
        props.page ? "flex flex-col" : "overflow-y-auto px-7 py-5",
      )}
      onClickCapture={blockNonWebLinks}
    >
      {props.path !== null ? (
        <div
          className={cn(
            "flex items-baseline gap-3 text-xs text-muted-foreground",
            props.page ? "border-b border-border px-7 py-2" : "mb-3",
          )}
        >
          <span className="min-w-0 flex-1 truncate">{props.path.split("/").join(" / ")}</span>
          {changed !== null && !Number.isNaN(changed.getTime()) ? (
            <span className="shrink-0" data-testid="doc-updated">
              <T context="when a document last changed; the time follows">
                Updated <Var>{changed.toLocaleString()}</Var>
              </T>
            </span>
          ) : null}
        </div>
      ) : null}
      {props.children}
    </article>
  );
}

function Picture({ src, path }: { src: string; path: string }) {
  return (
    <img
      src={src}
      alt={docTitle(path)}
      className="max-w-full rounded-lg border border-border bg-white"
    />
  );
}

/** A folder of the working copy's docs/, listed when it is opened. */
function DocsFolder(
  props: {
    environmentId: ScopedProjectRef["environmentId"];
    cwd: string;
    path: string;
    depth: number;
  } & DocChoice,
) {
  const listing = useProjectEntriesQuery(props.environmentId, props.cwd, props.path);
  const entries = listing.data?.entries ?? [];
  return (
    <>
      {projectDocFolders(entries).map((folder) => (
        <LocalFolder key={folder} {...props} path={folder} />
      ))}
      {projectDocFiles(entries).map((file) => (
        <FileRow
          key={file}
          path={file}
          name={docTitle(file)}
          depth={props.depth}
          selected={props.selected}
          onSelect={props.onSelect}
        />
      ))}
    </>
  );
}

function LocalFolder(props: Parameters<typeof DocsFolder>[0]) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <FolderRow
        name={docTitle(props.path)}
        depth={props.depth}
        open={open}
        onToggle={() => setOpen(!open)}
      />
      {open ? <DocsFolder {...props} depth={props.depth + 1} /> : null}
    </>
  );
}

function DocTreeNodes(
  props: {
    nodes: ReadonlyArray<DocNode>;
    depth: number;
    closed: ReadonlySet<string>;
    onToggle: (path: string) => void;
  } & DocChoice,
) {
  return props.nodes.map((node) =>
    node.kind === "file" ? (
      <FileRow
        key={node.path}
        path={node.path}
        name={node.name}
        depth={props.depth}
        selected={props.selected}
        onSelect={props.onSelect}
      />
    ) : (
      <Fragment key={node.path}>
        <FolderRow
          name={node.name}
          depth={props.depth}
          open={!props.closed.has(node.path)}
          onToggle={() => props.onToggle(node.path)}
        />
        {props.closed.has(node.path) ? null : (
          <DocTreeNodes {...props} nodes={node.children} depth={props.depth + 1} />
        )}
      </Fragment>
    ),
  );
}

function firstFile(nodes: ReadonlyArray<DocNode>): string | null {
  for (const node of nodes) {
    const found = node.kind === "file" ? node.path : firstFile(node.children);
    if (found !== null) return found;
  }
  return null;
}

/** A picture in the working copy, served like the page the project's card shows. */
function LocalPicture(props: {
  environmentId: ScopedProjectRef["environmentId"];
  threadId: string;
  path: string;
}) {
  const url = useAssetUrlState(props.environmentId, {
    _tag: "workspace-file",
    threadId: ThreadId.make(props.threadId),
    path: props.path,
  });
  return url._tag === "Success" ? (
    <Picture src={url.url} path={props.path} />
  ) : url._tag === "Failure" ? (
    <div className="text-muted-foreground">
      <T>The documents can't be read right now.</T>
    </div>
  ) : (
    <div className="text-muted-foreground">
      <T>Opening the document…</T>
    </div>
  );
}

/** The project's working copy on the machine, when the team keeps no record of it. */
function DocsReader(
  props: {
    environmentId: ScopedProjectRef["environmentId"];
    cwd: string;
    threadId: string;
  } & DocChoice,
) {
  const { environmentId, cwd } = props;
  const { face } = useCustomerFace();
  // A missing docs/ fails like any unreadable folder, so the root listing tells the two apart.
  const root = useProjectEntriesQuery(environmentId, cwd);
  const top = useProjectEntriesQuery(environmentId, cwd, DOCS_DIRECTORY);
  const selected = props.selected ?? projectDocFiles(top.data?.entries ?? [])[0] ?? null;
  const text = selected !== null && !isDocImage(selected) ? selected : null;
  const file = useProjectFileQuery(environmentId, cwd, text, text !== null);
  const page = text !== null && isDocPage(text) && file.data !== null ? file.data.contents : null;
  // The server's own words can carry paths and codes; members get a plain sentence.
  const failure = (error: string | null) =>
    face === "operator" && error ? error : <T>The documents can't be read right now.</T>;

  if (root.data !== null && !hasDocsFolder(root.data.entries)) {
    return (
      <Notice>
        <T>This project has no documents in its docs folder yet.</T>
      </Notice>
    );
  }
  if (root.error !== null || top.error !== null) {
    return <Notice>{failure(root.error ?? top.error)}</Notice>;
  }
  if (top.data === null) {
    return (
      <Notice>
        <T>Reading the docs folder…</T>
      </Notice>
    );
  }
  return (
    <div className="flex min-h-0 flex-1">
      <TreePane>
        <DocsFolder
          environmentId={environmentId}
          cwd={cwd}
          path={DOCS_DIRECTORY}
          depth={0}
          selected={selected}
          onSelect={props.onSelect}
        />
      </TreePane>
      <DocPage path={selected} page={page !== null}>
        {page !== null && selected !== null ? (
          <DocHtmlPage html={page} title={docTitle(selected)} />
        ) : selected === null ? (
          <div className="text-muted-foreground">
            <T>Pick a document on the left.</T>
          </div>
        ) : isDocImage(selected) ? (
          <LocalPicture environmentId={environmentId} threadId={props.threadId} path={selected} />
        ) : file.data !== null ? (
          <ChatMarkdown
            appearance="light"
            text={file.data.contents}
            cwd={undefined}
            isStreaming={false}
          />
        ) : file.error !== null ? (
          <div className="text-muted-foreground">{failure(file.error)}</div>
        ) : (
          <div className="text-muted-foreground">
            <T>Opening the document…</T>
          </div>
        )}
        {text !== null && file.data?.truncated ? (
          <div className="mt-3 text-(length:--customer-note) text-muted-foreground">
            <T>This document is long; only its beginning is shown.</T>
          </div>
        ) : null}
      </DocPage>
    </div>
  );
}

type TeamDocState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly doc: TeamDoc }
  | { readonly status: "failed" };

/** A team project's documents, as they are on its main branch, asked of the front desk. */
function TeamDocsReader(
  props: {
    deskEnvironmentId: ScopedProjectRef["environmentId"];
    project: string;
    paths: ReadonlyArray<string>;
    /** When each page last changed on the main branch, by path. */
    updated: ReadonlyMap<string, string>;
  } & DocChoice,
) {
  const tree = docTree(props.paths);
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const selected =
    props.selected !== null && props.paths.includes(props.selected)
      ? props.selected
      : firstFile(tree);
  const toggle = (path: string) => {
    const next = new Set(closed);
    if (!next.delete(path)) next.add(path);
    setClosed(next);
  };
  const [doc, setDoc] = useState<{
    path: string | null;
    /** The change of the page this reading is of. */
    stamp: string | null;
    state: TeamDocState;
  }>({
    path: null,
    stamp: null,
    state: { status: "loading" },
  });
  const stamp = selected === null ? null : (props.updated.get(selected) ?? null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the document is fetched from the team's service when another one is picked, and again when the open one changes there
  useEffect(() => {
    if (selected === null) return;
    let live = true;
    void readTeamDoc(props.deskEnvironmentId, props.project, selected).then((read) => {
      if (!live) return;
      setDoc({
        path: selected,
        stamp,
        state: read === null ? { status: "failed" } : { status: "ready", doc: read },
      });
    });
    return () => {
      live = false;
    };
  }, [props.deskEnvironmentId, props.project, selected, stamp]);
  const state: TeamDocState = doc.path === selected ? doc.state : { status: "loading" };
  const page =
    selected !== null &&
    isDocPage(selected) &&
    state.status === "ready" &&
    state.doc.kind === "text"
      ? state.doc.text
      : null;
  return (
    <div className="flex min-h-0 flex-1">
      <TreePane>
        <DocTreeNodes
          nodes={tree}
          depth={0}
          closed={closed}
          onToggle={toggle}
          selected={selected}
          onSelect={props.onSelect}
        />
      </TreePane>
      <DocPage path={selected} updatedAt={stamp} page={page !== null}>
        {page !== null && selected !== null ? (
          <DocHtmlPage html={page} title={docTitle(selected)} />
        ) : state.status === "ready" && selected !== null ? (
          state.doc.kind === "image" ? (
            <Picture src={state.doc.src} path={selected} />
          ) : (
            <ChatMarkdown
              appearance="light"
              text={state.doc.text}
              cwd={undefined}
              isStreaming={false}
            />
          )
        ) : state.status === "failed" ? (
          <div className="text-muted-foreground">
            <T>The documents can't be read right now.</T>
          </div>
        ) : (
          <div className="text-muted-foreground">
            <T>Opening the document…</T>
          </div>
        )}
      </DocPage>
    </div>
  );
}

/** The team project a listed project belongs to, with the documents on its main branch. */
function useTeamDocs(projectRef: ScopedProjectRef) {
  const { projects } = useFaceProjects();
  const ops = useTeamOverview();
  const desk = useDeskEnvironmentId();
  const overview = ops.status === "ready" || ops.status === "lost" ? ops.overview : null;
  const face = projects.find((project) =>
    project.members.some(
      (member) =>
        member.projectRef.environmentId === projectRef.environmentId &&
        member.projectRef.projectId === projectRef.projectId,
    ),
  );
  const team = face?.team ?? null;
  const record =
    team === null ? undefined : overview?.projects.find((project) => project.name === team.name);
  const { face: shownFace } = useCustomerFace();
  const docs = record?.documents?.docs ?? [];
  const all = docs.map((doc) => doc.path);
  const paths = shownFace === "operator" ? all : customerDocPaths(all);
  const updated = new Map(
    docs.flatMap((doc) => (doc.updated_at ? [[doc.path, doc.updated_at] as const] : [])),
  );
  return desk === null || team === null || paths.length === 0
    ? null
    : { desk, project: team.name, paths, updated };
}

/** The outside systems of the team project a listed project belongs to. */
function useTeamConnections(projectRef: ScopedProjectRef) {
  const { projects } = useFaceProjects();
  const ops = useTeamOverview();
  const overview = ops.status === "ready" || ops.status === "lost" ? ops.overview : null;
  const team = projects.find((project) =>
    project.members.some(
      (member) =>
        member.projectRef.environmentId === projectRef.environmentId &&
        member.projectRef.projectId === projectRef.projectId,
    ),
  )?.team;
  const record = team
    ? overview?.projects.find((project) => project.name === team.name)
    : undefined;
  return record?.connections?.length
    ? { project: record.name, connections: record.connections }
    : null;
}

// A connection that does not work waits for the reader to give it a key that does.
const CONNECTION_TONE: Record<string, string> = {
  ok: "bg-success",
  refused: "bg-warning",
  unreachable: "bg-warning",
};

/** The outside systems a project calls, how each stands, and where its key is given or changed. */
function ConnectionsStrip(props: { project: string; connections: ReadonlyArray<OpsConnection> }) {
  const gt = useGT();
  const said: Record<string, string> = {
    ok: gt("Connected"),
    refused: gt("Key refused"),
    unreachable: gt("Can't be reached"),
    answered: gt("Key given, not confirmed"),
    untested: gt("Key given, not tried yet"),
    no_key: gt("Waiting for its key"),
  };
  return (
    <section className="flex flex-col gap-1.5 border-b border-border px-4 py-3">
      <h2 className="text-xs font-medium text-muted-foreground">
        <T>Outside systems</T>
      </h2>
      {props.connections.map((connection) => (
        <div key={connection.name} className="flex items-center gap-2.5">
          <span
            aria-hidden
            className={cn(
              "size-2 shrink-0 rounded-full",
              CONNECTION_TONE[connection.status ?? ""] ?? "bg-border",
            )}
          />
          <span className="font-medium">{connection.name}</span>
          <span className="min-w-0 truncate text-(length:--customer-note) text-muted-foreground">
            {connection.host} · {said[connection.status ?? "no_key"] ?? connection.status}
          </span>
          <span className="flex-1" />
          <Button
            size="sm"
            variant="outline"
            onClick={() => requestSecret({ project: props.project, name: connection.name })}
          >
            {connection.has_key ? <T>Change key</T> : <T>Enter key</T>}
          </Button>
        </div>
      ))}
    </section>
  );
}

/**
 * A project's docs/ folder as a file tree beside the open document, read-only: from the team's
 * repository when the project is the team's work, else from the project's working copy on the
 * machine. Changes go through the conversation beside it.
 */
export function ProjectDocs(props: { projectRef: ScopedProjectRef; threadId: string } & DocChoice) {
  const { projectRef } = props;
  const project = useProject(projectRef);
  const access = useFilesystemReadAccess(projectRef.environmentId);
  const teamDocs = useTeamDocs(projectRef);
  const connected = useTeamConnections(projectRef);
  const choice = { selected: props.selected, onSelect: props.onSelect };
  const reader =
    teamDocs !== null ? (
      <TeamDocsReader
        key={teamDocs.project}
        deskEnvironmentId={teamDocs.desk}
        project={teamDocs.project}
        paths={teamDocs.paths}
        updated={teamDocs.updated}
        {...choice}
      />
    ) : project === null ? (
      <Notice>
        <T>This project isn't available here.</T>
      </Notice>
    ) : access.isPending ? (
      <Notice>
        <T>Reading the docs folder…</T>
      </Notice>
    ) : !access.canReadFiles ? (
      <Notice>
        <T>This connection can't read the project's files, so its documents can't be shown.</T>
      </Notice>
    ) : (
      <DocsReader
        key={`${projectRef.environmentId}:${project.workspaceRoot}`}
        environmentId={projectRef.environmentId}
        cwd={project.workspaceRoot}
        threadId={props.threadId}
        {...choice}
      />
    );
  return connected === null ? (
    reader
  ) : (
    <div className="flex min-h-0 flex-1 flex-col">
      <ConnectionsStrip project={connected.project} connections={connected.connections} />
      {reader}
    </div>
  );
}
