// @effect-diagnostics nodeBuiltinImport:off globalTimers:off globalDate:off -- owns a child process by the PID it spawned, from Node socket callbacks.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodeHttp from "node:http";
import * as NodeNet from "node:net";
import * as NodePath from "node:path";

import { hostedDataDirOf, parseEmployeeEnv } from "./hostedHome.ts";

const READY_WITHIN_MS = 60_000;
const READY_CHECK_EVERY_MS = 250;
const STOP_WITHIN_MS = 10_000;
const READY_PATH = "/.well-known/t3/environment";

export const employeeEnvPath = (home: string) => NodePath.join(home, "employee.env");

const freeLoopbackPort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = NodeNet.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() =>
        address !== null && typeof address !== "string"
          ? resolve(address.port)
          : reject(new Error("no free port")),
      );
    });
  });

const answers = (port: number) =>
  new Promise<boolean>((resolve) => {
    const request = NodeHttp.get(
      { host: "127.0.0.1", port, path: READY_PATH, timeout: 2_000 },
      (response) => {
        response.resume();
        resolve(response.statusCode === 200);
      },
    );
    request.on("timeout", () => request.destroy());
    request.on("error", () => resolve(false));
  });

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface EmployeeServer {
  /** The port the employee's server listens on, once it answers and until it exits. */
  readonly port: () => number | undefined;
  /** Stops it if it runs, then starts it; resolves with its port once it answers. */
  readonly restart: () => Promise<number>;
  readonly stop: () => Promise<void>;
}

/**
 * The hosted employee's own server: this same program as a second process, with its data under
 * the hosted home. One is kept at a time, and it is only ever signalled by the PID spawned here.
 */
export function makeEmployeeServer(input: {
  readonly home: string;
  /** This server's own executable and entry script. */
  readonly launch: { readonly command: string; readonly args: ReadonlyArray<string> };
  readonly environment: () => Record<string, string>;
  readonly onEvent: (event: "started" | "exited" | "failed") => void;
}): EmployeeServer {
  let child: NodeChildProcess.ChildProcess | undefined;
  let port: number | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  const stopNow = async () => {
    const running = child;
    if (running === undefined || running.exitCode !== null || running.signalCode !== null) return;
    const exited = new Promise<void>((resolve) => running.once("exit", () => resolve()));
    running.kill("SIGTERM");
    const forced = setTimeout(() => running.kill("SIGKILL"), STOP_WITHIN_MS);
    await exited;
    clearTimeout(forced);
  };

  const startNow = async () => {
    const extra = parseEmployeeEnv(
      await NodeFSP.readFile(employeeEnvPath(input.home), "utf8").catch(() => ""),
    );
    const chosen = await freeLoopbackPort();
    const dataDir = hostedDataDirOf(input.home);
    const log = NodeFS.openSync(NodePath.join(input.home, "server.log"), "w", 0o600);
    const started = NodeChildProcess.spawn(
      input.launch.command,
      [...input.launch.args, "serve", "--host", "127.0.0.1", "--port", String(chosen)],
      {
        cwd: NodePath.join(input.home, "work"),
        env: { ...input.environment(), ...extra, T3CODE_HOME: dataDir, T3CODE_NO_BROWSER: "1" },
        stdio: ["ignore", log, log],
      },
    );
    NodeFS.closeSync(log);
    child = started;
    const life = { exited: false };
    started.on("error", () => {
      life.exited = true;
    });
    started.on("exit", () => {
      life.exited = true;
      if (child !== started) return;
      child = undefined;
      port = undefined;
      input.onEvent("exited");
    });
    const deadline = Date.now() + READY_WITHIN_MS;
    while (!life.exited && Date.now() < deadline) {
      if (await answers(chosen)) {
        port = chosen;
        input.onEvent("started");
        return chosen;
      }
      await wait(READY_CHECK_EVERY_MS);
    }
    input.onEvent("failed");
    // One that never answered is not left running where nothing can reach it.
    if (!life.exited) await stopNow();
    throw new Error(
      life.exited
        ? "the employee's server exited while starting"
        : "the employee's server did not answer within 60 seconds",
    );
  };

  // One at a time: a restart that arrives during another waits for it rather than racing it.
  const inTurn = <A>(work: () => Promise<A>) => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };

  return {
    port: () => port,
    restart: () => inTurn(() => stopNow().then(startNow)),
    stop: () => inTurn(stopNow),
  };
}
