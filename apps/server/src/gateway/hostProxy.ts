// @effect-diagnostics nodeBuiltinImport:off -- a forward proxy on a loopback TCP port, joining raw sockets to uplink streams.
import * as NodeNet from "node:net";
import type * as NodeStream from "node:stream";

import { parseRequestHead, type RequestHead, streamPair } from "./hostRequest.ts";

export type ProxyRoute =
  | { readonly kind: "tunnel"; readonly host: string; readonly port: number }
  /** Through the uplink when `viaUplink`, else straight out; `head` is what is sent first. */
  | {
      readonly kind: "request";
      readonly viaUplink: boolean;
      readonly host: string;
      readonly port: number;
      readonly head: Buffer;
    }
  | { readonly kind: "invalid" };

// Each exchange gets its own connection, and the proxy's own headers stay with the proxy.
const HOP_HEADERS = new Set([
  "connection",
  "proxy-connection",
  "proxy-authorization",
  "keep-alive",
]);

const validPort = (port: number) => Number.isInteger(port) && port > 0 && port < 65_536;

/** Reads the `X-Steward-Serves` header: the destinations the gateway carries, as `host:port`. */
export const parseServes = (header: string | undefined): ReadonlySet<string> =>
  new Set(
    (header ?? "")
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter((entry) => entry !== ""),
  );

/**
 * Where a proxied request goes. Plain http to a destination the gateway serves rides the uplink;
 * every other request, and every CONNECT, leaves from this computer.
 */
export function routeProxyRequest(head: RequestHead, serves: ReadonlySet<string>): ProxyRoute {
  if (head.method === "CONNECT") {
    const target = /^(.+):(\d{1,5})$/.exec(head.target);
    const port = Number(target?.[2]);
    if (!target || !validPort(port)) return { kind: "invalid" };
    return { kind: "tunnel", host: target[1]!.replace(/^\[(.*)\]$/, "$1"), port };
  }
  if (!/^http:\/\//i.test(head.target) || !URL.canParse(head.target)) return { kind: "invalid" };
  const url = new URL(head.target);
  const port = url.port === "" ? 80 : Number(url.port);
  if (url.hostname === "" || !validPort(port)) return { kind: "invalid" };
  const lines = head.headerLines.filter(
    (line) => !HOP_HEADERS.has(line.slice(0, line.indexOf(":")).toLowerCase()),
  );
  if (!head.headers.has("host")) lines.unshift(`Host: ${url.host}`);
  return {
    kind: "request",
    viaUplink: serves.has(`${url.hostname.toLowerCase()}:${port}`),
    host: url.hostname.replace(/^\[(.*)\]$/, "$1"),
    port,
    head: Buffer.from(
      `${head.method} ${url.pathname}${url.search} ${head.version}\r\n${[...lines, "Connection: close"].join("\r\n")}\r\n\r\n`,
      "latin1",
    ),
  };
}

export interface UplinkDestinations {
  readonly serves: ReadonlySet<string>;
  readonly openStream: (local: NodeStream.Duplex) => boolean;
}

const refuse = (client: NodeNet.Socket, status: string) =>
  client.end(`HTTP/1.1 ${status}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n`);

function serveProxyClient(client: NodeNet.Socket, uplink: () => UplinkDestinations | undefined) {
  let received: Buffer = Buffer.alloc(0);
  client.on("error", () => undefined);
  const join = (remote: NodeStream.Duplex, first: Buffer) => {
    remote.on("error", () => client.destroy());
    remote.on("close", () => {
      if (!remote.readableEnded) client.destroy();
    });
    client.on("close", () => remote.destroy());
    if (first.length > 0) remote.write(first);
    client.pipe(remote);
    remote.pipe(client);
  };
  const onData = (chunk: Buffer) => {
    received = received.length === 0 ? chunk : Buffer.concat([received, chunk]);
    const head = parseRequestHead(received);
    if (head === "incomplete") return;
    client.off("data", onData);
    client.pause();
    if (head === "invalid") return refuse(client, "400 Bad Request");
    const link = uplink();
    const route = routeProxyRequest(head, link?.serves ?? new Set());
    if (route.kind === "invalid") return refuse(client, "400 Bad Request");
    const rest = received.subarray(head.length);
    if (route.kind === "request" && route.viaUplink) {
      const [uplinkSide, mine] = streamPair();
      if (link === undefined || !link.openStream(uplinkSide)) {
        return refuse(client, "502 Bad Gateway");
      }
      mine.write(`${route.host}:${route.port}\n`, "latin1");
      return join(mine, Buffer.concat([route.head, rest]));
    }
    const remote = NodeNet.connect({ host: route.host, port: route.port, allowHalfOpen: true });
    let connected = false;
    remote.on("error", () => {
      if (!connected) refuse(client, "502 Bad Gateway");
    });
    remote.on("connect", () => {
      connected = true;
      if (route.kind === "tunnel") {
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        return join(remote, rest);
      }
      join(remote, Buffer.concat([route.head, rest]));
    });
  };
  client.on("data", onData);
}

/** Starts the proxy on a free loopback port. `uplink` is asked per request what the gateway carries now. */
export function startHostProxy(
  uplink: () => UplinkDestinations | undefined,
): Promise<{ readonly port: number; readonly stop: () => Promise<void> }> {
  return new Promise((resolve, reject) => {
    const clients = new Set<NodeNet.Socket>();
    const server = NodeNet.createServer({ allowHalfOpen: true }, (client) => {
      clients.add(client);
      client.on("close", () => clients.delete(client));
      serveProxyClient(client, uplink);
    });
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") return reject(new Error("no port"));
      resolve({
        port: address.port,
        stop: () =>
          new Promise((done) => {
            for (const client of clients) client.destroy();
            server.close(() => done());
          }),
      });
    });
  });
}
