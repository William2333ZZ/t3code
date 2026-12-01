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

/**
 * The way from one spot to another: out to the aisle, along it, and in. Each stop carries how far
 * along the whole walk it is (0 to 1), so a walker keeps one pace over every leg.
 */
export function walkPath(
  from: { readonly at: Point; readonly aisle: Point },
  to: { readonly at: Point; readonly aisle: Point },
): {
  readonly stops: ReadonlyArray<{ readonly at: Point; readonly offset: number }>;
  readonly length: number;
} {
  const points = [from.at, from.aisle, to.aisle, to.at].filter(
    (point, index, all) =>
      index === 0 || Math.hypot(point[0] - all[index - 1]![0], point[1] - all[index - 1]![1]) > 0.5,
  );
  const legs = points
    .slice(1)
    .map((point, index) => Math.hypot(point[0] - points[index]![0], point[1] - points[index]![1]));
  const length = legs.reduce((sum, leg) => sum + leg, 0);
  let walked = 0;
  const stops = points.map((point, index) => {
    if (index > 0) walked += legs[index - 1]!;
    return { at: point, offset: length === 0 ? 0 : walked / length };
  });
  return { stops, length };
}

/** How long a walk of this many drawing units takes: a steady pace, never a dash and never a crawl. */
export function walkMs(length: number): number {
  return Math.round(Math.min(6000, Math.max(900, length * 7)));
}

/** The requests a place is busy with: being made in the workshop, being checked in the review room. */
export function tasksAt(
  tasks: ReadonlyArray<OpsTask>,
  place: "workshop" | "review",
): ReadonlyArray<OpsTask> {
  return tasks.filter((task) => task.state === (place === "workshop" ? "working" : "verifying"));
}
