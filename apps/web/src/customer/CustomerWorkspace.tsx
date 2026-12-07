import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  isListedThreadLineage,
  type ScopedProjectRef,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Switch } from "../components/ui/switch";

import { ThreadVisitWatermark } from "../components/chat/ThreadVisitWatermark";
import { cn } from "../lib/utils";
import { useAllEnvironmentShellsBootstrapped, useVisibleThreadShells } from "../state/entities";
import { CustomerComposer, type ComposerHandle } from "./CustomerComposer";
import { CustomerConversation, type ConversationHandle } from "./CustomerConversation";
import { ProjectDocs } from "./CustomerDocs";
import { takePendingDraft } from "./pendingDraft";
import { CustomerDocumentView } from "./CustomerDocumentView";
import { useTeamOverview } from "./teamSource";
import { ProjectBackstage } from "./ProjectBackstage";
import type { CustomerProject } from "./customerProjects.logic";
import type { TeamProject } from "@t3tools/client-runtime/supersteward/teamProjects";
import { useCustomerFace } from "./customerFace";
import { CustomerPreviewPane, FrameBar } from "./CustomerPreviewPane";
import { CustomerProgressCard } from "./CustomerProgressCard";
import { VIEW_ONLY_LABEL } from "./looks";
import { conversationTasks } from "./projectBackstage.logic";
import { TeamProgress } from "./TeamProgress";
import {
  deskRecommendedReply,
  openDeskChoices,
} from "@t3tools/client-runtime/supersteward/deskChoices";
import { CustomerChoiceCard } from "./CustomerChoiceCard";
import { setFollowsRecommended, useFollowsRecommended } from "./followRecommended";
import { CustomerQuestionCard } from "./CustomerQuestionCard";
import { OperatorBackstage } from "./OperatorBackstage";
import { useEnvironmentEmployee } from "./useEnvironmentEmployee";
import { useFaceProjects } from "./useFaceData";
import { useCustomerThread } from "./useCustomerThread";

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl bg-card px-4 py-3 text-muted-foreground shadow-(--customer-shadow-line)">
      {children}
    </div>
  );
}

// A switch between views of one thing: a quiet track, with the view that is showing raised on it.
const SEGMENTS = "flex shrink-0 gap-px rounded-md bg-muted p-0.5";
const segment = (selected: boolean) =>
  cn(
    "flex h-6 cursor-pointer items-center rounded-sm px-3 text-(length:--customer-note) whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
    selected
      ? "bg-card font-semibold shadow-(--customer-shadow-card)"
      : "text-muted-foreground hover:text-foreground",
  );

