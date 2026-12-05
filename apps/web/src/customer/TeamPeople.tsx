import { T, useGT } from "gt-react";
import * as Schema from "effect/Schema";
import { useEffect, useState } from "react";

import { useStableCallback } from "../hooks/useStableCallback";

import { cn } from "../lib/utils";
import { button, CARD, FIELD, LIST } from "./looks";
import { OpsConnectCard } from "./OpsPanels";
import {
  addOpsPerson,
  changeOpsPersonRole,
  inviteOpsPerson,
  listOpsPeople,
  OpsPeopleError,
  removeOpsPerson,
  useOpsOverview,
  type OpsInvitation,
  type OpsPerson,
  type OpsRoleChange,
} from "./opsSource";

/** What the service accepts as a person's sign-in name. */
const PERSON = /^[a-z0-9][a-z0-9._-]{0,63}$/;

type Listing =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly people: ReadonlyArray<OpsPerson> }
  | { readonly status: "failed"; readonly reason: string };

/** Whether a device of theirs has joined any of the employees they work with. */
function joined(person: OpsPerson): "yes" | "no" | "unknown" {
  if (person.works_with.some((entry) => entry.paired === true)) return "yes";
  if (person.works_with.some((entry) => typeof entry.paired === "string")) return "unknown";
  return "no";
}

function useReason(): (error: unknown) => string {
  const gt = useGT();
  const refused = Schema.is(OpsPeopleError);
  return (error) =>
    !refused(error)
      ? gt("The team's service did not answer.")
      : error.reason === "signed-out"
        ? gt("The console sign-in ran out. Paste a new console link.")
        : error.reason;
}

/** A link to send someone: an invitation to the team, or a new manager's way into the console. */
interface LinkToSend extends OpsInvitation {
  readonly console?: boolean;
  readonly manager?: boolean;
}

/** What a change of role leaves to be sent, if anything. */
function linkAfterRoleChange(change: OpsRoleChange): LinkToSend | null {
  if (change.console?.send_this) {
    return {
      person: change.person,
      send_this: change.console.send_this,
      valid_minutes: change.console.valid_minutes,
      console: true,
    };
  }
  return change.send_this !== undefined && change.valid_minutes !== undefined
    ? {
        person: change.person,
        send_this: change.send_this,
        valid_minutes: change.valid_minutes,
        ...(change.role === "manager" ? { manager: true } : {}),
      }
    : null;
}

/** The link just made: the one thing to send, ready to copy. */
function InvitationCard(props: { invitation: LinkToSend; onDone: () => void }) {
  const gt = useGT();
  const [copied, setCopied] = useState(false);
  const days = Math.round(props.invitation.valid_minutes / (24 * 60));
  return (
    <div className={cn(CARD, "flex flex-col gap-2.5 p-4")}>
      <div className="font-medium">
        {gt("Send this link to {person}", { person: props.invitation.person })}
      </div>
      <div className="flex gap-2">
        <input
          readOnly
          value={props.invitation.send_this}
          aria-label={gt("Invitation link")}
          onFocus={(event) => event.currentTarget.select()}
          className={cn(FIELD, "flex-1 font-mono text-xs")}
        />
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(props.invitation.send_this).then(
              () => setCopied(true),
              () => setCopied(false),
            );
          }}
          className={cn(button("ink"), "h-9")}
        >
          {copied ? <T>Copied</T> : <T context="button: copy a link">Copy</T>}
        </button>
      </div>
      <div className="text-(length:--customer-note) text-muted-foreground">
        {props.invitation.console
          ? gt(
              "They are a manager now. This is their console link: they paste it in the app to open the manager's view. It works once and runs out in {minutes, plural, =1 {1 minute} other {{minutes} minutes}}.",
              { minutes: props.invitation.valid_minutes },
            )
          : props.invitation.manager
            ? gt(
                "They are a manager now. When they open this link once, the manager's view appears in their app. It works once and runs out in {days, plural, =1 {1 day} other {{days} days}}.",
                { days },
              )
            : gt(
                "It opens a page with the app download and connects them to the team with one click. It works once and runs out in {days, plural, =1 {1 day} other {{days} days}}.",
                { days },
              )}
      </div>
      <button
        type="button"
        onClick={props.onDone}
        className={cn(button("bare", "small"), "-ml-3 self-start")}
      >
        <T>Done</T>
      </button>
    </div>
  );
}

