import type { EnvironmentId } from "@t3tools/contracts";

import type { CustomerProject } from "./customerProjects.ts";
import type { OpsProject } from "./teamOverview.ts";

/** The team's record of a project, as the operators' overview names it. */
export interface TeamProject {
  /** The repository's name: the folder it is cloned into on every workstation. */
  readonly name: string;
  readonly id: string | null;
  readonly title: string | null;
  /** The published site, while it is serving. */
  readonly address: string | null;
  /** When the version being served went up: a page showing the site loads it again when it changes. */
  readonly publishedAt: string | null;
  /** Whose project it is and who was invited to look. */
  readonly members: ReadonlyArray<{ readonly name: string; readonly role: "owner" | "viewer" }>;
}

/** A project as both faces list it: one card per piece of work, however many employees touch it. */
export interface FaceProject extends CustomerProject {
  readonly team: TeamProject | null;
  /** The card's conversation belongs to someone invited to look: nothing asked in it becomes work. */
  readonly viewOnly: boolean;
  /** Every listed project behind this card, the card's own first. */
  readonly members: ReadonlyArray<CustomerProject>;
}

export interface EnvironmentPart {
  /** `desk`, `worker`, `reviewer`, or none for a machine with no employee. */
  readonly role: string | null;
}

function teamProjectOf(project: OpsProject): TeamProject {
  const environment = project.environment;
  return {
    name: project.name,
    id: project.id ?? null,
    title: project.title ?? null,
    address: environment?.serving && environment.address ? environment.address : null,
    publishedAt: environment?.published_at ?? null,
    members: project.members ?? [],
  };
}

/**
 * One card per conversation, joined with the folders of its project on the employees' workstations
 * and named as the team names the project. Conversations the desk put into one project each keep a
 * card, so nobody loses theirs: the first is named for the project, a later one by its own words.
 * A customer is not shown what only the employees' workstations hold.
 */
export function joinTeamProjects(input: {
  readonly projects: ReadonlyArray<CustomerProject>;
  readonly environments: ReadonlyMap<EnvironmentId, EnvironmentPart>;
  readonly teamProjects: ReadonlyArray<OpsProject>;
  readonly customer: boolean;
}): ReadonlyArray<FaceProject> {
  const byThread = new Map<string, OpsProject>();
  const byName = new Map<string, OpsProject>();
  for (const project of input.teamProjects) {
    byName.set(project.name, project);
    for (const thread of project.desk_threads ?? []) byThread.set(thread, project);
  }
  const groups = new Map<
    string,
    { team: OpsProject | null; members: { project: CustomerProject; rank: number }[] }
  >();
  for (const project of input.projects) {
    const role = input.environments.get(project.projectRef.environmentId)?.role ?? null;
    const linked = byThread.get(project.latestThread.id);
    const named = role !== null ? byName.get(project.title) : undefined;
    const team = linked ?? named ?? null;
    // The desk's conversation opens the card; then the desk's own folder; then any other.
    const rank = linked !== undefined ? 0 : role === "desk" ? 1 : 2;
    const key =
      team !== null
        ? `team\0${team.name}`
        : `own\0${project.projectRef.environmentId}\0${project.projectRef.projectId}`;
    const group = groups.get(key) ?? { team, members: [] };
    group.members.push({ project, rank });
    groups.set(key, group);
  }
  const cards: FaceProject[] = [];
  const shown: {
    team: OpsProject | null;
    ordered: CustomerProject[];
    named: boolean;
  }[] = [];
  for (const { team, members } of groups.values()) {
    const ordered = members
      .sort(
        (left, right) =>
          left.rank - right.rank || right.project.updatedAt.localeCompare(left.project.updatedAt),
      )
      .map((member) => member.project);
    const conversations = members
      .filter((member) => member.rank === 0)
      .map((member) => member.project);
    if (team === null || conversations.length < 2) {
      shown.push({ team, ordered, named: true });
      continue;
    }
    const folders = ordered.filter((member) => !conversations.includes(member));
    const linked = team.desk_threads ?? [];
    const first = conversations.reduce((earliest, conversation) =>
      linked.indexOf(conversation.latestThread.id) < linked.indexOf(earliest.latestThread.id)
        ? conversation
        : earliest,
    );
    for (const conversation of conversations) {
      shown.push({ team, ordered: [conversation, ...folders], named: conversation === first });
    }
  }
  for (const { team, ordered, named } of shown) {
    const lead = ordered[0]!;
    if (input.customer && team === null) {
      // A customer's own conversations stay; work that only an employee's workstation holds does not.
      const role = input.environments.get(lead.projectRef.environmentId)?.role ?? null;
      if (role !== null && role !== "desk") continue;
    }
    if (
      input.customer &&
      team !== null &&
      !ordered.some((member) => isDeskOrOwn(member, input.environments))
    ) {
      continue;
    }
    const updatedAt = ordered.reduce(
      (latest, member) => (member.updatedAt > latest ? member.updatedAt : latest),
      lead.updatedAt,
    );
    cards.push({
      ...lead,
      title: team !== null && named ? (team.title ?? team.name) : lead.title,
      // Someone on the team at work on it means the work is under way, whatever the desk is doing.
      status: ordered.some((member) => member.status === "working") ? "working" : lead.status,
      updatedAt,
      fresh: ordered.some((member) => member.fresh),
      team: team === null ? null : teamProjectOf(team),
      viewOnly: team?.viewer_threads?.includes(lead.latestThread.id) ?? false,
      members: ordered,
    });
  }
  return cards.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

function isDeskOrOwn(
  project: CustomerProject,
  environments: ReadonlyMap<EnvironmentId, EnvironmentPart>,
): boolean {
  const role = environments.get(project.projectRef.environmentId)?.role ?? null;
  return role === null || role === "desk";
}
