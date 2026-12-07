/**
 * Hosts a team employee on this computer: holds a second connection to the team's gateway under
 * the employee's name, runs the employee's own server beside this one, and answers the steward's
 * host calls (run a command, put a file, restart that server). Off until it is configured, by a
 * client or by T3CODE_HOST_GATEWAY_URL, _NAME, _TOKEN and _CA.
 */
// @effect-diagnostics nodeBuiltinImport:off -- the hosted home, its launcher script and the per-connection secret are made from Node socket callbacks.
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import {
  EmployeeHostConfigureError,
  type EmployeeHostConfigureInput,
  type EmployeeHostStatus,
} from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";
import * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as ServerConfig from "../config.ts";
import { employeeEnvPath, makeEmployeeServer } from "./employeeServer.ts";
import {
  connect,
  encodeSavedSettings,
  type GatewayUplinkSettings,
  readSavedSettings,
  readSettings,
  reconnect,
  settingsFromEnvironment,
  type UplinkSession,
} from "./GatewayUplink.ts";
import {
  hostedDataDirOf,
  hostedEnvironment,
  hostedHomeOf,
  isHostedName,
  renderHostedCli,
} from "./hostedHome.ts";
import { parseServes, startHostProxy, type UplinkDestinations } from "./hostProxy.ts";
import { HOST_SECRET_HEADER } from "./hostRequest.ts";
import { serveHostStream } from "./hostStream.ts";

const SAVED_SETTINGS_SECRET = "employee-host";
const SERVES_HEADER = "x-steward-serves";

export class EmployeeHost extends Context.Service<
  EmployeeHost,
  {
    readonly status: Effect.Effect<EmployeeHostStatus>;
    /** Saves the gateway and starts hosting, replacing any hosting there was. */
    readonly configure: (
      input: EmployeeHostConfigureInput,
    ) => Effect.Effect<EmployeeHostStatus, EmployeeHostConfigureError>;
    /** Forgets the gateway, drops the connection and stops the employee's server. */
    readonly remove: Effect.Effect<EmployeeHostStatus, EmployeeHostConfigureError>;
  }
>()("t3/gateway/EmployeeHost") {}

interface Hosting {
  readonly session: () => UplinkSession;
  readonly serverRunning: () => boolean;
  readonly stop: () => Promise<void>;
}

/** Everything hosting keeps on this computer for one employee, outside the connection itself. */
async function startHosting(input: {
  readonly home: string;
  readonly launch: { readonly command: string; readonly args: ReadonlyArray<string> };
  readonly base: NodeJS.ProcessEnv;
  readonly platform: string;
  readonly onConnected: () => void;
  readonly onServerEvent: (event: "started" | "exited" | "failed") => void;
}): Promise<Hosting> {
  const { home } = input;
  const bin = NodePath.join(home, ".local", "bin");
  for (const folder of [NodePath.join(home, "work"), NodePath.join(home, "repos"), bin]) {
    await NodeFSP.mkdir(folder, { recursive: true });
  }
  await NodeFSP.writeFile(
    NodePath.join(bin, "t3"),
    renderHostedCli({
      ...input.launch,
      dataDir: hostedDataDirOf(home),
      runAsNode: input.base.ELECTRON_RUN_AS_NODE === "1",
    }),
    { mode: 0o755 },
  );
  await NodeFSP.chmod(NodePath.join(bin, "t3"), 0o755);
  // macOS finds the keychain through the home folder; without this a coding agent the person
  // signed in to (Claude Code keeps its sign-in there) is signed out for the employee.
  if (input.platform === "darwin" && input.base.HOME) {
    await NodeFSP.mkdir(NodePath.join(home, "Library"), { recursive: true });
    await NodeFSP.symlink(
      NodePath.join(input.base.HOME, "Library", "Keychains"),
      NodePath.join(home, "Library", "Keychains"),
    ).catch((cause: NodeJS.ErrnoException) => {
      if (cause.code !== "EEXIST") throw cause;
    });
  }

  let link: UplinkDestinations | undefined;
  const proxy = await startHostProxy(() => link);
  const environment = () => hostedEnvironment({ base: input.base, home, proxyPort: proxy.port });
  const server = makeEmployeeServer({
    home,
    launch: input.launch,
    // The employee's server is this program too, so it keeps what makes the executable act as Node.
    environment: () => ({
      ...environment(),
      ...(input.base.ELECTRON_RUN_AS_NODE === "1" ? { ELECTRON_RUN_AS_NODE: "1" } : {}),
    }),
    onEvent: input.onServerEvent,
  });
  const hasIdentity = await NodeFSP.access(employeeEnvPath(home)).then(
    () => true,
    () => false,
  );
  if (hasIdentity) void server.restart().catch(() => undefined);

  return {
    session: () => {
      // New for every attempt, so a secret an old connection showed opens nothing on this one.
      const secret = NodeCrypto.randomBytes(32).toString("hex");
      let mine: UplinkDestinations | undefined;
      return {
        headers: { [HOST_SECRET_HEADER]: secret },
        connectLocal: () =>
          serveHostStream({
            secret,
            calls: {
              home,
              environment,
              serverPort: server.port,
              restartServer: server.restart,
            },
          }),
        onConnected: (uplink, response) => {
          const serves = response.headers[SERVES_HEADER];
          mine = {
            serves: parseServes(Array.isArray(serves) ? serves.join(",") : serves),
            openStream: uplink.openStream,
          };
          link = mine;
          input.onConnected();
        },
        onEnded: () => {
          if (link === mine) link = undefined;
        },
      };
    },
    serverRunning: () => server.port() !== undefined,
    stop: async () => {
      link = undefined;
      await Promise.all([server.stop(), proxy.stop()]);
    },
  };
}

