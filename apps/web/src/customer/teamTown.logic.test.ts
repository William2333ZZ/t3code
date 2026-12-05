import { describe, expect, it } from "vite-plus/test";

import { crowdSpot, doingOf, townPlace, townSpots, walkMs, walkPath } from "./teamTown.logic";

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
  it("goes out by the door, along the street and in, at one pace over every leg", () => {
    const path = walkPath(
      {
        at: [0, 0],
        way: [
          [0, 20],
          [0, 30],
        ],
      },
      {
        at: [40, 0],
        way: [
          [40, 20],
          [40, 30],
        ],
      },
    );
    expect(path.length).toBe(100);
    expect(path.stops).toEqual([
      { at: [0, 0], offset: 0, facing: "right" },
      { at: [0, 20], offset: 0.2, facing: "right" },
      { at: [0, 30], offset: 0.3, facing: "right" },
      { at: [40, 30], offset: 0.7, facing: "right" },
      { at: [40, 20], offset: 0.8, facing: "right" },
      { at: [40, 0], offset: 1, facing: "right" },
    ]);
    expect([walkMs(10), walkMs(400), walkMs(5000)]).toEqual([900, 3600, 9000]);
  });

  it("walks straight across inside one place, facing where it goes", () => {
    const way = [
      [0, 20],
      [0, 30],
    ] as const;
    const path = walkPath({ at: [50, 0], way }, { at: [10, 0], way });
    expect(path.stops).toEqual([
      { at: [50, 0], offset: 0, facing: "left" },
      { at: [10, 0], offset: 1, facing: "left" },
    ]);
  });
});

describe("crowdSpot", () => {
  it("doubles people up beside the spots once a place is full", () => {
    const spots = [
      [10, 10],
      [30, 10],
    ] as const;
    expect([0, 1, 2, 5].map((slot) => crowdSpot(spots, slot))).toEqual([
      [10, 10],
      [30, 10],
      [19, 15],
      [48, 20],
    ]);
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
