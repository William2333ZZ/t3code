import { assert, describe, it } from "@effect/vitest";

import { parseServes, routeProxyRequest } from "./hostProxy.ts";
import {
  bodyFraming,
  decodeChunked,
  MAX_HEAD_BYTES,
  parseRequestHead,
  type RequestHead,
  routeHostRequest,
} from "./hostRequest.ts";

const SECRET = "ab".repeat(32);

const headOf = (requestLine: string, ...headers: ReadonlyArray<string>): RequestHead => {
  const head = parseRequestHead(Buffer.from(`${[requestLine, ...headers].join("\r\n")}\r\n\r\n`));
  if (typeof head === "string") throw new Error(`${requestLine}: ${head}`);
  return head;
};

describe("host request routing", () => {
  it("reads a head only once it is whole, and refuses what is not a request", () => {
    const bytes = Buffer.from(
      "POST /api/host/exec?x=1 HTTP/1.1\r\nHost: a\r\nX-Two: 1\r\nx-two: 2\r\n\r\nbody",
    );
    assert.strictEqual(parseRequestHead(bytes.subarray(0, 40)), "incomplete");
    const head = parseRequestHead(bytes);
    assert.isObject(head);
    if (typeof head === "string") return;
    assert.deepStrictEqual(
      [head.method, head.target, head.headers.get("x-two"), bytes.subarray(head.length).toString()],
      ["POST", "/api/host/exec?x=1", ["1", "2"], "body"],
    );
    assert.strictEqual(parseRequestHead(Buffer.from("nonsense\r\n\r\n")), "invalid");
    assert.strictEqual(
      parseRequestHead(Buffer.from("GET / HTTP/1.1\r\nno colon\r\n\r\n")),
      "invalid",
    );
    assert.strictEqual(parseRequestHead(Buffer.alloc(MAX_HEAD_BYTES + 1, "a")), "invalid");
  });

  it.each([
    ["POST /api/host/exec HTTP/1.1", "exec"],
    ["PUT /api/host/files?path=%2Fhome%2Fagent%2Fa HTTP/1.1", "files"],
    ["POST /api/host/restart HTTP/1.1", "restart"],
  ] as const)("answers %s itself when it carries this connection's secret", (line, call) => {
    const route = routeHostRequest(headOf(line, `X-Steward-Host: ${SECRET}`), SECRET);
    assert.strictEqual(route.kind === "call" ? route.call : route.kind, call);
  });

  it.each([
    ["no secret", []],
    ["another connection's secret", [`X-Steward-Host: ${"cd".repeat(32)}`]],
    ["a secret of another length", [`X-Steward-Host: ${SECRET}0`]],
    ["an empty secret", ["X-Steward-Host:"]],
    ["the secret sent twice", [`X-Steward-Host: ${SECRET}`, `X-Steward-Host: ${SECRET}`]],
    ["the secret in another header", [`X-Steward-Internal: ${SECRET}`]],
  ])("refuses every host call with %s", (_name, headers) => {
    for (const line of [
      "POST /api/host/exec HTTP/1.1",
      "PUT /api/host/files?path=/home/agent/a HTTP/1.1",
      "POST /api/host/restart HTTP/1.1",
      "GET /api/host/exec HTTP/1.1",
    ]) {
      assert.deepStrictEqual(routeHostRequest(headOf(line, ...headers), SECRET), {
        kind: "refuse",
        status: 403,
      });
    }
  });

  it("refuses a host call when the connection has no secret at all", () => {
    assert.deepStrictEqual(
      routeHostRequest(headOf("POST /api/host/exec HTTP/1.1", "X-Steward-Host:"), ""),
      { kind: "refuse", status: 403 },
    );
  });

  it("refuses the wrong method even with the secret, and leaves every other path to the employee's server", () => {
    assert.deepStrictEqual(
      routeHostRequest(headOf("GET /api/host/exec HTTP/1.1", `X-Steward-Host: ${SECRET}`), SECRET),
      { kind: "refuse", status: 405 },
    );
    for (const line of [
      "GET / HTTP/1.1",
      "GET /ws HTTP/1.1",
      "POST /api/host/exec/ HTTP/1.1",
      "POST /api/host/other HTTP/1.1",
      "POST /api/hostexec HTTP/1.1",
      "GET /.well-known/t3/environment HTTP/1.1",
    ]) {
      assert.deepStrictEqual(routeHostRequest(headOf(line), SECRET), { kind: "pipe" }, line);
    }
  });

  it("reads how a body is delimited", () => {
    assert.deepStrictEqual(bodyFraming(headOf("POST / HTTP/1.1", "Content-Length: 12")), {
      kind: "length",
      bytes: 12,
    });
    assert.deepStrictEqual(bodyFraming(headOf("POST / HTTP/1.1")), { kind: "length", bytes: 0 });
    assert.deepStrictEqual(bodyFraming(headOf("POST / HTTP/1.1", "Transfer-Encoding: chunked")), {
      kind: "chunked",
    });
    assert.strictEqual(bodyFraming(headOf("POST / HTTP/1.1", "Content-Length: -1")), "invalid");
    assert.strictEqual(
      bodyFraming(headOf("POST / HTTP/1.1", "Content-Length: 1", "Content-Length: 2")),
      "invalid",
    );
    const chunked = Buffer.from("5\r\nhello\r\n6;x=y\r\n world\r\n0\r\n\r\n");
    assert.strictEqual(decodeChunked(chunked, 100)?.toString(), "hello world");
    assert.isUndefined(decodeChunked(chunked.subarray(0, 12), 100));
    assert.strictEqual(decodeChunked(chunked, 8), "invalid");
    assert.strictEqual(decodeChunked(Buffer.from("zz\r\n"), 100), "invalid");
  });
});

