// @effect-diagnostics nodeBuiltinImport:off -- joins an uplink stream to a TCP connection, or answers it in place; raw sockets both ways.
import * as NodeFSP from "node:fs/promises";
import * as NodeNet from "node:net";
import * as NodePath from "node:path";
import type * as NodeStream from "node:stream";

import { runHostCommand } from "./hostExec.ts";
import {
  hostedPath,
  replaceAgentHome,
  replaceAgentHomeInBytes,
  replaceAgentServer,
} from "./hostedHome.ts";
import {
  bodyFraming,
  decodeChunked,
  type HostCall,
  jsonResponse,
  parseRequestHead,
  type RequestHead,
  routeHostRequest,
  streamPair,
} from "./hostRequest.ts";

const MAX_BODY_BYTES = 64 * 1024 * 1024;
const CHUNKED_END = Buffer.from("0\r\n\r\n");
const DEFAULT_COMMAND_SECONDS = 60;
const MAX_COMMAND_SECONDS = 24 * 60 * 60;

export interface HostCalls {
  readonly home: string;
  /** What a hosted command runs with. */
  readonly environment: () => NodeJS.ProcessEnv;
  /** The port of the employee's server, while it runs. */
  readonly serverPort: () => number | undefined;
  /** Stops the employee's server and starts it again; resolves with its port once it answers. */
  readonly restartServer: () => Promise<number>;
}

interface Answer {
  readonly status: number;
  readonly body: unknown;
}

const refused = (status: number, error: string): Answer => ({ status, body: { error } });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

async function exec(calls: HostCalls, body: Buffer, signal: AbortSignal): Promise<Answer> {
  let request: unknown;
  try {
    request = JSON.parse(body.toString("utf8"));
  } catch {
    return refused(400, "the body is not JSON");
  }
  if (!isRecord(request) || typeof request.cmd !== "string") {
    return refused(400, "cmd is missing");
  }
  const seconds = request.timeout ?? DEFAULT_COMMAND_SECONDS;
  if (typeof seconds !== "number" || !(seconds > 0)) return refused(400, "timeout is not valid");
  if (request.stdin !== undefined && typeof request.stdin !== "string") {
    return refused(400, "stdin is not base64 text");
  }
  const result = await runHostCommand({
    cmd: replaceAgentServer(replaceAgentHome(request.cmd, calls.home), calls.serverPort()),
    timeoutMs: Math.min(seconds, MAX_COMMAND_SECONDS) * 1000,
    stdin:
      request.stdin === undefined
        ? undefined
        : replaceAgentHomeInBytes(Buffer.from(request.stdin, "base64"), calls.home),
    cwd: calls.home,
    env: calls.environment(),
    signal,
  });
  return { status: 200, body: result };
}

async function putFile(calls: HostCalls, query: URLSearchParams, body: Buffer): Promise<Answer> {
  const path = query.get("path");
  if (path === null || path === "") return refused(400, "path is missing");
  const target = hostedPath(path, calls.home);
  if (target === undefined) return refused(403, "the path is outside the hosted home");
  await NodeFSP.mkdir(NodePath.dirname(target), { recursive: true });
  await NodeFSP.writeFile(target, replaceAgentHomeInBytes(body, calls.home));
  return { status: 200, body: {} };
}

async function answer(
  calls: HostCalls,
  call: HostCall,
  query: URLSearchParams,
  body: Buffer,
  signal: AbortSignal,
): Promise<Answer> {
  try {
    if (call === "exec") return await exec(calls, body, signal);
    if (call === "files") return await putFile(calls, query, body);
    try {
      return { status: 200, body: { port: await calls.restartServer() } };
    } catch (cause) {
      return refused(504, cause instanceof Error ? cause.message : "the server did not start");
    }
  } catch (cause) {
    // A failure's code names what went wrong without repeating the command or the file's contents.
    const code = cause instanceof Error && "code" in cause ? String(cause.code) : "failed";
    return refused(500, `the host could not do this (${code})`);
  }
}

/**
 * One stream the gateway opened: an HTTP exchange. Its head decides where it goes. The three host
 * calls carrying `secret` are answered here; all else is joined, byte for byte, to the employee's server.
 */
