import type { FaceProject } from "@t3tools/client-runtime/supersteward/teamProjects";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { useEffect, useState } from "react";

import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../components/ui/menu";
import { button, LIST } from "./looks";
import { setPendingDraft } from "./pendingDraft";
import {
  invitableProjects,
  noteConversation,
  projectConversation,
  type TeamContacts as Contacts,
} from "./teamContacts.logic";
import { readTeamPeople, useDeskEnvironmentId } from "./teamSource";
import { useFaceProjects } from "./useFaceData";

type Listing =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly contacts: Contacts }
  | { readonly status: "failed" };

/**
 * Everyone who works with the same front desk: who a note can be left for and who can be invited
 * to look at a project. Both are asked of the front desk in a conversation, which this starts.
 */
export function TeamContacts() {
  const gt = useGT();
  const desk = useDeskEnvironmentId();
  const navigate = useNavigate();
  const { projects } = useFaceProjects();
  const [listing, setListing] = useState<Listing>({ status: "loading" });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the list is asked of the team's service when the page opens
  useEffect(() => {
    if (desk === null) return;
    let live = true;
    void readTeamPeople(desk).then((contacts) => {
      if (live)
        setListing(contacts === null ? { status: "failed" } : { status: "ready", contacts });
    });
    return () => {
      live = false;
    };
  }, [desk]);
  if (desk === null) return null;

  const open = (project: FaceProject, draft: string) => {
    setPendingDraft(draft);
    void navigate({
      to: "/c/$environmentId/$projectId",
      params: project.projectRef,
      search: { thread: project.latestThread.id },
    });
  };

  return (
    <section className="flex flex-col gap-2" data-testid="team-contacts">
      <h2 className="text-base font-semibold">
        <T context="heading: the other people who use the same team">People</T>
      </h2>
      <div className={LIST}>
        {listing.status === "loading" ? (
          <div className="py-3 text-muted-foreground">
            <T>Asking the team who is here…</T>
          </div>
        ) : listing.status === "failed" ? (
          <div className="py-3 text-muted-foreground">
            <T>The list of people can't be read right now.</T>
          </div>
        ) : listing.contacts.people.length === 0 ? (
          <div className="py-3 text-muted-foreground">
            <T>Nobody else is on the team yet.</T>
          </div>
        ) : (
          listing.contacts.people.map((contact) => {
            const note = contact.canNote ? noteConversation(contact, projects) : null;
            const invitable = invitableProjects(contact, listing.contacts.owned).flatMap(
              (project) => {
                const conversation = projectConversation(project.name, projects);
                return conversation === null ? [] : [{ project, conversation }];
              },
            );
            return (
              <div key={contact.person} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{contact.name}</div>
                  <div className="truncate text-(length:--customer-note) text-muted-foreground">
                    {contact.shared.length === 0
                      ? gt("No project together yet")
                      : gt("Together on {projects}", {
                          projects: contact.shared.map((project) => project.title).join(", "),
                          $context: "the projects two people are both on; a list of names follows",
                        })}
                  </div>
                </div>
                {invitable.length === 0 ? null : (
                  <Menu>
                    <MenuTrigger
                      render={<button type="button" className={button("lined", "small")} />}
                    >
                      <T context="button: let this person look at one of my projects">
                        Invite to a project
                      </T>
                    </MenuTrigger>
                    <MenuPopup align="end">
                      {invitable.map(({ project, conversation }) => (
                        <MenuItem
                          key={project.name}
                          onClick={() =>
                            open(
                              conversation,
                              gt("Let {name} look at this project too.", { name: contact.name }),
                            )
                          }
                        >
                          {project.title}
                        </MenuItem>
                      ))}
                    </MenuPopup>
                  </Menu>
                )}
                {note === null ? null : (
                  <button
                    type="button"
                    className={button("lined", "small")}
                    onClick={() =>
                      open(note, gt("Leave a note for {name}: ", { name: contact.name }))
                    }
                  >
                    <T context="button: write a short message to this person">Leave a note</T>
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
