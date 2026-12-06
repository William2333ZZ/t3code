import { T, useGT } from "gt-react";
import * as Schema from "effect/Schema";
import { useEffect, useState, type ReactNode } from "react";

import { CloudIcon, LaptopIcon, ServerIcon } from "lucide-react";

import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";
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
import { HostHere } from "./HostHere";

const WAYS: ReadonlyArray<OpsAddWay> = ["cloud", "computer", "server"];
const WATCH_MS = 5_000;
const WAY_ICON = { cloud: CloudIcon, computer: LaptopIcon, server: ServerIcon };
const PICK =
  "h-8.5 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-base outline-none focus-visible:border-ring sm:h-7.5 sm:text-sm dark:bg-input/32";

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
      <pre className="max-h-32 min-w-0 flex-1 overflow-auto rounded-lg bg-card p-2.5 font-mono text-xs break-all whitespace-pre-wrap shadow-(--customer-shadow-line) select-all">
        {props.secret ? `${props.text.slice(0, 28)}…` : props.text}
      </pre>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {
          navigator.clipboard.writeText(props.text).then(
            () => setCopied(true),
            () => setCopied(false),
          );
        }}
      >
        {copied ? (
          <T context="button label after the text was copied">Copied</T>
        ) : (
          <T context="button: copy the text beside it">Copy</T>
        )}
      </Button>
    </div>
  );
}

function Labelled(props: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-sm font-medium">{props.label}</span>
      {props.children}
    </label>
  );
}

