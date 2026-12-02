/**
 * ToC membership: only the provider manages members; empty set stays open (legacy).
 * Once any member exists, only the provider and listed people may access.
 */

export type ProjectAccessActor =
  | { readonly kind: "provider" }
  | { readonly kind: "consumer"; readonly person: string };

/** Pairing sessions without a person act as the environment / service provider. */
export const actorFromSessionPerson = (person: string | undefined): ProjectAccessActor =>
  person === undefined ? { kind: "provider" } : { kind: "consumer", person };

export const canManageProjectMembers = (actor: ProjectAccessActor): boolean =>
  actor.kind === "provider";

const canAccessControlledProject = (
  actor: ProjectAccessActor,
  members: ReadonlySet<string> | ReadonlyArray<string>,
): boolean => {
  if (actor.kind === "provider") return true;
  const set = members instanceof Set ? members : new Set(members);
  return set.has(actor.person);
};

/** Empty membership stays open; once controlled, provider always passes and consumers must be listed. */
export const canAccessProject = (
  actor: ProjectAccessActor,
  members: ReadonlySet<string> | ReadonlyArray<string>,
): boolean => {
  const set = members instanceof Set ? members : new Set(members);
  if (set.size === 0) return true;
  return canAccessControlledProject(actor, set);
};
