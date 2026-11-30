import { EnvironmentId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { frontDeskEnvironmentId } from "./frontDesk.logic";
import type { OpsOverview } from "./opsOverview.logic";

const here = EnvironmentId.make("here");
const iris = EnvironmentId.make("iris-env");
const vega = EnvironmentId.make("vega-env");

const employee = (id: string, role?: string) => ({ id, name: id, ...(role ? { role } : {}) });

describe("frontDeskEnvironmentId", () => {
  it("picks the environment whose employee says it is the desk", () => {
    expect(
      frontDeskEnvironmentId(
        [
          { environmentId: here, employee: undefined, connected: true },
          { environmentId: vega, employee: employee("vega", "worker"), connected: true },
          { environmentId: iris, employee: employee("iris", "desk"), connected: true },
        ],
        null,
      ),
    ).toBe(iris);
  });

  it("reads the part from the operators' overview when the profile does not say", () => {
    const overview = {
      employees: [
        { id: "iris", role: "desk" },
        { id: "vega", role: "worker" },
      ],
    } as unknown as Pick<OpsOverview, "employees">;
    expect(
      frontDeskEnvironmentId(
        [
          { environmentId: vega, employee: employee("vega"), connected: true },
          { environmentId: iris, employee: employee("iris"), connected: true },
        ],
        overview,
      ),
    ).toBe(iris);
  });

  it("is none when the desk is not connected, or there is no team", () => {
    expect(
      frontDeskEnvironmentId(
        [{ environmentId: iris, employee: employee("iris", "desk"), connected: false }],
        null,
      ),
    ).toBeNull();
    expect(
      frontDeskEnvironmentId([{ environmentId: here, employee: undefined, connected: true }], null),
    ).toBeNull();
  });
});