describe("host proxy routing", () => {
  const serves = parseServes(" Code.Test:3000 , steward:41010,");

  it("sends plain http to a served destination through the uplink, in origin form on its own connection", () => {
    const route = routeProxyRequest(
      headOf(
        "POST http://code.test:3000/a/b.git/info?service=x HTTP/1.1",
        "Host: code.test:3000",
        "Proxy-Connection: keep-alive",
        "Proxy-Authorization: Basic abc",
        "Connection: keep-alive",
        "Content-Length: 3",
      ),
      serves,
    );
    assert.deepStrictEqual(
      route.kind === "request" && {
        ...route,
        head: route.head.toString(),
      },
      {
        kind: "request",
        viaUplink: true,
        host: "code.test",
        port: 3000,
        head: "POST /a/b.git/info?service=x HTTP/1.1\r\nHost: code.test:3000\r\nContent-Length: 3\r\nConnection: close\r\n\r\n",
      },
    );
  });

  it.each([
    ["GET http://CODE.test:3000/ HTTP/1.1", true],
    ["GET http://steward:41010/hook HTTP/1.1", true],
    ["GET http://code.test/ HTTP/1.1", false],
    ["GET http://code.test:3001/ HTTP/1.1", false],
    ["GET http://other.test:3000/ HTTP/1.1", false],
    ["GET http://code.test.evil.test:3000/ HTTP/1.1", false],
    ["GET http://user@other.test:80@code.test:3001/ HTTP/1.1", false],
  ])("chooses the uplink only for a served host and port: %s", (line, viaUplink) => {
    const route = routeProxyRequest(headOf(line), serves);
    assert.strictEqual(route.kind === "request" && route.viaUplink, viaUplink);
  });

  it("sends every CONNECT straight out, a served destination included, and nothing through an empty list", () => {
    assert.deepStrictEqual(routeProxyRequest(headOf("CONNECT code.test:3000 HTTP/1.1"), serves), {
      kind: "tunnel",
      host: "code.test",
      port: 3000,
    });
    const none = routeProxyRequest(
      headOf("GET http://code.test:3000/ HTTP/1.1"),
      parseServes(undefined),
    );
    assert.isFalse(none.kind === "request" && none.viaUplink);
  });

  it("refuses what is not a proxy request", () => {
    for (const line of [
      "GET /origin-form HTTP/1.1",
      "GET https://code.test/ HTTP/1.1",
      "CONNECT code.test HTTP/1.1",
      "CONNECT code.test:99999 HTTP/1.1",
    ]) {
      assert.deepStrictEqual(routeProxyRequest(headOf(line), serves), { kind: "invalid" }, line);
    }
  });
});
