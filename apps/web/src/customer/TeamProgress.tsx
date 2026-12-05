import type { EnvironmentId } from "@t3tools/contracts";
import { T, useGT, useMessages } from "gt-react";
import { useState } from "react";

import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpIcon,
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
import { button, LINK } from "./looks";
import { OpsCompanion } from "./OpsCompanion";
import { ReviewRecordDialog, type ReviewAsked } from "./ReviewRecordDialog";
import type { OpsEmployee, OpsTask } from "./opsOverview.logic";
import { taskNow, teamHands, whyLine, type TaskTone } from "./projectBackstage.logic";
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

// One colour, one meaning, everywhere a request is shown: ink is someone at work, orange waits for
// the customer, green is live. Everything else stays grey, and a mark or words always say it too.
const NOW_TONE: Record<TaskTone, string> = {
  waiting: "text-muted-foreground",
  working: "text-foreground",
  done: "text-success-foreground",
  asking: "text-warning-foreground",
  dropped: "text-muted-foreground",
};

const TONE_OF: Record<Standing, TaskTone> = {
  asking: "asking",
  active: "working",
  waiting: "waiting",
  done: "done",
  dropped: "dropped",
};

const BAR_FILL: Record<Standing, string> = {
  asking: "bg-warning",
  active: "bg-foreground",
  waiting: "bg-muted-foreground/35",
  done: "bg-success",
  dropped: "bg-muted-foreground/35",
};

/** How far along something is, as one thin bar: ink while someone is on it, grey while nobody is. */
function ProgressBar(props: { value: number; standing: Standing; className?: string }) {
  const percent = Math.round(Math.min(1, Math.max(0, props.value)) * 100);
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className={cn("h-0.75 overflow-hidden rounded-full bg-foreground/10", props.className)}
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
export function TaskBar(props: { task: OpsTask; className?: string }) {
  return (
    <ProgressBar
      value={progressOf(props.task)}
      standing={standingOf(props.task)}
      {...(props.className === undefined ? {} : { className: props.className })}
    />
  );
}

const TONE_MARK = {
  waiting: ClockIcon,
  working: CircleDotIcon,
  done: CheckIcon,
  asking: CircleAlertIcon,
  dropped: MinusIcon,
};
const TONE_GROUND: Record<TaskTone, string> = {
  waiting: "bg-muted",
  working: "bg-muted",
  done: "bg-success/12",
  asking: "bg-(--customer-turn-tint)",
  dropped: "bg-muted",
};

/** How something stands, as a mark on a tile: for a request nobody holds, where a face would be. */
function MarkTile(props: { tone: TaskTone; size: number; surface?: boolean }) {
  const Mark = TONE_MARK[props.tone];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-[25%]",
        props.surface ? "bg-card" : TONE_GROUND[props.tone],
        NOW_TONE[props.tone],
      )}
      style={{ width: props.size, height: props.size }}
    >
      <Mark style={{ width: props.size * 0.5, height: props.size * 0.5 }} />
    </span>
  );
}

/** The team member holding a request, on a tile: their companion when the service draws one. */
export function TaskHolder(props: {
  base: string;
  employee: OpsEmployee | undefined;
  /** The name of whoever holds it, when someone does. */
  label?: string | null;
  tone: TaskTone;
  seed: string;
  size: number;
  /** White, for a tile that lies on the fill. */
  surface?: boolean;
}) {
  if (props.employee) {
    return (
      <OpsCompanion
        base={props.base}
        employee={props.employee}
        size={props.size}
        tile={props.surface ? "surface" : "fill"}
      />
    );
  }
  if (props.label) {
    return <CustomerAvatar seed={props.seed} size={props.size} label={props.label} shape="tile" />;
  }
  // Nobody holds it: it is waiting, done or stopped, which a mark says better than a face.
  return (
    <MarkTile tone={props.tone} size={props.size} {...(props.surface ? { surface: true } : {})} />
  );
}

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
  "flex w-full cursor-pointer items-center text-left outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";
