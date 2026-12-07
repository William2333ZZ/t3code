/** What a SuperSteward service's operators' overview (`/ops/data`) says; only the fields read here. */
export interface OpsOverview {
  readonly generated_at: string;
  readonly counters: {
    readonly working: number;
    readonly employees: number;
    readonly queued: number;
    readonly longest_wait_minutes: number | null;
    readonly merged_today: number;
    readonly bounced_today: number;
    readonly attention: number;
  };
  readonly employees: ReadonlyArray<OpsEmployee>;
  readonly queue: ReadonlyArray<OpsQueued>;
  readonly tasks: ReadonlyArray<OpsTask>;
  readonly projects: ReadonlyArray<OpsProject>;
  readonly attention: ReadonlyArray<OpsAttention>;
  /** What happened lately, newest first; a customer's overview has none. */
  readonly events?: ReadonlyArray<OpsEvent>;
  /** What the team put out for everyone on it, picked ones first. Older services leave it out. */
  readonly showcase?: ReadonlyArray<OpsShared>;
}

/** A project its owner, or a manager, put out for the whole team to open. */
export interface OpsShared {
  /** The project's id; its repository is never named here, since the whole team reads this. */
  readonly id: string;
  readonly title: string;
  readonly note: string;
  readonly by: string;
  readonly by_name: string;
  readonly shared_at: string;
  /** A manager chose it to be shown first. */
  readonly picked: boolean;
  /** Null while the page is not being served. */
  readonly address: string | null;
  readonly published_at: string | null;
  /** The person looking may take it down; only a front desk's answer says. */
  readonly mine?: boolean;
}

export interface OpsEvent {
  readonly at: string | null;
  readonly kind: string;
  readonly text: string;
}

export type OpsEmployeeState =
  | "making"
  | "fixing"
  | "awaiting"
  | "verifying"
  | "busy"
  | "idle"
  | "paused"
  | "down"
  | "unknown";

export interface OpsEmployee {
  readonly id: string;
  readonly name: string;
  readonly role: "worker" | "reviewer" | "desk" | string;
  readonly companion?: string | null;
  readonly state: OpsEmployeeState;
  readonly doing: string | null;
  readonly projects: ReadonlyArray<string>;
}

export interface OpsQueued {
  readonly id: string;
  readonly title: string;
  readonly project: string;
  readonly customer: string | null;
  readonly waiting_minutes: number | null;
  readonly place: number;
}

/** Something that happened to a request between being handed in and being settled. */
export interface OpsTaskEvent {
  readonly at: string;
  readonly kind: "review" | "returned" | "quiet" | "awaiting" | "gave_up" | string;
  readonly round?: number | null;
  /** Why it came back: the `review`, the automatic `check`, or no `tests`. */
  readonly why?: string | null;
  /** What the review found, one line each, as the reviewer wrote them. */
  readonly problems?: ReadonlyArray<string>;
  readonly detail?: string | null;
  /** A round past the usual number, given because each round found fewer problems. */
  readonly extra?: boolean;
  /** For `quiet` (the reviewer stopped without a verdict): whether it was asked again. */
  readonly again?: boolean;
}

/** What a request has used of the model so far: its writer's conversations and its reviews together. */
export interface OpsTaskUsage {
  /** Tokens sent that were not read from cache. */
  readonly input: number;
  readonly output: number;
  /** Tokens read again from cache, which cost a small part of the others. */
  readonly cached: number;
  readonly tokens: number;
  /** Dollars, as the agents' price list has it: an estimate, not a bill. */
  readonly cost: number;
}

