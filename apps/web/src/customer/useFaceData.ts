import type { EnvironmentId } from "@t3tools/contracts";

import { useNowMinute } from "../hooks/useNowMinute";
import { useProjects, useVisibleThreadShells } from "../state/entities";
import { useEnvironments } from "../state/environments";
import { deriveAttention } from "./attention.logic";
import { useCustomerFace } from "./customerFace";
import { deriveCustomerProjects } from "./customerProjects.logic";
import { useTeamOverview } from "./teamSource";
import {
  joinTeamProjects,
  type EnvironmentPart,
} from "@t3tools/client-runtime/supersteward/teamProjects";

/** The minute tick is a UTC timestamp cut to the minute, with no zone marker. */
export function useNowMs(): number {
  return Date.parse(`${useNowMinute()}:00Z`);
}

/**
 * The projects both faces list and what needs an operator. A member is sent only their own
 * threads, a manager everyone's, so the same derivation serves both.
 */
export function useFaceProjects() {
  const projects = useProjects();
  const threads = useVisibleThreadShells();
  const nowMs = useNowMs();
  const { face } = useCustomerFace();
  const { environments } = useEnvironments();
  const ops = useTeamOverview();
  const overview = ops.status === "ready" || ops.status === "lost" ? ops.overview : null;
  const parts = new Map<EnvironmentId, EnvironmentPart>(
    environments.map((environment) => {
      const employee = environment.serverConfig?.environment.employee;
      // An employee whose profile predates its part is named in the overview.
      const role =
        employee === undefined
          ? null
          : (employee.role ??
            overview?.employees.find((member) => member.id === employee.id)?.role ??
            "worker");
      return [environment.environmentId, { role }];
    }),
  );
  const listed = deriveCustomerProjects(projects, threads);
  return {
    /** One card per piece of work. */
    projects: joinTeamProjects({
      projects: listed,
      environments: parts,
      teamProjects: overview?.projects ?? [],
      customer: face !== "operator",
    }),
    attention: deriveAttention(projects, threads, nowMs),
    nowMs,
  };
}
