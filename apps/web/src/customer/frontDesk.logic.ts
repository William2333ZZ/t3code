import type { EnvironmentEmployee, EnvironmentId } from "@t3tools/contracts";

import type { OpsOverview } from "./opsOverview.logic";

export interface EmployeeEnvironment {
  readonly environmentId: EnvironmentId;
  readonly employee: EnvironmentEmployee | undefined;
  readonly connected: boolean;
}

/** Employee ids the operators' overview (or profiles) mark as the front desk. */
function deskIds(
  environments: ReadonlyArray<EmployeeEnvironment>,
  overview: Pick<OpsOverview, "employees"> | null,
): Set<string> {
  const fromOverview = (overview?.employees ?? [])
    .filter((employee) => employee.role === "desk")
    .map((employee) => employee.id);
  const fromProfiles = environments
    .map((environment) => environment.employee)
    .filter((employee): employee is EnvironmentEmployee => employee?.role === "desk")
    .map((employee) => employee.id);
  return new Set([...fromOverview, ...fromProfiles]);
}

/**
 * Whether this team has a front desk at all — connected or not. When it does, customer work must
 * start there; falling back to a worker's machine skips write-up, dispatch, forge and publish.
 */
export function teamHasFrontDesk(
  environments: ReadonlyArray<EmployeeEnvironment>,
  overview: Pick<OpsOverview, "employees"> | null,
): boolean {
  return deskIds(environments, overview).size > 0;
}

/**
 * The connected environment whose employee is the team's front desk: where a customer's new work
 * goes, so it is written up, built by an engineer, checked and published by the team rather than
 * done on whichever machine the app runs on. The profile says so itself; a service that predates
 * that is read from the operators' overview, which names every employee's part.
 */
export function frontDeskEnvironmentId(
  environments: ReadonlyArray<EmployeeEnvironment>,
  overview: Pick<OpsOverview, "employees"> | null,
): EnvironmentId | null {
  const desks = deskIds(environments, overview);
  const desk = environments.find(
    ({ employee, connected }) =>
      connected && employee !== undefined && (employee.role === "desk" || desks.has(employee.id)),
  );
  return desk?.environmentId ?? null;
}
