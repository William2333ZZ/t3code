// @effect-diagnostics nodeBuiltinImport:off -- drives the host's stream handler with Node streams, a real shell and a real TCP listener.
import * as NodeFS from "node:fs";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import type * as NodeStream from "node:stream";

import { assert, describe, it } from "@effect/vitest";

import { makeTail, runHostCommand } from "./hostExec.ts";
import { type HostCalls, serveHostStream } from "./hostStream.ts";

const SECRET = "ab".repeat(32);

const tempHome = () =>
  NodeFS.realpathSync(NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "host-")));

/** Sends one request down a stream as the gateway would and resolves with everything that came back. */
const exchange = (stream: NodeStream.Duplex, request: Buffer | string) =>
  new Promise<{ readonly status: number; readonly body: string }>((resolve) => {
    const chunks: Array<Buffer> = [];
    stream.on("data", (chunk: Buffer) => chunks.push(chunk));
    stream.on("end", () => {
      const text = Buffer.concat(chunks).toString();
      resolve({
        status: Number(text.slice(9, 12)),
        body: text.slice(text.indexOf("\r\n\r\n") + 4),
      });
    });
    stream.end(request);
  });

const request = (line: string, body: Buffer | string = "", secret: string | null = SECRET) =>
  Buffer.concat([
    Buffer.from(
      `${line} HTTP/1.1\r\nHost: host\r\n${secret === null ? "" : `X-Steward-Host: ${secret}\r\n`}Content-Length: ${Buffer.byteLength(body)}\r\n\r\n`,
    ),
    Buffer.from(body),
  ]);

const callsFor = (home: string, overrides: Partial<HostCalls> = {}): HostCalls => ({
  home,
  environment: () => ({ PATH: process.env.PATH, HOME: home }),
  serverPort: () => undefined,
  restartServer: () => Promise.reject(new Error("the employee's server did not answer")),
  ...overrides,
});

const serve = (home: string, overrides?: Partial<HostCalls>) =>
  serveHostStream({ secret: SECRET, calls: callsFor(home, overrides) });

describe("runHostCommand", () => {
  const run = (
    cmd: string,
    more: { stdin?: Buffer; timeoutMs?: number; outputCap?: number } = {},
  ) =>
    runHostCommand({
      cmd,
      timeoutMs: 20_000,
      cwd: NodeOS.tmpdir(),
      env: { PATH: process.env.PATH },
      ...more,
    });

  it("reports the exit code, both outputs and what it was given on stdin", async () => {
    assert.deepStrictEqual(
      await run("cat; echo problem >&2; exit 7", { stdin: Buffer.from("given") }),
      { exit: 7, stdout: "given", stderr: "problem\n" },
    );
    assert.strictEqual((await run("kill -TERM $$")).exit, 128 + 15);
  });

  it("kills a command that outlives its timeout and reports 124 with what it had printed", async () => {
    const result = await run("echo started; exec sleep 600", { timeoutMs: 300 });
    assert.deepStrictEqual(result, { exit: 124, stdout: "started\n", stderr: "" });
  });

  it("kills the command when its caller goes away", async () => {
    const abort = new AbortController();
    const result = runHostCommand({
      cmd: "exec sleep 600",
      timeoutMs: 600_000,
      cwd: NodeOS.tmpdir(),
      env: { PATH: process.env.PATH },
      signal: abort.signal,
    });
    abort.abort();
    assert.strictEqual((await result).exit, 124);
  });

  it("keeps only the tail of each output", async () => {
    const result = await run("printf 'abcdefghij'; printf '0123456789' >&2", { outputCap: 4 });
    assert.deepStrictEqual(result, { exit: 0, stdout: "ghij", stderr: "6789" });
    const tail = makeTail(4);
    for (const part of ["ab", "cdefgh", "i", "jklmnopq", "r"]) tail.push(Buffer.from(part));
    assert.strictEqual(tail.text(), "opqr");
  });
});

