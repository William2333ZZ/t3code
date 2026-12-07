import type { EnvironmentId } from "@t3tools/contracts";
import { readTeamContacts, type TeamContacts } from "./teamContacts.logic";
import { readPairingAppLink } from "@t3tools/shared/remote";
import { msg } from "gt-react";
import { useSyncExternalStore } from "react";

import { m } from "../i18n/messages";
import { useConnectedEnvironmentIds, useEnvironments } from "../state/environments";
import { mintMediaTicket } from "@t3tools/client-runtime/state/deviceHubAccess";
import {
  readReviewRecord,
  type ReviewRecord,
} from "@t3tools/client-runtime/supersteward/taskProgress";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import { Atom, AtomRegistry } from "effect/reactivity";

import { connectionAtomRuntime } from "../connection/runtime";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { environmentSession } from "../state/session";
import type { OpsOverview } from "./opsOverview.logic";
import { newlySettled } from "./projectBackstage.logic";
import { useOpsOverview, type OpsState } from "./opsSource";

const REFRESH_MS = 15_000;
const NONE: OpsState = { status: "none" };

function notify(settled: ReturnType<typeof newlySettled>): void {
  if (settled.length === 0 || typeof Notification === "undefined") return;
  if (Notification.permission === "default") {
    void Notification.requestPermission();
    return;
  }
  if (Notification.permission !== "granted") return;
  for (const { task, outcome } of settled) {
    // oxlint-disable-next-line no-new -- the notification shows itself; nothing holds on to it
    new Notification(
      outcome === "live"
        ? m(msg("{title} is live", { title: task.title }))
        : m(msg("{title} needs your decision", { title: task.title })),
      {
        body:
          outcome === "live"
            ? m(msg("The front desk has the address for you."))
            : m(msg("It didn't get done. The front desk will ask you what to do next.")),
        tag: `team-task:${task.id}`,
      },
    );
  }
}

interface Store {
  state: OpsState;
  listeners: Set<() => void>;
  timer: ReturnType<typeof setInterval> | null;
}

const stores = new Map<EnvironmentId, Store>();

interface TeamAccess {
  readonly base: string;
  readonly ticket: string | null;
}

/** Where to ask, and a short-lived ticket for connections that send credentials. */
const teamAccessAtom = Atom.family((environmentId: EnvironmentId) =>
  connectionAtomRuntime
    .atom((get) => {
      const prepared = Option.getOrNull(
        get(environmentSession.preparedConnectionValueAtom(environmentId)),
      );
      if (prepared === null) return Effect.never as Effect.Effect<TeamAccess>;
      const base = prepared.httpBaseUrl.replace(/\/+$/, "");
      if (prepared.httpAuthorization === null) {
        return Effect.succeed<TeamAccess>({ base, ticket: null });
      }
      return mintMediaTicket(prepared).pipe(
        Effect.map((issued): TeamAccess => ({ base, ticket: Redacted.value(issued.ticket) })),
      );
    })
    .pipe(Atom.withLabel(`team-access:${environmentId}`)),
);

function readAccess(environmentId: EnvironmentId): Promise<TeamAccess | null> {
  const atom = teamAccessAtom(environmentId);
  appAtomRegistry.refresh(atom);
  return Effect.runPromise(
    AtomRegistry.getResult(appAtomRegistry, atom, { suspendOnWaiting: true }).pipe(
      Effect.timeout("10 seconds"),
      Effect.orElseSucceed(() => null),
    ),
  );
}

async function refresh(environmentId: EnvironmentId, store: Store): Promise<void> {
  const previous =
    store.state.status === "ready" || store.state.status === "lost" ? store.state.overview : null;
  const access = await readAccess(environmentId);
  if (access === null) return;
  const origin = `${new URL(access.base).origin}/`;
  try {
    const query = access.ticket === null ? "" : `?wsTicket=${encodeURIComponent(access.ticket)}`;
    const response = await fetch(`${access.base}/api/team/overview${query}`, {
      headers: { Accept: "application/json" },
      ...(access.ticket === null ? { credentials: "include" as const } : {}),
      cache: "no-store",
    });
    if (response.status === 404) {
      publish(store, NONE);
      return;
    }
    if (!response.ok) throw new Error(String(response.status));
    const overview = (await response.json()) as OpsOverview;
    if (previous !== null) notify(newlySettled(previous.tasks, overview.tasks));
    publish(store, { status: "ready", base: origin, overview });
  } catch {
    publish(store, { status: "lost", base: origin, overview: previous });
  }
}

