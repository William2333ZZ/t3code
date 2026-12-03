import {
  deriveCustomerProjects,
  shellCustomerStatus,
} from "@t3tools/client-runtime/supersteward/customerProjects";
import {
  joinTeamProjects,
  type EnvironmentPart,
  type FaceProject,
} from "@t3tools/client-runtime/supersteward/teamProjects";
import type { EnvironmentId } from "@t3tools/contracts";

import { useProjects, useServerConfigs, useVisibleThreadShells } from "../../state/entities";
import { useEnvironments } from "../../state/environments";
import { teamBaseOf, teamOverviewOf, useTeamState } from "./teamSource";

/**
 * The team's front desk: the environment whose employee says so. A phone that joined one team
 * through its invitation has only that one, so it stands in when no profile names a desk.
 */
export function useDeskEnvironmentId(): EnvironmentId | null {
  const { environments } = useEnvironments();
  const configs = useServerConfigs();
  for (const environment of environments) {
    if (configs.get(environment.environmentId)?.environment.employee?.role === "desk") {
      return environment.environmentId;
    }
  }
  return environments.length === 1 ? environments[0]!.environmentId : null;
}

export function useTeam() {
  const desk = useDeskEnvironmentId();
  const state = useTeamState(desk);
  return { desk, state, base: teamBaseOf(state), overview: teamOverviewOf(state) };
}

/** One card per piece of this person's work, newest first, as the desktop lists them. */
export function useCustomerProjects(): {
  readonly projects: ReadonlyArray<FaceProject>;
  readonly desk: EnvironmentId | null;
} {
  const projects = useProjects();
  const threads = useVisibleThreadShells();
  const configs = useServerConfigs();
  const { environments } = useEnvironments();
  const { desk, overview } = useTeam();
  const parts = new Map<EnvironmentId, EnvironmentPart>(
    environments.map((environment) => {
      const employee = configs.get(environment.environmentId)?.environment.employee;
      const role =
        employee === undefined
          ? null
          : (employee.role ??
            overview?.employees.find((member) => member.id === employee.id)?.role ??
            "worker");
      return [environment.environmentId, { role }];
    }),
  );
  // The desk's conversation goes quiet once it hands work on; the team's own tasks say it is still under way.
  const teamBusy = new Set(
    (overview?.tasks ?? [])
      .filter(
        (task) => task.state === "queued" || task.state === "working" || task.state === "verifying",
      )
      .map((task) => task.project),
  );
  const cards = joinTeamProjects({
    projects: deriveCustomerProjects(projects, threads, shellCustomerStatus),
    environments: parts,
    teamProjects: overview?.projects ?? [],
    customer: true,
  });
  return {
    desk,
    projects: cards.map((card) =>
      card.status === "idle" && card.team !== null && teamBusy.has(card.team.name)
        ? { ...card, status: "working" as const }
        : card,
    ),
  };
}
