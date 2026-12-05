import type { EnvironmentId } from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import { useState } from "react";

import {
  ArrowUpRightIcon,
  CheckIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleDotIcon,
  CircleMinusIcon,
  ClockIcon,
  MinusIcon,
} from "lucide-react";

import { cn } from "../lib/utils";
import { CustomerAvatar } from "./CustomerAvatar";
import { OpsCompanion } from "./OpsCompanion";
import { ReviewRecordDialog, type ReviewAsked } from "./ReviewRecordDialog";
import type { OpsEmployee, OpsTask } from "./opsOverview.logic";
import { taskNow, whyLine, type TaskTone } from "./projectBackstage.logic";
import {
  progressOf,
  standingOf,
  taskTimeline,
  teamRequests,
  usageOf,
  usageText,
  type RequestPart,
  type Standing,
  type TeamRequest,
  type TimelineTone,
} from "./taskTimeline.logic";

// One colour, one meaning, everywhere a request is shown: blue is someone at work, amber waits for
// the customer, green is live. Everything else stays grey, and a mark or words always say it too.
export const NOW_TONE: Record<TaskTone, string> = {
  waiting: "text-muted-foreground",
  working: "text-info-foreground",
  done: "text-success-foreground",
  asking: "text-warning-foreground",
  dropped: "text-muted-foreground",
};

// The words under a title stay grey: blue words read as something to click, and the mark and the
// bar beside them already carry the colour. Only what waits for the customer is said in colour.
const lineTone = (standing: Standing) =>
  standing === "asking" ? "text-warning-foreground" : "text-muted-foreground";

const TONE_OF: Record<Standing, TaskTone> = {
  asking: "asking",
  active: "working",
  waiting: "waiting",
  done: "done",
  dropped: "dropped",
};

const BAR_FILL: Record<Standing, string> = {
  asking: "bg-warning",
  active: "bg-info",
  waiting: "bg-muted-foreground/35",
  done: "bg-success",
  dropped: "bg-muted-foreground/35",
};

/** How far along something is, as one thin bar: blue while someone is on it, grey while nobody is. */
function ProgressBar(props: { value: number; standing: Standing; className?: string }) {
  const percent = Math.round(Math.min(1, Math.max(0, props.value)) * 100);
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className={cn("h-1 overflow-hidden rounded-full bg-border", props.className)}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-300",
          BAR_FILL[props.standing],
        )}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

