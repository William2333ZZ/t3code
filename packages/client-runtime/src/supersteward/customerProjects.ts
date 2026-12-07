import { scopeProjectRef } from "../environment/index.ts";
import type { EnvironmentProject, EnvironmentThreadShell } from "../state/models.ts";
import { isListedThreadLineage, type ScopedProjectRef } from "@t3tools/contracts";

export type CustomerProjectStatus = "working" | "needs-answer" | "blocked" | "failed" | "idle";

export interface CustomerProject {
  readonly projectRef: ScopedProjectRef;
  readonly title: string;
  readonly latestThread: EnvironmentThreadShell;
  readonly status: CustomerProjectStatus;
  readonly updatedAt: string;
  /** Something was said in its conversation that its person has not opened yet. */
  readonly fresh: boolean;
}

/**
 * Whether a conversation holds a reply its person has not seen. One they never opened counts only
 * when they never wrote in it either: the desk began it for them, with a note or an invitation.
 */
export function hasNewMessage(
  thread: Pick<
    EnvironmentThreadShell,
    "latestRun" | "lastVisitedAt" | "latestUserAuthoredMessageAt"
  >,
): boolean {
  const saidAt = thread.latestRun?.completedAt ?? null;
  if (saidAt === null) return false;
  if (thread.lastVisitedAt != null) return saidAt > thread.lastVisitedAt;
  return thread.latestUserAuthoredMessageAt == null;
}

/**
 * The projects a customer owns work in, newest first. Project records are not kept apart per
 * person but threads are, so a project counts only when the session can see a thread in it.
 * Its conversation is the latest listed thread: no subagent, side chat or workflow step.
 */
export function deriveCustomerProjects(
  projects: ReadonlyArray<EnvironmentProject>,
  threads: ReadonlyArray<EnvironmentThreadShell>,
  statusOf: (thread: EnvironmentThreadShell) => CustomerProjectStatus,
): ReadonlyArray<CustomerProject> {
  const latestByProject = new Map<string, EnvironmentThreadShell>();
  for (const thread of threads) {
    if (thread.archivedAt !== null || !isListedThreadLineage(thread.lineage)) continue;
    const key = `${thread.environmentId}\0${thread.projectId}`;
    const current = latestByProject.get(key);
    if (current === undefined || thread.updatedAt > current.updatedAt) {
      latestByProject.set(key, thread);
    }
  }
  return projects
    .flatMap((project): CustomerProject[] => {
      const latestThread = latestByProject.get(`${project.environmentId}\0${project.id}`);
      if (latestThread === undefined || project.archivedAt != null) return [];
      return [
        {
          projectRef: scopeProjectRef(project.environmentId, project.id),
          title: project.title,
          latestThread,
          status: statusOf(latestThread),
          updatedAt: latestThread.updatedAt,
          fresh: hasNewMessage(latestThread),
        },
      ];
    })
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

/**
 * Where a project stands, read from its conversation's shell alone: the team's turn, the
 * customer's, or nobody's.
 */
export function shellCustomerStatus(thread: EnvironmentThreadShell): CustomerProjectStatus {
  if (thread.hasPendingApprovals || thread.pendingSubagentRequest === "approval") return "blocked";
  if (thread.hasPendingUserInput || thread.pendingSubagentRequest === "user_input") {
    return "needs-answer";
  }
  const status = thread.runtime?.status;
  if (status === "failed") return "failed";
  return status === "preparing" ||
    status === "queued" ||
    status === "starting" ||
    status === "running" ||
    status === "waiting"
    ? "working"
    : "idle";
}
