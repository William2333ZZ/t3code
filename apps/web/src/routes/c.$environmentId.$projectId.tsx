import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { createFileRoute } from "@tanstack/react-router";

import { CustomerWorkspace, type WorkspaceView } from "../customer/CustomerWorkspace";

// `view` turns the right side from the result to the project's documents or the work behind it;
// `doc` opens one document; `thread` picks one thread of the project when a link was about that
// thread rather than the project's latest.
function validateWorkspaceSearch(search: Record<string, unknown>): {
  view?: Exclude<WorkspaceView, "result">;
  doc?: string;
  thread?: string;
} {
  return {
    ...(search.view === "backstage" || search.view === "docs" ? { view: search.view } : {}),
    ...(typeof search.doc === "string" && search.doc.startsWith("docs/")
      ? { doc: search.doc }
      : {}),
    ...(typeof search.thread === "string" && search.thread.length > 0
      ? { thread: search.thread }
      : {}),
  };
}

export const Route = createFileRoute("/c/$environmentId/$projectId")({
  validateSearch: validateWorkspaceSearch,
  component: CustomerProjectRoute,
});

function CustomerProjectRoute() {
  const { environmentId, projectId } = Route.useParams();
  const { view, doc, thread } = Route.useSearch();
  return (
    <CustomerWorkspace
      projectRef={scopeProjectRef(environmentId as EnvironmentId, projectId as ProjectId)}
      view={view ?? "result"}
      doc={doc ?? null}
      threadId={thread ?? null}
    />
  );
}