/** Behind the scenes, the whole project or the conversation open in front. */
function BackstageTabs(props: { detail: boolean; onDetail: (detail: boolean) => void }) {
  return (
    <div className={SEGMENTS}>
      <button
        type="button"
        className={segment(!props.detail)}
        onClick={() => props.onDetail(false)}
      >
        <T>The whole project</T>
      </button>
      <button type="button" className={segment(props.detail)} onClick={() => props.onDetail(true)}>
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
    <div role="tablist" aria-label={gt("Which side of the project to show")} className={SEGMENTS}>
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
          className={segment(props.view === entry.view)}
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
  /** This conversation's person was invited to look at the project and asks for nothing in it. */
  viewOnly: boolean;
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
  const people = props.team?.members ?? [];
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
  const composer = useRef<ComposerHandle | null>(null);
  // What someone just sent is in view at once, even if they had scrolled back to read.
  const send: typeof thread.send = (text, attachments) => {
    conversation.current?.toEnd();
    return thread.send(text, attachments);
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a message begun on another page is put in this conversation's box once it is on screen
  useEffect(() => {
    const begun = takePendingDraft();
    if (begun !== null) composer.current?.draft(begun);
  }, []);
  // A document the assistant linked to, shown in place of the page until it is closed.
  const [document, setDocument] = useState<string | null>(null);
  // Behind the scenes: the project's way through the team, or this conversation's own detail.
  const [conversationDetail, setConversationDetail] = useState(false);
  const [skippedChoices, setSkippedChoices] = useState<string | null>(null);
  const ops = useTeamOverview();
  const overview = ops.status === "ready" || ops.status === "lost" ? ops.overview : null;
  // A turn stays open while it waits on the customer; that is their move, not the team working.
  const teamWorking =
    thread.isWorking && thread.pendingUserInput === null && !thread.hasPendingApproval;
  const asked = thread.isWorking
    ? null
    : openDeskChoices(thread.rows, (row) => (row.kind === "assistant" ? row : null));
  // On a worker's or reviewer's own workstation an operator talks to that employee, not for the desk.
  const member = useEnvironmentEmployee(threadRef.environmentId);
  const role =
    member?.role ?? overview?.employees.find((employee) => employee.id === member?.id)?.role;
  const direct = operator && member !== undefined && role !== undefined && role !== "desk";
  const work = `${props.projectRef.environmentId}:${props.projectRef.projectId}`;
  const follows = useFollowsRecommended(work) && !direct;
  const choices = asked !== null && asked.id !== skippedChoices && !follows ? asked : null;
  const answered = useRef<string | null>(null);
  // Told once in words, so the front desk stops asking; the open question is answered with it.
  const follow = (next: boolean) => {
    setFollowsRecommended(work, next);
    if (!next) return void send(gt("From now on, ask me again before choosing for me."), []);
    const answer = asked === null ? "" : deskRecommendedReply(asked.questions, "");
    answered.current = asked?.id ?? null;
    const standing = gt(
      "From now on, wherever I would have to choose, go with what you recommend and don't ask me.",
    );
    void send(answer === "" ? standing : `${answer}\n${standing}`, []);
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a question arriving from the front desk is answered for the reader while the switch is on
  useEffect(() => {
    if (!follows || asked === null || answered.current === asked.id) return;
    answered.current = asked.id;
    void send(deskRecommendedReply(asked.questions, gt("Go with what you recommend.")), []);
  });
  const tabs = (
    <SideSwitch projectRef={props.projectRef} threadId={threadRef.threadId} view={props.view} />
  );
  return (
    <div className="flex min-h-0 flex-1">
      {/* Opening it is reading it. An operator reading along does not read it for its person. */}
      {operator ? null : <ThreadVisitWatermark threadRef={threadRef} />}
      <section className="flex w-[448px] shrink-0 flex-col pr-4 pb-3.5 pl-2">
        <header className="flex h-13.5 shrink-0 items-center gap-3 px-1.5">
          <h1 className="truncate text-(length:--customer-body) font-semibold">{props.title}</h1>
          {props.viewOnly ? (
            <span className={VIEW_ONLY_LABEL}>
              <T context="label on a project someone was invited to look at: they can read it and cannot ask for changes">
                View only
              </T>
            </span>
          ) : null}
          {operator && shell.owner !== null ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 text-(length:--customer-note) text-muted-foreground">
              <span className="flex size-5 items-center justify-center rounded-full bg-(--customer-fill-2) text-xs font-semibold text-foreground">
                {[...shell.owner][0]?.toUpperCase()}
              </span>
              {shell.owner}
            </span>
          ) : null}
          {/* The switch is about the front desk's questions; an employee talked to directly asks none. */}
          {direct ? null : (
            <label className="ml-auto flex shrink-0 cursor-pointer items-center gap-2 text-(length:--customer-note) text-muted-foreground">
              <T>Go with the recommended</T>
              <Switch size="sm" checked={follows} onCheckedChange={follow} />
            </label>
          )}
        </header>
        {people.length > 1 ? (
          <div
            className="truncate px-1.5 pb-2 text-(length:--customer-note) text-muted-foreground"
            data-testid="customer-project-members"
          >
            {people
              .map((person) =>
                person.role === "viewer"
                  ? gt("{name} (view only)", { name: person.name })
                  : person.name,
              )
              .join(" · ")}
          </div>
        ) : null}
        {backstage ? (
          <div className="px-1.5 pb-2 text-(length:--customer-note) text-muted-foreground">
            {shell.owner === null
              ? gt("The conversation, as the customer sees it")
              : gt("The conversation, as {owner} sees it", { owner: shell.owner })}
          </div>
        ) : null}
        {/* Words that scroll up under the title fade out instead of being cut off. */}
        <div aria-hidden="true" className="pointer-events-none relative z-1 h-0">
          <div className="absolute inset-x-0 top-0 h-5 bg-linear-to-b from-background to-transparent" />
        </div>
        <CustomerConversation
          ref={conversation}
          onDocument={openDocument}
          threadRef={threadRef}
          rows={thread.rows}
          openChoicesId={choices?.id ?? null}
          waitingChoicesId={operator && !follows && choices === null ? (asked?.id ?? null) : null}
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
              onBehalf={operator}
              busy={thread.isWorking}
              onSend={send}
              onSkip={() => setSkippedChoices(choices.id)}
              onFollow={() => follow(true)}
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
                <T>Something went wrong and the assistant stopped. Send a message to try again.</T>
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
        {/* Beside the message box, not over the conversation: a reply never lands behind it. */}
        {overview !== null && ops.status !== "none" ? (
          <TeamProgress
            tasks={conversationTasks(overview.tasks, overview.projects, threadRef.threadId)}
            employees={overview.employees}
            base={ops.base}
            desk={threadRef.environmentId}
            // The decision is the customer's: an operator reading along is not handed its buttons.
            {...(operator
              ? {}
              : {
                  onSay: (text: string) => void send(text, []),
                  onDraft: (text: string) => composer.current?.draft(text),
                })}
          />
        ) : null}
        <CustomerComposer
          ref={composer}
          environmentId={threadRef.environmentId}
          onSend={send}
          working={thread.isWorking}
          onStop={thread.interrupt}
          asFrontDesk={operator && !direct}
        />
      </section>
      <main className="my-2.5 mr-2.5 flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-card shadow-(--customer-shadow-card)">
        {backstage && props.team !== null && overview !== null && !conversationDetail ? (
          <>
            <FrameBar tabs={tabs}>
              <span className="flex-1" />
              <BackstageTabs detail={false} onDetail={setConversationDetail} />
            </FrameBar>
            <ProjectBackstage
              team={props.team}
              overview={overview}
              members={props.members}
              current={props.projectRef}
            />
          </>
        ) : backstage ? (
          <>
            <FrameBar tabs={tabs}>
              {props.team !== null && overview !== null ? (
                <>
                  <span className="flex-1" />
                  <BackstageTabs detail onDetail={setConversationDetail} />
                </>
              ) : null}
            </FrameBar>
            <OperatorBackstage
              threadRef={threadRef}
              pendingApprovals={thread.pendingApprovals}
              respondingRequestIds={thread.respondingRequestIds}
              onRespondToApproval={thread.onRespondToApproval}
            />
          </>
        ) : props.view === "docs" ? (
          <>
            <FrameBar tabs={tabs} />
            <ProjectDocs
              projectRef={props.projectRef}
              threadId={threadRef.threadId}
              selected={props.doc}
              onSelect={(doc) => showDoc(doc, true)}
            />
          </>
        ) : document !== null ? (
          <CustomerDocumentView
            threadRef={threadRef}
            projectRef={props.projectRef}
            path={document}
            tabs={tabs}
            onClose={() => setDocument(null)}
            onDocument={openDocument}
          />
        ) : (
          <CustomerPreviewPane
            threadRef={threadRef}
            live={props.team?.address ?? null}
            publishedAt={props.team?.publishedAt ?? null}
            tabs={tabs}
          />
        )}
      </main>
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
      : {
          ...member,
          title: card.title,
          team: card.team,
          members: card.members,
          viewOnly: card.viewOnly,
        };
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
        viewOnly={project.viewOnly}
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
