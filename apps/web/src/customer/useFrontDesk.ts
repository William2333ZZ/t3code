import type { EnvironmentId } from "@t3tools/contracts";

import {
  useConnectedEnvironmentIds,
  useEnvironments,
  usePrimaryEnvironmentId,
} from "../state/environments";
import { frontDeskEnvironmentId, teamHasFrontDesk } from "./frontDesk.logic";
import { useTeamOverview } from "./teamSource";

function useEmployeeEnvironments() {
  const { environments } = useEnvironments();
  const connected = useConnectedEnvironmentIds();
  return environments.map((environment) => ({
    environmentId: environment.environmentId,
    employee: environment.serverConfig?.environment.employee,
    connected: connected.includes(environment.environmentId),
  }));
}

/** The team's front desk, when this app is connected to it. */
function useFrontDeskEnvironmentId(): EnvironmentId | null {
  const listed = useEmployeeEnvironments();
  const ops = useTeamOverview();
  const overview = ops.status === "ready" || ops.status === "lost" ? ops.overview : null;
  return frontDeskEnvironmentId(listed, overview);
}

/**
 * Where a customer's new work starts: the front desk when the team has one.
 *
 * Solo (no desk role anywhere) still uses this machine's assistant. Never start customer work on a
 * connected worker/reviewer — that skips write-up, dispatch, forge and publish.
 */
export function useCustomerWorkEnvironmentId(): EnvironmentId | null {
  const desk = useFrontDeskEnvironmentId();
  const primary = usePrimaryEnvironmentId();
  const listed = useEmployeeEnvironments();
  const ops = useTeamOverview();
  const overview = ops.status === "ready" || ops.status === "lost" ? ops.overview : null;
  if (desk !== null) return desk;
  if (teamHasFrontDesk(listed, overview)) return null;
  const primaryRole = listed.find((environment) => environment.environmentId === primary)?.employee
    ?.role;
  if (primaryRole === "worker" || primaryRole === "reviewer") return null;
  return primary;
}
