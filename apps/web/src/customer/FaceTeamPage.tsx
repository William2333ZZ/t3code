import { useLocation } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { cn } from "../lib/utils";
import { AddEmployee, useOpsAdding } from "./AddEmployee";
import { usePrimaryEnvironmentId } from "../state/environments";
import { useEnvironmentIdentities } from "../state/session";
import { Companion } from "./Companion";
import {
  busiestWorkState,
  companionAnimation,
  employeeWorkState,
  type EmployeeWorkState,
} from "./companion.logic";
import { ConnectTeamCard } from "./ConnectTeamCard";
import { usePrimaryEmployee } from "./CustomerHome";
import { useCustomerFace } from "./customerFace";
import { button, CARD, LIST, PAGE, PAGE_TITLE } from "./looks";
import { OpsConnectCard } from "./OpsPanels";
import { cardOwner } from "./projectsByPerson.logic";
import { TeamPeople } from "./TeamPeople";
import { TeamContacts } from "./TeamContacts";
import { TeamTown } from "./TeamTown";
import { setTownLook, useTownLook } from "./townLook";
import { useOpsOverview } from "./opsSource";
import { useTeamOverview } from "./teamSource";
import { useFaceProjects } from "./useFaceData";

// The first drawing is asked for by few: its code and art load only when it is.
const TeamTownFirst = lazy(() =>
  import("./TeamTownFirst").then((module) => ({ default: module.TeamTownFirst })),
);

const SHOWN_STATES: ReadonlyArray<EmployeeWorkState> = [
  "idle",
  "working",
  "waiting",
  "failed",
  "finished",
];

function useStateLabels(): Record<EmployeeWorkState, string> {
  const gt = useGT();
  return {
    idle: gt("Free", { $context: "an employee has nothing to do" }),
    working: gt("Working", { $context: "an employee is doing the work" }),
    waiting: gt("Waiting for someone", { $context: "an employee waits on a person" }),
    failed: gt("Stuck", { $context: "an employee's work failed" }),
    finished: gt("Just finished", { $context: "an employee finished a piece of work" }),
  };
}

/**
 * Who does the work: the whole team when the team's service answers, else the one employee this
 * environment names. An operator also sees which projects each is on.
 */
