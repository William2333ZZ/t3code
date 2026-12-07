import type { FaceProject } from "@t3tools/client-runtime/supersteward/teamProjects";

export interface ContactProject {
  readonly name: string;
  readonly title: string;
}

/** Someone who works with the same front desk, as the reader is shown them. */
export interface TeamContact {
  readonly person: string;
  readonly name: string;
  /** The projects the reader and this person are both on. */
  readonly shared: ReadonlyArray<ContactProject>;
  readonly canNote: boolean;
}

export interface TeamContacts {
  readonly people: ReadonlyArray<TeamContact>;
  /** The reader's own projects: where they may invite someone to look. */
  readonly owned: ReadonlyArray<ContactProject>;
}

const isProject = (value: unknown): value is ContactProject =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as ContactProject).name === "string" &&
  typeof (value as ContactProject).title === "string";

/** The service's answer as the list shows it, or null when it is not one. */
export function readTeamContacts(value: unknown): TeamContacts | null {
  if (typeof value !== "object" || value === null) return null;
  const { people, owned } = value as { people?: unknown; owned?: unknown };
  if (!Array.isArray(people) || !Array.isArray(owned)) return null;
  return {
    people: people.flatMap((entry: unknown) => {
      if (typeof entry !== "object" || entry === null) return [];
      const { person, name, shared, can_note } = entry as Record<string, unknown>;
      return typeof person === "string" && typeof name === "string"
        ? [
            {
              person,
              name,
              shared: Array.isArray(shared) ? shared.filter(isProject) : [],
              canNote: can_note === true,
            },
          ]
        : [];
    }),
    owned: owned.filter(isProject),
  };
}

/** The reader's projects this person is not on yet. */
export function invitableProjects(
  contact: TeamContact,
  owned: ReadonlyArray<ContactProject>,
): ReadonlyArray<ContactProject> {
  const on = new Set(contact.shared.map((project) => project.name));
  return owned.filter((project) => !on.has(project.name));
}

/**
 * The conversation a note to this person is started in: one about a project the two share, else
 * the reader's most recent one. Null when the reader has no conversation with the desk yet.
 */
export function noteConversation(
  contact: TeamContact,
  projects: ReadonlyArray<FaceProject>,
): FaceProject | null {
  const shared = new Set(contact.shared.map((project) => project.name));
  const recent = [...projects].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  return (
    recent.find((project) => project.team !== null && shared.has(project.team.name)) ??
    recent[0] ??
    null
  );
}

/** The reader's own conversation about one of their projects, where the desk is asked to invite. */
export function projectConversation(
  name: string,
  projects: ReadonlyArray<FaceProject>,
): FaceProject | null {
  return projects.find((project) => project.team?.name === name && !project.viewOnly) ?? null;
}
