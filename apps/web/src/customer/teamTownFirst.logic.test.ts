import { describe, expect, it } from "vite-plus/test";

import { doingOf, townPlace, townSpots, walkMs, walkPath } from "./teamTownFirst.logic";

describe("townPlace", () => {
  it("sends each employee where their work is, and anyone whose workstation is off to sleep", () => {
    expect(townPlace({ role: "desk", state: "idle" })).toBe("desk");
    expect(townPlace({ role: "desk", state: "down" })).toBe("dorm");
    expect(townPlace({ role: "worker", state: "making" })).toBe("workshop");
    expect(townPlace({ role: "worker", state: "fixing" })).toBe("workshop");
    expect(townPlace({ role: "worker", state: "awaiting" })).toBe("review");
    expect(townPlace({ role: "reviewer", state: "verifying" })).toBe("review");
    expect(townPlace({ role: "reviewer", state: "idle" })).toBe("park");
    expect(townPlace({ role: "worker", state: "paused" })).toBe("dorm");
  });
});

describe("townSpots", () => {
  it("gives people at one place its spots in order, and keeps the others where they were", () => {
    const team = [
      { id: "nova", role: "worker", state: "making" as const },
      { id: "vega", role: "worker", state: "making" as const },
      { id: "argus", role: "reviewer", state: "idle" as const },
      { id: "lyra", role: "worker", state: "making" as const },
    ];
    const spots = townSpots(team);
    expect(["nova", "vega", "lyra"].map((id) => spots.get(id))).toEqual([
      { place: "workshop", slot: 0 },
      { place: "workshop", slot: 1 },
      { place: "workshop", slot: 2 },
    ]);
    // Vega leaving the workshop moves nobody listed before her.
    const after = townSpots([team[0]!, { ...team[1]!, state: "idle" }, team[2]!]);
    expect(after.get("nova")).toEqual(spots.get("nova"));
    expect(after.get("vega")).toEqual({ place: "park", slot: 0 });
  });
});

describe("walkPath", () => {
  it("goes out to the aisle, along it and in, at one pace over every leg", () => {
    const path = walkPath({ at: [0, 0], aisle: [0, 30] }, { at: [40, 0], aisle: [40, 30] });
    expect(path.length).toBe(100);
    expect(path.stops).toEqual([
      { at: [0, 0], offset: 0 },
      { at: [0, 30], offset: 0.3 },
      { at: [40, 30], offset: 0.7 },
      { at: [40, 0], offset: 1 },
    ]);
    // Two spots that share an aisle point walk straight through it.
    expect(
      walkPath({ at: [0, 0], aisle: [0, 30] }, { at: [0, 60], aisle: [0, 30] }).stops,
    ).toHaveLength(3);
    expect([walkMs(10), walkMs(400), walkMs(5000)]).toEqual([900, 2800, 6000]);
  });
});

describe("doingOf", () => {
  const task = (over: Record<string, unknown>) =>
    ({
      id: "t",
      title: "报价单",
      project: "p",
      customer: null,
      summary: null,
      live: false,
      at: {},
      ...over,
    }) as never;
  it("says what someone is doing with which request, the one being written first", () => {
    const tasks = [
      task({
        title: "等验的",
        state: "verifying",
        worker: "Nova",
        reviewer: "Argus",
        with: "reviewer",
        round: 2,
      }),
      task({ title: "在写的", state: "working", worker: "Nova" }),
      task({
        title: "打回的",
        state: "verifying",
        worker: "Vega",
        reviewer: "Argus",
        with: "author",
        round: 3,
      }),
      task({ title: "上线了", state: "merged", worker: "Nova", live: true }),
    ];
    expect(doingOf(tasks, "Nova")).toEqual({ kind: "making", title: "在写的", round: null });
    expect(doingOf(tasks, "Vega")).toEqual({ kind: "fixing", title: "打回的", round: 3 });
    expect(doingOf(tasks, "Argus")).toEqual({ kind: "checking", title: "等验的", round: 2 });
    expect(doingOf(tasks, "Iris")).toBeNull();
  });
});
