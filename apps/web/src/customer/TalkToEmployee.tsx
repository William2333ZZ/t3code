import type { EnvironmentId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { useEffect, useEffectEvent, useState } from "react";

import { connectPairing } from "../connection/onboarding";
import { useConnectedEnvironmentIds, useEnvironments } from "../state/environments";
import { useAtomCommand } from "../state/use-atom-command";
import { button, FIELD } from "./looks";
import type { OpsEmployee } from "./opsOverview.logic";
import { requestWorkstationLink, useDeskEnvironmentId } from "./teamSource";
import { useCustomerStart } from "./useCustomerStart";

/** The workstation of one employee, when this app is connected to it. */
function useEmployeeEnvironmentId(employeeId: string): EnvironmentId | null {
  const { environments } = useEnvironments();
  const connected = useConnectedEnvironmentIds();
  return (
    environments.find(
      (environment) =>
        environment.serverConfig?.environment.employee?.id === employeeId &&
        connected.includes(environment.environmentId),
    )?.environmentId ?? null
  );
}

function TalkBox(props: { employee: OpsEmployee; environmentId: EnvironmentId }) {
  const gt = useGT();
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const { start, starting, error } = useCustomerStart({
    environmentId: props.environmentId,
    label: gt("Direct talk", { $context: "a conversation with one employee, past the front desk" }),
  });
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void start(text).then((projectRef) => {
          if (projectRef === null) return;
          void navigate({ to: "/c/$environmentId/$projectId", params: projectRef });
        });
      }}
    >
      <div className="flex gap-2">
        <input
          autoFocus
          value={text}
          disabled={starting}
          aria-label={gt("Message", { $context: "label of the box where a message is typed" })}
          placeholder={gt("Say something to {name}", { name: props.employee.name })}
          className={`${FIELD} flex-1`}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" disabled={starting || text.trim() === ""} className={button("ink")}>
          <T context="button: start a conversation with one employee">Talk</T>
        </button>
      </div>
      <div className="text-(length:--customer-note) text-muted-foreground">
        <T>
          Between you and this employee only: the team does not write it up, check it or publish it.
        </T>
      </div>
      {error === null ? null : (
        <div className="text-(length:--customer-note) text-error-foreground" role="alert">
          {error}
        </div>
      )}
    </form>
  );
}

/**
 * Joins this app to an employee's workstation by itself: the front desk vouches for the manager, so
 * there is nothing for them to paste. Shown while that happens, and when the team would not allow it.
 */
function JoinWorkstation(props: { employee: OpsEmployee }) {
  const desk = useDeskEnvironmentId();
  const connect = useAtomCommand(connectPairing, { reportFailure: false });
  const gt = useGT();
  const [failed, setFailed] = useState(false);
  const join = useEffectEvent(async (deskId: EnvironmentId) => {
    const pairingUrl = await requestWorkstationLink(deskId, props.employee.id);
    return pairingUrl !== null && (await connect({ pairingUrl }))._tag === "Success";
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opening the talk box is what joins the workstation: a one-time link is asked of the desk and used once
  useEffect(() => {
    if (desk === null) return;
    void join(desk).then((joined) => {
      if (!joined) setFailed(true);
    });
  }, [desk]);
  return (
    <div className="text-(length:--customer-note) text-muted-foreground" role="status">
      {desk === null || failed ? (
        <T>Couldn't reach this employee's workstation from here. Try again in a moment.</T>
      ) : (
        gt("Connecting to {name}…", { name: props.employee.name })
      )}
    </div>
  );
}

/** A manager's own conversation with one employee, on that employee's workstation. */
export function TalkToEmployee(props: { employee: OpsEmployee }) {
  const environmentId = useEmployeeEnvironmentId(props.employee.id);
  return environmentId === null ? (
    <JoinWorkstation employee={props.employee} />
  ) : (
    <TalkBox employee={props.employee} environmentId={environmentId} />
  );
}
