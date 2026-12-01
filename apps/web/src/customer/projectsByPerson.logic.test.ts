import { describe, expect, it } from "vite-plus/test";

import { groupByPerson } from "./projectsByPerson.logic";

const card = (
  id: string,
  updatedAt: string,
  owner: string | null,
  behind: (string | null)[] = [],
) => ({
  id,
  updatedAt,
  latestThread: { owner },
  members: [
    { latestThread: { owner } },
    ...behind.map((other) => ({ latestThread: { owner: other } })),
  ],
});

describe("groupByPerson", () => {
  it("puts each card under the person it is for, newest person first and unowned work last", () => {
    const groups = groupByPerson([
      card("a", "2026-12-01T09:00:00Z", null),
      card("b", "2026-12-01T08:00:00Z", "alice"),
      card("c", "2026-11-30T08:00:00Z", "wang"),
      card("d", "2026-12-01T10:00:00Z", "wang"),
      // A team card led by a workstation's folder belongs to whoever asked for it at the desk.
      card("e", "2026-11-29T08:00:00Z", null, [null, "alice"]),
    ]);
    expect(groups.map((group) => [group.person, group.cards.map((c) => c.id)])).toEqual([
      ["wang", ["c", "d"]],
      ["alice", ["b", "e"]],
      [null, ["a"]],
    ]);
  });
});
