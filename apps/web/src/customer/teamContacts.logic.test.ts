import type { FaceProject } from "@t3tools/client-runtime/supersteward/teamProjects";
import { describe, expect, it } from "vite-plus/test";

import {
  invitableProjects,
  noteConversation,
  projectConversation,
  readTeamContacts,
} from "./teamContacts.logic";

const card = (name: string | null, updatedAt: string, viewOnly = false) =>
  ({ team: name === null ? null : { name }, updatedAt, viewOnly }) as unknown as FaceProject;

describe("team contacts", () => {
  it("reads the service's list and drops what is not a person or a project", () => {
    expect(
      readTeamContacts({
        people: [
          {
            person: "chen",
            name: "陈",
            shared: [{ name: "site", title: "官网" }, 3],
            can_note: true,
          },
          { person: "wu", name: "吴", shared: [], can_note: false },
          { name: "no id" },
        ],
        owned: [{ name: "site", title: "官网" }, { name: "x" }],
      }),
    ).toEqual({
      people: [
        { person: "chen", name: "陈", shared: [{ name: "site", title: "官网" }], canNote: true },
        { person: "wu", name: "吴", shared: [], canNote: false },
      ],
      owned: [{ name: "site", title: "官网" }],
    });
    expect(readTeamContacts({ people: [] })).toBeNull();
  });

  it("offers only the reader's projects the person is not on, in the reader's own conversation", () => {
    const chen = {
      person: "chen",
      name: "陈",
      shared: [{ name: "site", title: "官网" }],
      canNote: true,
    };
    const owned = [
      { name: "site", title: "官网" },
      { name: "shop", title: "小店" },
    ];
    expect(invitableProjects(chen, owned)).toEqual([{ name: "shop", title: "小店" }]);
    const looking = card("shop", "2026-12-07", true);
    const mine = card("shop", "2026-12-01");
    expect(projectConversation("shop", [looking, mine])).toBe(mine);
    expect(projectConversation("gone", [mine])).toBeNull();
  });

  it("starts a note in a conversation about a shared project, else the most recent one", () => {
    const chen = {
      person: "chen",
      name: "陈",
      shared: [{ name: "site", title: "官网" }],
      canNote: true,
    };
    const site = card("site", "2026-12-01");
    const newer = card("shop", "2026-12-07");
    expect(noteConversation(chen, [newer, site])).toBe(site);
    expect(noteConversation({ ...chen, shared: [] }, [site, newer])).toBe(newer);
    expect(noteConversation(chen, [])).toBeNull();
  });
});
