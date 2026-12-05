import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  isListedThreadLineage,
  type ScopedProjectRef,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import { useRef, useState, type ReactNode } from "react";

import { cn } from "../lib/utils";
import { useAllEnvironmentShellsBootstrapped, useVisibleThreadShells } from "../state/entities";
import { employeeWorkState } from "./companion.logic";
import { CustomerComposer } from "./CustomerComposer";
import { CustomerConversation, type ConversationHandle } from "./CustomerConversation";
import { ProjectDocs } from "./CustomerDocs";
import { CustomerDocumentView } from "./CustomerDocumentView";
import { useTeamOverview } from "./teamSource";
import { ProjectBackstage } from "./ProjectBackstage";
import type { CustomerProject } from "./customerProjects.logic";
import type { TeamProject } from "@t3tools/client-runtime/supersteward/teamProjects";
import { useCustomerFace } from "./customerFace";
import { CustomerPreviewPane } from "./CustomerPreviewPane";
import { CustomerProgressCard } from "./CustomerProgressCard";
import { conversationTasks, teamHands } from "./projectBackstage.logic";
import { TeamProgress } from "./TeamProgress";
import { customerStatus } from "./customerProjects.logic";
import { openDeskChoices } from "@t3tools/client-runtime/supersteward/deskChoices";
import { CustomerChoiceCard } from "./CustomerChoiceCard";
import { CustomerQuestionCard } from "./CustomerQuestionCard";
import { CustomerTeamStrip } from "./CustomerTeamStrip";
import { OperatorBackstage } from "./OperatorBackstage";
import { useFaceProjects, useNowMs } from "./useFaceData";
import { useCustomerThread } from "./useCustomerThread";

