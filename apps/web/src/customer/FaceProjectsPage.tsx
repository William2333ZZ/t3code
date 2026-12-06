import { mostUrgentByProject } from "./attention.logic";
import { Link } from "@tanstack/react-router";
import { T, useGT } from "gt-react";

import { cn } from "../lib/utils";
import { useAllEnvironmentShellsBootstrapped } from "../state/entities";
import { useCustomerFace } from "./customerFace";
import { CustomerProjectCard, PROJECT_SHELF } from "./CustomerProjectCard";
import { button, EMPTY, PAGE, PAGE_TITLE } from "./looks";
import { OpsProjectGrid } from "./OpsPanels";
import { useOpsOverview } from "./opsSource";
import { groupByPerson } from "./projectsByPerson.logic";
import { useFaceProjects } from "./useFaceData";

type Card = ReturnType<typeof useFaceProjects>["projects"][number];

/** Every project the session can see: the customer's own, or for an operator everyone's, by person. */
export function FaceProjectsPage() {
  const gt = useGT();
  const operator = useCustomerFace().face === "operator";
  const ready = useAllEnvironmentShellsBootstrapped();
  const { projects, attention } = useFaceProjects();
  // The home page counts the service's projects, so its "All" link must find every one of them here:
  // this app's own conversations only cover the employees it is connected to.
  const ops = useOpsOverview();
  const team =
    operator && (ops.status === "ready" || ops.status === "lost") && ops.overview !== null
      ? { base: ops.base, overview: ops.overview }
      : null;
  const attentionByProject = mostUrgentByProject(attention);
  const grid = (cards: ReadonlyArray<Card>) => (
    <div className={PROJECT_SHELF}>
      {cards.map((project) => (
        <CustomerProjectCard
          key={`${project.projectRef.environmentId}:${project.projectRef.projectId}`}
          project={project}
          attention={
            operator &&
            attentionByProject.has(
              `${project.projectRef.environmentId}\0${project.projectRef.projectId}`,
            )
          }
        />
      ))}
    </div>
  );
  return (
    <main className={PAGE}>
      <div className="flex items-center gap-3">
        <h1 className={cn(PAGE_TITLE, "flex-1")}>
          {operator ? <T>All projects</T> : <T>My projects</T>}
        </h1>
        {operator ? (
          <Link to="/c/team" hash="people" className={button("ink")}>
            <T>Add a person</T>
          </Link>
        ) : null}
      </div>
      {team !== null && team.overview.projects.length > 0 ? (
        <section className="flex flex-col gap-3.5">
          <h2 className="text-base font-semibold">
            {gt("The team's projects")}
            <span className="ml-2 text-(length:--customer-note) font-normal text-muted-foreground">
              {gt("{count, plural, =1 {1 project} other {{count} projects}}", {
                count: team.overview.projects.length,
              })}
            </span>
          </h2>
          <OpsProjectGrid base={team.base} overview={team.overview} manage={operator} />
        </section>
      ) : null}
      {projects.length === 0 && team !== null ? null : projects.length === 0 ? (
        <div className={EMPTY}>{ready ? <T>No projects yet.</T> : <T>Loading projects…</T>}</div>
      ) : operator ? (
        groupByPerson(projects).map((group) => (
          <section key={group.person ?? ""} className="flex flex-col gap-3.5">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <span className="flex size-6 items-center justify-center rounded-full bg-(--customer-fill-2) text-xs text-muted-foreground">
                {group.person === null ? "·" : [...group.person][0]?.toUpperCase()}
              </span>
              {group.person ?? gt("Nobody's", { $context: "projects no person asked for" })}
              <span className="text-(length:--customer-note) font-normal text-muted-foreground">
                {gt("{count, plural, =1 {1 project} other {{count} projects}}", {
                  count: group.cards.length,
                })}
              </span>
            </h2>
            {grid(group.cards)}
          </section>
        ))
      ) : (
        grid(projects)
      )}
    </main>
  );
}
