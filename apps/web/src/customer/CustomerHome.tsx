import { Link, useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import { useState, type ReactNode } from "react";

import { cn } from "../lib/utils";
import { formatRelativeTimeLabel } from "../timestampFormat";
import { yourTurnOf, type YourTurn } from "./attention.logic";
import { useAllEnvironmentShellsBootstrapped } from "../state/entities";
import { Companion } from "./Companion";
import { AttachButton, CustomerAttachmentStrip, transferFiles } from "./CustomerAttachmentStrip";
import { useCustomerAttachments } from "./useCustomerAttachments";
import { CustomerProjectCard, PROJECT_SHELF } from "./CustomerProjectCard";
import { EMPTY, LIST, MORE } from "./looks";
import { OpsCompanion } from "./OpsCompanion";
import { opsHomeCrew } from "./opsOverview.logic";
import { projectTask } from "./projectBackstage.logic";
import { standingOf } from "./taskTimeline.logic";
import { useTeamOverview } from "./teamSource";
import type { FaceProject } from "@t3tools/client-runtime/supersteward/teamProjects";
import { useFaceProjects, useNowMs } from "./useFaceData";
import { useCustomerStart } from "./useCustomerStart";
import { useEnvironmentEmployee } from "./useEnvironmentEmployee";
import { useCustomerWorkEnvironmentId } from "./useFrontDesk";

const HOME_PROJECT_COUNT = 6;
const CREW_SIZE = 48;
// The crew stands a little below the box's top edge, which hides their feet.
const STANDING = "-mb-2.25 flex items-end gap-1";
/** A home screen in both faces: one centred column, the message box first. */
export const HOME_PAGE =
  "flex min-h-0 flex-1 flex-col items-center overflow-y-auto scrollbar-gutter-both px-10 pt-14.5 pb-10";
/** What comes under a home's message box, as wide as three covers. */
export const HOME_COLUMN = "flex w-[904px] max-w-full flex-col";

/** The employee of the environment new projects start on, if it names one. */
export function usePrimaryEmployee() {
  return useEnvironmentEmployee(useCustomerWorkEnvironmentId());
}

/**
 * The big box both faces start work from: a new project, its first thread and turn, then the
 * project's workspace.
 */
function StartBox(props: {
  placeholder: string;
  prompt: string;
  onPrompt: (text: string) => void;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const { start, starting, error } = useCustomerStart();
  const attachments = useCustomerAttachments(useCustomerWorkEnvironmentId());
  const { prompt, onPrompt } = props;
  // The first sentence names the project, so it is needed even with files attached.
  const canStart = prompt.trim().length > 0 && !starting && !attachments.preparing;

  const submit = () => {
    if (!canStart) return;
    const sentAttachments = attachments.take();
    void start(prompt, sentAttachments).then((projectRef) => {
      if (projectRef === null) {
        attachments.restore(sentAttachments);
        return;
      }
      onPrompt("");
      void navigate({ to: "/c/$environmentId/$projectId", params: projectRef });
    });
  };

  return (
    <div
      className="flex w-full flex-col gap-2 rounded-3xl bg-card pt-4.5 pr-3.5 pb-3 pl-5.5 shadow-(--customer-shadow-raised)"
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) event.preventDefault();
      }}
      onDrop={(event) => {
        const files = transferFiles(event.dataTransfer);
        if (files.length === 0) return;
        event.preventDefault();
        void attachments.add(files);
      }}
    >
      <textarea
        value={prompt}
        rows={1}
        disabled={starting}
        aria-label={gt("What you want to make")}
        placeholder={props.placeholder}
        className="field-sizing-content max-h-48 min-h-15.5 w-full resize-none bg-transparent pr-2 text-base/[1.55] outline-none placeholder:text-(--placeholder)"
        onChange={(event) => onPrompt(event.target.value)}
        onPaste={(event) => {
          const files = transferFiles(event.clipboardData);
          if (files.length === 0) return;
          if (event.clipboardData.getData("text/plain") === "") event.preventDefault();
          void attachments.add(files);
        }}
        onKeyDown={(event) => {
          // Enter also confirms an input-method candidate; that one is not a send.
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          submit();
        }}
      />
      <CustomerAttachmentStrip items={attachments.items} onRemove={attachments.remove} />
      <div className="-ml-2 flex items-center gap-2">
        <AttachButton onFiles={(files) => void attachments.add(files)} disabled={starting} />
        <span
          className="min-w-0 flex-1 text-(length:--customer-note) text-error-foreground"
          role="alert"
        >
          {error ?? attachments.error}
        </span>
        {starting ? (
          <span className="text-(length:--customer-note) text-muted-foreground">
            <T>Getting your team started…</T>
          </span>
        ) : null}
        <button
          type="button"
          aria-label={gt("Start", { $context: "button: start building what was described" })}
          disabled={!canStart}
          className="flex size-9 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground disabled:cursor-default disabled:bg-(--customer-fill-2) disabled:text-(--placeholder)"
          onClick={submit}
        >
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          >
            <path d="M8 12.5v-9M4 7.5l4-4 4 4" />
          </svg>
        </button>
      </div>
    </div>
  );
}

/**
 * Who a home screen's message box talks to: the team's companions when the service is connected,
 * else this environment's employee's. Nobody is drawn for a team with no companions.
 */