function Notice({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl bg-card px-4 py-3 text-muted-foreground">{children}</div>;
}

/** Behind the scenes, the whole project or the conversation open in front. */
function BackstageTabs(props: { detail: boolean; onDetail: (detail: boolean) => void }) {
  const tab = (selected: boolean) =>
    cn(
      "cursor-pointer rounded-lg px-3 py-0.5 text-(length:--customer-note)",
      selected ? "bg-card font-semibold shadow-(--customer-shadow-line)" : "text-muted-foreground",
    );
  return (
    <div className="flex shrink-0 gap-1 self-start rounded-xl bg-border/60 p-0.75 m-3 mb-0">
      <button type="button" className={tab(!props.detail)} onClick={() => props.onDetail(false)}>
        <T>The whole project</T>
      </button>
      <button type="button" className={tab(props.detail)} onClick={() => props.onDetail(true)}>
        <T>This conversation</T>
      </button>
    </div>
  );
}

export type WorkspaceView = "result" | "docs" | "backstage";

/** The right side of a project: what the team made, its documents, or the work behind it. */
function SideSwitch(props: {
  projectRef: ScopedProjectRef;
  threadId: string;
  view: WorkspaceView;
}) {
  const gt = useGT();
  const tab = (selected: boolean) =>
    cn(
      "rounded-lg px-3.5 py-1",
      selected ? "bg-card font-semibold shadow-(--customer-shadow-line)" : "text-muted-foreground",
    );
  const views: ReadonlyArray<{ view: WorkspaceView; label: ReactNode }> = [
    {
      view: "result",
      label: (
        <T context="tab: the conversation and the page the team made, as opposed to the work behind it">
          Result
        </T>
      ),
    },
    {
      view: "docs",
      label: <T context="tab: the project's written documents, as a file tree">Documents</T>,
    },
    {
      view: "backstage",
      label: <T context="tab: the work behind the result">Behind the scenes</T>,
    },
  ];
  return (
    <div
      role="tablist"
      aria-label={gt("Which side of the project to show")}
      className="flex rounded-xl bg-border/60 p-0.75"
    >
      {views.map((entry) => (
        <Link
          key={entry.view}
          role="tab"
          aria-selected={props.view === entry.view}
          to="/c/$environmentId/$projectId"
          params={props.projectRef}
          search={
            entry.view === "result"
              ? { thread: props.threadId }
              : { view: entry.view, thread: props.threadId }
          }
          className={tab(props.view === entry.view)}
        >
          {entry.label}
        </Link>
      ))}
    </div>
  );
}

function ThreadWorkspace(props: {
  title: string;
  /** The team's record of this work, when it has one. */
  team: TeamProject | null;
  /** Every conversation about the same work, on any workstation. */
  members: ReadonlyArray<CustomerProject>;
  projectRef: ScopedProjectRef;
  shell: EnvironmentThreadShell;
  threadRef: ScopedThreadRef;
  view: WorkspaceView;
  doc: string | null;
}) {
  const { threadRef, shell } = props;
  const navigate = useNavigate();
  const gt = useGT();
  const { face } = useCustomerFace();
  const operator = face === "operator";
  const backstage = props.view === "backstage";
  const showDoc = (doc: string | null, replace: boolean) =>
    void navigate({
      to: "/c/$environmentId/$projectId",
      params: props.projectRef,
      search: { view: "docs", ...(doc === null ? {} : { doc }), thread: threadRef.threadId },
      replace,
    });
  // A document of the project's docs/ opens in its documents tab; any other file in place of the page.
  const openDocument = (path: string) =>
    path.startsWith("docs/") ? showDoc(path, false) : setDocument(path);
  const thread = useCustomerThread(threadRef);
  const conversation = useRef<ConversationHandle | null>(null);
  // What someone just sent is in view at once, even if they had scrolled back to read.
  const send: typeof thread.send = (text, attachments) => {
    conversation.current?.toEnd();
    return thread.send(text, attachments);
  };
  // A document the assistant linked to, shown in place of the page until it is closed.
  const [document, setDocument] = useState<string | null>(null);
  // Behind the scenes: the project's way through the team, or this conversation's own detail.
  const [conversationDetail, setConversationDetail] = useState(false);
  const [skippedChoices, setSkippedChoices] = useState<string | null>(null);
  const ops = useTeamOverview();
  const messages = useMessages();
  const overview = ops.status === "ready" || ops.status === "lost" ? ops.overview : null;
  const nowMs = useNowMs();
  // A turn stays open while it waits on the customer; that is their move, not the team working.
  const teamWorking =
    thread.isWorking && thread.pendingUserInput === null && !thread.hasPendingApproval;
  const employeeState =
    thread.pendingUserInput !== null || thread.hasPendingApproval
      ? "waiting"
      : teamWorking
        ? "working"
        : employeeWorkState(customerStatus(shell), shell.latestRun, nowMs);
  const asked = thread.isWorking
    ? null
    : openDeskChoices(thread.rows, (row) => (row.kind === "assistant" ? row : null));
  const choices = asked !== null && asked.id !== skippedChoices && !operator ? asked : null;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-3 px-5">
        <h1 className="truncate text-base font-semibold">{props.title}</h1>
        {operator && shell.owner !== null ? (
          <span className="inline-flex shrink-0 items-center gap-1.5 text-(length:--customer-note) text-muted-foreground">
            <span className="flex size-5 items-center justify-center rounded-full bg-border text-xs font-semibold text-foreground">
              {[...shell.owner][0]?.toUpperCase()}
            </span>
            {shell.owner}
          </span>
        ) : null}
        <span className="flex-1" />
        <SideSwitch projectRef={props.projectRef} threadId={threadRef.threadId} view={props.view} />
        <span className="flex-1" />
      </header>
      <div className="flex min-h-0 flex-1 gap-3 px-3 pb-3">
        <section className="flex w-[430px] shrink-0 flex-col">
          {backstage ? (
            <div className="px-2 pt-2 text-(length:--customer-note) text-muted-foreground">
              {shell.owner === null
                ? gt("The conversation, as the customer sees it")
                : gt("The conversation, as {owner} sees it", { owner: shell.owner })}
            </div>
          ) : null}
          {overview !== null && ops.status !== "none" ? (
            <TeamProgress
              tasks={conversationTasks(overview.tasks, overview.projects, threadRef.threadId)}
              employees={overview.employees}
              base={ops.base}
              address={props.team?.address ?? null}
              asking={choices !== null || thread.pendingUserInput !== null}
              desk={threadRef.environmentId}
            />
          ) : null}
          <CustomerConversation
            ref={conversation}
            onDocument={openDocument}
            threadRef={threadRef}
            rows={thread.rows}
            openChoicesId={choices?.id ?? null}
            showWorkingLine={teamWorking && thread.steps.length === 0}
            workStartedAt={thread.workStartedAt}
          >
            <CustomerProgressCard
              steps={thread.steps}
              working={teamWorking}
              startedAt={thread.workStartedAt}
            />
            {thread.pendingUserInput !== null ? (
              <CustomerQuestionCard
                key={thread.pendingUserInput.requestId}
                environmentId={threadRef.environmentId}
                threadId={threadRef.threadId}
                pendingUserInput={thread.pendingUserInput}
                answering={thread.answering}
                onSelectOption={thread.onSelectOption}
                onChangeCustomAnswer={thread.onChangeCustomAnswer}
                onAdvance={thread.onAdvanceQuestion}
              />
            ) : null}
            {choices !== null ? (
              <CustomerChoiceCard
                key={choices.id}
                questions={choices.questions}
                busy={thread.isWorking}
                onSend={send}
                onSkip={() => setSkippedChoices(choices.id)}
              />
            ) : null}
            {thread.hasPendingApproval && !backstage ? (
              <Notice>
                {operator ? (
                  <T>The assistant is waiting for a permission. Answer it behind the scenes.</T>
                ) : (
                  <T>The assistant is waiting for a permission. Please ask your administrator.</T>
                )}
              </Notice>
            ) : null}
            {thread.failed && thread.error === null ? (
              <div className="text-(length:--customer-note) text-error-foreground" role="alert">
                {operator ? (
                  <T>
                    The assistant stopped on an error. The details are behind the scenes; send a
                    message to try again.
                  </T>
                ) : (
                  <T>
                    Something went wrong and the assistant stopped. Send a message to try again.
                  </T>
                )}
              </div>
            ) : null}
            {thread.error !== null ? (
              <div className="text-(length:--customer-note) text-error-foreground" role="alert">
                {thread.error}
              </div>
            ) : null}
            {teamWorking && !operator ? (
              <div className="text-(length:--customer-note) text-muted-foreground">
                <T>
                  You can close this window. The work carries on and will be here when you return.
                </T>
              </div>
            ) : null}
          </CustomerConversation>
          <div className="shrink-0 pb-1">
            <CustomerComposer
              environmentId={threadRef.environmentId}
              onSend={send}
              working={thread.isWorking}
              onStop={thread.interrupt}
              asFrontDesk={operator}
            />
          </div>
        </section>
        {backstage && props.team !== null && overview !== null && !conversationDetail ? (
          <main className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-card shadow-(--customer-shadow-card)">
            <BackstageTabs detail={false} onDetail={setConversationDetail} />
            <ProjectBackstage
              team={props.team}
              overview={overview}
              members={props.members}
              current={props.projectRef}
            />
          </main>
        ) : backstage ? (
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            {props.team !== null && overview !== null ? (
              <BackstageTabs detail onDetail={setConversationDetail} />
            ) : null}
            <OperatorBackstage
              threadRef={threadRef}
              pendingApprovals={thread.pendingApprovals}
              respondingRequestIds={thread.respondingRequestIds}
              onRespondToApproval={thread.onRespondToApproval}
            />
          </div>
        ) : props.view === "docs" ? (
          <main className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-card shadow-(--customer-shadow-card)">
            <ProjectDocs
              projectRef={props.projectRef}
              threadId={threadRef.threadId}
              selected={props.doc}
              onSelect={(doc) => showDoc(doc, true)}
            />
          </main>
        ) : (
          <main className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-card shadow-(--customer-shadow-card)">
            {document !== null ? (
              <CustomerDocumentView
                threadRef={threadRef}
                projectRef={props.projectRef}
                path={document}
                onClose={() => setDocument(null)}
                onDocument={openDocument}
              />
            ) : (
              <CustomerPreviewPane
                threadRef={threadRef}
                live={props.team?.address ?? null}
                publishedAt={props.team?.publishedAt ?? null}
              />
            )}
            <CustomerTeamStrip
              hands={
                overview !== null && ops.status !== "none"
                  ? { base: ops.base, list: teamHands(overview, threadRef.threadId, messages) }
                  : undefined
              }
              environmentId={threadRef.environmentId}
              working={teamWorking}
              state={employeeState}
              queuedCount={thread.queuedCount}
            />
          </main>
        )}
      </div>
    </div>
  );
}