type Connection = Omit<EmployeeHostStatus, "serverRunning">;

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const secrets = yield* ServerSecretStore.ServerSecretStore;
  const scope = yield* Scope.Scope;
  const platform = yield* HostProcess.Platform;
  const base = yield* HostProcess.Environment;
  const launch = {
    command: yield* HostProcess.ExecutablePath,
    args: (yield* HostProcess.IsExecutable)
      ? []
      : [...process.execArgv, (yield* HostProcess.Arguments)[1] ?? ""],
  };
  // The steward's host calls are POSIX shell commands, so there is nothing to host them with elsewhere.
  const supported = platform !== "win32";
  const usable = (settings: GatewayUplinkSettings | undefined) =>
    settings !== undefined && supported && isHostedName(settings.name) ? settings : undefined;
  const fromEnvironment = usable(yield* settingsFromEnvironment("T3CODE_HOST_GATEWAY"));
  const managed = fromEnvironment !== undefined;
  const connection = yield* Ref.make<Connection>({ state: "off", managed });
  const running = yield* Ref.make<
    { readonly fiber: Fiber.Fiber<unknown, unknown>; readonly hosting: Hosting } | undefined
  >(undefined);
  const changes = yield* Semaphore.make(1);
  const services = yield* Effect.context<never>();
  const runSync = Effect.runSyncWith(services);

  const stop = Effect.gen(function* () {
    const current = yield* Ref.getAndSet(running, undefined);
    if (current) {
      yield* Fiber.interrupt(current.fiber);
      yield* Effect.promise(() => current.hosting.stop());
    }
    yield* Ref.set(connection, { state: "off", managed });
  });

  const start = Effect.fn("EmployeeHost.start")(function* (settings: GatewayUplinkSettings) {
    yield* stop;
    const about = {
      gatewayUrl: settings.url.href.replace(/\/+$/, ""),
      name: settings.name,
      managed,
    };
    yield* Ref.set(connection, { state: "connecting", ...about });
    yield* Effect.logInfo("Hosting a team employee on this computer", {
      gateway: about.gatewayUrl,
      name: about.name,
    });
    const hosting = yield* Effect.tryPromise(() =>
      startHosting({
        home: hostedHomeOf(config.stateDir, settings.name),
        launch,
        base,
        platform,
        onConnected: () => runSync(Ref.set(connection, { state: "connected", ...about })),
        onServerEvent: (event) =>
          runSync(Effect.logInfo("The hosted employee's server changed", { event })),
      }),
    ).pipe(
      Effect.tapError(() =>
        Ref.set(connection, {
          state: "failed",
          reason: "the hosted home could not be prepared",
          ...about,
        }),
      ),
    );
    const fiber = yield* connect(settings, hosting.session).pipe(
      Effect.tapError((error) =>
        Ref.set(connection, { state: "failed", reason: error.reason, ...about }).pipe(
          Effect.andThen(
            Effect.logWarning("Connection for the hosted employee lost; reconnecting", {
              reason: error.reason,
            }),
          ),
        ),
      ),
      Effect.retry(reconnect),
      Effect.forkIn(scope),
    );
    yield* Ref.set(running, { fiber, hosting });
  });

  const status = Effect.gen(function* () {
    const current = yield* Ref.get(running);
    return {
      ...(yield* Ref.get(connection)),
      serverRunning: current?.hosting.serverRunning() ?? false,
    };
  });

  yield* Effect.addFinalizer(() => stop);
  const initial =
    fromEnvironment ??
    usable(
      yield* readSavedSettings(SAVED_SETTINGS_SECRET).pipe(
        Effect.provideService(ServerSecretStore.ServerSecretStore, secrets),
      ),
    );
  if (initial !== undefined) yield* start(initial).pipe(Effect.ignore({ log: true }));

  const storageFailed = () => new EmployeeHostConfigureError({ reason: "storage" });

  return EmployeeHost.of({
    status,
    configure: Effect.fn("EmployeeHost.configure")(function* (input) {
      if (managed) return yield* new EmployeeHostConfigureError({ reason: "managed" });
      if (!supported) return yield* new EmployeeHostConfigureError({ reason: "unsupported" });
      if (!isHostedName(input.name)) {
        return yield* new EmployeeHostConfigureError({ reason: "invalid-name" });
      }
      const settings = readSettings({
        url: Option.some(input.gatewayUrl),
        name: Option.some(input.name),
        token: Option.some(Redacted.make(input.token)),
        authority: Option.fromNullishOr(input.authority),
      });
      if (settings === undefined) {
        return yield* new EmployeeHostConfigureError({ reason: "invalid-address" });
      }
      const encoded = yield* encodeSavedSettings(input).pipe(Effect.mapError(storageFailed));
      return yield* changes.withPermits(1)(
        secrets
          .set(SAVED_SETTINGS_SECRET, new TextEncoder().encode(encoded))
          .pipe(
            Effect.andThen(start(settings)),
            Effect.mapError(storageFailed),
            Effect.andThen(status),
          ),
      );
    }),
    remove: Effect.gen(function* () {
      if (managed) return yield* new EmployeeHostConfigureError({ reason: "managed" });
      return yield* changes.withPermits(1)(
        secrets
          .remove(SAVED_SETTINGS_SECRET)
          .pipe(Effect.mapError(storageFailed), Effect.andThen(stop), Effect.andThen(status)),
      );
    }),
  });
});

export const layer = Layer.effect(EmployeeHost, make);
