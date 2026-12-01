import type { EnvironmentEmployee, EnvironmentId } from "@t3tools/contracts";

import { useEnvironment } from "../state/environments";
import { opsAddress } from "./opsSource";
import { useTeamOverview } from "./teamSource";

/**
 * The employee an environment names, with the companion the team's service draws for it when the
 * profile links none: both screens then show the same figure for the same employee.
 */
export function useEnvironmentEmployee(
  environmentId: EnvironmentId | null,
): EnvironmentEmployee | undefined {
  const employee = useEnvironment(environmentId)?.serverConfig?.environment.employee;
  const ops = useTeamOverview();
  if (employee === undefined || employee.companion !== undefined) return employee;
  if (ops.status !== "ready" && ops.status !== "lost") return employee;
  const member = ops.overview?.employees.find((entry) => entry.id === employee.id);
  const sheetUrl = opsAddress(ops.base, member?.companion);
  return sheetUrl === undefined ? employee : { ...employee, companion: { sheetUrl } };
}
