import type { OpsEmployee, OpsTask } from "./opsOverview.logic";

/** The places in the town, each for one kind of thing an employee can be doing. */
export type TownPlace = "desk" | "workshop" | "review" | "park" | "cafe" | "library" | "dorm";

/** Where someone with nothing to do spends this stretch of the day: half in the park, the rest indoors. */
const FREE_TIME: ReadonlyArray<TownPlace> = ["park", "cafe", "park", "library"];

/**
 * Where an employee goes for what they are doing now. Someone free picks a place by who they are
 * and which stretch of the day it is, so the free ones spread out and move on now and then.
 */
export function townPlace(
  employee: Pick<OpsEmployee, "id" | "role" | "state">,
  stretch = 0,
): TownPlace {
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
    default: {
      let mix = stretch;
      for (const letter of employee.id) mix = (mix * 31 + letter.charCodeAt(0)) >>> 0;
      return FREE_TIME[mix % FREE_TIME.length]!;
    }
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
  stretch = 0,
): ReadonlyMap<string, TownSpot> {
  const counts = new Map<TownPlace, number>();
  const spots = new Map<string, TownSpot>();
  for (const employee of employees) {
    const place = townPlace(employee, stretch);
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

/** Who is on a request together right now: its maker and its checker while it is being checked. */
export function workingTogether(tasks: ReadonlyArray<OpsTask>): ReadonlySet<string> {
  const names = new Set<string>();
  for (const task of tasks) {
    if (task.state !== "verifying" || !task.worker || !task.reviewer) continue;
    names.add(task.worker);
    names.add(task.reviewer);
  }
  return names;
}

type Point = readonly [number, number];

/** The town's ground in square cells: where feet cannot go, and where it is paved. */
export interface TownGround {
  readonly cell: number;
  readonly cols: number;
  readonly rows: number;
  readonly blocked: Uint8Array;
  readonly paved: Uint8Array;
}

/** Reads the ground as the drawing ships it: a row is hex digits, four cells each, leftmost high. */
export function townGround(source: {
  readonly cell: number;
  readonly cols: number;
  readonly rows: number;
  readonly blocked: ReadonlyArray<string>;
  readonly paved: ReadonlyArray<string>;
}): TownGround {
  const read = (rows: ReadonlyArray<string>) => {
    const cells = new Uint8Array(source.cols * source.rows);
    rows.forEach((row, rowIndex) => {
      for (let col = 0; col < source.cols; col += 1) {
        const digit = Number.parseInt(row[col >> 2] ?? "0", 16);
        cells[rowIndex * source.cols + col] = (digit >> (3 - (col & 3))) & 1;
      }
    });
    return cells;
  };
  return {
    cell: source.cell,
    cols: source.cols,
    rows: source.rows,
    blocked: read(source.blocked),
    paved: read(source.paved),
  };
}

/** The free cell nearest a point: someone on a bed or a sofa steps off it to start walking. */
function footing(ground: TownGround, [x, y]: Point): number | null {
  const col = Math.min(ground.cols - 1, Math.max(0, Math.floor(x / ground.cell)));
  const row = Math.min(ground.rows - 1, Math.max(0, Math.floor(y / ground.cell)));
  for (let reach = 0; reach < 6; reach += 1) {
    let best: { readonly far: number; readonly cell: number } | null = null;
    for (let down = -reach; down <= reach; down += 1) {
      for (let across = -reach; across <= reach; across += 1) {
        const [c, r] = [col + across, row + down];
        if (c < 0 || r < 0 || c >= ground.cols || r >= ground.rows) continue;
        if (ground.blocked[r * ground.cols + c]) continue;
        const far = Math.hypot(across, down);
        if (best === null || far < best.far) best = { far, cell: r * ground.cols + c };
      }
    }
    if (best !== null) return best.cell;
  }
  return null;
}

const STEPS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

/**
 * The cheapest way over the ground between two cells: paving is cheap, grass costs more, and a cell
 * beside a wall or a table costs extra, so people keep to the streets and off the furniture.
 */
function cheapestWay(ground: TownGround, start: number, goal: number): ReadonlyArray<number> {
  const { cols, rows, blocked, paved } = ground;
  const cost = new Float64Array(cols * rows).fill(Number.POSITIVE_INFINITY);
  const came = new Int32Array(cols * rows).fill(-1);
  const free = (c: number, r: number) =>
    c >= 0 && r >= 0 && c < cols && r < rows && !blocked[r * cols + c];
  const heap: Array<readonly [number, number]> = [[0, start]];
  cost[start] = 0;
  const push = (entry: readonly [number, number]) => {
    let at = heap.push(entry) - 1;
    while (at > 0) {
      const up = (at - 1) >> 1;
      if (heap[up]![0] <= heap[at]![0]) break;
      [heap[up], heap[at]] = [heap[at]!, heap[up]!];
      at = up;
    }
  };
  const pop = () => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let at = 0;
      for (;;) {
        const left = at * 2 + 1;
        let least = at;
        if (left < heap.length && heap[left]![0] < heap[least]![0]) least = left;
        if (left + 1 < heap.length && heap[left + 1]![0] < heap[least]![0]) least = left + 1;
        if (least === at) break;
        [heap[least], heap[at]] = [heap[at]!, heap[least]!];
        at = least;
      }
    }
    return top;
  };
  while (heap.length > 0) {
    const [spent, cell] = pop();
    if (cell === goal) break;
    if (spent > cost[cell]!) continue;
    const [col, row] = [cell % cols, Math.floor(cell / cols)];
    for (const [across, down] of STEPS) {
      const [c, r] = [col + across, row + down];
      if (!free(c, r)) continue;
      // No cutting a corner between two things.
      if (across !== 0 && down !== 0 && !(free(col + across, row) && free(col, row + down))) {
        continue;
      }
      const next = r * cols + c;
      const tight = STEPS.some(([a, d]) => !free(c + a, r + d));
      const step =
        (across !== 0 && down !== 0 ? Math.SQRT2 : 1) * (paved[next] ? 1 : 2.5) + (tight ? 1.5 : 0);
      if (spent + step < cost[next]!) {
        cost[next] = spent + step;
        came[next] = cell;
        push([spent + step, next]);
      }
    }
  }
  if (goal !== start && came[goal] === -1) return [];
  const way = [goal];
  while (way[way.length - 1] !== start) way.push(came[way[way.length - 1]!]!);
  return way.toReversed();
}