/** Add an employee to the team: in the service's own sandbox, on a person's computer, or on a server of yours. */
export function AddEmployee(props: {
  open: boolean;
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
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onDone();
      }}
    >
      <DialogPopup className="sm:max-w-2xl" data-testid="add-employee">
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <T>Add an employee</T>
            </DialogTitle>
            <DialogDescription>
              <T>Choose where it works, then say who it is.</T>
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            {props.adding.length > 0 ? (
              <section className="flex flex-col gap-2">
                <h3 className="text-xs font-medium text-muted-foreground">
                  <T context="heading above the employees still being added">Under way</T>
                </h3>
                <ul className="flex flex-col gap-2">
                  {props.adding.map((entry) => (
                    <li
                      key={entry.employee}
                      className="flex flex-col gap-2 rounded-lg bg-muted p-3"
                    >
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-semibold">{entry.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {wayText[entry.way]?.title}
                        </span>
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
                          <HostHere code={code.code} onHosted={props.onChanged} />
                          <T>
                            On that computer, open SuperSteward, go to Settings, Connections, Host a
                            team employee on this computer, and paste this code. It is shown this
                            once and lets the team run commands there, so send it only to that
                            computer's owner.
                          </T>
                          <Copyable text={code.code} secret />
                        </div>
                      ) : null}
                      {entry.state !== "working" ? (
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="compact"
                            variant="outline"
                            disabled={busy}
                            onClick={() => act(retryOpsEmployee(entry.employee))}
                          >
                            {entry.state === "waiting" ? (
                              <T context="button: make a new connection code for the computer">
                                New code
                              </T>
                            ) : (
                              <T context="button: try again to add the employee">Try again</T>
                            )}
                          </Button>
                          <Button
                            type="button"
                            size="compact"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => act(cancelOpsEmployee(entry.employee))}
                          >
                            <T context="button: stop adding this employee">Cancel</T>
                          </Button>
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {options === null ? (
              refusal === null ? (
                <div className="text-sm text-muted-foreground">
                  <T>Loading…</T>
                </div>
              ) : null
            ) : (
              <>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {WAYS.filter((each) => options.ways[each] !== undefined).map((each) => {
                    const Icon = WAY_ICON[each];
                    return (
                      <button
                        key={each}
                        type="button"
                        aria-pressed={way === each}
                        onClick={() => {
                          setWay(each);
                          setForm({ ...form, agent: "", role: "", model: "" });
                        }}
                        className={cn(
                          "flex cursor-pointer items-start gap-3 rounded-lg p-3 text-left ring-inset outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-col sm:gap-2",
                          way === each
                            ? "bg-muted ring-2 ring-foreground"
                            : "ring-1 ring-border hover:bg-muted",
                        )}
                      >
                        <Icon
                          className={cn(
                            "size-5 shrink-0",
                            way === each ? "text-foreground" : "text-muted-foreground",
                          )}
                        />
                        <span className="flex min-w-0 flex-col gap-1">
                          <span className="text-sm font-semibold">{wayText[each].title}</span>
                          <span className="text-xs leading-relaxed text-muted-foreground">
                            {wayText[each].about}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
                  <Labelled label={gt("Name")}>
                    <Input required value={form.name} onChange={set("name")} />
                  </Labelled>
                  <Labelled label={gt("Short id")}>
                    <Input
                      value={form.id}
                      onChange={set("id")}
                      placeholder={gt("Made from the name if left empty")}
                    />
                  </Labelled>
                  <Labelled label={gt("Role")}>
                    <select value={form.role || "worker"} onChange={set("role")} className={PICK}>
                      {(offered?.roles ?? []).map((role) => (
                        <option key={role} value={role}>
                          {roleText[role] ?? role}
                        </option>
                      ))}
                    </select>
                  </Labelled>
                  <Labelled label={gt("Coding agent")}>
                    <select value={agent} onChange={set("agent")} className={PICK}>
                      {(offered?.agents ?? []).map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </Labelled>
                  {way === "server" ? (
                    <>
                      <Labelled label={gt("Server address")}>
                        <Input
                          required
                          value={form.host}
                          onChange={set("host")}
                          placeholder="203.0.113.7"
                        />
                      </Labelled>
                      <Labelled label={gt("SSH port")}>
                        <Input
                          value={form.port}
                          onChange={set("port")}
                          inputMode="numeric"
                          placeholder="22"
                        />
                      </Labelled>
                    </>
                  ) : null}
                  {way === "cloud" ? null : (
                    <Labelled label={gt("Model (one the agent's account offers)")}>
                      <Input
                        value={form.model}
                        onChange={set("model")}
                        placeholder={options.models[agent] ?? ""}
                      />
                    </Labelled>
                  )}
                  <div className={way === "cloud" ? "sm:col-span-2" : undefined}>
                    <Labelled label={gt("One line people see about it (optional)")}>
                      <Input value={form.about} onChange={set("about")} />
                    </Labelled>
                  </div>
                </div>
                {way === "server" && offered?.prepare !== undefined ? (
                  <div className="flex flex-col gap-2 rounded-lg bg-muted p-3 text-xs leading-relaxed">
                    <T>
                      First run this once on the server as root (Linux on x86_64, with curl, git,
                      tar and python3). It makes the account the service signs in to and lets that
                      account reach the team's code host. The agent itself you install and sign in
                      to on the server.
                    </T>
                    <Copyable text={offered.prepare} />
                  </div>
                ) : null}
                {way === "computer" ? (
                  <div className="rounded-lg bg-muted p-3 text-xs leading-relaxed text-muted-foreground">
                    <T>
                      You get a code for that computer's owner to paste into their SuperSteward app.
                      While hosting is on, the team can run commands on that computer as its owner.
                      The agent must be installed and signed in there.
                    </T>
                  </div>
                ) : null}
              </>
            )}
            {refusal !== null ? (
              <p className="text-sm text-error-foreground" role="alert">
                {refusal}
              </p>
            ) : null}
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={props.onDone}>
              <T context="button: close the add-employee panel">Close</T>
            </Button>
            <Button
              type="submit"
              disabled={busy || options === null || offered === undefined || agent === ""}
            >
              <T context="button: start adding the employee described in the form">Add employee</T>
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
