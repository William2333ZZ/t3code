import { T, useGT } from "gt-react";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";

import { observeResize } from "../lib/observeResize";
import { cn } from "../lib/utils";
import { AddEmployee, useOpsAdding } from "./AddEmployee";
import { CharacterPicker } from "./CharacterPicker";
import { RemoveEmployee } from "./RemoveEmployee";
import { TalkToEmployee } from "./TalkToEmployee";
import { OpsCompanion } from "./OpsCompanion";
import { button, CARD } from "./looks";
import {
  opsEmployeeBusy,
  type OpsEmployee,
  type OpsOverview,
  type OpsTask,
} from "./opsOverview.logic";
import { TaskBar } from "./TeamProgress";
import officeUrl from "./office/office.png";
import officeFrontUrl from "./office/office-front.png";
import rocketUrl from "./office/rocket.svg";
import { OFFICE_LAYOUT } from "./office/officeLayout.gen";
import {
  crowdSpot,
  doingOf,
  heldTasks,
  recentLaunches,
  tasksAt,
  townGround,
  townSpots,
  workingTogether,
  walkMs,
  walkPath,
  type TownPlace,
} from "./teamTown.logic";

/** A companion's width as a share of the drawing's. */
const COMPANION_SHARE = 0.021;
/** How long someone free stays where they are before they stroll somewhere else. */
const FREE_STRETCH_MS = 20 * 60_000;
/** Up to this many people, everyone's name is written under them; a bigger team shows it when asked. */
const NAMES_SHOWN_UP_TO = 12;
const { width: OFFICE_WIDTH, height: OFFICE_HEIGHT } = OFFICE_LAYOUT;
/** What is drawn in front of people (tree tops, the near walls) sits above every row of them. */
const FRONT_LAYER = OFFICE_HEIGHT + 1;

type Spot = TownPlace | "launch";
type Selection =
  | { readonly kind: "person"; readonly id: string }
  | { readonly kind: "place"; readonly place: Spot }
  | null;

const PLACES: ReadonlyArray<Spot> = [
  "dorm",
  "workshop",
  "review",
  "desk",
  "park",
  "launch",
  "cafe",
  "library",
];
const zoneOf = (place: Spot) => OFFICE_LAYOUT.places[place];

const GROUND = townGround(OFFICE_LAYOUT.ground);

/** Where someone stands for their turn at a place. */
const standingAt = (place: TownPlace, slot: number) =>
  crowdSpot(OFFICE_LAYOUT.places[place].spots, slot);

const share = (value: number, of: number) => `${(value / of) * 100}%`;

const ZOOMS = [1, 1.7, 2.6] as const;
type Point = readonly [number, number];
interface View {
  readonly zoom: number;
  /** Where the middle of the frame looks; nobody chose a spot while this is null. */
  readonly centre: Point | null;
}

/** How far the drawing is moved so the frame looks at a point, never past the drawing's edge. */
function cameraShift(focus: Point, zoom: number, width: number): Point {
  const height = (width * OFFICE_HEIGHT) / OFFICE_WIDTH;
  const hold = (value: number, least: number) => Math.min(0, Math.max(least, value));
  return [
    hold(width / 2 - (focus[0] / OFFICE_WIDTH) * width * zoom, width * (1 - zoom)),
    hold(height / 2 - (focus[1] / OFFICE_HEIGHT) * height * zoom, height * (1 - zoom)),
  ];
}
const cameraTransform = (focus: Point, zoom: number, width: number) => {
  const [x, y] = cameraShift(focus, zoom, width);
  return `translate(${x}px, ${y}px) scale(${zoom})`;
};

type Activity = "making" | "fixing" | "checking" | "waiting" | "talking";

/** What someone at work is doing, as the mark over their head; two on one request are talking it over. */
function activityOf(employee: OpsEmployee, together: boolean): Activity | null {
  if (together && (employee.state === "verifying" || employee.state === "awaiting"))
    return "talking";
  switch (employee.state) {
    case "making":
    case "busy":
      return employee.role === "desk" ? "talking" : "making";
    case "fixing":
      return "fixing";
    case "verifying":
      return "checking";
    case "awaiting":
      return "waiting";
    default:
      return null;
  }
}

const ACTIVITY_MARK: Record<Activity, string> = {
  making: "M2 10l1-3 5-5 2 2-5 5z",
  fixing: "M3 10l4-4M6.5 3.5a2 2 0 1 0 2 2L7 5z",
  checking: "M7.2 7.2l3 3M8 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  waiting: "M3 2h6M3 10h6M3.5 2c0 3 5 3 5 8M8.5 2c0 3-5 3-5 8",
  talking: "M2 3h8v5H6l-2 2V8H2z",
};