function publish(store: Store, next: OpsState): void {
  store.state = next;
  for (const listener of store.listeners) listener();
}

function storeFor(environmentId: EnvironmentId): Store {
  let store = stores.get(environmentId);
  if (store === undefined) {
    store = { state: { status: "loading", base: "" }, listeners: new Set(), timer: null };
    stores.set(environmentId, store);
  }
  return store;
}

const subscribers = new Map<EnvironmentId | null, (listener: () => void) => () => void>();

/** One subscribe function per environment, so React keeps the subscription across renders. */
function subscribeTo(environmentId: EnvironmentId | null) {
  let subscribe = subscribers.get(environmentId);
  if (subscribe === undefined) {
    subscribe = subscribeFresh(environmentId);
    subscribers.set(environmentId, subscribe);
  }
  return subscribe;
}

function subscribeFresh(environmentId: EnvironmentId | null) {
  return (listener: () => void) => {
    if (environmentId === null) return () => {};
    const store = storeFor(environmentId);
    store.listeners.add(listener);
    if (store.listeners.size === 1) {
      void refresh(environmentId, store);
      store.timer = setInterval(() => void refresh(environmentId, store), REFRESH_MS);
    }
    return () => {
      store.listeners.delete(listener);
      if (store.listeners.size === 0 && store.timer !== null) {
        clearInterval(store.timer);
        store.timer = null;
      }
    };
  };
}

/**
 * What was kept of one round of a request's verification, asked of the front desk like the overview;
 * null when there is none, as while the round is still under way.
 */
export async function readTeamReview(
  environmentId: EnvironmentId,
  project: string,
  task: string,
  round: number,
): Promise<ReviewRecord | null> {
  const access = await readAccess(environmentId);
  if (access === null) return null;
  const query = new URLSearchParams({ project, task, round: String(round) });
  if (access.ticket !== null) query.set("wsTicket", access.ticket);
  try {
    const response = await fetch(`${access.base}/api/team/review?${query}`, {
      headers: { Accept: "application/json" },
      ...(access.ticket === null ? { credentials: "include" as const } : {}),
      cache: "no-store",
    });
    return response.ok ? readReviewRecord(await response.json()) : null;
  } catch {
    return null;
  }
}

export type TeamDoc =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "image"; readonly src: string };

/**
 * One document from a team project's docs folder, as it is on the project's main branch, asked of
 * the front desk like the overview; null when it cannot be read.
 */
