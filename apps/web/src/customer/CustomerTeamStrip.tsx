import type { EnvironmentId } from "@t3tools/contracts";
import { T, useGT } from "gt-react";

import { Companion } from "./Companion";
import type { TeamHand } from "./projectBackstage.logic";
import { TaskHolder } from "./TeamProgress";
import { useEnvironmentEmployee } from "./useEnvironmentEmployee";
import { companionAnimation, type EmployeeWorkState } from "./companion.logic";

/**
 * Who is working for the customer: the team members holding this conversation's work while there
 * is some, else the employee the environment names; without one, a single unnamed assistant.
 */
export function CustomerTeamStrip(props: {
  environmentId: EnvironmentId;
  working: boolean;
  /** What the employee's companion acts out. */
  state: EmployeeWorkState;
  queuedCount: number;
  /** The team's people on this conversation's work, with where the team's companions are served. */
  hands?: { readonly base: string; readonly list: ReadonlyArray<TeamHand> } | undefined;
}) {
  const gt = useGT();
  const employee = useEnvironmentEmployee(props.environmentId);
  const hands = props.hands?.list ?? [];
  return (
    <div className="flex h-16 shrink-0 items-center gap-4.5 border-t border-muted px-4.5">
      <span className="text-(length:--customer-note) text-muted-foreground">
        <T>Your team</T>
      </span>
      {props.hands !== undefined && hands.length > 0 ? (
        hands.map((hand) => (
          <div
            key={hand.name}
            className="flex min-w-0 items-center gap-2"
            data-testid="customer-team-member"
          >
            <TaskHolder
              base={props.hands!.base}
              employee={hand.employee}
              label={hand.name}
              tone="working"
              seed={hand.name}
              size={30}
            />
            <div className="min-w-0">
              <div className="truncate text-(length:--customer-note)/4 font-medium">
                {hand.name}
              </div>
              <div className="truncate text-xs/4 text-info">{hand.line}</div>
            </div>
          </div>
        ))
      ) : (
        <div className="flex min-w-0 items-center gap-2" data-testid="customer-team-member">
          <Companion
            employee={employee}
            animation={companionAnimation(props.state)}
            size={30}
            seed={employee?.id ?? "assistant"}
          />
          <div className="min-w-0">
            <div className="truncate text-(length:--customer-note)/4 font-medium">
              {employee?.name ?? gt("Assistant", { $context: "an AI assistant with no name" })}
              {employee?.title ? (
                <span className="font-normal text-muted-foreground"> · {employee.title}</span>
              ) : null}
            </div>
            <div
              className={props.working ? "text-xs/4 text-info" : "text-xs/4 text-muted-foreground"}
            >
              {props.working ? <T>Working on your project</T> : <T>Ready when you are</T>}
            </div>
          </div>
        </div>
      )}
      <span className="flex-1" />
      {props.queuedCount > 0 ? (
        <span className="rounded-xl bg-background px-3 py-0.75 text-(length:--customer-note) text-muted-foreground">
          {gt(
            "{count, plural, =1 {1 message of yours is waiting in line} other {{count} messages of yours are waiting in line}}",
            { count: props.queuedCount },
          )}
        </span>
      ) : null}
    </div>
  );
}
