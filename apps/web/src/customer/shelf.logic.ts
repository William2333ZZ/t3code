import type { OpsProject, OpsShared } from "@t3tools/client-runtime/supersteward/teamOverview";
import type { TeamProject } from "@t3tools/client-runtime/supersteward/teamProjects";

export const SHARE_TITLE_LENGTH = 80;
export const SHARE_NOTE_LENGTH = 280;

/** A live project that could go on the shelf. */
export interface Shareable {
  readonly id: string;
  readonly title: string;
  readonly address: string;
}

/** The shelf in the two rows it is shown in; the service already put each in order. */
export function shelfRows(showcase: ReadonlyArray<OpsShared>): {
  readonly picked: ReadonlyArray<OpsShared>;
  readonly rest: ReadonlyArray<OpsShared>;
} {
  return {
    picked: showcase.filter((entry) => entry.picked),
    rest: showcase.filter((entry) => !entry.picked),
  };
}

/** The shared projects a search finds: every word typed is in the title, the introduction or the maker's name. */
export function shelfMatches(
  showcase: ReadonlyArray<OpsShared>,
  query: string,
): ReadonlyArray<OpsShared> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return showcase;
  return showcase.filter((entry) => {
    const text = `${entry.title}\n${entry.note}\n${entry.by_name}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** The person's own projects that are live and not on the shelf yet, each once. */
export function ownShareable(
  projects: ReadonlyArray<{ readonly title: string; readonly team: TeamProject | null }>,
  showcase: ReadonlyArray<OpsShared>,
): ReadonlyArray<Shareable> {
  const taken = new Set(showcase.map((entry) => entry.id));
  const found = new Map<string, Shareable>();
  for (const { team, title } of projects) {
    if (team === null || team.id === null || !team.address || taken.has(team.id)) continue;
    if (!found.has(team.id)) {
      found.set(team.id, { id: team.id, title: team.title ?? title, address: team.address });
    }
  }
  return [...found.values()];
}

/** What a manager can still pick: every live project with a title to go by that is not picked yet. */
export function pickable(
  projects: ReadonlyArray<OpsProject>,
  showcase: ReadonlyArray<OpsShared>,
): ReadonlyArray<Shareable> {
  const picked = new Set(showcase.filter((entry) => entry.picked).map((entry) => entry.id));
  const shared = new Map(showcase.map((entry) => [entry.id, entry.title]));
  return projects.flatMap((project) => {
    const { id, environment } = project;
    const title = id === undefined ? undefined : (shared.get(id) ?? project.title);
    if (id === undefined || !title || picked.has(id)) return [];
    if (environment === null || !environment.serving || !environment.address) return [];
    return [{ id, title, address: environment.address }];
  });
}
