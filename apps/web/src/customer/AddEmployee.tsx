import { T, useGT } from "gt-react";
import * as Schema from "effect/Schema";
import { useEffect, useState, type ReactNode } from "react";

import { useStableCallback } from "../hooks/useStableCallback";
import { cn } from "../lib/utils";
import {
  addOpsEmployee,
  cancelOpsEmployee,
  listOpsAdding,
  OpsPeopleError,
  readOpsAddOptions,
  retryOpsEmployee,
  type OpsAdding,
  type OpsAddOptions,
  type OpsAddWay,
} from "./opsSource";

const WAYS: ReadonlyArray<OpsAddWay> = ["cloud", "computer", "server"];
const WATCH_MS = 5_000;
const FIELD =
  "min-w-0 rounded-lg border border-border bg-background px-2.5 py-1 text-(length:--customer-note)";

const EMPTY = { name: "", id: "", about: "", role: "", agent: "", model: "", host: "", port: "" };

/** The employees being added, read again every few seconds while any of them is still under way. */
export function useOpsAdding(enabled: boolean): {
  readonly adding: ReadonlyArray<OpsAdding>;
  readonly reload: () => void;
} {
  const [adding, setAdding] = useState<ReadonlyArray<OpsAdding>>([]);
  const reload = useStableCallback(() => {
    if (enabled) listOpsAdding().then(setAdding, () => undefined);
  });
  const moving = adding.some((entry) => entry.state === "working" || entry.state === "waiting");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- how an employee being added stands is known only to the team's service
  useEffect(() => {
    reload();
    if (!moving) return;
    const timer = setInterval(reload, WATCH_MS);
    return () => clearInterval(timer);
  }, [reload, moving]);
  return { adding, reload };
}

function Copyable(props: { text: string; secret?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-start gap-2">
      <pre className="max-h-32 min-w-0 flex-1 overflow-auto rounded-lg bg-muted/60 p-2 text-2xs break-all whitespace-pre-wrap select-all">
        {props.secret ? `${props.text.slice(0, 28)}…` : props.text}
      </pre>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard.writeText(props.text).then(
            () => setCopied(true),
            () => setCopied(false),
          );
        }}
        className="shrink-0 rounded-lg bg-muted px-2.5 py-1 text-xs font-medium"
      >
        {copied ? (
          <T context="button label after the text was copied">Copied</T>
        ) : (
          <T context="button: copy the text beside it">Copy</T>
        )}
      </button>
    </div>
  );
}

function Labelled(props: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
      {props.label}
      {props.children}
    </label>
  );
}

