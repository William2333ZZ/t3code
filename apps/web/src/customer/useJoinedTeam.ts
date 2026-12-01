import { useEnvironments, usePrimaryEnvironmentId } from "../state/environments";
import type { UiIdentity } from "./customerMode";
import { hasJoinedTeam } from "./joinedTeam.logic";

/** Whether this app has joined a team; undefined until its saved connections are read. */
export function useJoinedTeam(identity: UiIdentity | undefined): boolean | undefined {
  const { isReady, environments } = useEnvironments();
  const primary = usePrimaryEnvironmentId();
  return hasJoinedTeam({ identity, isReady, primary, environments });
}
