// @effect-diagnostics nodeBuiltinImport:off -- reads raw HTTP off an uplink stream, below any HTTP server.
import * as NodeCrypto from "node:crypto";
import * as NodeStream from "node:stream";

export const MAX_HEAD_BYTES = 64 * 1024;
export const HOST_SECRET_HEADER = "x-steward-host";

export interface RequestHead {
  readonly method: string;
  readonly target: string;
  readonly version: string;
  /** Names in lower case, each with every value it was sent with. */
  readonly headers: ReadonlyMap<string, ReadonlyArray<string>>;
  /** As sent, for a head that is passed on with only some lines changed. */
  readonly headerLines: ReadonlyArray<string>;
  /** Where the body starts in the bytes the head was read from. */
  readonly length: number;
}

/** The head of an HTTP request, `incomplete` while more bytes are needed, `invalid` when it is not one. */
export function parseRequestHead(bytes: Buffer): RequestHead | "incomplete" | "invalid" {
  const end = bytes.indexOf("\r\n\r\n");
  if (end === -1) return bytes.length > MAX_HEAD_BYTES ? "invalid" : "incomplete";
  if (end > MAX_HEAD_BYTES) return "invalid";
  const [requestLine = "", ...headerLines] = bytes
    .subarray(0, end)
    .toString("latin1")
    .split("\r\n");
  const request = /^([A-Z]+) (\S+) (HTTP\/1\.[01])$/.exec(requestLine);
  if (!request) return "invalid";
  const headers = new Map<string, Array<string>>();
  for (const line of headerLines) {
    const colon = line.indexOf(":");
    if (colon <= 0) return "invalid";
    const name = line.slice(0, colon).toLowerCase();
    const values = headers.get(name) ?? [];
    values.push(line.slice(colon + 1).trim());
    headers.set(name, values);
  }
  return {
    method: request[1]!,
    target: request[2]!,
    version: request[3]!,
    headers,
    headerLines,
    length: end + 4,
  };
}

const HOST_CALLS = {
  "/api/host/exec": { call: "exec", method: "POST" },
  "/api/host/files": { call: "files", method: "PUT" },
  "/api/host/restart": { call: "restart", method: "POST" },
} as const;
export type HostCall = (typeof HOST_CALLS)[keyof typeof HOST_CALLS]["call"];

export type HostRoute =
  | { readonly kind: "pipe" }
  | { readonly kind: "refuse"; readonly status: 403 | 405 }
  | { readonly kind: "call"; readonly call: HostCall; readonly query: URLSearchParams };

const sameSecret = (given: string, secret: string) => {
  const left = Buffer.from(given);
  const right = Buffer.from(secret);
  return left.length === right.length && NodeCrypto.timingSafeEqual(left, right);
};

/**
 * Which requests the host answers itself. Only the three host paths, and only with this
 * connection's secret; everything else belongs to the employee's server.
 */
export function routeHostRequest(head: RequestHead, secret: string): HostRoute {
  const question = head.target.indexOf("?");
  const path = question === -1 ? head.target : head.target.slice(0, question);
  if (!Object.hasOwn(HOST_CALLS, path)) return { kind: "pipe" };
  const { call, method } = HOST_CALLS[path as keyof typeof HOST_CALLS];
  const given = head.headers.get(HOST_SECRET_HEADER) ?? [];
  if (secret === "" || given.length !== 1 || !sameSecret(given[0]!, secret)) {
    return { kind: "refuse", status: 403 };
  }
  if (head.method !== method) return { kind: "refuse", status: 405 };
  return {
    kind: "call",
    call,
    query: new URLSearchParams(question === -1 ? "" : head.target.slice(question + 1)),
  };
}

/** How a request's body is delimited, `invalid` when its head does not say so in a way we read. */
export function bodyFraming(
  head: RequestHead,
): { readonly kind: "length"; readonly bytes: number } | { readonly kind: "chunked" } | "invalid" {
  const encoding = head.headers.get("transfer-encoding");
  if (encoding !== undefined) {
    return encoding.join(",").trim().toLowerCase() === "chunked" ? { kind: "chunked" } : "invalid";
  }
  const lengths = head.headers.get("content-length");
  if (lengths === undefined) return { kind: "length", bytes: 0 };
  if (lengths.length !== 1 || !/^\d{1,15}$/.test(lengths[0]!)) return "invalid";
  return { kind: "length", bytes: Number(lengths[0]) };
}

/** Takes the chunked body out of `bytes`: undefined while it is incomplete, `invalid` when malformed. */
export function decodeChunked(bytes: Buffer, limit: number): Buffer | undefined | "invalid" {
  const parts: Array<Buffer> = [];
  let total = 0;
  let at = 0;
  for (;;) {
    const lineEnd = bytes.indexOf("\r\n", at);
    if (lineEnd === -1) return bytes.length - at > 1024 ? "invalid" : undefined;
    const sizeText = bytes.subarray(at, lineEnd).toString("latin1").split(";")[0]!.trim();
    if (!/^[0-9a-fA-F]{1,8}$/.test(sizeText)) return "invalid";
    const size = Number.parseInt(sizeText, 16);
    if (size === 0) return Buffer.concat(parts);
    total += size;
    if (total > limit) return "invalid";
    const start = lineEnd + 2;
    if (bytes.length < start + size + 2) return undefined;
    parts.push(bytes.subarray(start, start + size));
    at = start + size + 2;
  }
}

const STATUS_TEXT: Record<number, string> = {
  200: "OK",
  400: "Bad Request",
  403: "Forbidden",
  405: "Method Not Allowed",
  413: "Content Too Large",
  431: "Request Header Fields Too Large",
  500: "Internal Server Error",
  502: "Bad Gateway",
  504: "Gateway Timeout",
};

export function jsonResponse(status: number, body: unknown): Buffer {
  const payload = Buffer.from(JSON.stringify(body), "utf8");
  return Buffer.concat([
    Buffer.from(
      `HTTP/1.1 ${status} ${STATUS_TEXT[status] ?? "Error"}\r\nContent-Type: application/json\r\nContent-Length: ${payload.length}\r\nConnection: close\r\n\r\n`,
      "latin1",
    ),
    payload,
  ]);
}

/**
 * Two joined ends, like a socket pair. Unlike `duplexPair` alone, an end that is dropped before it
 * finished takes the other down with it, so neither side waits on a peer that is gone.
 */
export function streamPair(): [NodeStream.Duplex, NodeStream.Duplex] {
  const [left, right] = NodeStream.duplexPair({ allowHalfOpen: true });
  const link = (from: NodeStream.Duplex, to: NodeStream.Duplex) => {
    from.on("error", () => undefined);
    from.on("close", () => {
      if (!from.writableFinished) to.destroy();
    });
  };
  link(left, right);
  link(right, left);
  return [left, right];
}