function usePlaceNames(): Record<Spot, { readonly name: string; readonly about: string }> {
  const gt = useGT();
  return {
    desk: {
      name: gt("Front desk", { $context: "a room in the team's office" }),
      about: gt("Requests come in here and wait for a free engineer."),
    },
    workshop: {
      name: gt("Workshop", { $context: "a room in the team's office" }),
      about: gt("Engineers make and fix things here."),
    },
    review: {
      name: gt("Review room", { $context: "a room in the team's office" }),
      about: gt("Finished work is checked here before it goes live."),
    },
    launch: {
      name: gt("Launch stage", { $context: "a room in the team's office" }),
      about: gt("Each flag on the string is a request that went live."),
    },
    park: {
      name: gt("Park", { $context: "a place in the team's town" }),
      about: gt("Whoever is free waits here for the next thing."),
    },
    cafe: {
      name: gt("Café", { $context: "a place in the team's town" }),
      about: gt("Free between requests, some sit here for a while."),
    },
    library: {
      name: gt("Library", { $context: "a place in the team's town" }),
      about: gt("A quiet place to read until the next request comes."),
    },
    dorm: {
      name: gt("Sleeping pods", { $context: "a room in the team's office" }),
      about: gt("Workstations that are switched off rest here. They wake when there is work."),
    },
  };
}

type Tone = "working" | "waiting" | "checking" | "free" | "asleep";

function useStateLine(): (employee: OpsEmployee) => { readonly text: string; readonly tone: Tone } {
  const gt = useGT();
  return (employee) => {
    switch (employee.state) {
      case "making":
      case "busy":
        return {
          text: gt("Working", { $context: "an employee's state: doing a piece of work" }),
          tone: "working",
        };
      case "fixing":
        return {
          text: gt("Fixing", { $context: "an employee's state: fixing what a check found" }),
          tone: "working",
        };
      case "awaiting":
        return {
          text: gt("Waiting for the check", { $context: "an employee's state" }),
          tone: "waiting",
        };
      case "verifying":
        return {
          text: gt("Checking", { $context: "an employee's state: checking someone's work" }),
          tone: "checking",
        };
      case "paused":
      case "down":
      case "unknown":
        return {
          text: gt("Asleep", { $context: "an employee whose workstation is not running" }),
          tone: "asleep",
        };
      default:
        return employee.role === "desk"
          ? {
              text: gt("At the desk", { $context: "the front desk employee waiting for requests" }),
              tone: "free",
            }
          : { text: gt("Free"), tone: "free" };
    }
  };
}

/** What to write over someone's head: the request in hand when one says so, else their state. */
function useDoingLine(): (
  employee: OpsEmployee,
  tasks: ReadonlyArray<OpsTask>,
  fallback: string,
) => string {
  const gt = useGT();
  return (employee, tasks, fallback) => {
    if (employee.doing) return employee.doing;
    const doing = doingOf(tasks, employee.name);
    if (doing !== null) {
      const what = {
        making: gt("Making: {title}", { title: doing.title }),
        fixing: gt("Fixing: {title}", { title: doing.title }),
        awaiting: gt("Waiting for the check: {title}", { title: doing.title }),
        checking: gt("Checking: {title}", { title: doing.title }),
      }[doing.kind];
      return doing.round === null
        ? what
        : gt("{what} · round {round}", { what, round: doing.round });
    }
    // A front desk that is busy with no request of its own is in a conversation.
    if (employee.role === "desk" && (employee.state === "busy" || employee.state === "making")) {
      return gt("Talking with a customer");
    }
    return fallback;
  };
}

// Ink is someone at work, whichever work it is; everyone else is a shade of grey.
const TONE_DOT: Record<Tone, string> = {
  working: "bg-foreground",
  waiting: "bg-muted-foreground/50",
  checking: "bg-foreground",
  free: "bg-muted-foreground/50",
  asleep: "bg-muted-foreground/25",
};

const CHIP = "rounded-full bg-card px-2.5 py-1 text-xs font-medium shadow-(--customer-shadow-card)";
const ZOOM_BUTTON =
  "flex h-7 w-7 cursor-pointer items-center justify-center px-0 text-sm font-semibold outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:cursor-default disabled:opacity-40";

function useRoleName(): (role: string) => string {
  const gt = useGT();
  return (role) =>
    role === "reviewer"
      ? gt("Checks the work")
      : role === "desk"
        ? gt("Front desk")
        : gt("Engineer", { $context: "an employee who writes the software" });
}

