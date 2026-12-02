interface WaitThread {
  readonly id: string;
  readonly environmentId: string;
  readonly projectId: string;
  readonly lineage: { readonly parentThreadId: string | null };
  readonly delegatedFrom: unknown;
  readonly latestRun: { readonly status: string; readonly startedAt: string | null } | null;
}

export function canWaitForProject(thread: WaitThread | null): thread is WaitThread {
  return (
    thread?.latestRun?.status === "starting" &&
    thread.latestRun.startedAt === null &&
    thread.lineage.parentThreadId === null &&
    thread.delegatedFrom === null
  );
}

export function hasActiveProjectSibling(thread: WaitThread, siblings: readonly WaitThread[]) {
  return siblings.some(
    (other) =>
      other.environmentId === thread.environmentId &&
      other.projectId === thread.projectId &&
      other.id !== thread.id &&
      other.lineage.parentThreadId === null &&
      other.delegatedFrom === null &&
      (other.latestRun?.status === "running" || other.latestRun?.status === "waiting"),
  );
}