/**
 * The walk from one spot to another over the town's ground, round whatever stands in the way. Each
 * stop carries how far along the whole walk it is (0 to 1), so a walker keeps one pace over every
 * leg, and which side they face on the leg that starts there.
 */
export function walkPath(
  ground: TownGround,
  from: Point,
  to: Point,
): {
  readonly stops: ReadonlyArray<{
    readonly at: Point;
    readonly offset: number;
    readonly facing: "left" | "right";
  }>;
  readonly length: number;
} {
  const [start, goal] = [footing(ground, from), footing(ground, to)];
  const centre = (cell: number): Point => [
    (cell % ground.cols) * ground.cell + ground.cell / 2,
    Math.floor(cell / ground.cols) * ground.cell + ground.cell / 2,
  ];
  const cells = start === null || goal === null ? [] : cheapestWay(ground, start, goal);
  const route = [from, ...cells.map(centre), to];
  // Keep only where the walk starts, turns and ends.
  const points = route.filter((point, index, all) => {
    if (index === 0 || index === all.length - 1) return true;
    const [before, after] = [all[index - 1]!, all[index + 1]!];
    const cross =
      (point[0] - before[0]) * (after[1] - point[1]) -
      (point[1] - before[1]) * (after[0] - point[0]);
    return Math.abs(cross) > 0.01;
  });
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
  return Math.round(Math.min(14000, Math.max(900, length * 9)));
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
