import type { EnvironmentId } from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import { useState } from "react";

import { CheckIcon, ChevronDownIcon, CircleDotIcon, ClockIcon, XIcon } from "lucide-react";

import { cn } from "../lib/utils";
import { CustomerAvatar } from "./CustomerAvatar";
import { OpsCompanion } from "./OpsCompanion";
import { ReviewRecordDialog, type ReviewAsked } from "./ReviewRecordDialog";
import type { OpsEmployee, OpsTask } from "./opsOverview.logic";
import { taskNow, taskSteps, type StepState, type TaskTone } from "./projectBackstage.logic";
import {
  progressGroups,
  taskTimeline,
  timelineOpen,
  usageOf,
  usageText,
  type TimelineTone,
} from "./taskTimeline.logic";

const STEP_TONE: Record<StepState, string> = {
  done: "bg-success",
  active: "bg-info",
  pending: "bg-border",
  failed: "bg-destructive",
};

export const NOW_TONE: Record<TaskTone, string> = {
  waiting: "text-muted-foreground",
  working: "text-info",
  done: "text-success-foreground",
  failed: "text-error-foreground",
};

/** A request's steps as one thin bar, each step its own segment. */
export function StepBar(props: { task: OpsTask; nowMs: number }) {
  const messages = useMessages();
  const steps = taskSteps(props.task, props.nowMs, messages);
  return (
    <ol className="grid grid-cols-6 gap-1" aria-hidden="true">
      {steps.map((step) => (
        <li key={step.key} className={cn("h-1 rounded-full", STEP_TONE[step.state])} />
      ))}
    </ol>
  );
}

/** The team member holding a request: their companion when the service draws one. */
export function TaskHolder(props: {
  base: string;
  employee: OpsEmployee | undefined;
  /** The name of whoever holds it, when someone does. */
  label?: string | null;
  tone: TaskTone;
  seed: string;
  size: number;
}) {
  if (props.employee) {
    return <OpsCompanion base={props.base} employee={props.employee} size={props.size} />;
  }
  if (props.label)
    return <CustomerAvatar seed={props.seed} size={props.size} label={props.label} />;
  // Nobody holds it: it is waiting, done or stopped, which a mark says better than a face.
  const Mark = TONE_MARK[props.tone];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full",
        TONE_DISC[props.tone],
      )}
      style={{ width: props.size, height: props.size }}
    >
      <Mark style={{ width: props.size * 0.5, height: props.size * 0.5 }} />
    </span>
  );
}

const TONE_MARK = { waiting: ClockIcon, working: CircleDotIcon, done: CheckIcon, failed: XIcon };
const TONE_DISC: Record<TaskTone, string> = {
  waiting: "bg-muted text-muted-foreground",
  working: "bg-info/15 text-info",
  done: "bg-success/15 text-success-foreground",
  failed: "bg-destructive/15 text-error-foreground",
};

const ENTRY_DOT: Record<TimelineTone, string> = {
  plain: "bg-border",
  good: "bg-success",
  bad: "bg-destructive",
};

