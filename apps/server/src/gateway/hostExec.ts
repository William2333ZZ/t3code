// @effect-diagnostics nodeBuiltinImport:off -- a shell command in its own process group, killed as a group; driven from Node socket callbacks.
import * as NodeChildProcess from "node:child_process";
import * as NodeOS from "node:os";

const OUTPUT_CAP_BYTES = 1 << 20;
const TIMED_OUT_EXIT = 124;
const NOT_STARTED_EXIT = 127;

export interface HostCommandResult {
  readonly exit: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** Keeps the last `cap` bytes of what it is given. */
export function makeTail(cap: number) {
  let chunks: Array<Buffer> = [];
  let held = 0;
  return {
    push: (chunk: Buffer) => {
      chunks.push(chunk);
      held += chunk.length;
      if (held > cap * 2) {
        chunks = [Buffer.concat(chunks).subarray(held - cap)];
        held = cap;
      }
    },
    text: () => {
      const all = Buffer.concat(chunks);
      return all.subarray(Math.max(0, all.length - cap)).toString("utf8");
    },
  };
}

/**
 * Runs `/bin/sh -c cmd` to its end. A command still running at the timeout is killed with its
 * whole process group and reports 124; so is one whose caller goes away.
 */
export function runHostCommand(input: {
  readonly cmd: string;
  readonly timeoutMs: number;
  readonly stdin?: Buffer | undefined;
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
  readonly signal?: AbortSignal | undefined;
  readonly outputCap?: number | undefined;
}): Promise<HostCommandResult> {
  return new Promise((resolve) => {
    const cap = input.outputCap ?? OUTPUT_CAP_BYTES;
    const stdout = makeTail(cap);
    const stderr = makeTail(cap);
    const child = NodeChildProcess.spawn("/bin/sh", ["-c", input.cmd], {
      cwd: input.cwd,
      env: input.env,
      detached: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let exit: number | undefined;
    let settled = false;
    const settle = (code: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      input.signal?.removeEventListener("abort", stop);
      child.stdout.destroy();
      child.stderr.destroy();
      resolve({ exit: code, stdout: stdout.text(), stderr: stderr.text() });
    };
    const stop = () => {
      // The command has ended but something it left behind still holds its output: leave that be.
      if (exit !== undefined) return settle(exit);
      try {
        if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
      settle(TIMED_OUT_EXIT);
    };
    // @effect-diagnostics-next-line globalTimers:off -- runs inside Node socket callbacks, outside any Effect.
    const timer = setTimeout(stop, input.timeoutMs);
    input.signal?.addEventListener("abort", stop, { once: true });
    if (input.signal?.aborted) stop();

    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    child.stdin.on("error", () => undefined);
    child.stdin.end(input.stdin ?? Buffer.alloc(0));
    child.on("error", (cause) => {
      stderr.push(Buffer.from(cause.message));
      settle(NOT_STARTED_EXIT);
    });
    child.on("exit", (code, signal) => {
      exit = code ?? 128 + (signal === null ? 0 : (NodeOS.constants.signals[signal] ?? 0));
    });
    child.on("close", () => settle(exit ?? NOT_STARTED_EXIT));
  });
}