export async function readTeamDoc(
  environmentId: EnvironmentId,
  project: string,
  path: string,
): Promise<TeamDoc | null> {
  const access = await readAccess(environmentId);
  if (access === null) return null;
  const query = new URLSearchParams({ project, path });
  if (access.ticket !== null) query.set("wsTicket", access.ticket);
  try {
    const response = await fetch(`${access.base}/api/team/doc?${query}`, {
      headers: { Accept: "application/json" },
      ...(access.ticket === null ? { credentials: "include" as const } : {}),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const doc = (await response.json()) as {
      content?: unknown;
      media_type?: unknown;
      data?: unknown;
    };
    if (typeof doc.content === "string") return { kind: "text", text: doc.content };
    // A picture comes as base64 with its media type, so it never goes through a text decoder.
    return typeof doc.media_type === "string" &&
      doc.media_type.startsWith("image/") &&
      typeof doc.data === "string"
      ? { kind: "image", src: `data:${doc.media_type};base64,${doc.data}` }
      : null;
  } catch {
    return null;
  }
}

/** Everyone who works with the same front desk, as the person signed in is shown them. */
export async function readTeamPeople(environmentId: EnvironmentId): Promise<TeamContacts | null> {
  const access = await readAccess(environmentId);
  if (access === null) return null;
  const query =
    access.ticket === null ? "" : `?${new URLSearchParams({ wsTicket: access.ticket })}`;
  try {
    const response = await fetch(`${access.base}/api/team/people${query}`, {
      headers: { Accept: "application/json" },
      ...(access.ticket === null ? { credentials: "include" as const } : {}),
      cache: "no-store",
    });
    return response.ok ? readTeamContacts(await response.json()) : null;
  } catch {
    return null;
  }
}

/**
 * A key the customer typed for an outside system of their project, sent to the desk's server, which
 * passes it to the team's vault. Whether it was taken; the key is never read back.
 */
export async function sendTeamSecret(
  environmentId: EnvironmentId,
  secret: { readonly project: string; readonly name: string; readonly value: string },
): Promise<boolean> {
  const access = await readAccess(environmentId);
  if (access === null) return false;
  const query =
    access.ticket === null ? "" : `?${new URLSearchParams({ wsTicket: access.ticket })}`;
  try {
    const response = await fetch(`${access.base}/api/team/secret${query}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(secret),
      ...(access.ticket === null ? { credentials: "include" as const } : {}),
      cache: "no-store",
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function tellTeam(
  environmentId: EnvironmentId,
  route: "share" | "unshare",
  body: Record<string, string>,
): Promise<boolean> {
  const access = await readAccess(environmentId);
  if (access === null) return false;
  const query =
    access.ticket === null ? "" : `?${new URLSearchParams({ wsTicket: access.ticket })}`;
  try {
    const response = await fetch(`${access.base}/api/team/${route}${query}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      ...(access.ticket === null ? { credentials: "include" as const } : {}),
      cache: "no-store",
    });
    if (response.ok) await refresh(environmentId, storeFor(environmentId));
    return response.ok;
  } catch {
    return false;
  }
}

/** Put one of the person's own live projects out for the whole team. Whether it was taken. */
export function shareTeamProject(
  environmentId: EnvironmentId,
  shared: { readonly project: string; readonly title: string; readonly note: string },
): Promise<boolean> {
  return tellTeam(environmentId, "share", shared);
}

/** Take one of the person's own projects back off the team's shelf. */
export function unshareTeamProject(
  environmentId: EnvironmentId,
  project: string,
): Promise<boolean> {
  return tellTeam(environmentId, "unshare", { project });
}

/** The connected environment whose employee profile says it is the team's front desk. */
export function useDeskEnvironmentId(): EnvironmentId | null {
  const { environments } = useEnvironments();
  const connected = useConnectedEnvironmentIds();
  return (
    environments.find(
      (environment) =>
        connected.includes(environment.environmentId) &&
        environment.serverConfig?.environment.employee?.role === "desk",
    )?.environmentId ?? null
  );
}

/**
 * The team behind the customer's work. Asked of the front desk, which answers with what this
 * person may see and never runs out; an operator's link stands in only where no desk answers.
 */
export function useTeamOverview(): OpsState {
  const ops = useOpsOverview();
  const desk = useDeskEnvironmentId();
  const fromDesk = useSyncExternalStore(subscribeTo(desk), () =>
    desk === null ? NONE : storeFor(desk).state,
  );
  return fromDesk.status === "none" ||
    (fromDesk.status === "loading" && ops.status !== "none") ||
    (fromDesk.status === "lost" && fromDesk.overview === null && ops.status === "ready")
    ? ops
    : fromDesk;
}

/**
 * A one-time pairing address for one employee's own workstation, asked of the front desk for the
 * manager signed in there; null when the team does not give one, as it never does to a customer.
 */
export async function requestWorkstationLink(
  environmentId: EnvironmentId,
  employee: string,
): Promise<string | null> {
  const access = await readAccess(environmentId);
  if (access === null) return null;
  const query =
    access.ticket === null ? "" : `?${new URLSearchParams({ wsTicket: access.ticket })}`;
  try {
    const response = await fetch(`${access.base}/api/team/workstation${query}`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ employee }),
      ...(access.ticket === null ? { credentials: "include" as const } : {}),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const made = (await response.json()) as { app_link?: unknown };
    return typeof made.app_link === "string" ? readPairingAppLink(made.app_link) : null;
  } catch {
    return null;
  }
}

/**
 * A one-time link that joins another device of the person signed in here, such as their phone, to the
 * front desk; null when it can't be made. It opens the app on that device, team certificate and all.
 */
export async function requestPhoneLink(
  environmentId: EnvironmentId,
): Promise<{ readonly appLink: string; readonly expires: string | null } | null> {
  const access = await readAccess(environmentId);
  if (access === null) return null;
  const query =
    access.ticket === null ? "" : `?${new URLSearchParams({ wsTicket: access.ticket })}`;
  try {
    const response = await fetch(`${access.base}/api/team/device${query}`, {
      method: "POST",
      headers: { Accept: "application/json" },
      ...(access.ticket === null ? { credentials: "include" as const } : {}),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const made = (await response.json()) as { app_link?: unknown; expires?: unknown };
    return typeof made.app_link === "string" && made.app_link.startsWith("supersteward://pair?")
      ? { appLink: made.app_link, expires: typeof made.expires === "string" ? made.expires : null }
      : null;
  } catch {
    return null;
  }
}