/** What happened to a request so far, step by step; open by itself when it came back or stopped. */
function TaskTimeline(props: { task: OpsTask; onReview: ((round: number) => void) | null }) {
  const messages = useMessages();
  const entries = taskTimeline(props.task, messages);
  if (entries.length === 0) return null;
  return (
    <details
      open={timelineOpen(props.task)}
      className="text-(length:--customer-note)"
      data-testid="task-timeline"
    >
      <summary className="cursor-pointer text-muted-foreground select-none hover:text-foreground">
        <T>What happened</T>
      </summary>
      <ol className="mt-1.5 flex flex-col gap-1.5">
        {entries.map((entry) => (
          <li key={entry.key} className="flex gap-2">
            <span
              aria-hidden="true"
              className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", ENTRY_DOT[entry.tone])}
            />
            <span className="w-10 shrink-0 text-muted-foreground tabular-nums">
              {new Date(Date.parse(entry.at)).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
              })}
            </span>
            {entry.round !== undefined && props.onReview !== null ? (
              <span className="flex min-w-0 flex-1 flex-wrap gap-x-2">
                {entry.line}
                <button
                  type="button"
                  className="text-info hover:underline"
                  data-testid="review-record-open"
                  onClick={() => props.onReview?.(entry.round ?? 1)}
                >
                  <T>See how</T>
                </button>
              </span>
            ) : entry.notes.length === 0 ? (
              <span
                className={cn(
                  "min-w-0 flex-1",
                  entry.tone === "bad" ? "text-error-foreground" : undefined,
                )}
              >
                {entry.line}
              </span>
            ) : (
              // What was found stays folded: eight findings in full push everything else off the card.
              <details className="min-w-0 flex-1" data-testid="timeline-notes">
                <summary
                  className={cn(
                    "cursor-pointer select-none hover:underline",
                    entry.tone === "bad" ? "text-error-foreground" : undefined,
                  )}
                >
                  {entry.line}
                </summary>
                <ul className="mt-1 flex list-disc flex-col gap-1 pl-4 text-muted-foreground">
                  {entry.notes.map((note) => (
                    <li key={note} className="line-clamp-3 break-words">
                      {note}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
}

/**
 * What the team is doing with what was asked in this conversation: each request, who has it,
 * and how far along it is. It sits above the conversation, not in it, so a reply never lands
 * out of sight behind it; it folds to its headline once nobody is working.
 */
export function TeamProgress(props: {
  tasks: ReadonlyArray<OpsTask>;
  employees: ReadonlyArray<OpsEmployee>;
  base: string;
  nowMs: number;
  /** The live site, once the project has one. */
  address: string | null;
  /** True while a question waits for the customer: it folds so the question has the room. */
  asking: boolean;
  /** The front desk to ask for a round's verification record; without one the timeline only says what happened. */
  desk: EnvironmentId | null;
}) {
  const gt = useGT();
  const messages = useMessages();
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [review, setReview] = useState<ReviewAsked | null>(null);
  if (props.tasks.length === 0) return null;
  const { groups, earlier } = progressGroups(props.tasks);
  const shown = groups.flatMap((group) => group.tasks);
  const busy = shown.some((task) => taskNow(task, messages).tone === "working");
  const live = shown.some((task) => task.live);
  const open = chosen ?? (busy && !props.asking);
  return (
    <div
      className="mx-2 mt-2 flex max-h-[45%] shrink-0 flex-col gap-3 overflow-y-auto rounded-2xl bg-card px-4 py-3.5 shadow-(--customer-shadow-card)"
      data-testid="team-progress"
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setChosen(!open)}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-semibold"
        >
          {busy ? <T>The team is on it</T> : <T>What the team did</T>}
          <ChevronDownIcon
            aria-hidden="true"
            className={cn("size-4 text-muted-foreground", open ? undefined : "-rotate-90")}
          />
        </button>
        {live && props.address ? (
          <a
            href={props.address}
            target="_blank"
            rel="noreferrer"
            className="rounded-full bg-success/15 px-3 py-0.5 text-(length:--customer-note) text-success-foreground hover:bg-success/25"
          >
            <T>Open the site</T>
          </a>
        ) : null}
      </div>
      {groups.map((group) => (
        <div key={group.key} className="flex flex-col gap-3" data-testid="progress-group">
          {group.plan ? (
            <div className="flex items-baseline gap-2 border-t border-border/60 pt-2.5">
              <span className="min-w-0 flex-1 truncate font-medium">{group.plan.title}</span>
              <span className="shrink-0 text-(length:--customer-note) text-muted-foreground">
                {gt("{live} of {of} pieces live", { live: group.plan.live, of: group.plan.of })}
              </span>
            </div>
          ) : null}
          {open && group.plan && usageText(usageOf(group.tasks), messages) ? (
            <div
              className="-mt-2 text-(length:--customer-note) text-muted-foreground tabular-nums"
              data-testid="plan-usage"
            >
              {usageText(usageOf(group.tasks), messages)}
            </div>
          ) : null}
          {(open ? group.tasks : []).map((task) => {
            const now = taskNow(task, messages);
            const employee =
              now.who === null
                ? undefined
                : props.employees.find((entry) => entry.name === now.who);
            const usage = usageText(usageOf([task]), messages);
            return (
              <div key={task.id} className="flex items-start gap-3">
                <TaskHolder
                  base={props.base}
                  employee={employee}
                  label={now.who}
                  tone={now.tone}
                  seed={now.who ?? task.id}
                  size={34}
                />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="truncate font-medium">
                    {task.plan ? `${task.plan.piece}. ${task.title}` : task.title}
                  </div>
                  <div className={cn("truncate text-(length:--customer-note)", NOW_TONE[now.tone])}>
                    {now.line}
                  </div>
                  <StepBar task={task} nowMs={props.nowMs} />
                  {usage ? (
                    <div
                      className="text-(length:--customer-note) text-muted-foreground tabular-nums"
                      data-testid="task-usage"
                    >
                      {usage}
                    </div>
                  ) : null}
                  <TaskTimeline
                    task={task}
                    onReview={
                      props.desk === null
                        ? null
                        : (round) =>
                            setReview({
                              project: task.project,
                              task: task.id,
                              title: task.title,
                              round,
                            })
                    }
                  />
                </div>
              </div>
            );
          })}
        </div>
      ))}
      {props.desk === null ? null : (
        <ReviewRecordDialog desk={props.desk} asked={review} onClose={() => setReview(null)} />
      )}
      {open && earlier > 0 ? (
        <div className="text-(length:--customer-note) text-muted-foreground">
          {gt("{count, plural, one {# earlier request} other {# earlier requests}}", {
            count: earlier,
          })}
        </div>
      ) : null}
    </div>
  );
}
