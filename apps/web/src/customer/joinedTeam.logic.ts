import type { UiIdentity } from "./customerMode";

/**
 * Whether this app has joined a team: a saved connection beyond this machine, or a session that is
 * itself a member of a team's front desk. Undefined until the saved connections are read, so the
 * join screen never flashes up for someone who already joined. A team that is offline still counts.
 */
export function hasJoinedTeam(input: {
  readonly identity: UiIdentity | undefined;
  readonly isReady: boolean;
  readonly primary: string | null;
  readonly environments: ReadonlyArray<{
    readonly environmentId: string;
    readonly serverConfig: {
      readonly environment: { readonly employee?: { readonly role?: string } | null };
    } | null;
  }>;
}): boolean | undefined {
  if (input.identity !== undefined && !input.identity.manager) return true;
  if (!input.isReady) return undefined;
  return input.environments.some(
    (environment) =>
      environment.environmentId !== input.primary ||
      environment.serverConfig?.environment.employee?.role === "desk",
  );
}