/** One employee in the town: walks out by the door and along the street to their spot. */
function Townsperson(props: {
  base: string;
  employee: OpsEmployee;
  place: TownPlace;
  slot: number;
  size: number;
  line: string;
  tone: Tone;
  named: boolean;
  selected: boolean;
  /** Close enough that there is room to say what each person is doing. */
  wordy: boolean;
  /** On a request with someone else right now. */
  together: boolean;
  onSelect: () => void;
  onWalk: (stops: ReadonlyArray<{ at: Point; offset: number }>, duration: number) => void;
}) {
  const { tone, place, slot } = props;
  const followed = useEffectEvent(props.onWalk);
  const standing = standingAt(place, slot);
  const ref = useRef<HTMLButtonElement | null>(null);
  const figureRef = useRef<HTMLSpanElement | null>(null);
  const from = useRef({ place, slot });
  const [walking, setWalking] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a walk is an animation the browser runs on the element when the spot changes
  useEffect(() => {
    const element = ref.current;
    const start = from.current;
    from.current = { place, slot };
    if (element === null || (start.place === place && start.slot === slot)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const path = walkPath(GROUND, standingAt(start.place, start.slot), standingAt(place, slot));
    if (path.length === 0) return;
    setWalking(true);
    const duration = walkMs(path.length);
    followed(path.stops, duration);
    const walk = element.animate(
      path.stops.map((stop) => ({
        left: share(stop.at[0], OFFICE_WIDTH),
        top: share(stop.at[1], OFFICE_HEIGHT),
        // Whoever is nearer the front is drawn over whoever is behind, all along the walk.
        zIndex: Math.round(stop.at[1]),
        offset: stop.offset,
      })),
      { duration, easing: "linear" },
    );
    const turn = figureRef.current?.animate(
      path.stops.map((stop) => ({
        transform: stop.facing === "left" ? "scaleX(-1)" : "scaleX(1)",
        offset: stop.offset,
        easing: "step-end",
      })),
      { duration },
    );
    walk.onfinish = () => setWalking(false);
    walk.oncancel = () => setWalking(false);
    return () => {
      walk.cancel();
      turn?.cancel();
    };
  }, [place, slot]);
  const activity = activityOf(props.employee, props.together);
  return (
    <button
      ref={ref}
      type="button"
      onClick={props.onSelect}
      aria-pressed={props.selected}
      aria-label={`${props.employee.name}: ${props.line}`}
      className="office-person group absolute flex -translate-x-1/2 -translate-y-full flex-col items-center outline-none"
      style={{
        left: share(standing[0], OFFICE_WIDTH),
        top: share(standing[1], OFFICE_HEIGHT),
        zIndex: Math.round(standing[1]),
      }}
    >
      {/* What they are doing is said when asked; at a glance, a mark says who is at work. */}
      <span
        className={cn(
          "town-label absolute bottom-full mb-1 max-w-52 origin-bottom items-center gap-1.5 rounded-full py-0.5 pr-2.5 pl-2 text-xs shadow-(--customer-shadow-card)",
          props.selected
            ? "flex bg-primary text-primary-foreground"
            : props.wordy && activity !== null && !walking
              ? "flex max-w-28 bg-card text-foreground"
              : "hidden bg-card text-foreground",
          "group-hover:flex group-focus-visible:flex",
        )}
      >
        <span className={cn("size-1.5 shrink-0 rounded-full", TONE_DOT[tone])} />
        <span className="truncate">{props.line}</span>
      </span>
      <span
        className={cn(
          "office-lift relative flex",
          tone === "asleep" ? "opacity-80 saturate-50" : null,
        )}
      >
        <span ref={figureRef} className="flex">
          <OpsCompanion
            base={props.base}
            employee={props.employee}
            size={props.size}
            animation={walking ? "running" : "idle"}
          />
        </span>
        {activity !== null && !walking && !props.selected && !props.wordy ? (
          <span
            aria-hidden="true"
            className="town-label absolute -top-3 left-1/2 flex origin-bottom -translate-x-1/2 rounded-sm bg-card p-0.5 text-foreground shadow-(--customer-shadow-line) group-hover:hidden"
          >
            <svg viewBox="0 0 12 12" className="size-2.5" fill="none" stroke="currentColor">
              <path d={ACTIVITY_MARK[activity]} strokeWidth="1.4" strokeLinejoin="round" />
            </svg>
          </span>
        ) : null}
        {tone === "asleep" ? (
          <span className="absolute -top-2 -right-1.5 text-2xs font-semibold text-foreground/55 italic">
            z
          </span>
        ) : null}
      </span>
      <span aria-hidden="true" className="-mt-1 h-1 w-1/2 rounded-full bg-black/15 blur-xs" />
      <span
        className={cn(
          "town-label absolute top-full origin-top rounded-full px-1.5 text-2xs leading-4 font-semibold whitespace-nowrap shadow-(--customer-shadow-line)",
          props.selected ? "bg-primary text-primary-foreground" : "bg-card/95 text-foreground",
          props.named || props.selected
            ? null
            : "hidden group-hover:block group-focus-visible:block",
        )}
      >
        {props.employee.name}
      </span>
    </button>
  );
}

/**
 * The rocket on the launch pad. It lifts off once when a request goes live while the page is open,
 * and is back on its pad a little later.
 */
function Rocket(props: { newest: string | null; frameHeight: number }) {
  const { at, box, scale } = OFFICE_LAYOUT.rocket;
  const ref = useRef<HTMLDivElement | null>(null);
  const flameRef = useRef<HTMLSpanElement | null>(null);
  const seen = useRef(props.newest);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a lift-off is an animation the browser runs on the rocket when a new launch shows up
  useEffect(() => {
    const element = ref.current;
    const before = seen.current;
    seen.current = props.newest;
    if (element === null || props.newest === null || props.newest === before) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const lift = element.animate(
      [
        { transform: "translateY(0)", opacity: 1, offset: 0 },
        { transform: "translate(1px, 0)", offset: 0.1 },
        { transform: "translate(-1px, -2px)", offset: 0.14 },
        { transform: `translateY(-${props.frameHeight}px)`, opacity: 1, offset: 0.8 },
        { transform: `translateY(-${props.frameHeight}px)`, opacity: 0, offset: 0.81 },
        { transform: "translateY(0)", opacity: 0, offset: 0.86 },
        { transform: "translateY(0)", opacity: 1, offset: 1 },
      ],
      { duration: 6500, easing: "cubic-bezier(0.5, 0, 0.9, 0.4)" },
    );
    const flame = flameRef.current?.animate(
      [
        { opacity: 1, offset: 0 },
        { opacity: 1, offset: 0.8 },
        { opacity: 0, offset: 0.81 },
        { opacity: 0, offset: 1 },
      ],
      { duration: 6500 },
    );
    return () => {
      lift.cancel();
      flame?.cancel();
    };
  }, [props.newest, props.frameHeight]);
  const [left, top, width, height] = box;
  return (
    <div
      ref={ref}
      className="pointer-events-none absolute"
      style={{
        left: share(at[0] + left * scale, OFFICE_WIDTH),
        top: share(at[1] + top * scale, OFFICE_HEIGHT),
        width: share(width * scale, OFFICE_WIDTH),
        aspectRatio: `${width} / ${height}`,
        zIndex: Math.round(at[1]),
      }}
    >
      <img src={rocketUrl} alt="" className="size-full" draggable={false} />
      <span ref={flameRef} aria-hidden="true" className="office-flame" />
    </div>
  );
}

function Card(props: { className?: string; children: ReactNode }) {
  return <div className={cn(CARD, "p-4.5", props.className)}>{props.children}</div>;
}

function TaskRow(props: { task: OpsTask; operator: boolean }) {
  const { task } = props;
  return (
    <li className="flex flex-col gap-1.5 rounded-sm bg-muted px-3 py-2.5">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-medium">{task.title}</span>
        {props.operator && task.customer ? (
          <span className="text-xs text-muted-foreground">{task.customer}</span>
        ) : null}
      </div>
      <TaskBar task={task} />
      {task.summary ? (
        <span className="text-(length:--customer-note) text-muted-foreground">{task.summary}</span>
      ) : null}
    </li>
  );
}

function Empty(props: { children: ReactNode }) {
  return (
    <div className="text-(length:--customer-note) text-muted-foreground">{props.children}</div>
  );
}

function PersonChip(props: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className="flex cursor-pointer items-center gap-1.5 rounded-full bg-muted py-1 pr-3 pl-2 outline-none hover:bg-(--customer-fill-2) focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      {props.children}
    </button>
  );
}