function AddPersonForm(props: {
  onAdded: (invitation: OpsInvitation) => void;
  onCancel: () => void;
}) {
  const gt = useGT();
  const reason = useReason();
  const [person, setPerson] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<"member" | "manager">("member");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = PERSON.test(person);
  return (
    <form
      className={cn(CARD, "flex flex-col gap-3 p-4")}
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        setBusy(true);
        setError(null);
        addOpsPerson({ person, name: name.trim(), role }).then(
          (invitation) => {
            setBusy(false);
            props.onAdded(invitation);
          },
          (failure: unknown) => {
            setBusy(false);
            setError(reason(failure));
          },
        );
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="text-(length:--customer-note) font-medium">
            <T>Name</T>
          </span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={gt("Wang Wei", { $context: "an example of a person's name" })}
            maxLength={40}
            className={FIELD}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-(length:--customer-note) font-medium">
            <T>Sign-in name</T>
          </span>
          <input
            value={person}
            onChange={(event) => setPerson(event.target.value.trim().toLowerCase())}
            placeholder="wang"
            maxLength={64}
            aria-invalid={person !== "" && !valid}
            className={cn(FIELD, "font-mono")}
          />
          <span
            className={cn(
              "text-xs",
              person !== "" && !valid ? "text-error-foreground" : "text-muted-foreground",
            )}
          >
            <T>Lower-case letters and digits; it cannot be changed later.</T>
          </span>
        </label>
      </div>
      <fieldset className="flex flex-wrap gap-2">
        {(["member", "manager"] as const).map((choice) => (
          <label
            key={choice}
            className={cn(
              "flex cursor-pointer flex-col rounded-lg px-3 py-2",
              role === choice
                ? "bg-muted ring-1 ring-foreground/12 ring-inset"
                : "shadow-(--customer-shadow-line)",
            )}
          >
            <span className="flex items-center gap-2 font-medium">
              <input
                type="radio"
                name="role"
                checked={role === choice}
                onChange={() => setRole(choice)}
                className="accent-primary"
              />
              {choice === "member" ? <T>Member</T> : <T>Manager</T>}
            </span>
            <span className="text-xs text-muted-foreground">
              {choice === "member" ? (
                <T>Asks the team for work and sees only their own projects.</T>
              ) : (
                <T>Also sees everyone's projects and can add people.</T>
              )}
            </span>
          </label>
        ))}
      </fieldset>
      {error !== null ? (
        <div className="text-(length:--customer-note) text-error-foreground">{error}</div>
      ) : null}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || !valid} className={button("ink")}>
          {busy ? <T>Adding…</T> : <T>Add and make an invitation</T>}
        </button>
        <button type="button" onClick={props.onCancel} className={button("bare")}>
          <T>Cancel</T>
        </button>
      </div>
    </form>
  );
}

function PersonRow(props: {
  person: OpsPerson;
  projects: number;
  onInvited: (invitation: LinkToSend) => void;
  /** Their role was changed; the link, if any, is what to send them now. */
  onRoleChanged: (link: LinkToSend | null) => void;
  onRemoved: () => void;
}) {
  const gt = useGT();
  const reason = useReason();
  const { person } = props;
  const [confirming, setConfirming] = useState(false);
  const [changingRole, setChangingRole] = useState(false);
  const next = person.role === "manager" ? "member" : "manager";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const state = joined(person);
  const act = (work: () => Promise<unknown>, then: (answer: never) => void) => {
    setBusy(true);
    setError(null);
    work().then(
      (answer) => {
        setBusy(false);
        then(answer as never);
      },
      (failure: unknown) => {
        setBusy(false);
        setError(reason(failure));
      },
    );
  };
  return (
    <div className="flex flex-col gap-1.5 py-2.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="flex size-8 items-center justify-center rounded-full bg-(--customer-fill-2) text-sm font-semibold text-muted-foreground">
          {[...(person.name || person.person)][0]?.toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5">
            <span className="font-semibold">{person.name || person.person}</span>
            <span className="font-mono text-xs text-muted-foreground">{person.person}</span>
          </div>
          <div className="text-xs text-muted-foreground">
            {person.role === "manager" ? <T>Manager</T> : <T>Member</T>}
            {" · "}
            {state === "yes" ? (
              <span className="text-success-foreground">
                <T>Joined</T>
              </span>
            ) : state === "no" ? (
              <T>Not joined yet</T>
            ) : (
              <T>Not checked</T>
            )}
            {" · "}
            {gt("{count, plural, =0 {No projects} =1 {1 project} other {{count} projects}}", {
              count: props.projects,
            })}
          </div>
        </div>
        {confirming ? (
          <span className="flex items-center gap-2 text-(length:--customer-note)">
            <T>Remove them? Their devices are signed out.</T>
            <button
              type="button"
              disabled={busy}
              onClick={() => act(() => removeOpsPerson(person.person), props.onRemoved)}
              className={button("ink", "small")}
            >
              <T context="button: confirm removing a person">Remove</T>
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className={button("bare", "small")}
            >
              <T>Cancel</T>
            </button>
          </span>
        ) : changingRole ? (
          <span className="flex items-center gap-2 text-(length:--customer-note)">
            {next === "manager" ? (
              <T>Make them a manager? They will see everyone's projects and can add people.</T>
            ) : (
              <T>Make them a member? They lose the manager's view.</T>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                act(
                  () => changeOpsPersonRole(person.person, next),
                  (change: OpsRoleChange) => {
                    setChangingRole(false);
                    props.onRoleChanged(linkAfterRoleChange(change));
                  },
                )
              }
              className={button("ink", "small")}
            >
              <T context="button: confirm changing a person's role">Change</T>
            </button>
            <button
              type="button"
              onClick={() => setChangingRole(false)}
              className={button("bare", "small")}
            >
              <T>Cancel</T>
            </button>
          </span>
        ) : (
          <span className="flex items-center gap-1">
            {person.role === "manager" || person.role === "member" ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setChangingRole(true)}
                className={button("bare", "small")}
              >
                {next === "manager" ? <T>Make manager</T> : <T>Make member</T>}
              </button>
            ) : null}
            <button
              type="button"
              disabled={busy}
              onClick={() => act(() => inviteOpsPerson(person.person), props.onInvited)}
              className={button("bare", "small")}
            >
              <T>New invitation</T>
            </button>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className={button("bare", "small")}
            >
              <T context="button: take a person off the team">Remove</T>
            </button>
          </span>
        )}
      </div>
      {error !== null ? (
        <div className="pl-10 text-(length:--customer-note) text-error-foreground">{error}</div>
      ) : null}
    </div>
  );
}

