import { mintMediaTicket } from "@t3tools/client-runtime/state/deviceHubAccess";
import {
  readReviewRecord,
  type ReviewRecord,
} from "@t3tools/client-runtime/supersteward/taskProgress";
import type { OpsOverview } from "@t3tools/client-runtime/supersteward/teamOverview";
import type { EnvironmentId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import { Atom, AtomRegistry } from "effect/reactivity";
import { useSyncExternalStore } from "react";

import { connectionAtomRuntime } from "../../connection/runtime";
import { appAtomRegistry } from "../../state/atom-registry";
import { environmentSession } from "../../state/session";

const REFRESH_MS = 15_000;

export type TeamState =
  | { readonly status: "none" }
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly base: string; readonly overview: OpsOverview }
  /** The last answer, kept while the desk cannot be reached. */
  | {
      readonly status: "lost";
      readonly base: string | null;
      readonly overview: OpsOverview | null;
    };

const NONE: TeamState = { status: "none" };

interface TeamAccess {
  readonly base: string;
  readonly ticket: string | null;
}

/** Where to ask, and a single-use ticket standing in for this device's credentials. */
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
    .pipe(Atom.withLabel(`mobile-team-access:${environmentId}`)),
);

function readAccess(environmentId: EnvironmentId): Promise<TeamAccess | null> {
  const atom = teamAccessAtom(environmentId);
  // A ticket is spent by the request it goes with, so every request mints its own.
  appAtomRegistry.refresh(atom);
  return Effect.runPromise(
    AtomRegistry.getResult(appAtomRegistry, atom, { suspendOnWaiting: true }).pipe(
      Effect.timeout("10 seconds"),
      Effect.orElseSucceed(() => null),
    ),
  );
}

/** The service's own address for each desk, learnt from the last request: companion sheets are under it. */
const origins = new Map<EnvironmentId, string>();

async function askTeam(
  environmentId: EnvironmentId,
  path: string,
  query: Record<string, string>,
  init?: { readonly method: "POST"; readonly body: unknown },
): Promise<Response | null> {
  const access = await readAccess(environmentId);
  if (access === null) return null;
  if (URL.canParse(access.base)) origins.set(environmentId, `${new URL(access.base).origin}/`);
  const params = new URLSearchParams(query);
  if (access.ticket !== null) params.set("wsTicket", access.ticket);
  const search = params.size === 0 ? "" : `?${params}`;
  try {
    return await fetch(`${access.base}${path}${search}`, {
      method: init?.method ?? "GET",
      headers: {
        Accept: "application/json",
        ...(init ? { "Content-Type": "application/json" } : {}),
      },
      ...(init ? { body: JSON.stringify(init.body) } : {}),
      cache: "no-store",
    });
  } catch {
    return null;
  }
}

interface Store {
  state: TeamState;
  readonly listeners: Set<() => void>;
  timer: ReturnType<typeof setInterval> | null;
}

const stores = new Map<EnvironmentId, Store>();

function storeFor(environmentId: EnvironmentId): Store {
  let store = stores.get(environmentId);
  if (store === undefined) {
    store = { state: { status: "loading" }, listeners: new Set(), timer: null };
    stores.set(environmentId, store);
  }
  return store;
}

function publish(store: Store, next: TeamState): void {
  store.state = next;
  for (const listener of store.listeners) listener();
}

async function refresh(environmentId: EnvironmentId, store: Store): Promise<void> {
  const previous =
    store.state.status === "ready" || store.state.status === "lost" ? store.state.overview : null;
  const response = await askTeam(environmentId, "/api/team/overview", {});
  const base = origins.get(environmentId) ?? null;
  if (response?.status === 404) {
    publish(store, NONE);
    return;
  }
  if (response === null || !response.ok) {
    publish(store, { status: "lost", base, overview: previous });
    return;
  }
  try {
    publish(
      store,
      base === null
        ? { status: "lost", base, overview: previous }
        : { status: "ready", base, overview: (await response.json()) as OpsOverview },
    );
  } catch {
    publish(store, { status: "lost", base, overview: previous });
  }
}

/** Asks again now, as after the customer sends something; the regular refresh carries on. */
export function refreshTeam(environmentId: EnvironmentId | null): void {
  if (environmentId === null) return;
  const store = stores.get(environmentId);
  if (store !== undefined && store.listeners.size > 0) void refresh(environmentId, store);
}

const subscribers = new Map<EnvironmentId | null, (listener: () => void) => () => void>();

function subscribeTo(environmentId: EnvironmentId | null) {
  let subscribe = subscribers.get(environmentId);
  if (subscribe === undefined) {
    subscribe = (listener: () => void) => {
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
    subscribers.set(environmentId, subscribe);
  }
  return subscribe;
}

/** The team as the front desk shows it to this person, refreshed while anything shows it. */
export function useTeamState(desk: EnvironmentId | null): TeamState {
  return useSyncExternalStore(subscribeTo(desk), () =>
    desk === null ? NONE : storeFor(desk).state,
  );
}

/** Where the service is, for what the overview names by path. */
export function teamBaseOf(state: TeamState): string | null {
  return state.status === "ready" || state.status === "lost" ? state.base : null;
}

export function teamOverviewOf(state: TeamState): OpsOverview | null {
  return state.status === "ready" || state.status === "lost" ? state.overview : null;
}

/** What was kept of one round of a request's verification; null while there is none. */
export async function readTeamReview(
  environmentId: EnvironmentId,
  project: string,
  task: string,
  round: number,
): Promise<ReviewRecord | null> {
  const response = await askTeam(environmentId, "/api/team/review", {
    project,
    task,
    round: String(round),
  });
  if (response === null || !response.ok) return null;
  try {
    return readReviewRecord(await response.json());
  } catch {
    return null;
  }
}

export type TeamDoc =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "image"; readonly uri: string };

/** One document from a team project's docs folder, as it is on the project's main branch. */
export async function readTeamDoc(
  environmentId: EnvironmentId,
  project: string,
  path: string,
): Promise<TeamDoc | null> {
  const response = await askTeam(environmentId, "/api/team/doc", { project, path });
  if (response === null || !response.ok) return null;
  try {
    const doc = (await response.json()) as {
      content?: unknown;
      media_type?: unknown;
      data?: unknown;
    };
    if (typeof doc.content === "string") return { kind: "text", text: doc.content };
    return typeof doc.media_type === "string" &&
      doc.media_type.startsWith("image/") &&
      typeof doc.data === "string"
      ? { kind: "image", uri: `data:${doc.media_type};base64,${doc.data}` }
      : null;
  } catch {
    return null;
  }
}

/** A key for an outside system, passed to the team's vault. Whether it was taken. */
export async function sendTeamSecret(
  environmentId: EnvironmentId,
  secret: { readonly project: string; readonly name: string; readonly value: string },
): Promise<boolean> {
  const response = await askTeam(
    environmentId,
    "/api/team/secret",
    {},
    { method: "POST", body: secret },
  );
  return response?.ok ?? false;
}