/** Add an employee to the team: in the service's own sandbox, on a person's computer, or on a server of yours. */
export function AddEmployee(props: {
  adding: ReadonlyArray<OpsAdding>;
  onChanged: () => void;
  onDone: () => void;
}) {
  const gt = useGT();
  const [options, setOptions] = useState<OpsAddOptions | null>(null);
  const [way, setWay] = useState<OpsAddWay>("cloud");
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [code, setCode] = useState<{ employee: string; code: string } | null>(null);
  const refused = Schema.is(OpsPeopleError);
  const reason = (error: unknown) =>
    !refused(error)
      ? gt("The team's service did not answer.")
      : error.reason === "signed-out"
        ? gt("The console sign-in ran out. Paste a new console link.")
        : error.reason;
  const loadOptions = useStableCallback(() => {
    readOpsAddOptions().then(setOptions, (error: unknown) => setRefusal(reason(error)));
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- what can be offered comes from the team's service when the page opens
  useEffect(() => {
    loadOptions();
  }, [loadOptions]);

  const wayText: Record<OpsAddWay, { title: string; about: string }> = {
    cloud: {
      title: gt("In the team's cloud"),
      about: gt("Gets a workstation of its own from the team's service. Ready in a few minutes."),
    },
    computer: {
      title: gt("On someone's computer"),
      about: gt(
        "Works on a person's own Mac or PC through the SuperSteward app there. Online only while that app is running.",
      ),
    },
    server: {
      title: gt("On a server of yours"),
      about: gt("Works on a Linux server the team's service signs in to over SSH."),
    },
  };
  const roleText: Record<string, string> = {
    worker: gt("Engineer: builds and delivers"),
    reviewer: gt("Reviewer: checks others' work"),
    desk: gt("Front desk: talks to customers"),
  };
  const offered = options?.ways[way];
  const agent = form.agent || offered?.agents[0] || "";
  const set = (key: keyof typeof EMPTY) => (event: { target: { value: string } }) =>
    setForm({ ...form, [key]: event.target.value });

  const act = (work: Promise<{ employee: string; code?: string } | void>, after?: () => void) => {
    setBusy(true);
    setRefusal(null);
    work.then(
      (answer) => {
        setBusy(false);
        if (answer && answer.code !== undefined) {
          setCode({ employee: answer.employee, code: answer.code });
        }
        after?.();
        props.onChanged();
      },
      (error: unknown) => {
        setBusy(false);
        setRefusal(reason(error));
      },
    );
  };
  const submit = () =>
    act(
      addOpsEmployee({
        ...form,
        way,
        agent,
        role: form.role || "worker",
        model: way === "cloud" ? "" : form.model,
        host: way === "server" ? form.host : "",
        port: way === "server" ? form.port : "",
      }),
      () => setForm(EMPTY),
    );

  const stateText = (entry: OpsAdding) =>
    entry.state === "working"
      ? gt("Being set up…")
      : entry.state === "waiting"
        ? gt("Waiting for the computer to connect")
        : entry.state === "needs"
          ? gt("Needs something from you")
          : gt("Did not work");

  return (
    <div className="flex flex-col gap-3" data-testid="add-employee">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-(length:--customer-note) font-semibold">
          <T>Add an employee</T>
        </span>
        <button
          type="button"
          onClick={props.onDone}
          className="rounded-lg px-2 py-0.5 text-xs text-muted-foreground hover:bg-muted"
        >
          <T context="button: close the add-employee panel">Close</T>
        </button>
      </div>

      {props.adding.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {props.adding.map((entry) => (
            <li key={entry.employee} className="flex flex-col gap-1 rounded-xl bg-muted/40 p-2.5">
              <div className="flex items-center gap-2 text-(length:--customer-note)">
                <span className="font-semibold">{entry.name}</span>
                <span className="text-xs text-muted-foreground">{wayText[entry.way]?.title}</span>
                <span
                  className={cn(
                    "ml-auto text-xs",
                    entry.state === "needs" || entry.state === "failed"
                      ? "text-warning-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {stateText(entry)}
                </span>
              </div>
              {entry.note ? <div className="text-xs break-words">{entry.note}</div> : null}
              {code?.employee === entry.employee ? (
                <div className="flex flex-col gap-1.5 text-xs">
                  <T>
                    On that computer, open SuperSteward, go to Settings, Connections, Host a team
                    employee on this computer, and paste this code. It is shown this once and lets
                    the team run commands there, so send it only to that computer's owner.
                  </T>
                  <Copyable text={code.code} secret />
                </div>
              ) : null}
              {entry.state !== "working" ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => act(retryOpsEmployee(entry.employee))}
                    className="rounded-lg bg-muted px-2.5 py-0.5 text-xs font-medium"
                  >
                    {entry.state === "waiting" ? (
                      <T context="button: make a new connection code for the computer">New code</T>
                    ) : (
                      <T context="button: try again to add the employee">Try again</T>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => act(cancelOpsEmployee(entry.employee))}
                    className="rounded-lg px-2.5 py-0.5 text-xs text-muted-foreground hover:bg-muted"
                  >
                    <T context="button: stop adding this employee">Cancel</T>
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {options === null ? (
        refusal === null ? (
          <div className="text-(length:--customer-note) text-muted-foreground">
            <T>Loading…</T>
          </div>
        ) : null
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div className="grid gap-2 sm:grid-cols-3">
            {WAYS.filter((each) => options.ways[each] !== undefined).map((each) => (
              <button
                key={each}
                type="button"
                aria-pressed={way === each}
                onClick={() => {
                  setWay(each);
                  setForm({ ...form, agent: "", role: "", model: "" });
                }}
                className={cn(
                  "flex flex-col gap-1 rounded-xl border p-2.5 text-left",
                  way === each ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50",
                )}
              >
                <span className="text-(length:--customer-note) font-semibold">
                  {wayText[each].title}
                </span>
                <span className="text-xs text-muted-foreground">{wayText[each].about}</span>
              </button>
            ))}
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Labelled label={gt("Name")}>
              <input required value={form.name} onChange={set("name")} className={FIELD} />
            </Labelled>
            <Labelled label={gt("Short id (letters and digits; made from the name if empty)")}>
              <input value={form.id} onChange={set("id")} className={FIELD} placeholder="rigel" />
            </Labelled>
            <Labelled label={gt("Role")}>
              <select value={form.role || "worker"} onChange={set("role")} className={FIELD}>
                {(offered?.roles ?? []).map((role) => (
                  <option key={role} value={role}>
                    {roleText[role] ?? role}
                  </option>
                ))}
              </select>
            </Labelled>
            <Labelled label={gt("Coding agent")}>
              <select value={agent} onChange={set("agent")} className={FIELD}>
                {(offered?.agents ?? []).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </Labelled>
            {way === "cloud" ? null : (
              <Labelled label={gt("Model (one the agent's account offers)")}>
                <input
                  value={form.model}
                  onChange={set("model")}
                  className={FIELD}
                  placeholder={options.models[agent] ?? ""}
                />
              </Labelled>
            )}
            {way === "server" ? (
              <>
                <Labelled label={gt("Server address")}>
                  <input
                    required
                    value={form.host}
                    onChange={set("host")}
                    className={FIELD}
                    placeholder="203.0.113.7"
                  />
                </Labelled>
                <Labelled label={gt("SSH port")}>
                  <input
                    value={form.port}
                    onChange={set("port")}
                    className={FIELD}
                    inputMode="numeric"
                    placeholder="22"
                  />
                </Labelled>
              </>
            ) : null}
            <div className="sm:col-span-2">
              <Labelled label={gt("One line people see about it (optional)")}>
                <input value={form.about} onChange={set("about")} className={FIELD} />
              </Labelled>
            </div>
          </div>
          {way === "server" && offered?.prepare !== undefined ? (
            <div className="flex flex-col gap-1.5 text-xs">
              <T>
                First run this once on the server as root (Linux on x86_64, with curl, git, tar and
                python3). It makes the account the service signs in to and lets that account reach
                the team's code host. The agent itself you install and sign in to on the server.
              </T>
              <Copyable text={offered.prepare} />
            </div>
          ) : null}
          {way === "computer" ? (
            <div className="text-xs text-muted-foreground">
              <T>
                You get a code for that computer's owner to paste into their SuperSteward app. While
                hosting is on, the team can run commands on that computer as its owner. The agent
                must be installed and signed in there.
              </T>
            </div>
          ) : null}
          {refusal !== null ? <div className="text-xs text-error-foreground">{refusal}</div> : null}
          <div>
            <button
              type="submit"
              disabled={busy || offered === undefined || agent === ""}
              className="rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
            >
              <T context="button: start adding the employee described in the form">Add employee</T>
            </button>
          </div>
        </form>
      )}
      {options === null && refusal !== null ? (
        <div className="text-xs text-error-foreground">{refusal}</div>
      ) : null}
    </div>
  );
}
