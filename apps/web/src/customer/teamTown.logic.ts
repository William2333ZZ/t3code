import type { OpsEmployee, OpsTask } from "./opsOverview.logic";

/** The places in the town, each for one kind of thing an employee can be doing. */
export type TownPlace = "desk" | "workshop" | "review" | "park" | "dorm";

/** Where an employee goes for what they are doing now. */
export function townPlace(employee: Pick<OpsEmployee, "role" | "state">): TownPlace {
  switch (employee.state) {
    case "paused":
    case "down":
    case "unknown":
      return "dorm";
    default:
      break;
  }
  if (employee.role === "desk") return "desk";
  switch (employee.state) {
    case "making":
    case "fixing":
    case "busy":
      return "workshop";
    // A worker whose work is with the checker waits outside the review room.
    case "verifying":
    case "awaiting":
      return "review";
    default:
      return "park";
  }
}

export interface TownSpot {
  readonly place: TownPlace;
  /** Their turn among the people at this place, in the order they are listed. */
  readonly slot: number;
}

/**
 * Where everyone is. People at one place take its spots in the order they are listed, so someone
 * keeps their spot while nobody before them comes or goes.
 */
export function townSpots(
  employees: ReadonlyArray<Pick<OpsEmployee, "id" | "role" | "state">>,
): ReadonlyMap<string, TownSpot> {
  const counts = new Map<TownPlace, number>();
  const spots = new Map<string, TownSpot>();
  for (const employee of employees) {
    const place = townPlace(employee);
    const index = counts.get(place) ?? 0;
    counts.set(place, index + 1);
    spots.set(employee.id, { place, slot: index });
  }
  return spots;
}

/** The newest requests that went live, newest first: the flags on the launch stage. */
export function recentLaunches(
  tasks: ReadonlyArray<OpsTask>,
  count: number,
): ReadonlyArray<OpsTask> {
  const latest = (task: OpsTask) =>
    Object.values(task.at).reduce((newest, at) => (at > newest ? at : newest), "");
  return tasks
    .filter((task) => task.live)
    .toSorted((left, right) => latest(right).localeCompare(latest(left)))
    .slice(0, count);
}

/** What an employee has in hand: the requests they are making or checking that have not settled. */
export function heldTasks(tasks: ReadonlyArray<OpsTask>, name: string): ReadonlyArray<OpsTask> {
  return tasks.filter(
    (task) =>
      (task.state === "working" || task.state === "verifying") &&
      (task.worker === name || task.reviewer === name),
  );
}

type Point = readonly [number, number];

export interface Standing {
  readonly at: Point;
  /** From this place out to the street: where to turn inside, the door, the street. */
  readonly way: ReadonlyArray<Point>;
}

/**
 * The walk from one spot to another: out of the place by its way, along the street, and in by the
 * other's. Each stop carries how far along the whole walk it is (0 to 1), so a walker keeps one
 * pace over every leg, and which side they face on the leg that starts there.
 */
export function walkPath(
  from: Standing,
  to: Standing,
): {
  readonly stops: ReadonlyArray<{
    readonly at: Point;
    readonly offset: number;
    readonly facing: "left" | "right";
  }>;
  readonly length: number;
} {
  const samePlace = from.way[0]?.[0] === to.way[0]?.[0] && from.way[0]?.[1] === to.way[0]?.[1];
  const route = samePlace
    ? [from.at, to.at]
    : [from.at, ...from.way, ...to.way.toReversed(), to.at];
  const points = route.filter(
    (point, index, all) =>
      index === 0 || Math.hypot(point[0] - all[index - 1]![0], point[1] - all[index - 1]![1]) > 0.5,
  );
  const legs = points
    .slice(1)
    .map((point, index) => Math.hypot(point[0] - points[index]![0], point[1] - points[index]![1]));
  const length = legs.reduce((sum, leg) => sum + leg, 0);
  let walked = 0;
  let facing: "left" | "right" = "right";
  const stops = points.map((point, index) => {
    if (index > 0) walked += legs[index - 1]!;
    // Going straight up or down keeps the side they already faced.
    const ahead = points[index + 1];
    if (ahead !== undefined && Math.abs(ahead[0] - point[0]) > 2) {
      facing = ahead[0] < point[0] ? "left" : "right";
    }
    return { at: point, offset: length === 0 ? 0 : walked / length, facing };
  });
  return { stops, length };
}

/** How long a walk of this many drawing units takes: a steady pace, never a dash and never a crawl. */
export function walkMs(length: number): number {
  return Math.round(Math.min(9000, Math.max(900, length * 9)));
}

/**
 * Where the person with this turn at a place stands. Past the last spot people double up, each a
 * little to the side of whoever has the spot, so a crowd still reads as a crowd.
 */
export function crowdSpot(spots: ReadonlyArray<Point>, slot: number): Point {
  const spot = spots[slot % spots.length]!;
  const lap = Math.floor(slot / spots.length);
  return lap === 0 ? spot : [spot[0] + 9 * lap, spot[1] + 5 * lap];
}

/** The requests a place is busy with: being made in the workshop, being checked in the review room. */
export function tasksAt(
  tasks: ReadonlyArray<OpsTask>,
  place: "workshop" | "review",
): ReadonlyArray<OpsTask> {
  return tasks.filter((task) => task.state === (place === "workshop" ? "working" : "verifying"));
}

/** What someone is doing with a request, when the requests say more than their state does. */
export interface Doing {
  readonly kind: "making" | "fixing" | "awaiting" | "checking";
  readonly title: string;
  /** Which round of checking it is on, from the second one. */
  readonly round: number | null;
}

/**
 * The request an employee has in hand and what they are doing with it, read from the requests
 * themselves. The service leaves this out for a customer, whose own requests still say it; what
 * someone is writing comes before what they wait to hear about.
 */
export function doingOf(tasks: ReadonlyArray<OpsTask>, name: string): Doing | null {
  const ranked = heldTasks(tasks, name)
    .map((task): Doing & { readonly rank: number } => {
      const round = (task.round ?? 0) > 1 ? (task.round ?? null) : null;
      if (task.worker === name) {
        if (task.state === "working") return { kind: "making", title: task.title, round, rank: 0 };
        return task.with === "author"
          ? { kind: "fixing", title: task.title, round, rank: 1 }
          : { kind: "awaiting", title: task.title, round, rank: 3 };
      }
      return { kind: "checking", title: task.title, round, rank: 2 };
    })
    .toSorted((left, right) => left.rank - right.rank);
  const first = ranked[0];
  return first === undefined ? null : { kind: first.kind, title: first.title, round: first.round };
}
