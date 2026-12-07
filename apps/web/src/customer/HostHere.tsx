import { useAtomValue } from "@effect/atom-react";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { useState } from "react";

import {
  readEmployeeHostCode,
  readEmployeeHostForm,
} from "../components/settings/EmployeeHostSetting.logic";
import { Button } from "../components/ui/button";
import { isElectron } from "../env";
import { usePrimaryEnvironmentId } from "../state/environments";
import { useEnvironmentQuery } from "../state/query";
import { serverEnvironment } from "../state/server";
import { useAtomCommand } from "../state/use-atom-command";

/** Hosts a just-added employee on the computer the app runs on, without the code being pasted. */
export function HostHere(props: { code: string; onHosted: () => void }) {
  // Only the desktop app's own server is this computer; a browser's server may be elsewhere.
  const environmentId = usePrimaryEnvironmentId();
  if (!isElectron || environmentId === null) return null;
  return <HostHereButton environmentId={environmentId} {...props} />;
}

function HostHereButton(props: {
  environmentId: EnvironmentId;
  code: string;
  onHosted: () => void;
}) {
  const gt = useGT();
  const { environmentId } = props;
  const query = useEnvironmentQuery(serverEnvironment.employeeHost({ environmentId, input: {} }));
  const canManage = useAtomValue(
    serverEnvironment.configureEmployeeHost.permissionAtom(environmentId),
  );
  const configure = useAtomCommand(serverEnvironment.configureEmployeeHost, {
    reportFailure: false,
  });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const status = query.data;
  const filled = readEmployeeHostCode(props.code);
  const input = filled === null ? null : readEmployeeHostForm(filled);
  if (!status || !canManage || input === null) return null;
  if (status.state !== "off") {
    return status.name !== input.name ? (
      <div className="text-muted-foreground">
        <T>
          This computer already hosts another employee, and one app hosts one. Use the code on
          another computer.
        </T>
      </div>
    ) : status.state === "failed" ? (
      <div className="text-warning-foreground">
        {gt("Not connected to {gateway} as {name}: {reason}. Trying again.", {
          gateway: status.gatewayUrl ?? "",
          name: status.name ?? "",
          reason: status.reason ?? "",
        })}
      </div>
    ) : (
      <div className="text-muted-foreground">
        <T>This computer is hosting it. It joins the team in a moment.</T>
      </div>
    );
  }
  const start = async () => {
    setPending(true);
    setFailure(null);
    const result = await configure({ environmentId, input });
    setPending(false);
    query.refresh();
    if (result._tag === "Success") return props.onHosted();
    const error = squashAtomCommandFailure(result);
    setFailure(error instanceof Error ? error.message : gt("The request failed."));
  };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="compact"
          disabled={pending}
          data-testid="host-here"
          onClick={() => void start()}
        >
          <T context="button: let the new employee work on the computer this app runs on">
            Use this computer
          </T>
        </Button>
        <span className="text-muted-foreground">
          <T>
            The team will run commands on this computer, in the employee's own folder, and the
            employee can use the coding agents you are signed in to here.
          </T>
        </span>
      </div>
      {failure === null ? null : <div className="text-warning-foreground">{failure}</div>}
    </div>
  );
}
