import { mostUrgentByProject } from "./attention.logic";
import { Link } from "@tanstack/react-router";
import { T, useGT } from "gt-react";

import { useAllEnvironmentShellsBootstrapped } from "../state/entities";
import { useCustomerFace } from "./customerFace";
import { CustomerProjectCard } from "./CustomerProjectCard";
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
      ? ops.overview
      : null;
  const attentionByProject = mostUrgentByProject(attention);
  const grid = (cards: ReadonlyArray<Card>) => (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3.5">
      {cards.map((project) => {
        const kind = operator
          ? attentionByProject.get(
              `${project.projectRef.environmentId}\0${project.projectRef.projectId}`,
            )?.kind
          : undefined;
        return (
          <CustomerProjectCard
            key={`${project.projectRef.environmentId}:${project.projectRef.projectId}`}
            project={project}
            attention={kind === undefined ? null : kind === "failed" ? "urgent" : "waiting"}
          />
        );
      })}
    </div>
  );
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-12 pt-10 pb-8">
      <div className="flex items-center gap-3">
        <h1 className="flex-1 text-2xl font-bold">
          {operator ? <T>All projects</T> : <T>My projects</T>}
        </h1>
        {operator ? (
          <Link
            to="/c/team"
            hash="people"
            className="rounded-lg bg-primary px-3.5 py-1.5 font-medium text-primary-foreground"
          >
            <T>Add a person</T>
          </Link>
        ) : null}
      </div>
      {team !== null && team.projects.length > 0 ? (
        <section className="flex flex-col gap-2.5 pt-2">
          <h2 className="text-base font-semibold">
            {gt("The team's projects")}
            <span className="ml-2 text-(length:--customer-note) font-normal text-muted-foreground">
              {gt("{count, plural, =1 {1 project} other {{count} projects}}", {
                count: team.projects.length,
              })}
            </span>
          </h2>
          <OpsProjectGrid overview={team} />
        </section>
      ) : null}
      {projects.length === 0 && team !== null ? null : projects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-muted-foreground">
          {ready ? <T>No projects yet.</T> : <T>Loading projects…</T>}
        </div>
      ) : operator ? (
        groupByPerson(projects).map((group) => (
          <section key={group.person ?? ""} className="flex flex-col gap-2.5 pt-2">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <span className="flex size-6 items-center justify-center rounded-full bg-border text-xs">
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
