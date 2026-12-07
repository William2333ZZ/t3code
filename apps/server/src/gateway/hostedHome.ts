// @effect-diagnostics nodeBuiltinImport:off -- pure path and byte helpers for the Node-callback side of hosting.
import * as NodeBuffer from "node:buffer";
import * as NodePath from "node:path";

/** Where the steward believes every workstation's home is. */
const AGENT_HOME = /\/home\/agent(?=[/\s"':]|$)/g;

/** A name that is safe as one folder of the hosted homes. */
export const isHostedName = (name: string) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(name);

export const hostedHomeOf = (stateDir: string, name: string) =>
  NodePath.join(stateDir, "hosted", name, "home");

export const hostedDataDirOf = (home: string) => NodePath.join(home, ".supersteward");

/** Points the steward's `/home/agent` at the hosted home, where it stands as a whole path part. */
export const replaceAgentHome = (text: string, home: string) =>
  text.replace(AGENT_HOME, () => home);

/** The port the steward's scripts expect the employee's server on, on every workstation. */
const AGENT_SERVER = /(?<![\w.-])(?:127\.0\.0\.1|localhost):3773(?!\d)/g;

/** Points a command at the employee's server where it really listens; unchanged while it does not run. */
export const replaceAgentServer = (text: string, port: number | undefined) =>
  port === undefined ? text : text.replace(AGENT_SERVER, `127.0.0.1:${port}`);

/** `replaceAgentHome` for bytes, which are left alone unless they are text. */
export function replaceAgentHomeInBytes(bytes: Buffer, home: string): Buffer {
  if (!NodeBuffer.isUtf8(bytes)) return bytes;
  const text = bytes.toString("utf8");
  const replaced = replaceAgentHome(text, home);
  return replaced === text ? bytes : Buffer.from(replaced, "utf8");
}

/** The file a steward's path names on this computer, or undefined when it is not inside the hosted home. */
export function hostedPath(path: string, home: string): string | undefined {
  const replaced = replaceAgentHome(path, home);
  if (replaced.includes("\0") || !NodePath.isAbsolute(replaced)) return undefined;
  const resolved = NodePath.resolve(replaced);
  return resolved.startsWith(`${NodePath.resolve(home)}${NodePath.sep}`) ? resolved : undefined;
}

/**
 * What a hosted command or the employee's server runs with: this computer's environment, minus
 * what configures the person's own server, with the hosted home as its home and the local proxy.
 */
export function hostedEnvironment(input: {
  readonly base: NodeJS.ProcessEnv;
  readonly home: string;
  readonly proxyPort: number;
}): Record<string, string> {
  const environment: Record<string, string> = {};
  for (const [key, value] of Object.entries(input.base)) {
    if (value === undefined || /^(T3CODE_|VITE_|ELECTRON_RUN_AS_NODE$)/.test(key)) continue;
    environment[key] = value;
  }
  const proxy = `http://127.0.0.1:${input.proxyPort}`;
  return {
    ...environment,
    HOME: input.home,
    // The person's own ~/.local/bin too: coding agents they installed for themselves live there.
    PATH: [
      NodePath.join(input.home, ".local", "bin"),
      input.base.HOME ? NodePath.join(input.base.HOME, ".local", "bin") : undefined,
      input.base.PATH,
    ]
      .filter((part) => part !== undefined && part !== "")
      .join(NodePath.delimiter),
    http_proxy: proxy,
    HTTP_PROXY: proxy,
    NODE_USE_ENV_PROXY: "1",
    no_proxy: "127.0.0.1,localhost",
    NO_PROXY: "127.0.0.1,localhost",
  };
}

/** Reads the steward's `employee.env`: KEY=VALUE lines, as a shell would take them when sourced. */
export function parseEmployeeEnv(text: string): Record<string, string> {
  const environment: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (!match) continue;
    const value = match[2]!.trim();
    const quoted = /^(["'])(.*)\1$/.exec(value);
    environment[match[1]!] = quoted ? quoted[2]! : value;
  }
  return environment;
}

const shellWord = (value: string) => `'${value.replaceAll("'", `'"'"'`)}'`;

/** The `t3` a hosted command finds first: this server's own command line, against the hosted data. */
export function renderHostedCli(input: {
  readonly command: string;
  readonly args: ReadonlyArray<string>;
  readonly dataDir: string;
  readonly runAsNode: boolean;
}): string {
  return [
    "#!/bin/sh",
    "# Written by SuperSteward for the employee this computer hosts. Rewritten whenever hosting starts.",
    `export T3CODE_HOME=${shellWord(input.dataDir)}`,
    ...(input.runAsNode ? ["export ELECTRON_RUN_AS_NODE=1"] : []),
    `exec ${[input.command, ...input.args].map(shellWord).join(" ")} "$@"`,
    "",
  ].join("\n");
}