export function serveHostStream(input: {
  readonly secret: string;
  readonly calls: HostCalls;
}): NodeStream.Duplex {
  const { calls } = input;
  const [uplinkSide, mine] = streamPair();
  const abort = new AbortController();
  let received: Buffer = Buffer.alloc(0);
  let head: RequestHead | undefined;
  let state: "head" | "body" | "answering" | "piped" = "head";
  let route: { readonly call: HostCall; readonly query: URLSearchParams } | undefined;

  const reply = (status: number, body: unknown) => {
    state = "answering";
    received = Buffer.alloc(0);
    // Whatever else the caller sends is read and dropped, so its side is not left waiting for room.
    mine.resume();
    if (!mine.destroyed && !mine.writableEnded) mine.end(jsonResponse(status, body));
  };

  const pipe = (buffered: Buffer) => {
    state = "piped";
    const port = calls.serverPort();
    if (port === undefined) return reply(502, { error: "the employee's server is not running" });
    const upstream = NodeNet.connect({ host: "127.0.0.1", port, allowHalfOpen: true });
    let connected = false;
    upstream.on("connect", () => {
      connected = true;
    });
    upstream.on("error", () => {
      if (connected) return mine.destroy();
      reply(502, { error: "the employee's server did not take the connection" });
    });
    upstream.on("close", () => {
      if (connected && !upstream.readableEnded) mine.destroy();
    });
    mine.on("close", () => upstream.destroy());
    // A server drops a request whose sender has already finished sending, so the gateway's end is
    // held back until the server has begun to answer or has ended its own side.
    let answering = false;
    upstream.once("data", () => {
      answering = true;
    });
    upstream.on("end", () => upstream.end());
    mine.on("end", () => {
      if (answering) upstream.end();
    });
    upstream.write(buffered);
    mine.pipe(upstream, { end: false });
    upstream.pipe(mine);
  };

  // A large body arrives in many pieces; they are only joined once it can be whole.
  let bodyParts: Array<Buffer> = [];
  let bodyBytes = 0;
  const readBody = (chunk: Buffer) => {
    if (head === undefined || route === undefined) return;
    const framing = bodyFraming(head);
    if (framing === "invalid") return reply(400, { error: "the body's length is not stated" });
    bodyParts.push(chunk);
    bodyBytes += chunk.length;
    let body: Buffer;
    if (framing.kind === "length") {
      if (framing.bytes > MAX_BODY_BYTES) return reply(413, { error: "the body is too large" });
      if (bodyBytes < framing.bytes) return;
      body = Buffer.concat(bodyParts).subarray(0, framing.bytes);
    } else {
      if (bodyBytes > MAX_BODY_BYTES * 2) return reply(413, { error: "the body is too large" });
      if (!chunk.subarray(-5).equals(CHUNKED_END) && bodyBytes !== chunk.length) return;
      const decoded = decodeChunked(Buffer.concat(bodyParts), MAX_BODY_BYTES);
      if (decoded === "invalid") return reply(413, { error: "the body is malformed or too large" });
      if (decoded === undefined) return;
      body = decoded;
    }
    const { call, query } = route;
    state = "answering";
    bodyParts = [];
    void answer(calls, call, query, body, abort.signal).then((result) =>
      reply(result.status, result.body),
    );
  };

  mine.on("data", (chunk: Buffer) => {
    if (state === "answering" || state === "piped") return;
    if (state === "body") return readBody(chunk);
    received = received.length === 0 ? chunk : Buffer.concat([received, chunk]);
    const parsed = parseRequestHead(received);
    if (parsed === "incomplete") return;
    if (parsed === "invalid") return reply(431, { error: "the request head could not be read" });
    const decided = routeHostRequest(parsed, input.secret);
    if (decided.kind === "refuse") {
      return reply(decided.status, {
        error: decided.status === 403 ? "not allowed" : "method not allowed",
      });
    }
    if (decided.kind === "pipe") {
      // Detached before piping, so the bytes held here are sent once and what follows goes straight on.
      mine.removeAllListeners("data");
      mine.pause();
      return pipe(received);
    }
    head = parsed;
    route = decided;
    state = "body";
    if (parsed.headers.get("expect")?.join(",").toLowerCase().includes("100-continue")) {
      mine.write("HTTP/1.1 100 Continue\r\n\r\n");
    }
    readBody(received.subarray(parsed.length));
  });
  mine.on("end", () => {
    if (state === "head" || state === "body") mine.end();
  });
  mine.on("close", () => abort.abort());
  return uplinkSide;
}
