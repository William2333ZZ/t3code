import * as Schema from "effect/Schema";
import { useSyncExternalStore } from "react";

import { parseOpsLink, type OpsOverview } from "./opsOverview.logic";

const STORAGE_KEY = "supersteward:ops-source";
const REFRESH_MS = 15_000;

interface OpsSource {
  readonly base: string;
  readonly token: string;
}

export type OpsState =
  | { readonly status: "none" }
  | { readonly status: "loading"; readonly base: string }
  | { readonly status: "ready"; readonly base: string; readonly overview: OpsOverview }
  | { readonly status: "lost"; readonly base: string; readonly overview: OpsOverview | null };

function readSource(): OpsSource | null {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (
      typeof stored === "object" &&
      stored !== null &&
      "base" in stored &&
      "token" in stored &&
      typeof stored.base === "string" &&
      typeof stored.token === "string"
    ) {
      return { base: stored.base, token: stored.token };
    }
  } catch {
    // Storage blocked or unreadable: no connection is remembered.
  }
  return null;
}

function writeSource(source: OpsSource | null): void {
  try {
    if (source === null) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(source));
  } catch {
    // Storage blocked: the connection lasts until the window closes.
  }
}

let source: OpsSource | null = readSource();
let state: OpsState =
  source === null ? { status: "none" } : { status: "loading", base: source.base };
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function publish(next: OpsState): void {
  state = next;
  for (const listener of listeners) listener();
}