const NOTE = "text-(length:--customer-note)";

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
                className={LINK}
                data-testid="review-record-open"
                onClick={() => onReview(props.part.now, entry.round ?? 1)}
              >
                <T>See how</T>
              </button>
            </span>
          ) : entry.notes.length === 0 ? (
            <span className="min-w-0 flex-1">{entry.line}</span>
          ) : (
            // What was found stays folded: eight findings in full push everything else off the list.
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
            className={cn(
              NOTE,
              part.standing === "asking" ? "text-warning-foreground" : "text-muted-foreground",
              open ? "wrap-break-word" : "truncate",
            )}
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

/** What is behind a request: each piece of a plan, or what happened to it step by step. */
function RequestDetail(props: { request: TeamRequest; onReview: OnReview | null }) {
  const messages = useMessages();
  const { request } = props;
  const usage = usageText(usageOf(request.parts.flatMap((part) => part.attempts)), messages);
  return (
    <div className="flex flex-col gap-2.5" data-testid="request-detail">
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
        <div className={cn(NOTE, "text-muted-foreground tabular-nums")} data-testid="task-usage">
          {usage}
        </div>
      ) : null}
    </div>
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
  const who = request.current === null ? null : taskNow(request.current.now, messages).who;
  // A bar that has not moved reads as stuck, so one is drawn only once something of it was begun.
  const bar =
    request.standing === "active" ||
    (request.standing === "waiting" && request.parts.some((part) => part.standing !== "waiting"));
  return (
    <li data-testid="team-request" data-standing={request.standing}>
      {props.first ? null : <div aria-hidden="true" className="ml-15 border-t border-border" />}
      <button
        type="button"
        aria-expanded={props.open}
        onClick={props.onToggle}
        className={cn(ROW, "min-h-15 gap-3 py-2 pr-3 pl-4")}
      >
        <TaskHolder
          base={props.base}
          employee={props.employees.find((entry) => entry.name === who)}
          label={who}
          tone={TONE_OF[request.standing]}
          seed={who ?? request.key}
          size={32}
        />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={cn("font-semibold", props.open ? "wrap-break-word" : "truncate")}>
            {request.title}
          </span>
          <span
            className={cn(
              NOTE,
              "text-muted-foreground",
              props.open ? "wrap-break-word" : "truncate",
            )}
          >
            {statusLine(request)}
          </span>
        </span>
        {bar ? (
          <ProgressBar
            value={request.progress}
            standing={request.standing}
            className="w-14 shrink-0"
          />
        ) : null}
        <Disclosure open={props.open} />
      </button>
      {props.open ? (
        <div className="pr-4 pb-3 pl-15">
          <RequestDetail request={request} onReview={props.onReview} />
        </div>
      ) : null}
    </li>
  );
}

/**
 * A request that did not get done and waits for the customer: why, and the three things they can
 * say about it, each one a sentence put into the conversation for them.
 */
