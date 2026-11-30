import type { EnvironmentId } from "@t3tools/contracts";

import {
  useConnectedEnvironmentIds,
  useEnvironments,
  usePrimaryEnvironmentId,
} from "../state/environments";
import { frontDeskEnvironmentId } from "./frontDesk.logic";
import { useTeamOverview } from "./teamSource";

/** The team's front desk, when this app is connected to it. */
function useFrontDeskEnvironmentId(): EnvironmentId | null {
  const { environments } = useEnvironments();
  const connected = useConnectedEnvironmentIds();
  const ops = useTeamOverview();
  const overview = ops.status === "ready" || ops.status === "lost" ? ops.overview : null;
  return frontDeskEnvironmentId(
    environments.map((environment) => ({
      environmentId: environment.environmentId,
      employee: environment.serverConfig?.environment.employee,
      connected: connected.includes(environment.environmentId),
    })),
    overview,
  );
}

/**
 * Where a customer's new work starts: the front desk when there is a team, else this machine's
 * own assistant.
 */
export function useCustomerWorkEnvironmentId(): EnvironmentId | null {
  const desk = useFrontDeskEnvironmentId();
  const primary = usePrimaryEnvironmentId();
  return desk ?? primary;
}