export function FaceTeamPage() {
  const operator = useCustomerFace().face === "operator";
  const desk = useTeamOverview();
  const console = useOpsOverview();
  // A manager signed in to the console sees everything it knows; anyone else, what the front desk shows them.
  const ops = operator && console.status === "ready" ? console : desk;
  const { projects } = useFaceProjects();
  const projectsByPerson = new Map<string, number>();
  for (const project of projects) {
    const owner = cardOwner(project);
    if (owner !== null) projectsByPerson.set(owner, (projectsByPerson.get(owner) ?? 0) + 1);
  }
  // The projects page sends a manager here to add someone: `#people` opens the form and shows it.
  const wantsPeople = useLocation({ select: (location) => location.hash === "people" });
  const [adding, setAdding] = useState(wantsPeople);
  const [hiring, setHiring] = useState(false);
  const { adding: joining, reload: reloadJoining } = useOpsAdding(operator);
  const look = useTownLook();
  const gt = useGT();
  const peopleRef = useRef<HTMLDivElement | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolling the page to the people section is the browser's to do
  useEffect(() => {
    if (wantsPeople) peopleRef.current?.scrollIntoView({ block: "start" });
  }, [wantsPeople]);
  if ((ops.status === "ready" || ops.status === "lost") && ops.overview !== null) {
    return (
      <main className={PAGE}>
        <div className="flex items-center gap-3">
          <h1 className={cn(PAGE_TITLE, "flex-1")}>{operator ? <T>Team</T> : <T>My team</T>}</h1>
          {operator ? (
            <button
              type="button"
              onClick={() => setHiring(true)}
              className={button("lined")}
              data-testid="add-employee-open"
            >
              {joining.length > 0
                ? gt("Add employee · {count} under way", { count: joining.length })
                : gt("Add employee")}
            </button>
          ) : null}
          {operator ? (
            <button
              type="button"
              onClick={() => {
                setAdding(true);
                peopleRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className={button("ink")}
            >
              <T>Add a person</T>
            </button>
          ) : null}
        </div>
        {look === "first" ? (
          <Suspense fallback={null}>
            <TeamTownFirst
              base={ops.base}
              overview={ops.overview}
              operator={operator}
              corner={<TownLookSwitch />}
            />
          </Suspense>
        ) : (
          <TeamTown
            base={ops.base}
            overview={ops.overview}
            operator={operator}
            corner={<TownLookSwitch />}
          />
        )}
        {operator ? (
          <AddEmployee
            open={hiring}
            adding={joining}
            onChanged={reloadJoining}
            onDone={() => setHiring(false)}
          />
        ) : null}
        {operator ? null : <TeamContacts />}
        {operator ? (
          <div ref={peopleRef} className="scroll-mt-6">
            <TeamPeople projectsByPerson={projectsByPerson} adding={adding} onAdding={setAdding} />
          </div>
        ) : null}
      </main>
    );
  }
  return <LocalTeamPage />;
}

/** Swaps the team's drawing between the town map and the older isometric office; the browser remembers which. */
function TownLookSwitch() {
  const look = useTownLook();
  return (
    <button
      type="button"
      onClick={() => setTownLook(look === "first" ? "tiles" : "first")}
      className="cursor-pointer rounded-full bg-card px-3 py-1 text-xs font-semibold shadow-(--customer-shadow-card) outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      data-testid="town-look-switch"
    >
      {look === "first" ? (
        <T context="button on the team's office drawing: switch back to the pixel-art town map">
          Town map
        </T>
      ) : (
        <T context="button on the team's town map: switch to the older isometric drawing of the team's office">
          3D office
        </T>
      )}
    </button>
  );
}

function LocalTeamPage() {
  const gt = useGT();
  const operator = useCustomerFace().face === "operator";
  const employee = usePrimaryEmployee();
  const labels = useStateLabels();
  const console = useOpsOverview();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const identity = useEnvironmentIdentities(
    primaryEnvironmentId === null ? [] : [primaryEnvironmentId],
  )[0];
  const { projects, nowMs } = useFaceProjects();
  const state = busiestWorkState(
    projects.map((project) =>
      employeeWorkState(project.status, project.latestThread.latestRun, nowMs),
    ),
  );
  const projectsByOwner = new Map<string, number>();
  for (const person of identity?.people ?? []) projectsByOwner.set(person, 0);
  for (const project of projects) {
    const owner = project.latestThread.owner;
    if (owner !== null) projectsByOwner.set(owner, (projectsByOwner.get(owner) ?? 0) + 1);
  }
  const name = employee?.name ?? gt("Assistant", { $context: "an AI assistant with no name" });

  return (
    <main className={PAGE}>
      <h1 className={PAGE_TITLE}>{operator ? <T>Team</T> : <T>My team</T>}</h1>
      <section className={cn(CARD, "flex flex-col gap-4 p-5")}>
        <div className="flex items-center gap-4">
          <Companion
            employee={employee}
            animation={companionAnimation(state)}
            size={72}
            seed={employee?.id ?? "assistant"}
            label={gt("{name}: {state}", { name, state: labels[state] })}
          />
          <div className="min-w-0">
            <div className="text-lg font-semibold">
              {name}
              {employee?.alias ? (
                <span className="font-normal text-muted-foreground"> · {employee.alias}</span>
              ) : null}
            </div>
            {employee?.title ? <div className="text-muted-foreground">{employee.title}</div> : null}
            {employee?.about ? <div>{employee.about}</div> : null}
            <div className="text-(length:--customer-note) text-muted-foreground">
              {labels[state]}
            </div>
          </div>
        </div>
        {employee?.companion !== undefined ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-3">
            {SHOWN_STATES.map((shown) => (
              <div key={shown} className="flex flex-col items-center gap-1.5">
                <div className="flex h-24 w-full items-end justify-center rounded-lg bg-muted">
                  <Companion
                    employee={employee}
                    animation={companionAnimation(shown)}
                    size={72}
                    seed={employee.id}
                  />
                </div>
                <span className="text-(length:--customer-note) text-muted-foreground">
                  {labels[shown]}
                </span>
              </div>
            ))}
          </div>
        ) : null}
        {employee === undefined ? (
          <div className="flex flex-col gap-2 text-(length:--customer-note) text-muted-foreground">
            <div>
              <T>This machine does not name its assistant yet.</T>
            </div>
            <div>
              <T>
                The town appears when this app is connected to the team's front desk. Ask an
                operator to register this workstation, or paste an invitation below.
              </T>
            </div>
          </div>
        ) : null}
      </section>
      <div className="flex max-w-[760px] flex-col gap-4">
        {operator ? <OpsConnectCard lost={console.status === "lost"} /> : null}
        <ConnectTeamCard />
      </div>
      {operator && projectsByOwner.size > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">
            <T>People</T>
          </h2>
          <div className={LIST}>
            {[...projectsByOwner]
              .toSorted(([left], [right]) => left.localeCompare(right))
              .map(([person, count]) => (
                <div key={person} className="flex items-center gap-2.5 py-2.5">
                  <span className="flex size-7 items-center justify-center rounded-full bg-(--customer-fill-2) text-xs font-semibold text-muted-foreground">
                    {[...person][0]?.toUpperCase()}
                  </span>
                  <span className="flex-1 font-medium">{person}</span>
                  <span className="text-(length:--customer-note) text-muted-foreground">
                    {gt(
                      "{count, plural, =0 {No projects} =1 {1 project} other {{count} projects}}",
                      {
                        count,
                      },
                    )}
                  </span>
                </div>
              ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}