function AskBlock(props: {
  request: TeamRequest;
  open: boolean;
  onToggle: () => void;
  onReview: OnReview | null;
  onSay: ((text: string) => void) | undefined;
  onDraft: ((text: string) => void) | undefined;
  /** True once it was said: the three give way, as saying it twice only queues the same words again. */
  told: boolean;
}) {
  const gt = useGT();
  const statusLine = useStatusLine();
  const messages = useMessages();
  const { request, onSay, onDraft } = props;
  const title = request.title;
  // Someone reading along is not the one asked: to them it waits on the customer.
  const why = request.current === null ? null : whyLine(request.current.now, messages);
  const status =
    onSay !== undefined
      ? statusLine(request)
      : [gt("Waiting for the customer's decision"), why]
          .filter((part) => part !== null)
          .join(" · ");
  return (
    <li
      data-testid="team-request"
      data-standing={request.standing}
      className="mx-2 mb-1 flex gap-3 rounded-lg bg-(--customer-turn-tint) py-3 pr-3 pl-2"
    >
      <MarkTile tone="asking" size={32} surface />
      <div className="flex min-w-0 flex-1 flex-col">
        <button
          type="button"
          aria-expanded={props.open}
          onClick={props.onToggle}
          className="flex w-full cursor-pointer items-start gap-2 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold wrap-break-word">{title}</span>
            <span className={cn(NOTE, "font-medium wrap-break-word text-warning-foreground")}>
              {status}
            </span>
          </span>
          <Disclosure open={props.open} className="mt-0.75" />
        </button>
        {props.open ? (
          <div className="pt-2.5">
            <RequestDetail request={request} onReview={props.onReview} />
          </div>
        ) : null}
        <p className={cn(NOTE, "mt-2 text-muted-foreground")}>
          {onSay === undefined ? (
            <T>
              The customer says what happens next: have it done again, change what they asked for,
              or leave it.
            </T>
          ) : props.told ? (
            <T>It is in the conversation now. The front desk takes it from there.</T>
          ) : (
            <T>
              Tell the front desk what to do next. A tap writes it into the conversation for you.
            </T>
          )}
        </p>
        {onSay === undefined || props.told ? null : (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <button
              type="button"
              className={button("ink", "small")}
              onClick={() => onSay(gt("Do “{title}” again.", { title }))}
            >
              <T context="button: have the team make this request once more">Do it again</T>
            </button>
            {onDraft === undefined ? null : (
              <button
                type="button"
                className={button("lined", "small")}
                onClick={() => onDraft(gt("For “{title}”, change this: ", { title }))}
              >
                <T context="button: start writing how the request should be different">
                  Change the request
                </T>
              </button>
            )}
            <button
              type="button"
              className={button("lined", "small")}
              onClick={() => onSay(gt("Leave “{title}” for now.", { title }))}
            >
              <T context="button: go on without this request">Leave it</T>
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

const SETTLED_KEPT = 3;
const settled = (request: TeamRequest) =>
  request.standing === "done" || request.standing === "dropped";

/**
 * What the team is doing with what was asked in this conversation. Folded, it is one line beside
 * the message box, where the eyes already are: who is at work and how much is live. Opened, it is
 * each request with who has it and how far along it is, and takes its room from the conversation.
 */
export function TeamProgress(props: {
  tasks: ReadonlyArray<OpsTask>;
  employees: ReadonlyArray<OpsEmployee>;
  base: string;
  /** The front desk to ask for a round's verification record; without one the timeline only says what happened. */
  desk: EnvironmentId | null;
  /** Says a sentence in the conversation as the customer; absent where the reader is not the one to decide. */
  onSay?: ((text: string) => void) | undefined;
  /** Starts a sentence in the message box for the customer to finish. */
  onDraft?: ((text: string) => void) | undefined;
}) {
  const gt = useGT();
  const messages = useMessages();
  const [open, setOpen] = useState(false);
  const [toggled, setToggled] = useState<Readonly<Record<string, boolean>>>({});
  const [all, setAll] = useState(false);
  const [told, setTold] = useState<ReadonlyArray<string>>([]);
  const [review, setReview] = useState<ReviewAsked | null>(null);
  if (props.tasks.length === 0) return null;
  const { requests, earlier } = teamRequests(props.tasks);
  const everything = [...requests, ...earlier];
  const unsettled = everything.filter((request) => !settled(request));
  const done = everything.filter(settled);
  const count = (...standings: ReadonlyArray<Standing>) =>
    everything.filter((request) => standings.includes(request.standing)).length;
  const asking = count("asking");
  const underWay = count("active", "waiting");
  const live = count("done");
  const dropped = count("dropped");
  const first = unsettled[0];
  const shown = (request: TeamRequest) => toggled[request.key] ?? false;
  const toggle = (request: TeamRequest) =>
    setToggled({ ...toggled, [request.key]: !shown(request) });
  // What is settled stays behind one line while anything is still open; once nothing is, the
  // newest few are the list.
  const kept = unsettled.length > 0 ? 0 : SETTLED_KEPT;
  const doneShown = all ? done : done.slice(0, kept);
  const tally = [
    live > 0 ? gt("{count} live", { count: live }) : null,
    dropped > 0 ? gt("{count} not done", { count: dropped }) : null,
  ]
    .filter((part) => part !== null)
    .join(" · ");
  const headline =
    asking > 0 ? (
      props.onSay === undefined ? (
        <T>Waiting for the customer's decision</T>
      ) : (
        <T>Needs your decision</T>
      )
    ) : underWay > 1 ? (
      gt("{count, plural, one {The team is on # thing} other {The team is on # things}}", {
        count: underWay,
      })
    ) : underWay === 1 ? (
      <T>The team is on it</T>
    ) : (
      <T>What the team did</T>
    );
  const detail =
    first === undefined
      ? tally
      : asking > 1
        ? `${first.title} +${asking - 1}`
        : asking === 1 || underWay === 1
          ? first.title
          : null;
  const liveOf =
    everything.length > 1 ? gt("{live}/{total} live", { live, total: everything.length }) : null;
  const crew = teamHands(props.tasks, props.employees, messages).slice(0, 4);
  const onReview: OnReview | null =
    props.desk === null
      ? null
      : (task, round) =>
          setReview({ project: task.project, task: task.id, title: task.title, round });
  // Said, the sentence is in the conversation, so that is what to look at next.
  const say = (request: TeamRequest, send: ((text: string) => void) | undefined) =>
    send === undefined
      ? undefined
      : (text: string) => {
          setTold([...told, request.key]);
          setOpen(false);
          send(text);
        };
  // A draft is not said yet, so the three stay there to pick again; the message box is next.
  const { onDraft } = props;
  const draft =
    onDraft === undefined
      ? undefined
      : (text: string) => {
          setOpen(false);
          onDraft(text);
        };
  return (
    // At most half the column: the conversation is what the reader came for.
    <div className="flex max-h-1/2 shrink-0 flex-col pb-2" data-testid="team-progress">
      {open ? (
        <div className="flex min-h-0 flex-col overflow-hidden rounded-xl bg-card shadow-(--customer-shadow-raised)">
          <button
            type="button"
            aria-expanded
            onClick={() => setOpen(false)}
            className="flex h-11.5 w-full shrink-0 cursor-pointer items-center gap-2 pr-3 pl-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">{headline}</span>
            {liveOf === null ? null : (
              <span className={cn(NOTE, "shrink-0 text-muted-foreground tabular-nums")}>
                {liveOf}
              </span>
            )}
            <ChevronDownIcon
              aria-hidden="true"
              className="size-4.5 shrink-0 text-muted-foreground"
            />
          </button>
          <div className="min-h-0 overflow-y-auto">
            <ul className="flex flex-col pb-1">
              {unsettled
                .filter((request) => request.standing === "asking")
                .map((request) => (
                  <AskBlock
                    key={request.key}
                    request={request}
                    open={shown(request)}
                    onToggle={() => toggle(request)}
                    onReview={onReview}
                    onSay={say(request, props.onSay)}
                    onDraft={draft}
                    told={told.includes(request.key)}
                  />
                ))}
              {[...unsettled.filter((request) => request.standing !== "asking"), ...doneShown].map(
                (request, index) => (
                  <RequestRow
                    key={request.key}
                    request={request}
                    base={props.base}
                    employees={props.employees}
                    first={index === 0}
                    open={shown(request)}
                    onToggle={() => toggle(request)}
                    onReview={onReview}
                  />
                ),
              )}
            </ul>
            {done.length > kept ? (
              <button
                type="button"
                aria-expanded={all}
                onClick={() => setAll(!all)}
                className={cn(
                  ROW,
                  NOTE,
                  "h-11 gap-2.5 border-t border-border pr-3 pl-4 text-muted-foreground",
                )}
                data-testid="earlier-requests"
              >
                {!all && kept === 0 && live > 0 ? (
                  <span aria-hidden="true" className="size-1.75 shrink-0 rounded-full bg-success" />
                ) : null}
                <span className="min-w-0 flex-1 truncate">
                  {all
                    ? gt("Show fewer")
                    : kept === 0
                      ? tally
                      : gt(
                          "{count, plural, one {Show # earlier request} other {Show # earlier requests}}",
                          { count: done.length - kept },
                        )}
                </span>
                <Disclosure open={all} />
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <button
          type="button"
          aria-expanded={false}
          onClick={() => setOpen(true)}
          className={cn(
            "flex h-11.5 w-full shrink-0 cursor-pointer items-center gap-2.5 rounded-lg pr-2.5 pl-2.25 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            asking > 0 ? "bg-(--customer-turn-tint)" : "bg-muted hover:bg-(--customer-fill-2)",
          )}
        >
          {asking > 0 ? (
            <MarkTile tone="asking" size={28} surface />
          ) : crew.length > 0 ? (
            <span className="flex shrink-0">
              {crew.map((hand, index) => (
                <span
                  key={hand.name}
                  className={cn("rounded-[25%] ring-2 ring-muted", index > 0 ? "-ml-1.25" : null)}
                >
                  <TaskHolder
                    base={props.base}
                    employee={hand.employee}
                    label={hand.name}
                    tone="working"
                    seed={hand.name}
                    size={28}
                    surface
                  />
                </span>
              ))}
            </span>
          ) : (
            <MarkTile tone={underWay > 0 ? "waiting" : "done"} size={28} surface />
          )}
          <span className="min-w-0 flex-1 truncate text-sm">
            <span className="font-semibold">{headline}</span>
            {detail ? <span className="text-muted-foreground"> · {detail}</span> : null}
          </span>
          {liveOf === null ? null : (
            <span
              className={cn(
                NOTE,
                "flex shrink-0 items-center gap-2 text-muted-foreground tabular-nums",
              )}
            >
              <ProgressBar value={live / everything.length} standing="active" className="w-11" />
              {liveOf}
            </span>
          )}
          <ChevronUpIcon aria-hidden="true" className="size-4.5 shrink-0 text-muted-foreground" />
        </button>
      )}
      {props.desk === null ? null : (
        <ReviewRecordDialog desk={props.desk} asked={review} onClose={() => setReview(null)} />
      )}
    </div>
  );
}
