import type { EnvironmentEmployee, EnvironmentId } from "@t3tools/contracts";

import type { OpsOverview } from "./opsOverview.logic";

export interface EmployeeEnvironment {
  readonly environmentId: EnvironmentId;
  readonly employee: EnvironmentEmployee | undefined;
  readonly connected: boolean;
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
  const desks = new Set(
    (overview?.employees ?? [])
      .filter((employee) => employee.role === "desk")
      .map((employee) => employee.id),
  );
  const desk = environments.find(
    ({ employee, connected }) =>
      connected && employee !== undefined && (employee.role === "desk" || desks.has(employee.id)),
  );
  return desk?.environmentId ?? null;
}
