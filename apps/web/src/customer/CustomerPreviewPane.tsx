import { AuthPreviewOperateScope, type ScopedThreadRef } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { useEffect, useEffectEvent, useRef } from "react";

import { usePreviewAvailable } from "../browser/previewRuntime";
import { openDiscoveredPort } from "../components/preview/openDiscoveredPort";
import { PreviewView } from "../components/preview/PreviewView";
import { usePreviewSession } from "../components/preview/usePreviewSession";
import { useThreadDiscoveredPorts } from "../portDiscoveryState";
import { useThreadPreviewState } from "../previewStateStore";
import { useEnvironment } from "../state/environments";
import { previewEnvironment } from "../state/preview";
import { useEnvironmentScope } from "../state/session";
import { useAtomCommand } from "../state/use-atom-command";
import { Companion } from "./Companion";
import { useEnvironmentEmployee } from "./useEnvironmentEmployee";

function hostOf(url: string): string {
  try {
    return new URL(url).host || url;
  } catch {
    return url;
  }
}

/** The published site: its badge, its address as a link, and who can open it. */
function LiveBar({ address, alsoTrial }: { address: string; alsoTrial: boolean }) {
  return (
    <>
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-success/15 px-2.5 py-0.5 text-(length:--customer-note) font-medium text-success-foreground">
        <span className="size-1.5 rounded-full bg-success" />
        <T context="badge: the customer's page is published on the internet">Live</T>
      </span>
      <a
        href={address}
        target="_blank"
        rel="noreferrer"
        className="min-w-0 flex-1 truncate rounded-sm bg-background px-3 py-1 text-(length:--customer-note) text-foreground hover:underline"
      >
        {address}
      </a>
      <span className="shrink-0 text-(length:--customer-note) text-muted-foreground">
        {alsoTrial ? <T>Below is the trial version</T> : <T>Anyone with the link can open it</T>}
      </span>
    </>
  );
}

function StatusBar({ address, live }: { address: string | null; live: string | null }) {
  if (live !== null && address === null) {
    return (
      <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-muted px-4">
        <LiveBar address={live} alsoTrial={false} />
      </div>
    );
  }
  return (
    <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-muted px-4">
      {live !== null ? (
        <a
          href={live}
          target="_blank"
          rel="noreferrer"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-success/15 px-2.5 py-0.5 text-(length:--customer-note) font-medium text-success-foreground hover:underline"
        >
          <span className="size-1.5 rounded-full bg-success" />
          <T context="link: open the published version of the customer's page">
            Open the live site
          </T>
        </a>
      ) : null}
      {address !== null ? (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-warning/15 px-2.5 py-0.5 text-(length:--customer-note) font-medium text-warning-foreground">
          <span className="size-1.5 rounded-full bg-warning" />
          <T context="badge: an early version of the customer's page, not published yet">
            Trial version
          </T>
        </span>
      ) : null}
      <span className="min-w-0 flex-1 truncate rounded-sm bg-background px-3 py-1 text-(length:--customer-note) text-muted-foreground">
        {address ?? <T>Your page will show up here once the team has something to show</T>}
      </span>
      {address !== null ? (
        <span className="shrink-0 text-(length:--customer-note) text-muted-foreground">
          <T>Only you can see this</T>
        </span>
      ) : null}
    </div>
  );
}

function Placeholder({
  children,
  threadRef,
}: {
  children: React.ReactNode;
  threadRef: ScopedThreadRef;
}) {
  const employee = useEnvironmentEmployee(threadRef.environmentId);
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-(--customer-canvas) p-7 text-center text-muted-foreground">
      <Companion employee={employee} animation="idle" size={48} seed="preview" />
      <div className="max-w-xs">{children}</div>
    </div>
  );
}

/** The published site itself, as anyone on the internet sees it. */
function PublishedSite({ address }: { address: string }) {
  const gt = useGT();
  return (
    <iframe
      src={address}
      title={gt("The live site")}
      className="min-h-0 w-full flex-1 border-0 bg-white"
      // oxlint-disable-next-line react/iframe-missing-sandbox -- the site is on another origin than the app, so its own origin gives it nothing of the app's; it needs that origin for its cookies and API calls
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
    />
  );
}

function LivePreview({ threadRef, live }: { threadRef: ScopedThreadRef; live: string | null }) {
  usePreviewSession(threadRef);
  const { sessions, activeTabId, listLoaded } = useThreadPreviewState(threadRef);
  const servers = useThreadDiscoveredPorts(threadRef);
  const openPreview = useAtomCommand(previewEnvironment.open, { reportFailure: false });
  const attempted = useRef(new Set<string>());
  const server = servers[0];
  const serverKey = server === undefined ? null : `${server.pid}:${server.port}`;
  const nothingOpen = listLoaded && Object.keys(sessions).length === 0;

  const openServer = useEffectEvent(() => {
    if (server === undefined || serverKey === null || attempted.current.has(serverKey)) return;
    attempted.current.add(serverKey);
    void openDiscoveredPort({ threadRef, port: server, openPreview });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the environment to open the page the team's local server serves, once, when that server is first seen
  useEffect(() => {
    if (nothingOpen && serverKey !== null) openServer();
  }, [nothingOpen, serverKey]);

  const navStatus = activeTabId === null ? undefined : sessions[activeTabId]?.navStatus;
  const address =
    navStatus !== undefined && navStatus._tag !== "Idle"
      ? hostOf(navStatus.url)
      : server !== undefined
        ? hostOf(server.url)
        : null;

  return (
    <>
      <StatusBar address={activeTabId !== null ? address : null} live={live} />
      {activeTabId !== null ? (
        <PreviewView threadRef={threadRef} visible hideChrome />
      ) : live !== null ? (
        <PublishedSite address={live} />
      ) : (
        <Placeholder threadRef={threadRef}>
          <T>Nothing to look at yet. When the team gets the page running, it appears here.</T>
        </Placeholder>
      )}
    </>
  );
}

/**
 * The right side: the page the team is building, with one line on where it is served. Once the
 * team has published the project, its public address shows, and the published site itself when
 * nothing newer is open.
 */
export function CustomerPreviewPane({
  threadRef,
  live,
  publishedAt = null,
}: {
  threadRef: ScopedThreadRef;
  /** The project's published address, while it is serving. */
  live: string | null;
  /** When the version it serves went up. */
  publishedAt?: string | null;
}) {
  const available = usePreviewAvailable(threadRef.environmentId);
  const canOperate = useEnvironmentScope(threadRef.environmentId, AuthPreviewOperateScope);
  const desk =
    useEnvironment(threadRef.environmentId)?.serverConfig?.environment.employee?.role === "desk";
  // Once the team has published the project, that is the page: a trial the team ran on its own
  // workstation is not reachable from here, and the published one is what customers see.
  if (live !== null) {
    return (
      <>
        <StatusBar address={null} live={live} />
        <PublishedSite key={`${live}@${publishedAt ?? ""}`} address={live} />
      </>
    );
  }
  // The front desk makes nothing itself; a page its workstation serves is not the team's work.
  if (desk) {
    return (
      <>
        <StatusBar address={null} live={null} />
        <Placeholder threadRef={threadRef}>
          <T>Once the team has made it and put it online, the site shows here.</T>
        </Placeholder>
      </>
    );
  }
  if (available && canOperate) return <LivePreview threadRef={threadRef} live={null} />;
  return (
    <>
      <StatusBar address={null} live={null} />
      <Placeholder threadRef={threadRef}>
        <T>The live view isn't available on this connection. The conversation still works.</T>
      </Placeholder>
    </>
  );
}
