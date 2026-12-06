// @effect-diagnostics nodeBuiltinImport:off -- a certificate is read with Node's own X.509 type.
import type * as NodeCrypto from "node:crypto";
import * as NodeNet from "node:net";

/**
 * Why a gateway's certificate is not trusted, or null when its authority issued it for this host and it is valid
 * now. Checked by hand because the desktop app's TLS refuses an authority that is limited to an IP address.
 */
export function gatewayDistrust(input: {
  readonly peer: NodeCrypto.X509Certificate;
  readonly authority: NodeCrypto.X509Certificate;
  readonly host: string;
  readonly nowMs: number;
}): string | null {
  const { peer, authority, host, nowMs } = input;
  if (!peer.checkIssued(authority) || !peer.verify(authority.publicKey)) {
    return "the gateway's certificate is not from the team's authority";
  }
  const current = (certificate: NodeCrypto.X509Certificate) =>
    Date.parse(certificate.validFrom) <= nowMs && nowMs <= Date.parse(certificate.validTo);
  if (!current(peer) || !current(authority)) return "the gateway's certificate is out of date";
  const named = NodeNet.isIP(host) === 0 ? peer.checkHost(host) : peer.checkIP(host);
  return named === undefined ? "the gateway's certificate is for another address" : null;
}