/**
 * A project's screen: its conversation on the left; on the right the live result, the project's
 * documents, or the work behind it, as tabs of the one project.
 */
export function CustomerWorkspace(props: {
  projectRef: ScopedProjectRef;
  view: WorkspaceView;
  /** The document to open in the documents view. */
  doc: string | null;
  /** A thread of the project to open instead of its latest. */
  threadId: string | null;
}) {
  const { projectRef } = props;
  const ready = useAllEnvironmentShellsBootstrapped();
  const threads = useVisibleThreadShells();
  // The same rule the home screen lists by, so a project opens on the thread its card showed.
  // The card this project is on: its own, or the one it shares with the rest of the same work.
  const sameRef = (entry: CustomerProject) =>
    entry.projectRef.environmentId === projectRef.environmentId &&
    entry.projectRef.projectId === projectRef.projectId;
  const card = useFaceProjects().projects.find((entry) => entry.members.some(sameRef));
  const member = card?.members.find(sameRef);
  const project =
    card === undefined || member === undefined
      ? undefined
      : { ...member, title: card.title, team: card.team, members: card.members };
  if (project !== undefined) {
    const requested =
      props.threadId === null
        ? undefined
        : threads.find(
            (shell) =>
              shell.environmentId === projectRef.environmentId &&
              shell.projectId === projectRef.projectId &&
              shell.id === props.threadId &&
              shell.archivedAt === null &&
              isListedThreadLineage(shell.lineage),
          );
    const shell = requested ?? project.latestThread;
    const threadRef = scopeThreadRef(shell.environmentId, shell.id);
    return (
      <ThreadWorkspace
        key={`${threadRef.environmentId}:${threadRef.threadId}`}
        title={project.title}
        team={project.team}
        members={project.members}
        projectRef={projectRef}
        shell={shell}
        threadRef={threadRef}
        view={props.view}
        doc={props.doc}
      />
    );
  }
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-muted-foreground">
      {ready ? (
        <>
          <T>This project isn't available here.</T>
          <Link to="/c" className="rounded-full bg-primary px-4 py-1.5 text-primary-foreground">
            <T>Back to my projects</T>
          </Link>
        </>
      ) : (
        <T>Opening your project…</T>
      )}
    </div>
  );
}