async function refresh(): Promise<void> {
  const asked = source;
  if (asked === null) return;
  const previous = state.status === "ready" || state.status === "lost" ? state.overview : null;
  try {
    const response = await fetch(`${asked.base}/ops/data`, {
      headers: { Authorization: `Bearer ${asked.token}`, Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) throw new Error(String(response.status));
    const overview = (await response.json()) as OpsOverview;
    if (source === asked) publish({ status: "ready", base: asked.base, overview });
  } catch {
    // A session that ran out reads like a closed door, so any failure asks for a new link.
    if (source === asked) publish({ status: "lost", base: asked.base, overview: previous });
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    void refresh();
    timer = setInterval(() => void refresh(), REFRESH_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** The operators' overview of the connected SuperSteward service, refreshed while a screen shows it. */
export function useOpsOverview(): OpsState {
  return useSyncExternalStore(subscribe, () => state);
}

/** Spend a console link for a token, remember it, and load the overview. Throws when the link does not work. */
export async function connectOps(link: string): Promise<void> {
  const parsed = parseOpsLink(link);
  if (parsed === null) throw new Error("not-a-link");
  const response = await fetch(`${parsed.base}/ops/token/${parsed.code}`, { cache: "no-store" });
  if (!response.ok) throw new Error("refused");
  const body: unknown = await response.json();
  if (
    typeof body !== "object" ||
    body === null ||
    !("token" in body) ||
    typeof body.token !== "string"
  ) {
    throw new Error("refused");
  }
  source = { base: parsed.base, token: body.token };
  writeSource(source);
  publish({ status: "loading", base: parsed.base });
  await refresh();
}

export function disconnectOps(): void {
  source = null;
  writeSource(null);
  publish({ status: "none" });
}

/** An address the service gave relative to itself, such as a companion sheet's. */
export function opsAddress(base: string, path: string | null | undefined): string | undefined {
  return path ? new URL(path, base).href : undefined;
}

/** One person on the team, as the service's roster and the workstations say. */
export interface OpsPerson {
  readonly person: string;
  readonly name: string;
  readonly role: "member" | "viewer" | "manager" | string;
  /** Each employee they work with, and whether a device of theirs is connected to it; "not checked" when asleep. */
  readonly works_with: ReadonlyArray<{
    readonly employee: string;
    readonly paired: boolean | string;
  }>;
}

/** An invitation to send one person: it works once, until it runs out. */
export interface OpsInvitation {
  readonly person: string;
  readonly send_this: string;
  readonly valid_minutes: number;
}

/** Why the service refused, in its own words, or `signed-out` when the console session ran out. */
export class OpsPeopleError extends Schema.TaggedError<OpsPeopleError>()("OpsPeopleError", {
  reason: Schema.String,
}) {}

function askPeople<Answer>(path: string, body?: Record<string, string>): Promise<Answer> {
  return askManager(`/ops/people${path}`, body);
}

async function askManager<Answer>(path: string, body?: Record<string, string>): Promise<Answer> {
  const asked = source;
  if (asked === null) throw new OpsPeopleError({ reason: "signed-out" });
  const response = await fetch(`${asked.base}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Authorization: `Bearer ${asked.token}`,
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: "no-store",
  });
  const answer: unknown = await response.json().catch(() => null);
  if (response.status === 401) {
    if (source === asked)
      publish({ status: "lost", base: asked.base, overview: overviewOf(state) });
    throw new OpsPeopleError({ reason: "signed-out" });
  }
  if (!response.ok) {
    const said =
      typeof answer === "object" && answer !== null && "error" in answer
        ? String(answer.error)
        : String(response.status);
    throw new OpsPeopleError({ reason: said });
  }
  return answer as Answer;
}

function overviewOf(current: OpsState): OpsOverview | null {
  return current.status === "ready" || current.status === "lost" ? current.overview : null;
}

/** Everyone on the team. Asks the workstations that are awake who has connected, so it takes a moment. */
export async function listOpsPeople(): Promise<ReadonlyArray<OpsPerson>> {
  const answer = await askPeople<{ people: ReadonlyArray<OpsPerson> }>("");
  return answer.people;
}

/** Put someone on the team and make their invitation. */
export function addOpsPerson(input: {
  person: string;
  name: string;
  role: "member" | "manager";
}): Promise<OpsInvitation> {
  return askPeople("/add", input);
}

/** A new invitation for someone already on the team; the earlier one still works until it runs out. */
export function inviteOpsPerson(person: string): Promise<OpsInvitation> {
  return askPeople("/invite", { person });
}

/** What changing a role gave: a console link for a new manager, or a new invitation when devices were signed out. */
export interface OpsRoleChange {
  readonly person: string;
  readonly role: "member" | "manager";
  readonly console?: { readonly send_this: string | null; readonly valid_minutes: number };
  readonly send_this?: string;
  readonly valid_minutes?: number;
  readonly devices_signed_out?: number;
}

/** Make a member a manager or a manager a member. Nobody changes their own role. */
export function changeOpsPersonRole(
  person: string,
  role: "member" | "manager",
): Promise<OpsRoleChange> {
  return askPeople("/role", { person, role });
}

/** Take someone off the team: their devices are signed out and their links stop working. */
export function removeOpsPerson(person: string): Promise<{ person: string; removed: true }> {
  return askPeople("/remove", { person });
}

/** A character an employee can be shown as, and the employee that has it now. */
export interface OpsCharacter {
  readonly slug: string;
  readonly name: string;
  readonly kind: "character" | "creature" | "object" | string;
  readonly by?: string;
  readonly taken_by: string | null;
}

/** A screenful of the service's characters whose name holds `query`, after the first `offset`. */
export function listOpsCharacters(input: {
  query: string;
  kind: string;
  offset: number;
}): Promise<{ total: number; characters: ReadonlyArray<OpsCharacter> }> {
  return askPeople("/companions", {
    query: input.query,
    kind: input.kind,
    offset: String(input.offset),
  });
}

/** Show an employee as another character. Refused when another employee has it. */
export async function setOpsCharacter(employee: string, character: string): Promise<void> {
  await askPeople("/companion", { employee, character });
  await refresh();
}

/** Where a new employee can work. */
export type OpsAddWay = "cloud" | "computer" | "server";

/** What the service offers for one way of adding an employee. */
export interface OpsAddWayOptions {
  readonly agents: ReadonlyArray<string>;
  readonly roles: ReadonlyArray<string>;
  /** For a server: the account the service signs in to, and what its owner runs once as root. */
  readonly user?: string;
  readonly prepare?: string;
}

export interface OpsAddOptions {
  readonly ways: Partial<Record<OpsAddWay, OpsAddWayOptions>>;
  /** The model an agent is first asked for, where the service has one in mind. */
  readonly models: Readonly<Record<string, string>>;
}

/** An employee that is being added and is not on the team yet. */
export interface OpsAdding {
  readonly employee: string;
  readonly name: string;
  readonly way: OpsAddWay;
  readonly agent: string;
  /** `needs` is waiting for something a person must do; `note` says what, in the service's words. */
  readonly state: "working" | "waiting" | "needs" | "failed" | string;
  readonly note?: string;
  readonly host?: string;
}

export function readOpsAddOptions(): Promise<OpsAddOptions> {
  return askManager("/ops/employees/options", {});
}

let addingBefore = 0;

/** The employees being added. One that has left the list is on the team, so the overview is read again. */
export async function listOpsAdding(): Promise<ReadonlyArray<OpsAdding>> {
  const { adding } = await askManager<{ adding: ReadonlyArray<OpsAdding> }>(
    "/ops/employees/adding",
    {},
  );
  if (adding.length < addingBefore) await refresh();
  addingBefore = adding.length;
  return adding;
}

/** Begin adding an employee. For a computer the answer carries the code to paste there, shown once. */
export function addOpsEmployee(input: {
  way: OpsAddWay;
  name: string;
  id: string;
  about: string;
  role: string;
  agent: string;
  model: string;
  host: string;
  port: string;
}): Promise<{ employee: string; code?: string }> {
  return askManager("/ops/employees/add", input);
}

/** Try again what did not work; for a computer that has not connected, a new code. */
export function retryOpsEmployee(employee: string): Promise<{ employee: string; code?: string }> {
  return askManager("/ops/employees/retry", { employee });
}

export async function cancelOpsEmployee(employee: string): Promise<void> {
  await askManager("/ops/employees/cancel", { employee });
}

/** Takes an employee off the team for good, then reads the team again so it is gone from the page. */
export async function removeOpsEmployee(employee: string): Promise<void> {
  await askManager("/ops/employees/remove", { employee });
  await refresh();
}

/** A manager's pick is shown first to everyone on the team; picking what nobody shared puts it out too. */
export async function pickOpsShared(project: string, picked: boolean): Promise<void> {
  await askManager(`/ops/showcase/${picked ? "pick" : "unpick"}`, { project });
  await refresh();
}

/** Deletes a project for good, with its code and its page, then reads the team again. */
export async function removeOpsProject(project: string): Promise<void> {
  await askManager("/ops/projects/remove", { project });
  await refresh();
}

/** Puts down a request that did not get done, so it no longer asks for a look. */
export async function dropOpsTask(
  what: { readonly task: string } | { readonly pull: string },
): Promise<void> {
  await askManager("/ops/tasks/drop", what);
  await refresh();
}

/** Take a project off the team's shelf, whoever put it there. */
export async function removeOpsShared(project: string): Promise<void> {
  await askManager("/ops/showcase/remove", { project });
  await refresh();
}