export interface OpsTask {
  readonly id: string;
  readonly title: string;
  readonly project: string;
  readonly customer: string | null;
  readonly state: "queued" | "working" | "verifying" | "merged" | "failed";
  readonly summary: string | null;
  readonly worker: string | null;
  readonly live: boolean;
  readonly at: Readonly<Record<string, string>>;
  // Older services leave these out.
  readonly kind?: "bug" | "feature" | "tweak" | string;
  readonly reviewer?: string | null;
  readonly asked_by?: string | null;
  readonly round?: number | null;
  /** Where the work is with its reviewer: `reviewer`, or back with its `author`. */
  readonly with?: string | null;
  /** The automatic check of its pull request: `passed`, `failed`, `running`, … */
  readonly check?: string | null;
  readonly reason?: string | null;
  readonly pull?: number | null;
  /** The front desk conversation it was asked for in. */
  readonly desk_thread?: string | null;
  /** The plan the customer agreed to that this is a piece of, and which piece. */
  readonly plan?: {
    readonly id: string;
    readonly title: string;
    readonly piece: number;
    readonly of: number;
  } | null;
  /** The piece before it, while this one waits for that one to be settled. */
  readonly after?: string | null;
  /** What it waits on: the `piece` before it, or the `customer` saying what to do about that piece. */
  readonly waits?: "piece" | "customer" | string | null;
  /** The customer said to stop, and it stays stopped until they say to go on. */
  readonly paused?: boolean;
  /** Nobody is on it for now: paused, or put aside until its worker is free again. */
  readonly stopped?: boolean;
  /** Why it did not get done: `rounds`, `stuck`, `stalled`, `handover` or `closed`. */
  readonly why?: string | null;
  /** The request that does this one again, once this one did not get done. */
  readonly redone_by?: string | null;
  /** It did not get done and the customer went on without it. */
  readonly dropped?: boolean;
  /** Asked by the project's owner and shown to someone invited to look: not theirs to answer. */
  readonly view_only?: boolean;
  readonly events?: ReadonlyArray<OpsTaskEvent>;
  /** Absent or null when the service knows nothing of it yet. */
  readonly usage?: OpsTaskUsage | null;
}

/** One time a project went live. */
export interface OpsRelease {
  readonly version: number;
  readonly commit: string;
  readonly published_at: string;
  readonly tasks: ReadonlyArray<string>;
  readonly serving: boolean;
  readonly rollback_of?: number | null;
}

export interface OpsProject {
  readonly name: string;
  readonly customers: ReadonlyArray<string>;
  readonly workers: ReadonlyArray<string>;
  readonly counts: Readonly<Record<OpsTask["state"], number>>;
  readonly environment: {
    readonly address: string | null;
    readonly state: string | null;
    readonly serving: boolean;
    readonly published_at?: string | null;
  } | null;
  // Older services leave these out.
  /** A name that never changes; the published address is made from it. */
  readonly id?: string;
  readonly title?: string | null;
  /** The front desk conversations it was asked for in. */
  readonly desk_threads?: ReadonlyArray<string>;
  /** Those of them that belong to people invited to look, who ask for nothing in it. */
  readonly viewer_threads?: ReadonlyArray<string>;
  /** Whose project it is and who was invited to look, by the names people call them. */
  readonly members?: ReadonlyArray<{ readonly name: string; readonly role: "owner" | "viewer" }>;
  /** Newest first. */
  readonly versions?: ReadonlyArray<OpsRelease>;
  /** Outside systems the project may call, as the customer's desk shows them; never their keys. */
  readonly connections?: ReadonlyArray<OpsConnection>;
  readonly documents?: {
    readonly docs: ReadonlyArray<{
      readonly path: string;
      readonly verified_at: string | null;
      readonly stale: boolean;
      /** When the page last changed on the main branch. */
      readonly updated_at?: string | null;
    }>;
  } | null;
}

export interface OpsConnection {
  readonly name: string;
  readonly host: string;
  readonly has_key: boolean;
  /** How the last try with its key went: ok, refused, unreachable, answered, untested, or no_key. */
  readonly status: string | null;
}

export interface OpsAttention {
  readonly title: string | null;
  readonly project: string;
  readonly reason: string | null;
  readonly since: string | null;
  readonly task: string | null;
  /** A change the reviewers gave up on that no request stands behind. Older services leave it out. */
  readonly pull?: string | null;
}