/**
 * The people on the team, for a manager: who has joined, and adding someone with one invitation link
 * to send them. It needs the console connection, since only a manager may change who is on the team.
 */
export function TeamPeople(props: {
  projectsByPerson: ReadonlyMap<string, number>;
  /** Whether the form that adds someone is open; the page's own button opens it too. */
  adding: boolean;
  onAdding: (open: boolean) => void;
}) {
  const ops = useOpsOverview();
  const reason = useReason();
  const [listing, setListing] = useState<Listing>({ status: "loading" });
  const { adding, onAdding: setAdding } = props;
  const [invitation, setInvitation] = useState<LinkToSend | null>(null);
  const connected = ops.status === "ready" || ops.status === "loading";

  const load = useStableCallback(() => {
    listOpsPeople().then(
      (people) => setListing({ status: "ready", people }),
      (failure: unknown) => setListing({ status: "failed", reason: reason(failure) }),
    );
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the roster lives on the team's service and is read when the console connects
  useEffect(() => {
    if (connected) load();
  }, [connected, load]);

  if (!connected) {
    return (
      <section className="flex flex-col gap-3.5">
        <h2 className="text-base font-semibold">
          <T>People</T>
        </h2>
        <OpsConnectCard lost={ops.status === "lost"} />
      </section>
    );
  }
  const people =
    listing.status === "ready"
      ? listing.people.toSorted(
          (left, right) =>
            (left.role === "manager" ? 0 : 1) - (right.role === "manager" ? 0 : 1) ||
            left.person.localeCompare(right.person),
        )
      : [];
  return (
    <section className="flex flex-col gap-3.5">
      <div className="flex items-center gap-2">
        <h2 className="text-base font-semibold">
          <T>People</T>
        </h2>
        <span className="flex-1" />
        {!adding && invitation === null ? (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className={button("lined", "small")}
          >
            <T>Add a person</T>
          </button>
        ) : null}
      </div>
      {invitation !== null ? (
        <InvitationCard invitation={invitation} onDone={() => setInvitation(null)} />
      ) : adding ? (
        <AddPersonForm
          onCancel={() => setAdding(false)}
          onAdded={(made) => {
            setAdding(false);
            setInvitation(made);
            load();
          }}
        />
      ) : null}
      <div className={LIST}>
        {listing.status === "loading" ? (
          <div className="py-3 text-muted-foreground">
            <T>Asking the team who has joined…</T>
          </div>
        ) : listing.status === "failed" ? (
          <div className="py-3 text-error-foreground">{listing.reason}</div>
        ) : people.length === 0 ? (
          <div className="py-3 text-muted-foreground">
            <T>Nobody on the team yet.</T>
          </div>
        ) : (
          people.map((person) => (
            <PersonRow
              key={person.person}
              person={person}
              projects={props.projectsByPerson.get(person.person) ?? 0}
              onInvited={(made) => setInvitation(made)}
              onRoleChanged={(link) => {
                if (link !== null) setInvitation(link);
                load();
              }}
              onRemoved={load}
            />
          ))
        )}
      </div>
    </section>
  );
}
