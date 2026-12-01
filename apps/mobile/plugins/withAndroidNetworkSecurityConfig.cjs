const fs = require("node:fs");
const path = require("node:path");
const { withAndroidManifest, withDangerousMod } = require("expo/config-plugins");

// Environments behind a private CA installed in the user store must work like they do in Chrome.
// Android ignores usesCleartextTraffic once a network security config exists, so permit it here.
// A build may also carry its own gateway's CA (SUPERSTEWARD_GATEWAY_CA, the certificate's DER in
// base64): nobody installs a certificate by hand on a phone, and it is trusted for nothing else.
const GATEWAY_CA = (process.env.SUPERSTEWARD_GATEWAY_CA ?? "").trim();
const GATEWAY_CA_RESOURCE = "supersteward_gateway_ca";

function gatewayCaPem() {
  if (GATEWAY_CA === "") return null;
  const der = Buffer.from(GATEWAY_CA, "base64");
  if (der.length < 64 || der[0] !== 0x30) {
    throw new Error("SUPERSTEWARD_GATEWAY_CA must be a certificate's DER in base64.");
  }
  const lines = der
    .toString("base64")
    .match(/.{1,64}/g)
    .join("\n");
  return `-----BEGIN CERTIFICATE-----\n${lines}\n-----END CERTIFICATE-----\n`;
}

const GATEWAY_CA_ANCHOR =
  GATEWAY_CA === "" ? "" : `\n      <certificates src="@raw/${GATEWAY_CA_RESOURCE}" />`;
const NETWORK_SECURITY_CONFIG = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="true">
    <trust-anchors>
      <certificates src="system" />
      <certificates src="user" />${GATEWAY_CA_ANCHOR}
    </trust-anchors>
  </base-config>
</network-security-config>
`;

function withNetworkSecurityConfigManifest(config) {
  return withAndroidManifest(config, (nextConfig) => {
    const application = nextConfig.modResults.manifest.application?.[0];

    if (application == null) {
      throw new Error(
        "AndroidManifest.xml is missing the application element required for network security configuration.",
      );
    }

    application.$ ??= {};
    application.$["android:networkSecurityConfig"] = "@xml/network_security_config";

    return nextConfig;
  });
}

function withNetworkSecurityConfigResource(config) {
  return withDangerousMod(config, [
    "android",
    async (config) => {
      const xmlDir = path.join(
        config.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "res",
        "xml",
      );
      fs.mkdirSync(xmlDir, { recursive: true });
      fs.writeFileSync(path.join(xmlDir, "network_security_config.xml"), NETWORK_SECURITY_CONFIG);
      const pem = gatewayCaPem();
      if (pem !== null) {
        const rawDir = path.join(xmlDir, "..", "raw");
        fs.mkdirSync(rawDir, { recursive: true });
        fs.writeFileSync(path.join(rawDir, `${GATEWAY_CA_RESOURCE}.pem`), pem);
      }
      return config;
    },
  ]);
}

module.exports = function withAndroidNetworkSecurityConfig(config) {
  return withNetworkSecurityConfigResource(withNetworkSecurityConfigManifest(config));
};
