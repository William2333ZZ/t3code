import { useAtomValue } from "@effect/atom-react";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { useState } from "react";
import { useGT } from "gt-react";

import { serverEnvironment } from "~/state/server";
import { useEnvironmentQuery } from "~/state/query";
import { useAtomCommand } from "../../state/use-atom-command";
import { Alert, AlertDescription, AlertTitle } from "../ui/alert";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
import {
  EMPTY_EMPLOYEE_HOST_FORM,
  type EmployeeHostForm,
  readEmployeeHostCode,
  readEmployeeHostForm,
} from "./EmployeeHostSetting.logic";
import { SettingsRow } from "./settingsLayout";

/** Lets this computer host an employee of a team, whose steward then runs commands on it. */
export function EmployeeHostRow({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const query = useEnvironmentQuery(serverEnvironment.employeeHost({ environmentId, input: {} }));
  const canManage = useAtomValue(
    serverEnvironment.configureEmployeeHost.permissionAtom(environmentId),
  );
  const configure = useAtomCommand(serverEnvironment.configureEmployeeHost, {
    reportFailure: false,
  });
  const remove = useAtomCommand(serverEnvironment.removeEmployeeHost);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<EmployeeHostForm>(EMPTY_EMPLOYEE_HOST_FORM);
  const [understood, setUnderstood] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const status = query.data;
  // A server from before hosting has no such request; it gets no row.
  if (status === null) return null;

  const input = readEmployeeHostForm(form);
  const close = () => {
    setOpen(false);
    setForm(EMPTY_EMPLOYEE_HOST_FORM);
    setUnderstood(false);
    setFailure(null);
  };
  const start = async () => {
    if (input === null || !understood) return;
    setPending(true);
    setFailure(null);
    const result = await configure({ environmentId, input });
    setPending(false);
    query.refresh();
    if (result._tag === "Success") return close();
    const error = squashAtomCommandFailure(result);
    setFailure(error instanceof Error ? error.message : gt("The request failed."));
  };
  const stop = async () => {
    setPending(true);
    await remove({ environmentId, input: {} });
    setPending(false);
    query.refresh();
  };
  const field = (key: keyof EmployeeHostForm, label: string, placeholder: string) => (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <Input
        size="sm"
        type={key === "token" ? "password" : "text"}
        autoComplete="off"
        value={form[key]}
        disabled={pending}
        placeholder={placeholder}
        onChange={(event) => setForm({ ...form, [key]: event.target.value })}
      />
    </label>
  );

  const employeeServer = status.serverRunning
    ? gt("The employee's server is running on this computer.")
    : gt("The employee's server is not running yet; the team starts it.");
  const description =
    status.state === "off"
      ? gt(
          "Let a team run one of its employees on this computer, with no open port. The employee works in its own folder here, and the team's steward gives it work through the team's gateway.",
        )
      : status.state === "connected"
        ? gt("Hosting {name} for {gateway}. {employeeServer}", {
            name: status.name ?? "",
            gateway: status.gatewayUrl ?? "",
            employeeServer,
          })
        : status.state === "connecting"
          ? gt("Connecting to {gateway} as {name}…", {
              gateway: status.gatewayUrl ?? "",
              name: status.name ?? "",
            })
          : gt("Not connected to {gateway} as {name}: {reason}. Trying again.", {
              gateway: status.gatewayUrl ?? "",
              name: status.name ?? "",
              reason: status.reason ?? "",
            });

  return (
    <SettingsRow
      title={gt("Host a team employee on this computer")}
      description={description}
      managed={status.managed ? gt("Set where this server was started.") : undefined}
      control={
        status.state !== "off" ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!canManage || pending || status.managed}
            onClick={() => void stop()}
          >
            {gt("Stop hosting")}
          </Button>
        ) : open ? null : (
          <Button type="button" size="sm" disabled={!canManage} onClick={() => setOpen(true)}>
            {gt("Set up")}
          </Button>
        )
      }
    >
      {status.state === "off" && open ? (
        <div className="flex flex-col gap-3 pb-2">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            {gt("Code from the team (fills in the rest)")}
            <Input
              size="sm"
              type="password"
              autoComplete="off"
              value=""
              disabled={pending}
              placeholder="supersteward://host?…"
              onChange={(event) => {
                const filled = readEmployeeHostCode(event.target.value);
                if (filled !== null) setForm(filled);
              }}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            {field("gatewayUrl", gt("Gateway address"), "https://…")}
            {field("name", gt("Name the team gave this computer"), "out-…")}
            {field("token", gt("Token"), "")}
            {field("authority", gt("Gateway's certificate authority (optional)"), "")}
          </div>
          <Alert variant="warning">
            <AlertTitle>{gt("The team will be able to run commands on this computer")}</AlertTitle>
            <AlertDescription>
              {gt(
                "While hosting is on, the team's steward can run any command on this computer as you, the user this app runs as, and read or change anything you can. The employee is given its own folder, but nothing confines the commands to it. Switch this on only for a team you trust with this computer. You can stop hosting here at any time.",
              )}
            </AlertDescription>
          </Alert>
          <label className="flex cursor-pointer items-start gap-2 text-xs text-foreground">
            <Checkbox
              className="mt-0.5"
              checked={understood}
              disabled={pending}
              onCheckedChange={(checked) => setUnderstood(checked === true)}
            />
            {gt("I understand that this team's steward will run commands on this computer as me.")}
          </label>
          {failure === null ? null : (
            <p role="alert" className="text-xs text-destructive">
              {failure}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={close}>
              {gt("Cancel")}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!canManage || pending || input === null || !understood}
              onClick={() => void start()}
            >
              {gt("Start hosting")}
            </Button>
          </div>
        </div>
      ) : null}
    </SettingsRow>
  );
}
