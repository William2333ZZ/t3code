import { describe, expect, it } from "vite-plus/test";

import {
  crowdSpot,
  doingOf,
  townGround,
  townPlace,
  townSpots,
  walkMs,
  walkPath,
  workingTogether,
} from "./teamTown.logic";

describe("townPlace", () => {
  it("sends each employee where their work is, and anyone whose workstation is off to sleep", () => {
    const at = (role: string, state: Parameters<typeof townPlace>[0]["state"]) =>
      townPlace({ id: "nova", role, state });
    expect(at("desk", "idle")).toBe("desk");
    expect(at("desk", "down")).toBe("dorm");
    expect(at("worker", "making")).toBe("workshop");
    expect(at("worker", "fixing")).toBe("workshop");
    expect(at("worker", "awaiting")).toBe("review");
    expect(at("reviewer", "verifying")).toBe("review");
    expect(at("worker", "paused")).toBe("dorm");
  });

  it("spreads the free ones over the park, the café and the library, and moves them on with the day", () => {
    const free = (id: string, stretch: number) =>
      townPlace({ id, role: "worker", state: "idle" }, stretch);
    const team = ["nova", "vega", "argus", "lyra", "orion", "atlas"];
    expect(new Set(team.map((id) => free(id, 0))).size).toBeGreaterThan(1);
    expect(free("nova", 3)).toBe(free("nova", 3));
    expect(new Set([0, 1, 2, 3].map((stretch) => free("nova", stretch)))).toEqual(
      new Set(["park", "cafe", "library"]),
    );
  });
});

describe("townSpots", () => {
  it("gives people at one place its spots in order, and keeps the others where they were", () => {
    const team = [
      { id: "nova", role: "worker", state: "making" as const },
      { id: "vega", role: "worker", state: "making" as const },
      { id: "argus", role: "reviewer", state: "awaiting" as const },
      { id: "lyra", role: "worker", state: "making" as const },
    ];
    const spots = townSpots(team);
    expect(["nova", "vega", "lyra"].map((id) => spots.get(id))).toEqual([
      { place: "workshop", slot: 0 },
      { place: "workshop", slot: 1 },
      { place: "workshop", slot: 2 },
    ]);
    // Vega leaving the workshop moves nobody listed before her.
    const after = townSpots([team[0]!, { ...team[1]!, state: "awaiting" }, team[2]!]);
    expect(after.get("nova")).toEqual(spots.get("nova"));
    expect(after.get("vega")).toEqual({ place: "review", slot: 0 });
    expect(after.get("argus")).toEqual({ place: "review", slot: 1 });
  });
});

describe("workingTogether", () => {
  it("names the maker and the checker of a request while it is being checked", () => {
    const task = (state: string, worker: string, reviewer: string | null) =>
      ({ state, worker, reviewer }) as unknown as Parameters<typeof workingTogether>[0][number];
    expect(
      workingTogether([
        task("verifying", "nova", "argus"),
        task("working", "vega", "argus"),
        task("verifying", "lyra", null),
      ]),
    ).toEqual(new Set(["nova", "argus"]));
  });
});

describe("walkPath", () => {
  // Eight cells across, five down, ten units each; a wall down the fourth column, open at the bottom.
  const walled = townGround({
    cell: 10,
    cols: 8,
    rows: 5,
    blocked: ["10", "10", "10", "10", "00"],
    paved: ["00", "00", "00", "00", "00"],
  });

  it("goes round what stands in the way, at one pace over every leg", () => {
    const path = walkPath(walled, [15, 5], [55, 5]);
    expect(path.stops[0]).toEqual({ at: [15, 5], offset: 0, facing: "right" });
    expect(path.stops.at(-1)).toMatchObject({ at: [55, 5], offset: 1 });
    // Through the gap in the bottom row, and never on the wall.
    expect(path.stops.some((stop) => stop.at[1] === 45)).toBe(true);
    expect(
      path.stops.every((stop) => !(stop.at[0] >= 30 && stop.at[0] < 40 && stop.at[1] < 40)),
    ).toBe(true);
    const offsets = path.stops.map((stop) => stop.offset);
    expect(offsets).toEqual(offsets.toSorted((left, right) => left - right));
    expect([walkMs(10), walkMs(400), walkMs(5000)]).toEqual([900, 3600, 14000]);
  });

  it("keeps to the paving when the grass is the shorter way", () => {
    const street = townGround({
      cell: 10,
      cols: 8,
      rows: 5,
      blocked: ["00", "00", "00", "00", "00"],
      paved: ["81", "81", "ff", "00", "00"],
    });
    const path = walkPath(street, [5, 5], [75, 5]);
    expect(path.stops.some((stop) => stop.at[1] === 25)).toBe(true);
  });

  it("steps off what someone was lying on, and faces where it goes", () => {
    const path = walkPath(walled, [35, 15], [5, 15]);
    expect(path.stops[0]).toEqual({ at: [35, 15], offset: 0, facing: "left" });
    expect(path.stops.at(-1)?.at).toEqual([5, 15]);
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
