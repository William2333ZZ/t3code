import { AuthPreviewOperateScope, type ScopedThreadRef } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { ArrowUpRightIcon, CheckIcon, CopyIcon, RotateCwIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";

import { usePreviewAvailable } from "../browser/previewRuntime";
import { openDiscoveredPort } from "../components/preview/openDiscoveredPort";
import { PreviewView } from "../components/preview/PreviewView";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../components/ui/tooltip";
import { usePreviewSession } from "../components/preview/usePreviewSession";
import { useThreadDiscoveredPorts } from "../portDiscoveryState";
import { useThreadPreviewState } from "../previewStateStore";
import { useEnvironment } from "../state/environments";
import { previewEnvironment } from "../state/preview";
import { useEnvironmentScope } from "../state/session";
import { useAtomCommand } from "../state/use-atom-command";
import { cn } from "../lib/utils";
import { Companion } from "./Companion";
import { useEnvironmentEmployee } from "./useEnvironmentEmployee";

function hostOf(url: string): string {
  try {
    return new URL(url).host || url;
  } catch {
    return url;
  }
}

/** The top of the result's frame: the project's tabs, then what the view under them has to say. */
export function FrameBar(props: { tabs: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex h-11.5 shrink-0 items-center gap-2 border-b border-border pr-2 pl-2.25">
      {props.tabs}
      {props.children}
    </div>
  );
}

const NOTE = "text-(length:--customer-note)";
const CHIP = "flex h-7 min-w-0 items-center gap-2 rounded-lg bg-muted pr-1 pl-2.75";
const ICON_BUTTON =
  "flex size-7.5 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

/** The published site's place in the bar: that it is live, its address, and a way to copy it. */
function LiveAddress({ address }: { address: string }) {
  const gt = useGT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex min-w-0 flex-1 justify-center">
      <div className={cn(CHIP, NOTE)}>
        <Tooltip>
          <TooltipTrigger render={<span className="flex min-w-0 items-center gap-2" />}>
            <span aria-hidden="true" className="size-1.75 shrink-0 rounded-full bg-success" />
            <span className="shrink-0 font-medium">
              <T context="badge: the customer's page is published on the internet">Live</T>
            </span>
            <span aria-hidden="true" className="h-3 w-px shrink-0 bg-foreground/15" />
            <span className="min-w-0 truncate text-muted-foreground">
              {address.replace(/^https?:\/\//, "").replace(/\/$/, "")}
            </span>
          </TooltipTrigger>
          <TooltipPopup side="bottom">
            <T>Anyone with the link can open it</T>
          </TooltipPopup>
        </Tooltip>
        <button
          type="button"
          aria-label={copied ? gt("Copied") : gt("Copy address")}
          className="flex size-5.5 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-(--customer-fill-2) hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          onClick={() =>
            void navigator.clipboard.writeText(address).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
            })
          }
        >
          {copied ? (
            <CheckIcon aria-hidden="true" className="size-3.5" />
          ) : (
            <CopyIcon aria-hidden="true" className="size-3.5" />
          )}
        </button>
      </div>
    </div>
  );
}

/** A trial the team runs on its own workstation: where it is served, and that nobody else sees it. */
function TrialAddress({ address }: { address: string }) {
  return (
    <>
      <div className="flex min-w-0 flex-1 justify-center">
        <div className={cn(CHIP, NOTE, "pr-2.75")}>
          <span
            aria-hidden="true"
            className="size-1.75 shrink-0 rounded-full bg-muted-foreground/50"
          />
          <span className="shrink-0 font-medium">
            <T context="badge: an early version of the customer's page, not published yet">
              Trial version
            </T>
          </span>
          <span aria-hidden="true" className="h-3 w-px shrink-0 bg-foreground/15" />
          <span className="min-w-0 truncate text-muted-foreground">{address}</span>
        </div>
      </div>
      <span className={cn(NOTE, "shrink-0 pr-1.5 text-muted-foreground")}>
        <T>Only you can see this</T>
      </span>
    </>
  );
}

function NothingYet() {
  return (
    <span className={cn(NOTE, "min-w-0 flex-1 truncate px-2 text-center text-muted-foreground")}>
      <T>Your page will show up here once the team has something to show</T>
    </span>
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

function LivePreview({ threadRef, tabs }: { threadRef: ScopedThreadRef; tabs: ReactNode }) {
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
      <FrameBar tabs={tabs}>
        {activeTabId !== null && address !== null ? (
          <TrialAddress address={address} />
        ) : (
          <NothingYet />
        )}
      </FrameBar>
      {activeTabId !== null ? (
        <PreviewView threadRef={threadRef} visible hideChrome />
      ) : (
        <Placeholder threadRef={threadRef}>
          <T>Nothing to look at yet. When the team gets the page running, it appears here.</T>
        </Placeholder>
      )}
    </>
  );
}

/**
 * The result: the page the team is building, under a bar that leads with the project's tabs and
 * says where the page is served. Once the team has published the project, that is the page shown,
 * with its public address and a way to open it.
 */
export function CustomerPreviewPane({
  threadRef,
  live,
  publishedAt = null,
  tabs,
}: {
  threadRef: ScopedThreadRef;
  /** The project's published address, while it is serving. */
  live: string | null;
  /** When the version it serves went up. */
  publishedAt?: string | null;
  /** The project's tabs, which lead the bar over the page. */
  tabs: ReactNode;
}) {
  const gt = useGT();
  const [reloads, setReloads] = useState(0);
  const available = usePreviewAvailable(threadRef.environmentId);
  const canOperate = useEnvironmentScope(threadRef.environmentId, AuthPreviewOperateScope);
  const desk =
    useEnvironment(threadRef.environmentId)?.serverConfig?.environment.employee?.role === "desk";
  // Once the team has published the project, that is the page: a trial the team ran on its own
  // workstation is not reachable from here, and the published one is what customers see.
  if (live !== null) {
    return (
      <>
        <FrameBar tabs={tabs}>
          <LiveAddress address={live} />
          <button
            type="button"
            aria-label={gt("Reload")}
            className={ICON_BUTTON}
            onClick={() => setReloads(reloads + 1)}
          >
            <RotateCwIcon aria-hidden="true" className="size-4" />
          </button>
          <a
            href={live}
            target="_blank"
            rel="noreferrer"
            className="flex h-7 shrink-0 items-center gap-1 rounded-lg bg-primary pr-2 pl-3 text-(length:--customer-note) font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-primary-foreground focus-visible:ring-offset-1 focus-visible:ring-offset-primary focus-visible:ring-inset"
          >
            <T>Open the site</T>
            <ArrowUpRightIcon aria-hidden="true" className="size-3.5 opacity-70" />
          </a>
        </FrameBar>
        <PublishedSite key={`${live}@${publishedAt ?? ""}@${reloads}`} address={live} />
      </>
    );
  }
  // The front desk makes nothing itself; a page its workstation serves is not the team's work.
  if (desk) {
    return (
      <>
        <FrameBar tabs={tabs}>
          <NothingYet />
        </FrameBar>
        <Placeholder threadRef={threadRef}>
          <T>Once the team has made it and put it online, the site shows here.</T>
        </Placeholder>
      </>
    );
  }
  if (available && canOperate) return <LivePreview threadRef={threadRef} tabs={tabs} />;
  return (
    <>
      <FrameBar tabs={tabs}>
        <NothingYet />
      </FrameBar>
      <Placeholder threadRef={threadRef}>
        <T>The live view isn't available on this connection. The conversation still works.</T>
      </Placeholder>
    </>
  );
}
