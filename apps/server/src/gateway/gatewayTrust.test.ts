// @effect-diagnostics nodeBuiltinImport:off -- certificates for the cases are made with openssl.
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { describe, expect, it } from "@effect/vitest";

import { gatewayDistrust } from "./gatewayTrust.ts";

function issue() {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "gateway-trust-"));
  const run = (args: ReadonlyArray<string>) =>
    NodeChildProcess.execFileSync("openssl", args, { cwd: dir, stdio: "pipe" });
  const authority = (name: string) => {
    run(
      [
        "req",
        "-x509",
        "-newkey",
        "ec",
        "-pkeyopt",
        "ec_paramgen_curve:prime256v1",
        "-nodes",
      ].concat([
        "-keyout",
        `${name}.key`,
        "-out",
        `${name}.pem`,
        "-subj",
        `/CN=${name}`,
        "-days",
        "2",
      ]),
    );
  };
  authority("team");
  authority("other");
  NodeFS.writeFileSync(NodePath.join(dir, "san.cnf"), "subjectAltName=IP:203.0.113.7\n");
  run(
    ["req", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes"].concat([
      "-keyout",
      "leaf.key",
      "-out",
      "leaf.csr",
      "-subj",
      "/CN=gateway",
    ]),
  );
  run(
    [
      "x509",
      "-req",
      "-in",
      "leaf.csr",
      "-CA",
      "team.pem",
      "-CAkey",
      "team.key",
      "-CAcreateserial",
    ].concat(["-out", "leaf.pem", "-days", "1", "-extfile", "san.cnf"]),
  );
  const read = (name: string) =>
    new NodeCrypto.X509Certificate(NodeFS.readFileSync(NodePath.join(dir, `${name}.pem`)));
  const made = { team: read("team"), other: read("other"), leaf: read("leaf") };
  NodeFS.rmSync(dir, { recursive: true, force: true });
  return made;
}

describe("gatewayDistrust", () => {
  it("trusts only a current certificate the team's authority issued for the address", () => {
    const { team, other, leaf } = issue();
    const nowMs = Date.parse(leaf.validFrom) + 60_000;
    const ask = (change: Partial<Parameters<typeof gatewayDistrust>[0]>) =>
      gatewayDistrust({ peer: leaf, authority: team, host: "203.0.113.7", nowMs, ...change });
    expect(ask({})).toBeNull();
    expect(ask({ authority: other })).toMatch(/not from the team's authority/);
    expect(ask({ host: "203.0.113.8" })).toMatch(/another address/);
    expect(ask({ nowMs: Date.parse(leaf.validTo) + 1000 })).toMatch(/out of date/);
  });
});
