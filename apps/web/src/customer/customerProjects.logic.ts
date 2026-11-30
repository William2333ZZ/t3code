import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import {
  deriveCustomerProjects as deriveProjects,
  type CustomerProject,
  type CustomerProjectStatus,
} from "@t3tools/client-runtime/supersteward/customerProjects";
import { msg } from "gt-react";

import { resolveSidebarThreadStatus } from "../components/Sidebar.logic";
import { m, type MessageResolver } from "../i18n/messages";
import { formatRelativeTimeLabel } from "../timestampFormat";

export type { CustomerProject, CustomerProjectStatus };

export function customerStatus(thread: EnvironmentThreadShell): CustomerProjectStatus {
  switch (resolveSidebarThreadStatus(thread)) {
    case "input":
    case "request":
      return "needs-answer";
    case "approval":
      return "blocked";
    case "preparing":
    case "working":
      return "working";
    case "failed":
    case "limited":
      return "failed";
    case "waiting":
      // A run parked on another thread is still the team's turn; an idle session is not.
      return thread.runtime?.status === "running" ? "working" : "idle";
    case "ready":
      return "idle";
  }
}

/** The projects a customer owns work in, newest first, each with its status as the sidebar reads it. */
export function deriveCustomerProjects(
  projects: ReadonlyArray<EnvironmentProject>,
  threads: ReadonlyArray<EnvironmentThreadShell>,
): ReadonlyArray<CustomerProject> {
  return deriveProjects(projects, threads, customerStatus);
}

/** One plain line on where a project stands, from its thread's state alone. */
export function customerStatusLine(
  project: Pick<CustomerProject, "status" | "updatedAt">,
  nowMs: number,
  resolve: MessageResolver = m,
): string {
  switch (project.status) {
    case "working":
      return resolve(msg("The team is working on it"));
    case "needs-answer":
      return resolve(msg("Waiting for your answer"));
    case "blocked":
      return resolve(msg("Paused, waiting for a permission"));
    case "failed":
      return resolve(msg("Something went wrong"));
    case "idle":
      return resolve(
        msg("Updated {when}", { when: formatRelativeTimeLabel(project.updatedAt, nowMs, resolve) }),
      );
  }
}
