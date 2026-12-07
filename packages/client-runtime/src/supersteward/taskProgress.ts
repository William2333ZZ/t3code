import type { OpsTask } from "./teamOverview.ts";

/** The requests of one conversation as they are shown: a plan's pieces together, in the plan's order. */
export interface ProgressGroup {
  readonly key: string;
  /** The plan these are pieces of; null for a request handed in by itself. */
  readonly plan: { readonly title: string; readonly of: number; readonly live: number } | null;
  readonly tasks: ReadonlyArray<OpsTask>;
}

/**
 * Groups a conversation's requests, newest first as given. Every piece of a plan is kept, since
 * the plan is what the customer agreed to; requests handed in alone are cut to `alone`.
 */
export function progressGroups(
  tasks: ReadonlyArray<OpsTask>,
  alone = 3,
): { readonly groups: ReadonlyArray<ProgressGroup>; readonly earlier: number } {
  const groups: Array<{ key: string; plan: OpsTask["plan"]; tasks: OpsTask[] }> = [];
  let kept = 0;
  let earlier = 0;
  for (const task of tasks) {
    const plan = task.plan ?? null;
    if (plan === null) {
      if (kept >= alone) {
        earlier += 1;
        continue;
      }
      kept += 1;
      groups.push({ key: task.id, plan: null, tasks: [task] });
      continue;
    }
    const group = groups.find((entry) => entry.plan?.id === plan.id);
    if (group === undefined) groups.push({ key: plan.id, plan, tasks: [task] });
    else group.tasks.push(task);
  }
  return {
    earlier,
    groups: groups.map((group) => ({
      key: group.key,
      plan:
        group.plan == null
          ? null
          : {
              title: group.plan.title,
              of: group.plan.of,
              live: group.tasks.filter((task) => task.live).length,
            },
      tasks: [...group.tasks].sort(
        (left, right) => (left.plan?.piece ?? 0) - (right.plan?.piece ?? 0),
      ),
    })),
  };
}

/** How a request stands with the customer. */
export type Standing =
  /** It did not get done and waits for the customer to say what to do. */
  | "asking"
  /** Someone on the team has it. */
  | "active"
  /** Nobody has it yet, or it was stopped until the customer says to go on. */
  | "waiting"
  /** Live. */
  | "done"
  /** It did not get done and the customer went on without it. */
  | "dropped";

/** How one request stands by itself, whatever was asked again in its place. */
export function standingOf(task: OpsTask): Standing {
  if (task.live) return "done";
  // Someone invited to look is never the one asked what to do about it.
  if (task.state === "failed") {
    return task.dropped || task.redone_by || task.view_only ? "dropped" : "asking";
  }
  return task.state === "queued" ? "waiting" : "active";
}

/** One thing that was asked for, each time it was made. */
export interface RequestPart {
  /** As it was first asked: its title is the one the customer knows. */
  readonly asked: OpsTask;
  /** Each time it was made, oldest first. The first is `asked`; the last, `now`, says how it stands. */
  readonly attempts: ReadonlyArray<OpsTask>;
  readonly now: OpsTask;
  readonly standing: Standing;
}

/** What the customer asked for as one thing: a plan they agreed to, or a request handed in by itself. */
export interface TeamRequest {
  readonly key: string;
  readonly title: string;
  /** A plan's pieces in the plan's order; the one request otherwise. */
  readonly parts: ReadonlyArray<RequestPart>;
  /** How many pieces the plan has; null for a request handed in by itself. */
  readonly of: number | null;
  /** `dropped` here is settled with something left undone, whatever else of it went live. */
  readonly standing: Standing;
  /** The part that says where the whole of it stands; null once nothing more will happen to it. */
  readonly current: RequestPart | null;
  /** How much of it is settled, from 0 to 1. */
  readonly progress: number;
}

const REACHED = { queued: 0.04, working: 0.3, verifying: 0.65, merged: 0.9, failed: 0.04 } as const;

function partProgress(part: RequestPart): number {
  if (part.standing === "done" || part.standing === "dropped") return 1;
  const { now } = part;
  // What did not get done stands where it stopped.
  if (part.standing === "asking") {
    return now.at.verifying ? REACHED.verifying : now.at.working ? REACHED.working : REACHED.queued;
  }
  return REACHED[now.state];
}

/** How far along one request is by itself, from 0 to 1. */
export function progressOf(task: OpsTask): number {
  return partProgress({ asked: task, attempts: [task], now: task, standing: standingOf(task) });
}

const RANK: Record<Standing, number> = { asking: 0, active: 1, waiting: 1, done: 2, dropped: 2 };

/**
 * A conversation's requests as the customer made them, from its tasks given newest first: a plan is
 * one request, and one done again is the same request, standing as its newest try does. What waits
 * for the customer comes first, then what is under way, then the newest `kept` of what is settled.
 */