function HomeCrew() {
  const gt = useGT();
  const employee = usePrimaryEmployee();
  const ops = useTeamOverview();
  const overview = ops.status === "ready" || ops.status === "lost" ? ops.overview : null;
  const crew = overview === null ? [] : opsHomeCrew(overview.employees);
  if (crew.length > 0) {
    return (
      <div className={STANDING}>
        {crew.map((member) => (
          <OpsCompanion
            key={member.id}
            base={ops.status === "none" ? "" : ops.base}
            employee={member}
            size={CREW_SIZE}
            {...(crew.length === 1 || member.role === "desk"
              ? { animation: "waving" as const }
              : {})}
          />
        ))}
      </div>
    );
  }
  if (employee?.companion === undefined) return null;
  return (
    <div className={STANDING}>
      <Companion
        employee={employee}
        animation="waving"
        size={CREW_SIZE}
        seed={employee.id}
        label={gt("{name} waves hello", { name: employee.name })}
      />
    </div>
  );
}

/** What a home screen opens with: what it asks or says, and a line under it. */
export function HomeHeading(props: { children: ReactNode; note: ReactNode; testId?: string }) {
  return (
    <>
      <h1
        className="max-w-[904px] text-center text-4xl/11 font-semibold text-balance"
        data-testid={props.testId}
      >
        {props.children}
      </h1>
      <p className="mt-2.5 mb-5.5 min-h-5.5 max-w-[904px] text-center text-(length:--customer-body) text-balance text-muted-foreground">
        {props.note}
      </p>
    </>
  );
}

/** What both faces start work from: the message box, with the team standing on its top edge. */
export function HomeStart(props: {
  placeholder: string;
  prompt: string;
  onPrompt: (text: string) => void;
}) {
  return (
    <div className="flex w-[680px] max-w-full flex-col items-center">
      <HomeCrew />
      <div className="relative z-1 w-full">
        <StartBox {...props} />
      </div>
    </div>
  );
}

/** The customer's projects that wait on them, each a way straight into its conversation. */
function YourTurnList(props: {
  items: ReadonlyArray<{ readonly project: FaceProject; readonly turn: YourTurn }>;
}) {
  const gt = useGT();
  const messages = useMessages();
  const nowMs = useNowMs();
  const why: Record<YourTurn, string> = {
    answer: gt("The team asked you a question"),
    decide: gt("The team needs you to decide how to go on"),
    retry: gt("It stopped. Send a message to try again."),
  };
  return (
    <section className={cn(HOME_COLUMN, "mt-11.5 gap-3.5")} data-testid="your-turn">
      <h2 className="text-base font-semibold">
        <T context="heading: the reader's projects that wait for them to answer or decide">
          Your turn
        </T>
      </h2>
      <div className={LIST}>
        {props.items.map(({ project, turn }) => (
          <Link
            key={`${project.projectRef.environmentId}:${project.projectRef.projectId}`}
            to="/c/$environmentId/$projectId"
            params={project.projectRef}
            className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-3 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <span aria-hidden="true" className="size-1.75 shrink-0 rounded-full bg-warning" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{project.title}</div>
              <div className="truncate text-(length:--customer-note) text-muted-foreground">
                {why[turn]}
              </div>
            </div>
            <span className="shrink-0 text-(length:--customer-note) text-muted-foreground tabular-nums">
              {formatRelativeTimeLabel(project.updatedAt, nowMs, messages)}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

/** The first screen: one box to say what to make, and the projects already under way. */
export function CustomerHome() {
  const gt = useGT();
  const [prompt, setPrompt] = useState("");
  const ready = useAllEnvironmentShellsBootstrapped();
  const { projects } = useFaceProjects();
  const team = useTeamOverview();
  const overview = team.status === "ready" || team.status === "lost" ? team.overview : null;
  const turns = projects.flatMap((project) => {
    const task =
      overview !== null && project.team !== null
        ? projectTask(overview.tasks, project.team.name)
        : null;
    const turn = yourTurnOf(project.status, task !== null && standingOf(task) === "asking");
    return turn === null ? [] : [{ project, turn }];
  });
  const examples = [
    gt("An event sign-up page"),
    gt("A small expense-claim tool"),
    gt("A shift schedule for our shop"),
    gt("A customer registration form"),
    gt("A dashboard for our numbers"),
  ];

  return (
    <main className={HOME_PAGE}>
      <HomeHeading
        note={
          <T>
            One sentence is enough. The team builds it, checks it, and shows you the result here.
          </T>
        }
      >
        <T>What do you want to make?</T>
      </HomeHeading>
      <HomeStart
        prompt={prompt}
        onPrompt={setPrompt}
        placeholder={gt(
          "For example: a shift schedule page for our shop, where the manager sets shifts and staff can see them",
        )}
      />
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {examples.map((example) => (
          <button
            key={example}
            type="button"
            className="h-8 cursor-pointer rounded-full px-3.5 text-sm text-muted-foreground shadow-(--customer-shadow-line) outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            onClick={() => setPrompt(example)}
          >
            {example}
          </button>
        ))}
      </div>
      {turns.length > 0 ? <YourTurnList items={turns} /> : null}
      <section className={cn(HOME_COLUMN, turns.length > 0 ? "mt-10" : "mt-11.5")}>
        <div className="mb-3.5 flex items-baseline">
          <h2 className="flex-1 text-base font-semibold">
            <T>My projects</T>
          </h2>
          {projects.length > HOME_PROJECT_COUNT ? (
            <Link to="/c/projects" className={MORE}>
              {gt("All {count} ›", { count: projects.length })}
            </Link>
          ) : null}
        </div>
        {projects.length > 0 ? (
          <div className={PROJECT_SHELF}>
            {projects.slice(0, HOME_PROJECT_COUNT).map((project) => (
              <CustomerProjectCard
                key={`${project.projectRef.environmentId}:${project.projectRef.projectId}`}
                project={project}
              />
            ))}
          </div>
        ) : (
          <div className={EMPTY} data-testid="customer-projects-empty">
            {ready ? (
              <T>Nothing here yet. The first thing you ask for becomes your first project.</T>
            ) : (
              <T>Loading your projects…</T>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