describe("serveHostStream", () => {
  it("does nothing for a host call without this connection's secret", async () => {
    const home = tempHome();
    const marker = NodePath.join(home, "ran");
    for (const secret of [null, "cd".repeat(32)]) {
      const exec = await exchange(
        serve(home),
        request(
          "POST /api/host/exec",
          JSON.stringify({ cmd: `touch ${marker}`, timeout: 5 }),
          secret,
        ),
      );
      const put = await exchange(
        serve(home),
        request(`PUT /api/host/files?path=${encodeURIComponent(marker)}`, "x", secret),
      );
      const restart = await exchange(serve(home), request("POST /api/host/restart", "", secret));
      assert.deepStrictEqual([exec.status, put.status, restart.status], [403, 403, 403]);
    }
    assert.isFalse(NodeFS.existsSync(marker));
  });

  it("runs a command in the hosted home, with /home/agent and the steward's port pointed at this computer", async () => {
    const home = tempHome();
    const answer = await exchange(
      serve(home, { serverPort: () => 41_999 }),
      request(
        "POST /api/host/exec",
        JSON.stringify({
          cmd: "pwd; echo /home/agent/work http://localhost:3773/x; cat; exit 3",
          timeout: 20,
          stdin: Buffer.from("in /home/agent\n").toString("base64"),
        }),
      ),
    );
    assert.strictEqual(answer.status, 200);
    assert.deepStrictEqual(JSON.parse(answer.body), {
      exit: 3,
      stdout: `${home}\n${home}/work http://127.0.0.1:41999/x\nin ${home}\n`,
      stderr: "",
    });
  });

  it("refuses an exec body it cannot read", async () => {
    const home = tempHome();
    for (const body of ["not json", "{}", JSON.stringify({ cmd: "true", timeout: -1 })]) {
      assert.strictEqual(
        (await exchange(serve(home), request("POST /api/host/exec", body))).status,
        400,
      );
    }
  });

  it("puts a file inside the hosted home, making its folders, and refuses one outside", async () => {
    const home = tempHome();
    const put = (path: string, body: string) =>
      exchange(serve(home), request(`PUT /api/host/files?path=${encodeURIComponent(path)}`, body));
    const inside = await put("/home/agent/a/b/employee.env", "FILE=/home/agent/employee.json\n");
    assert.deepStrictEqual([inside.status, inside.body], [200, "{}"]);
    assert.strictEqual(
      NodeFS.readFileSync(NodePath.join(home, "a/b/employee.env"), "utf8"),
      `FILE=${home}/employee.json\n`,
    );
    const outside = NodePath.join(NodePath.dirname(home), `${NodePath.basename(home)}-outside`);
    for (const path of [outside, "/home/agent/../escaped", "/home/agent"]) {
      assert.strictEqual((await put(path, "x")).status, 403, path);
    }
    assert.isFalse(NodeFS.existsSync(outside));
    assert.isFalse(NodeFS.existsSync(NodePath.join(NodePath.dirname(home), "escaped")));
  });

  it("takes a body that arrives in pieces after its head", async () => {
    const home = tempHome();
    const whole = request("PUT /api/host/files?path=/home/agent/pieces.txt", "x".repeat(300_000));
    const stream = serve(home);
    for (let at = 0; at < whole.length - 1000; at += 50_000) {
      stream.write(whole.subarray(at, Math.min(at + 50_000, whole.length - 1000)));
    }
    const answer = await exchange(stream, whole.subarray(whole.length - 1000));
    assert.strictEqual(answer.status, 200);
    assert.strictEqual(NodeFS.statSync(NodePath.join(home, "pieces.txt")).size, 300_000);
  });

  it("takes a file body sent in chunks", async () => {
    const home = tempHome();
    const answer = await exchange(
      serve(home),
      `PUT /api/host/files?path=/home/agent/c.txt HTTP/1.1\r\nX-Steward-Host: ${SECRET}\r\nTransfer-Encoding: chunked\r\n\r\n3\r\nabc\r\n2\r\nde\r\n0\r\n\r\n`,
    );
    assert.strictEqual(answer.status, 200);
    assert.strictEqual(NodeFS.readFileSync(NodePath.join(home, "c.txt"), "utf8"), "abcde");
  });

  it("answers restart with the port, or 504 when the server does not come back", async () => {
    const home = tempHome();
    const up = await exchange(
      serve(home, { restartServer: () => Promise.resolve(41_999) }),
      request("POST /api/host/restart"),
    );
    assert.deepStrictEqual([up.status, JSON.parse(up.body)], [200, { port: 41_999 }]);
    const down = await exchange(serve(home), request("POST /api/host/restart"));
    assert.deepStrictEqual(
      [down.status, JSON.parse(down.body)],
      [504, { error: "the employee's server did not answer" }],
    );
  });

  it("answers 502 JSON for everything else while the employee's server is not running", async () => {
    const answer = await exchange(serve(tempHome()), request("GET /.well-known/t3/environment"));
    assert.strictEqual(answer.status, 502);
    assert.isString(JSON.parse(answer.body).error);
  });

  it("joins everything else to the employee's server untouched, both ways, after the head", async () => {
    const seen: Array<Buffer> = [];
    const server = NodeNet.createServer((socket) => {
      socket.on("data", (chunk) => {
        seen.push(chunk);
        if (Buffer.concat(seen).toString().endsWith("frame-1")) {
          socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n\r\nframe-2");
        }
        if (Buffer.concat(seen).toString().endsWith("frame-3")) socket.end("frame-4");
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as NodeNet.AddressInfo;
    const stream = serve(tempHome(), { serverPort: () => port });
    const head = `GET /ws HTTP/1.1\r\nHost: host\r\nUpgrade: websocket\r\nX-Steward-Host: ${SECRET}\r\n\r\n`;
    const heard: Array<Buffer> = [];
    const done = new Promise<void>((resolve) => stream.on("end", resolve));
    stream.on("data", (chunk: Buffer) => {
      heard.push(chunk);
      if (Buffer.concat(heard).toString().endsWith("frame-2")) stream.write("frame-3");
    });
    stream.write(head.slice(0, 20));
    stream.write(`${head.slice(20)}frame-1`);
    await done;
    server.close();
    assert.strictEqual(Buffer.concat(seen).toString(), `${head}frame-1frame-3`);
    assert.strictEqual(
      Buffer.concat(heard).toString(),
      "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n\r\nframe-2frame-4",
    );
  });
});