export function teamRequests(
  tasks: ReadonlyArray<OpsTask>,
  kept = 3,
): { readonly requests: ReadonlyArray<TeamRequest>; readonly earlier: ReadonlyArray<TeamRequest> } {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const place = new Map(tasks.map((task, index) => [task.id, index]));
  // A redo is asked after what it does again. Anything else is not followed, so nothing loops.
  const again = (task: OpsTask) => {
    const next = task.state === "failed" && task.redone_by ? byId.get(task.redone_by) : undefined;
    return next && (place.get(next.id) ?? 0) < (place.get(task.id) ?? 0) ? next : undefined;
  };
  const redos = new Set(tasks.flatMap((task) => again(task)?.id ?? []));
  const partOf = (asked: OpsTask): RequestPart => {
    const attempts = [asked];
    for (let next = again(asked); next; next = again(next)) attempts.push(next);
    const now = attempts.at(-1) ?? asked;
    return { asked, attempts, now, standing: standingOf(now) };
  };
  const requestOf = (
    key: string,
    title: string,
    of: number | null,
    parts: ReadonlyArray<RequestPart>,
  ): TeamRequest => {
    const first = (standing: Standing) => parts.find((part) => part.standing === standing);
    const current = first("asking") ?? first("active") ?? first("waiting") ?? null;
    return {
      key,
      title,
      parts,
      of,
      standing:
        current?.standing ?? (parts.every((part) => part.standing === "done") ? "done" : "dropped"),
      current,
      progress:
        parts.reduce((sum, part) => sum + partProgress(part), 0) /
        Math.max(of ?? 1, parts.length, 1),
    };
  };
  const plans = new Map<string, OpsTask[]>();
  const made: TeamRequest[] = [];
  for (const task of tasks) {
    if (redos.has(task.id)) continue;
    const plan = task.plan ?? null;
    if (plan === null) {
      made.push(requestOf(task.id, task.title, null, [partOf(task)]));
      continue;
    }
    const pieces = plans.get(plan.id);
    if (pieces === undefined) plans.set(plan.id, [task]);
    else pieces.push(task);
  }
  for (const [id, pieces] of plans) {
    const plan = pieces[0]?.plan;
    if (!plan) continue;
    const parts = [...pieces]
      .sort((left, right) => (left.plan?.piece ?? 0) - (right.plan?.piece ?? 0))
      .map(partOf);
    made.push(requestOf(id, plan.title, Math.max(plan.of, parts.length), parts));
  }
  // A request sits where the newest of everything made for it does.
  const newest = (request: TeamRequest) =>
    Math.min(
      ...request.parts.flatMap((part) => part.attempts.map((task) => place.get(task.id) ?? 0)),
    );
  const ordered = made
    .map((request) => ({ request, rank: RANK[request.standing], at: newest(request) }))
    .sort((left, right) => left.rank - right.rank || left.at - right.at)
    .map((entry) => entry.request);
  const settled = (request: TeamRequest) => RANK[request.standing] === 2;
  const open = ordered.filter((request) => !settled(request));
  const done = ordered.filter(settled);
  return { requests: [...open, ...done.slice(0, kept)], earlier: done.slice(kept) };
}

/** What some requests used together; null when nothing is known of any of them. */
export function usageOf(
  tasks: ReadonlyArray<OpsTask>,
): { readonly tokens: number; readonly cost: number } | null {
  const known = tasks.flatMap((task) => (task.usage ? [task.usage] : []));
  if (known.length === 0) return null;
  return {
    tokens: known.reduce((sum, usage) => sum + usage.tokens, 0),
    cost: known.reduce((sum, usage) => sum + usage.cost, 0),
  };
}