/** One request's bar, where a request is shown by itself. */
export function TaskBar(props: { task: OpsTask }) {
  return <ProgressBar value={progressOf(props.task)} standing={standingOf(props.task)} />;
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

const TONE_MARK = {
  waiting: ClockIcon,
  working: CircleDotIcon,
  done: CheckIcon,
  asking: CircleAlertIcon,
  dropped: MinusIcon,
};
const TONE_DISC: Record<TaskTone, string> = {
  waiting: "bg-muted-foreground/10 text-muted-foreground",
  working: "bg-info/12 text-info-foreground",
  done: "bg-success/15 text-success-foreground",
  asking: "bg-warning/15 text-warning-foreground",
  dropped: "bg-muted-foreground/10 text-muted-foreground",
};

const PART_MARK = {
  asking: CircleAlertIcon,
  active: CircleDotIcon,
  waiting: CircleDashedIcon,
  done: CircleCheckIcon,
  dropped: CircleMinusIcon,
};

const ENTRY_DOT: Record<TimelineTone, string> = {
  plain: "bg-muted-foreground/30",
  good: "bg-success",
  bad: "bg-muted-foreground/70",
};

const ROW =
  "flex w-full items-center gap-3 text-left outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";
const NOTE = "text-(length:--customer-note)";
/** Where a row's text starts: the card's edge, the face, and the gap after it. */
const INSET = "pl-15";

type OnReview = (task: OpsTask, round: number) => void;

function Disclosure(props: { open: boolean; className?: string }) {
  return (
    <ChevronRightIcon
      aria-hidden="true"
      className={cn(
        "size-4 shrink-0 text-muted-foreground/70 transition-transform duration-150",
        props.open ? "rotate-90" : undefined,
        props.className,
      )}
    />
  );
}

/** A request's status line: where it stands, and why when it waits for the customer. */
function useStatusLine() {
  const gt = useGT();
  const messages = useMessages();
  return (request: TeamRequest): string => {
    const { current, parts, of } = request;
    if (current === null) {
      const live = parts.filter((part) => part.standing === "done").length;
      if (of === null) return taskNow(parts[0]!.now, messages).line;
      if (request.standing === "done") return gt("All {of} pieces live", { of });
      return live === 0
        ? gt("Not done")
        : gt("{live} of {of} pieces live, the rest not done", { live, of });
    }
    const line = partLine(current, messages);
    return of === null || !current.asked.plan
      ? line
      : gt("Piece {piece} of {of}: {line}", { piece: current.asked.plan.piece, of, line });
  };
}

function partLine(part: RequestPart, messages: ReturnType<typeof useMessages>): string {
  const now = taskNow(part.now, messages);
  const why = part.standing === "asking" ? whyLine(part.now, messages) : null;
  return why === null ? now.line : `${now.line} · ${why}`;
}

/** What happened to one thing that was asked for, step by step, across every time it was made. */
function PartTimeline(props: { part: RequestPart; onReview: OnReview | null }) {
  const messages = useMessages();
  const entries = taskTimeline(props.part, messages);
  if (entries.length === 0) {
    return (
      <div className={cn(NOTE, "text-muted-foreground")}>
        <T>Nothing has happened to it yet.</T>
      </div>
    );
  }
  const { onReview } = props;
  return (
    <ol className={cn("flex flex-col gap-1.5", NOTE)} data-testid="task-timeline">
      {entries.map((entry) => (
        <li key={entry.key} className="flex gap-2">
          <span className="w-10 shrink-0 text-muted-foreground tabular-nums">
            {new Date(Date.parse(entry.at)).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            })}
          </span>
          <span
            aria-hidden="true"
            className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", ENTRY_DOT[entry.tone])}
          />
          {entry.round !== undefined && onReview !== null ? (
            <span className="flex min-w-0 flex-1 flex-wrap gap-x-2">
              {entry.line}
              <button
                type="button"
                className="text-info-foreground hover:underline"
                data-testid="review-record-open"
                onClick={() => onReview(props.part.now, entry.round ?? 1)}
              >
                <T>See how</T>
              </button>
            </span>
          ) : entry.notes.length === 0 ? (
            <span className="min-w-0 flex-1">{entry.line}</span>
          ) : (
            // What was found stays folded: eight findings in full push everything else off the card.
            <details className="group min-w-0 flex-1" data-testid="timeline-notes">
              <summary className="flex cursor-pointer list-none items-center gap-1 select-none hover:text-foreground">
                <span className="min-w-0">{entry.line}</span>
                <ChevronRightIcon
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-muted-foreground/70 transition-transform duration-150 group-open:rotate-90"
                />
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
  );
}

/** One piece of a plan: its mark, its name and where it stands, with what happened to it underneath. */
function PieceRow(props: { part: RequestPart; onReview: OnReview | null }) {
  const messages = useMessages();
  const [open, setOpen] = useState(false);
  const { part } = props;
  const Mark = PART_MARK[part.standing];
  return (
    <li data-testid="plan-piece">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={cn(ROW, "items-start gap-2 rounded-lg py-1.5 pr-1 pl-1")}
      >
        <Mark
          aria-hidden="true"
          className={cn("mt-0.5 size-4 shrink-0", NOW_TONE[TONE_OF[part.standing]])}
        />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={open ? "wrap-break-word" : "truncate"}>
            {part.asked.plan ? `${part.asked.plan.piece}. ${part.asked.title}` : part.asked.title}
          </span>
          <span
            className={cn(NOTE, lineTone(part.standing), open ? "wrap-break-word" : "truncate")}
          >
            {partLine(part, messages)}
          </span>
        </span>
        <Disclosure open={open} className="mt-0.5 size-3.5" />
      </button>
      {open ? (
        <div className="pt-1 pb-2 pl-7">
          <PartTimeline part={part} onReview={props.onReview} />
        </div>
      ) : null}
    </li>
  );
}

/**
 * One request as the customer made it: who has it, where it stands and how far along it is. A plan
 * is one row with its pieces behind it, and so is a request that was done again.
 */
function RequestRow(props: {
  request: TeamRequest;
  base: string;
  employees: ReadonlyArray<OpsEmployee>;
  first: boolean;
  open: boolean;
  onToggle: () => void;
  onReview: OnReview | null;
}) {
  const messages = useMessages();
  const statusLine = useStatusLine();
  const { request } = props;
  const tone = TONE_OF[request.standing];
  const who = request.current === null ? null : taskNow(request.current.now, messages).who;
  const usage = usageText(usageOf(request.parts.flatMap((part) => part.attempts)), messages);
  // A bar that has not moved reads as stuck, so one is drawn only once something of it was begun.
  const bar =
    request.standing === "active" ||
    request.standing === "asking" ||
    (request.standing === "waiting" && request.parts.some((part) => part.standing !== "waiting"));
  return (
    <li data-testid="team-request" data-standing={request.standing}>
      {props.first ? null : <div aria-hidden="true" className="ml-15 border-t border-border/70" />}
      <button
        type="button"
        aria-expanded={props.open}
        onClick={props.onToggle}
        className={cn(ROW, "px-4 py-2.5")}
      >
        <TaskHolder
          base={props.base}
          employee={props.employees.find((entry) => entry.name === who)}
          label={who}
          tone={tone}
          seed={who ?? request.key}
          size={32}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={cn("font-medium", props.open ? "wrap-break-word" : "truncate")}>
            {request.title}
          </span>
          <span
            className={cn(
              NOTE,
              lineTone(request.standing),
              props.open ? "wrap-break-word" : "truncate",
            )}
          >
            {statusLine(request)}
          </span>
          {bar ? (
            <ProgressBar value={request.progress} standing={request.standing} className="mt-1.5" />
          ) : null}
        </span>
        <Disclosure open={props.open} />
      </button>
      {props.open ? (
        <div className={cn("flex flex-col gap-2.5 pr-4 pb-3", INSET)} data-testid="request-detail">
          {request.standing === "asking" ? (
            <p className={cn(NOTE, "text-muted-foreground")}>
              <T>
                Tell the front desk in the conversation what to do next: have it done again, change
                what you asked for, or leave it.
              </T>
            </p>
          ) : null}
          {request.of === null ? (
            <PartTimeline part={request.parts[0]!} onReview={props.onReview} />
          ) : (
            <ul className="-ml-1 flex flex-col" data-testid="plan-pieces">
              {request.parts.map((part) => (
                <PieceRow key={part.asked.id} part={part} onReview={props.onReview} />
              ))}
            </ul>
          )}
          {usage ? (
            <div
              className={cn(NOTE, "text-muted-foreground tabular-nums")}
              data-testid="task-usage"
            >
              {usage}
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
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
  /** The live site, once the project has one. */
  address: string | null;
  /** True while a question waits for the customer: it folds so the question has the room. */
  asking: boolean;
  /** The front desk to ask for a round's verification record; without one the timeline only says what happened. */
  desk: EnvironmentId | null;
}) {
  const gt = useGT();
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [toggled, setToggled] = useState<Readonly<Record<string, boolean>>>({});
  const [all, setAll] = useState(false);
  const [review, setReview] = useState<ReviewAsked | null>(null);
  if (props.tasks.length === 0) return null;
  const { requests, earlier } = teamRequests(props.tasks);
  const count = (...standings: ReadonlyArray<Standing>) =>
    [...requests, ...earlier].filter((request) => standings.includes(request.standing)).length;
  const asking = count("asking");
  const underWay = count("active", "waiting");
  const busy = count("active") > 0;
  const live = props.tasks.some((task) => task.live);
  const shown = (request: TeamRequest) => toggled[request.key] ?? request.standing === "asking";
  const open = chosen ?? ((busy || asking > 0) && !props.asking);
  // Folded, the headline is followed by the one count that says the most: what is still under way,
  // or once nothing is, how it all ended.
  const tally =
    underWay > 0
      ? gt("{count} under way", { count: underWay })
      : [
          count("done") > 0 ? gt("{count} live", { count: count("done") }) : null,
          count("dropped") > 0 ? gt("{count} not done", { count: count("dropped") }) : null,
        ]
          .filter((part) => part !== null)
          .join(" · ");
  const onReview: OnReview | null =
    props.desk === null
      ? null
      : (task, round) =>
          setReview({ project: task.project, task: task.id, title: task.title, round });
  return (
    // At most a third of the column: the conversation is what the reader came for and keeps the most room.
    <div
      className="mx-2 mt-2 flex max-h-1/3 shrink-0 flex-col overflow-y-auto rounded-2xl bg-card shadow-(--customer-shadow-card)"
      data-testid="team-progress"
    >
      <div className="sticky top-0 z-10 flex items-center gap-2 bg-card py-1 pr-4 pl-1">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setChosen(!open)}
          className={cn(ROW, "min-w-0 flex-1 gap-1.5 rounded-xl py-2 pr-2 pl-3")}
        >
          {asking > 0 ? (
            <CircleAlertIcon
              aria-hidden="true"
              className="size-4 shrink-0 text-warning-foreground"
            />
          ) : null}
          <span className="shrink-0 font-semibold">
            {asking > 0 ? (
              <T>Needs your decision</T>
            ) : underWay > 0 ? (
              <T>The team is on it</T>
            ) : (
              <T>What the team did</T>
            )}
          </span>
          {open ? null : (
            <span className={cn("min-w-0 truncate text-muted-foreground", NOTE)}>{tally}</span>
          )}
          <Disclosure open={open} />
        </button>
        {live && props.address ? (
          <a
            href={props.address}
            target="_blank"
            rel="noreferrer"
            className={cn(
              "flex shrink-0 items-center gap-1 rounded-full bg-secondary py-1 pr-2 pl-3 font-medium text-foreground hover:bg-accent",
              NOTE,
            )}
          >
            <T>Open the site</T>
            <ArrowUpRightIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
          </a>
        ) : null}
      </div>
      {open ? (
        <ul className={cn("flex flex-col", earlier.length === 0 ? "pb-1" : undefined)}>
          {[...requests, ...(all ? earlier : [])].map((request, index) => (
            <RequestRow
              key={request.key}
              request={request}
              base={props.base}
              employees={props.employees}
              first={index === 0}
              open={shown(request)}
              onToggle={() => setToggled({ ...toggled, [request.key]: !shown(request) })}
              onReview={onReview}
            />
          ))}
        </ul>
      ) : null}
      {open && earlier.length > 0 ? (
        <>
          <div aria-hidden="true" className="ml-15 border-t border-border/70" />
          <button
            type="button"
            aria-expanded={all}
            onClick={() => setAll(!all)}
            className={cn(ROW, INSET, NOTE, "py-2.5 pr-4 text-info-foreground")}
            data-testid="earlier-requests"
          >
            {all
              ? gt("Show fewer")
              : gt(
                  "{count, plural, one {Show # earlier request} other {Show # earlier requests}}",
                  { count: earlier.length },
                )}
          </button>
        </>
      ) : null}
      {props.desk === null ? null : (
        <ReviewRecordDialog desk={props.desk} asked={review} onClose={() => setReview(null)} />
      )}
    </div>
  );
}