/**
 * The team as a small town seen from above: requests come in at the front desk, engineers work at
 * the workshop's desks, work is checked in the review room, whoever is free waits in the park, and
 * the rocket lifts off when a request goes live. Click a person or a place to see what is there.
 */
export function TeamTown(props: { base: string; overview: OpsOverview; operator: boolean }) {
  const gt = useGT();
  const stateLine = useStateLine();
  const doingLine = useDoingLine();
  const roleName = useRoleName();
  const places = usePlaceNames();
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ x: number; y: number; from: Point; moved: boolean } | null>(null);
  const [view, setView] = useState<View>({ zoom: 1, centre: null });
  const [selection, setSelection] = useState<Selection>(null);
  const [pickingFor, setPickingFor] = useState<string | null>(null);
  const [talkingTo, setTalkingTo] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);
  const [addingOpen, setAddingOpen] = useState(false);
  const { adding, reload: reloadAdding } = useOpsAdding(props.operator);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the companions are sized to the width the page gives the drawing
  useEffect(() => {
    const frame = frameRef.current;
    if (frame === null) return;
    const fit = () => setWidth(frame.clientWidth);
    fit();
    return observeResize(frame, fit);
  }, []);
  const [stretch, setStretch] = useState(() => Math.floor(Date.now() / FREE_STRETCH_MS));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the clock is outside React: the free ones move on when the stretch of the day turns
  useEffect(() => {
    const timer = setInterval(() => setStretch(Math.floor(Date.now() / FREE_STRETCH_MS)), 60_000);
    return () => clearInterval(timer);
  }, []);
  const { employees, tasks, queue } = props.overview;
  const events = props.overview.events ?? [];
  const spots = townSpots(employees, stretch);
  const together = workingTogether(tasks);
  const launches = recentLaunches(tasks, 5);
  const size = Math.max(20, Math.round(width * COMPANION_SHARE));
  const named = employees.length <= NAMES_SHOWN_UP_TO;
  const counts = new Map<Spot, number>();
  for (const spot of spots.values()) counts.set(spot.place, (counts.get(spot.place) ?? 0) + 1);
  const busy = employees.filter((employee) => {
    const tone = stateLine(employee).tone;
    return tone === "working" || tone === "checking";
  }).length;
  const person =
    selection?.kind === "person"
      ? (employees.find((employee) => employee.id === selection.id) ?? null)
      : null;
  const place = selection?.kind === "place" ? selection.place : null;
  const pickPerson = (id: string) => {
    // Picking someone lets go of where the map was dragged to: the frame goes to them.
    setView((current) => ({ zoom: current.zoom, centre: null }));
    setSelection((current) =>
      current?.kind === "person" && current.id === id ? null : { kind: "person", id },
    );
  };
  const personSpot = person === null ? undefined : spots.get(person.id);
  const focus: Point =
    view.centre ??
    (personSpot === undefined
      ? [OFFICE_WIDTH / 2, OFFICE_HEIGHT / 2]
      : standingAt(personSpot.place, personSpot.slot));
  const zoomTo = (zoom: number) => setView({ zoom, centre: zoom === 1 ? null : view.centre });
  const zoomStep = ZOOMS.indexOf(view.zoom as (typeof ZOOMS)[number]);
  // The frame walks along with whoever it is on.
  const followWalk = (
    id: string,
    stops: ReadonlyArray<{ at: Point; offset: number }>,
    duration: number,
  ) => {
    if (view.zoom === 1 || view.centre !== null || person?.id !== id) return;
    worldRef.current?.animate(
      stops.map((stop) => ({
        transform: cameraTransform(stop.at, view.zoom, width),
        offset: stop.offset,
      })),
      { duration, easing: "linear" },
    );
  };
  const pickPlace = (where: Spot) =>
    setSelection((current) =>
      current?.kind === "place" && current.place === where ? null : { kind: "place", place: where },
    );
  const held = person === null ? [] : heldTasks(tasks, person.name);
  const here =
    place === null ? [] : employees.filter((employee) => spots.get(employee.id)?.place === place);
  const made = place === "workshop" || place === "review" ? tasksAt(tasks, place) : [];

  return (
    // On a wide window the office and what it says sit side by side; the office never grows taller than the window.
    <section className="grid items-start gap-3.5 2xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div
        ref={frameRef}
        className={cn(
          "team-office relative isolate mx-auto w-full touch-pan-y overflow-hidden rounded-2xl bg-(--customer-canvas) shadow-(--customer-shadow-card)",
          view.zoom > 1 ? "cursor-grab active:cursor-grabbing" : null,
        )}
        style={{
          aspectRatio: `${OFFICE_WIDTH} / ${OFFICE_HEIGHT}`,
          maxWidth: `calc((100dvh - 11rem) * ${OFFICE_WIDTH} / ${OFFICE_HEIGHT})`,
        }}
        onPointerDown={(event) => {
          if (view.zoom === 1 || event.button !== 0) return;
          drag.current = { x: event.clientX, y: event.clientY, from: focus, moved: false };
        }}
        onPointerMove={(event) => {
          const held = drag.current;
          if (held === null) return;
          const [dx, dy] = [event.clientX - held.x, event.clientY - held.y];
          if (!held.moved && Math.hypot(dx, dy) < 5) return;
          held.moved = true;
          const unit = OFFICE_WIDTH / (width * view.zoom);
          const half: Point = [OFFICE_WIDTH / view.zoom / 2, OFFICE_HEIGHT / view.zoom / 2];
          setView({
            zoom: view.zoom,
            centre: [
              Math.min(OFFICE_WIDTH - half[0], Math.max(half[0], held.from[0] - dx * unit)),
              Math.min(OFFICE_HEIGHT - half[1], Math.max(half[1], held.from[1] - dy * unit)),
            ],
          });
        }}
        onPointerUp={() => {
          // The click that ends a drag is the drag's, not a pick: it is swallowed below.
          if (drag.current?.moved !== true) drag.current = null;
        }}
        onPointerLeave={() => {
          drag.current = null;
        }}
        onClickCapture={(event) => {
          if (drag.current?.moved !== true) return;
          drag.current = null;
          event.stopPropagation();
        }}
      >
        <div
          ref={worldRef}
          className="team-world absolute inset-0 origin-top-left"
          data-zoom={view.zoom}
          style={{
            transform: cameraTransform(focus, view.zoom, width),
            ["--town-zoom" as string]: view.zoom,
          }}
        >
          <img
            src={officeUrl}
            alt=""
            className="town-art absolute inset-0 size-full"
            draggable={false}
          />
          <svg
            viewBox={`0 0 ${OFFICE_WIDTH} ${OFFICE_HEIGHT}`}
            className="absolute inset-0 size-full"
          >
            {PLACES.map((where) => (
              <polygon
                key={where}
                role="button"
                tabIndex={0}
                aria-pressed={place === where}
                aria-label={places[where].name}
                className="office-zone"
                points={zoneOf(where)
                  .outline.map(([x, y]) => `${x},${y}`)
                  .join(" ")}
                onClick={() => pickPlace(where)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    pickPlace(where);
                  }
                }}
              />
            ))}
            {OFFICE_LAYOUT.flags.slice(0, launches.length).map(([x, y], index) => (
              <path
                key={`${x}-${y}`}
                className="office-flag"
                data-n={index % 5}
                d={`M${x - 4} ${y - 2}h8l-4 8z`}
              />
            ))}
            {/* A desk's screen is lit while someone has that desk. */}
            {OFFICE_LAYOUT.screens.slice(0, counts.get("workshop") ?? 0).map(([x, y]) => (
              <rect key={`${x}-${y}`} className="office-screen" x={x} y={y} width={10} height={6} />
            ))}
          </svg>
          <Rocket
            newest={launches[0]?.id ?? null}
            frameHeight={(width * OFFICE_HEIGHT) / OFFICE_WIDTH}
          />
          <img
            src={officeFrontUrl}
            alt=""
            className="pointer-events-none absolute inset-0 size-full"
            style={{ zIndex: FRONT_LAYER }}
            draggable={false}
          />
          {PLACES.map((where) => (
            <span
              key={where}
              className={cn(
                "town-label pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap shadow-(--customer-shadow-line)",
                place === where
                  ? "bg-primary text-primary-foreground"
                  : "bg-card/90 text-foreground",
              )}
              style={{
                left: share(zoneOf(where).label[0], OFFICE_WIDTH),
                top: share(zoneOf(where).label[1], OFFICE_HEIGHT),
                zIndex: FRONT_LAYER + 1,
              }}
            >
              {places[where].name}
              {(counts.get(where) ?? 0) > 0 ? (
                <span className="font-medium tabular-nums opacity-60">{counts.get(where)}</span>
              ) : null}
              {where === "desk" && queue.length > 0 ? (
                <span className="rounded-full bg-current/12 px-1.5 text-2xs leading-4 font-medium">
                  {gt("{count} waiting", { count: queue.length })}
                </span>
              ) : null}
            </span>
          ))}
          {width > 0
            ? employees.map((employee) => {
                const spot = spots.get(employee.id);
                if (spot === undefined) return null;
                const line = stateLine(employee);
                return (
                  <Townsperson
                    key={employee.id}
                    base={props.base}
                    employee={employee}
                    place={spot.place}
                    slot={spot.slot}
                    size={size}
                    named={named}
                    line={doingLine(employee, tasks, line.text)}
                    tone={line.tone}
                    selected={person?.id === employee.id}
                    wordy={view.zoom >= ZOOMS[2]}
                    together={together.has(employee.name)}
                    onSelect={() => pickPerson(employee.id)}
                    onWalk={(stops, duration) => followWalk(employee.id, stops, duration)}
                  />
                );
              })
            : null}
        </div>
        <div
          className="absolute bottom-3 left-3 flex gap-1"
          style={{ zIndex: FRONT_LAYER + 1 }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            disabled={zoomStep >= ZOOMS.length - 1}
            onClick={() => zoomTo(ZOOMS[zoomStep + 1] ?? view.zoom)}
            aria-label={gt("Zoom in", { $context: "button on the map of the team's town" })}
            className={cn(CHIP, ZOOM_BUTTON)}
            data-testid="town-zoom-in"
          >
            +
          </button>
          <button
            type="button"
            disabled={zoomStep <= 0}
            onClick={() => zoomTo(ZOOMS[zoomStep - 1] ?? view.zoom)}
            aria-label={gt("Zoom out", { $context: "button on the map of the team's town" })}
            className={cn(CHIP, ZOOM_BUTTON)}
            data-testid="town-zoom-out"
          >
            −
          </button>
          {view.zoom > 1 ? (
            <button
              type="button"
              onClick={() => zoomTo(1)}
              className={cn(CHIP, ZOOM_BUTTON, "w-auto px-2.5")}
            >
              <T context="button: zoom the map out until the whole town shows">Whole town</T>
            </button>
          ) : null}
        </div>
        <div
          className="pointer-events-none absolute right-3 bottom-3 flex gap-1.5"
          style={{ zIndex: FRONT_LAYER + 1 }}
        >
          <span className={CHIP}>
            {gt("{busy} of {all} at work", { busy, all: employees.length })}
          </span>
          {launches.length > 0 ? (
            <span className={CHIP}>
              {gt("{count, plural, =1 {1 launch lately} other {{count} launches lately}}", {
                count: launches.length,
              })}
            </span>
          ) : null}
        </div>
        {props.operator ? (
          <button
            type="button"
            onClick={() => setAddingOpen(true)}
            className={cn(
              CHIP,
              "absolute top-3 right-3 cursor-pointer px-3 font-semibold outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            )}
            style={{ zIndex: FRONT_LAYER + 1 }}
            data-testid="add-employee-open"
          >
            {adding.length > 0
              ? gt("Add employee · {count} under way", { count: adding.length })
              : gt("Add employee")}
          </button>
        ) : null}
      </div>

      <div
        className={cn(
          "grid gap-3.5 2xl:grid-cols-1",
          events.length > 0 ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]" : null,
        )}
      >
        <Card className="flex min-h-28 flex-col gap-3">
          {person !== null && props.operator && pickingFor === person.id ? (
            <CharacterPicker
              base={props.base}
              employee={person}
              names={new Map(employees.map((employee) => [employee.id, employee.name]))}
              onDone={() => setPickingFor(null)}
            />
          ) : person !== null ? (
            <>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <OpsCompanion base={props.base} employee={person} size={52} tile="fill" />
                <div className="min-w-40 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="text-(length:--customer-body) font-semibold">
                      {person.name}
                    </span>
                    <span className="text-xs text-muted-foreground">{roleName(person.role)}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-(length:--customer-note)">
                    <span
                      className={cn("size-1.5 rounded-full", TONE_DOT[stateLine(person).tone])}
                    />
                    {doingLine(person, tasks, stateLine(person).text)}
                  </div>
                </div>
                {props.operator ? (
                  <div className="flex flex-wrap gap-1.5">
                    {/* The front desk is talked to from the home; anyone else, here. */}
                    {person.role === "desk" ? null : (
                      <button
                        type="button"
                        aria-expanded={talkingTo === person.id}
                        onClick={() => setTalkingTo(talkingTo === person.id ? null : person.id)}
                        className={button("lined", "small")}
                      >
                        <T context="button: open a conversation with this one employee">
                          Talk directly
                        </T>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPickingFor(person.id)}
                      className={button("lined", "small")}
                      data-testid="change-character"
                    >
                      <T context="button: pick another character for this employee">
                        Change character
                      </T>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRemoving({ id: person.id, name: person.name })}
                      className={button("bare", "small")}
                      data-testid="remove-employee-open"
                    >
                      <T context="button: take this employee off the team">Remove</T>
                    </button>
                  </div>
                ) : null}
              </div>
              {props.operator && talkingTo === person.id ? (
                <TalkToEmployee key={person.id} employee={person} />
              ) : null}
              {held.length > 0 ? (
                <ul className="flex flex-col gap-2">
                  {held.map((task) => (
                    <TaskRow key={task.id} task={task} operator={props.operator} />
                  ))}
                </ul>
              ) : (
                <Empty>
                  {opsEmployeeBusy(person.state) ? (
                    // At work with no request to show: the work was given to them directly, or it
                    // is someone else's request, which this viewer is not shown.
                    <T>Busy with something that is not among the requests listed here.</T>
                  ) : (
                    <T>Nothing in hand right now.</T>
                  )}
                </Empty>
              )}
              {props.operator && person.projects.length > 0 ? (
                <div className="text-xs text-muted-foreground">
                  {gt("Looks after: {projects}", { projects: person.projects.join("、") })}
                </div>
              ) : null}
            </>
          ) : place !== null ? (
            <>
              <div>
                <div className="text-(length:--customer-body) font-semibold">
                  {places[place].name}
                </div>
                <div className="text-(length:--customer-note) text-muted-foreground">
                  {places[place].about}
                </div>
              </div>
              {here.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {here.map((employee) => (
                    <PersonChip key={employee.id} onClick={() => pickPerson(employee.id)}>
                      <OpsCompanion
                        base={props.base}
                        employee={employee}
                        size={24}
                        animation="idle"
                      />
                      <span className="font-medium">{employee.name}</span>
                    </PersonChip>
                  ))}
                </div>
              ) : null}
              {place === "desk" && queue.length > 0 ? (
                <ul className="flex flex-col gap-1.5">
                  {queue.map((entry, index) => (
                    <li
                      key={entry.id}
                      className="flex items-baseline gap-2 rounded-sm bg-muted px-3 py-2"
                    >
                      <span className="text-xs font-semibold text-muted-foreground">
                        {index + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium">{entry.title}</span>
                      {entry.waiting_minutes !== null ? (
                        <span className="text-xs text-muted-foreground">
                          {gt("{minutes} min", { minutes: entry.waiting_minutes })}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : made.length > 0 ? (
                <ul className="flex flex-col gap-2">
                  {made.map((task) => (
                    <TaskRow key={task.id} task={task} operator={props.operator} />
                  ))}
                </ul>
              ) : place === "launch" && launches.length > 0 ? (
                <ul className="flex flex-wrap gap-1.5">
                  {launches.map((task) => (
                    <li
                      key={task.id}
                      className="flex h-7 items-center gap-1.5 rounded-full px-2.5 text-(length:--customer-note) shadow-(--customer-shadow-line)"
                    >
                      <span aria-hidden="true" className="size-1.75 rounded-full bg-success" />
                      {task.title}
                    </li>
                  ))}
                </ul>
              ) : here.length === 0 ? (
                <Empty>
                  <T>Nothing here right now.</T>
                </Empty>
              ) : null}
            </>
          ) : (
            <div className="flex flex-1 flex-col justify-center gap-2.5">
              <Empty>
                <T>Click a person or a room in the office to see what is going on there.</T>
              </Empty>
              <div className="flex flex-wrap gap-2">
                {employees.map((employee) => (
                  <PersonChip key={employee.id} onClick={() => pickPerson(employee.id)}>
                    <span
                      className={cn("size-1.5 rounded-full", TONE_DOT[stateLine(employee).tone])}
                    />
                    <span className="font-medium">{employee.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {stateLine(employee).text}
                    </span>
                  </PersonChip>
                ))}
              </div>
            </div>
          )}
        </Card>
        {events.length > 0 ? (
          <Card className="flex flex-col gap-2">
            <div className="text-(length:--customer-note) font-semibold">
              <T>Lately</T>
            </div>
            <ol className="flex flex-col gap-2">
              {events.slice(0, 6).map((event) => (
                <li
                  key={`${event.at}-${event.text}`}
                  className="flex gap-2.5 text-(length:--customer-note)"
                >
                  <span className="w-10 shrink-0 text-xs leading-5 text-muted-foreground tabular-nums">
                    {event.at ? event.at.slice(11, 16) : ""}
                  </span>
                  <span className="min-w-0">{event.text}</span>
                </li>
              ))}
            </ol>
          </Card>
        ) : null}
      </div>
      {props.operator ? (
        <RemoveEmployee
          employee={removing}
          onDone={(removed) => {
            setRemoving(null);
            if (removed) setSelection(null);
          }}
        />
      ) : null}
      {props.operator ? (
        <AddEmployee
          open={addingOpen}
          adding={adding}
          onChanged={reloadAdding}
          onDone={() => setAddingOpen(false)}
        />
      ) : null}
    </section>
  );
}
