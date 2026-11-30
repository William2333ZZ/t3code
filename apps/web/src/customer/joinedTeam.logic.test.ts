import { describe, expect, it } from "vite-plus/test";

import { hasJoinedTeam } from "./joinedTeam.logic";

const machine = { environmentId: "local", serverConfig: { environment: { employee: null } } };
const desk = {
  environmentId: "desk",
  serverConfig: { environment: { employee: { role: "desk" } } },
};
const offline = { environmentId: "desk", serverConfig: null };

describe("hasJoinedTeam", () => {
  it.each([
    ["a fresh install with only this machine", undefined, true, [machine], false],
    ["a saved team, even while it is offline", undefined, true, [machine, offline], true],
    ["a connected front desk", undefined, true, [machine, desk], true],
    ["not known before the saved connections are read", undefined, false, [machine], undefined],
    ["a member's session on the desk itself", { person: "wang", manager: false }, false, [], true],
  ] as const)("%s", (_, identity, isReady, environments, joined) => {
    expect(hasJoinedTeam({ identity, isReady, primary: "local", environments })).toBe(joined);
  });
});