/** Usage as the two things a sentence about it needs; null when there is nothing to say. */
export function usageWords(
  usage: { readonly tokens: number; readonly cost: number } | null,
  locale?: string,
): { readonly tokens: string; readonly cost: string | null } | null {
  if (usage === null || usage.tokens <= 0) return null;
  return {
    tokens: new Intl.NumberFormat(locale, {
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(usage.tokens),
    // No cost at all means the service had no price for the model, which is not the same as free.
    // A cost too small to show is shown as the least there is.
    cost: usage.cost > 0 ? Math.max(usage.cost, 0.01).toFixed(2) : null,
  };
}

export type TimelineTone = "plain" | "good" | "bad";

export interface TimelineEntry {
  readonly key: string;
  readonly at: string;
  readonly line: string;
  readonly tone: TimelineTone;
  /** What a review found, or why a check failed: shown when the line is opened. */
  readonly notes: ReadonlyArray<string>;
  /** The round of verification this line began, whose record can be asked for once it ended. */
  readonly round?: number;
}

/** What was kept of one round of verification: what the reviewer ran, and what was said. */
export interface ReviewRecord {
  readonly steps: ReadonlyArray<{
    readonly what: string;
    readonly command: string;
    readonly ok: boolean;
  }>;
  /** What the reviewer wrote, oldest first; what it was asked is left out. */
  readonly said: ReadonlyArray<string>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** A round's record as the service sends it; null when it is not one. */
export function readReviewRecord(raw: unknown): ReviewRecord | null {
  if (!isRecord(raw) || !Array.isArray(raw.said)) return null;
  const steps = Array.isArray(raw.steps) ? raw.steps : [];
  return {
    steps: steps.filter(isRecord).map((step) => ({
      what: typeof step.what === "string" ? step.what : "",
      command: typeof step.command === "string" ? step.command : "",
      ok: step.ok !== false,
    })),
    said: raw.said
      .filter(isRecord)
      .flatMap((message) =>
        message.role === "assistant" && typeof message.text === "string" && message.text !== ""
          ? [message.text]
          : [],
      ),
  };
}

/** The sentences of a timeline, in the language of whichever app shows it. */
export interface TimelineWords {
  readonly started: (name: string | null) => string;
  readonly review: (round: number, extra: boolean) => string;
  readonly checkFailed: () => string;
  readonly noTests: () => string;
  readonly returned: (round: number, count: number) => string;
  readonly quiet: (again: boolean) => string;
  readonly awaiting: () => string;
  readonly gaveUp: (round: number) => string;
  readonly merged: () => string;
  readonly live: () => string;
}

/**
 * What happened to a request, oldest first: when it was started, each round of verification and
 * what came back, and how it ended. Read from the states the service saw and the steps it wrote down.
 */
export function timelineEntries(task: OpsTask, words: TimelineWords): ReadonlyArray<TimelineEntry> {
  const entries: TimelineEntry[] = [];
  const add = (
    key: string,
    at: string | undefined,
    line: string,
    tone: TimelineTone = "plain",
    notes: ReadonlyArray<string> = [],
    round?: number,
  ) => {
    if (at !== undefined) {
      entries.push({ key, at, line, tone, notes, ...(round === undefined ? {} : { round }) });
    }
  };
  add("started", task.at.working, words.started(task.worker ?? null));
  (task.events ?? []).forEach((event, index) => {
    const key = `${event.kind}:${index}`;
    const round = event.round ?? 1;
    if (event.kind === "review") {
      add(key, event.at, words.review(round, event.extra === true), "plain", [], round);
    } else if (event.kind === "returned" && event.why === "check") {
      add(key, event.at, words.checkFailed(), "bad", event.detail ? [event.detail] : []);
    } else if (event.kind === "returned" && event.why === "tests") {
      add(key, event.at, words.noTests(), "bad");
    } else if (event.kind === "returned") {
      add(
        key,
        event.at,
        words.returned(round, event.problems?.length ?? 0),
        "bad",
        event.problems ?? [],
      );
    } else if (event.kind === "quiet") {
      add(key, event.at, words.quiet(event.again === true), "bad");
    } else if (event.kind === "awaiting") {
      add(key, event.at, words.awaiting());
    } else if (event.kind === "gave_up") {
      add(key, event.at, words.gaveUp(round), "bad");
    }
  });
  add("merged", task.at.merged, words.merged(), "good");
  add("live", task.at.live, words.live(), "good");
  return entries.sort((left, right) => Date.parse(left.at) - Date.parse(right.at));
}

/** The sentences a timeline needs once a request was made more than once. */
export interface AttemptWords {
  /** An earlier try that did not get done, with why when the service said. */
  readonly notDone: (task: OpsTask) => string;
  readonly askedAgain: (title: string) => string;
}

/**
 * What happened to one thing that was asked for, across every time it was made: how each earlier
 * try ended and what it was asked again as, then the newest try step by step.
 */
export function partTimeline(
  part: RequestPart,
  words: TimelineWords & AttemptWords,
): ReadonlyArray<TimelineEntry> {
  return part.attempts.flatMap((task, index): ReadonlyArray<TimelineEntry> => {
    const asked: TimelineEntry[] =
      index > 0 && task.at.queued !== undefined
        ? [
            {
              key: `again:${task.id}`,
              at: task.at.queued,
              line: words.askedAgain(task.title),
              tone: "plain",
              notes: [],
            },
          ]
        : [];
    if (task === part.now) return [...asked, ...timelineEntries(task, words)];
    const ended = task.at.failed ?? task.at.queued;
    return ended === undefined
      ? asked
      : [
          ...asked,
          { key: `ended:${task.id}`, at: ended, line: words.notDone(task), tone: "bad", notes: [] },
        ];
  });
}

/** Whether a request's timeline is open without being asked: when it came back or stopped. */
export function timelineOpen(task: OpsTask): boolean {
  return task.state === "failed" || (task.state === "verifying" && task.with === "author");
}
