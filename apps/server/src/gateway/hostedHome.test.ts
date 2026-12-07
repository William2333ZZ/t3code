import { assert, describe, it } from "@effect/vitest";

import {
  hostedEnvironment,
  hostedPath,
  isHostedName,
  parseEmployeeEnv,
  renderHostedCli,
  replaceAgentHome,
  replaceAgentHomeInBytes,
  replaceAgentServer,
} from "./hostedHome.ts";

const HOME = "/Users/pat/.supersteward/userdata/hosted/out-nova/home";

describe("hostedHome", () => {
  it.each([
    ["cd /home/agent/work && ls", `cd ${HOME}/work && ls`],
    ["ls /home/agent", `ls ${HOME}`],
    ["HOME=/home/agent sh", `HOME=${HOME} sh`],
    ['cat "/home/agent"', `cat "${HOME}"`],
    ["cat '/home/agent'", `cat '${HOME}'`],
    ["PATH=/home/agent:/bin", `PATH=${HOME}:/bin`],
    ["ls /home/agent\n/home/agent/x", `ls ${HOME}\n${HOME}/x`],
    ["ls /home/agents /home/agent2 /home/agent-x /home/agent.d", undefined],
    ["ls /srv/home/agent/x", `ls /srv${HOME}/x`],
  ])("replaces /home/agent only as a whole path part: %s", (text, expected) => {
    assert.strictEqual(replaceAgentHome(text, HOME), expected ?? text);
  });

  it("keeps a home whose name holds replacement patterns as it is", () => {
    assert.strictEqual(replaceAgentHome("/home/agent/x", "/tmp/$&$1"), "/tmp/$&$1/x");
  });

  it("replaces in bytes that are text and leaves other bytes alone", () => {
    assert.strictEqual(
      replaceAgentHomeInBytes(Buffer.from("x=/home/agent/y é"), HOME).toString(),
      `x=${HOME}/y é`,
    );
    const binary = Buffer.concat([Buffer.from("/home/agent/"), Buffer.from([0xff, 0xfe])]);
    assert.strictEqual(replaceAgentHomeInBytes(binary, HOME), binary);
  });

  it.each([
    ["curl http://127.0.0.1:3773/x", "curl http://127.0.0.1:41999/x"],
    [
      "curl localhost:3773 && curl -s 'http://localhost:3773'",
      "curl 127.0.0.1:41999 && curl -s 'http://127.0.0.1:41999'",
    ],
    ["curl 127.0.0.1:37730 10.127.0.0.1:3773 mylocalhost:3773 127.0.0.1:3774", undefined],
  ])("points the steward's port 3773 at the employee's server: %s", (text, expected) => {
    assert.strictEqual(replaceAgentServer(text, 41_999), expected ?? text);
    assert.strictEqual(replaceAgentServer(text, undefined), text);
  });

  it.each([
    ["/home/agent/employee.env", `${HOME}/employee.env`],
    [`${HOME}/work/a/b.txt`, `${HOME}/work/a/b.txt`],
    ["/home/agent/work/../repos/x", `${HOME}/repos/x`],
    ["/home/agent", undefined],
    ["/home/agent/", undefined],
    ["/home/agent/../outside", undefined],
    ["/home/agent/work/../../../../etc/passwd", undefined],
    ["/etc/passwd", undefined],
    [`${HOME}-other/x`, undefined],
    ["relative/file", undefined],
    ["/home/agent/a\0b", undefined],
  ])("takes a path only when it lies inside the hosted home: %s", (path, expected) => {
    assert.strictEqual(hostedPath(path, HOME), expected);
  });

  it("accepts only names that are one safe folder", () => {
    for (const name of ["out-nova", "out-7f3a.b_c"]) assert.isTrue(isHostedName(name), name);
    for (const name of ["", ".", "..", "../x", "a/b", "a b", "-x", "a\\b"]) {
      assert.isFalse(isHostedName(name), name);
    }
  });

  it("gives hosted commands the hosted home and the proxy, and none of this server's own settings", () => {
    const environment = hostedEnvironment({
      base: {
        PATH: "/usr/bin:/bin",
        HOME: "/Users/pat",
        LANG: "en_US.UTF-8",
        T3CODE_HOME: "/Users/pat/.supersteward",
        T3CODE_HOST_GATEWAY_TOKEN: "secret",
        VITE_DEV_SERVER_URL: "http://localhost:5173",
        ELECTRON_RUN_AS_NODE: "1",
        no_proxy: "example.test",
      },
      home: HOME,
      proxyPort: 40_123,
    });
    assert.deepStrictEqual(environment, {
      LANG: "en_US.UTF-8",
      HOME,
      PATH: `${HOME}/.local/bin:/Users/pat/.local/bin:/usr/bin:/bin`,
      http_proxy: "http://127.0.0.1:40123",
      HTTP_PROXY: "http://127.0.0.1:40123",
      NODE_USE_ENV_PROXY: "1",
      no_proxy: "127.0.0.1,localhost",
      NO_PROXY: "127.0.0.1,localhost",
    });
  });

  it("reads employee.env as a shell would when sourcing it", () => {
    assert.deepStrictEqual(
      parseEmployeeEnv(
        [
          "# identity",
          "T3CODE_EMPLOYEE_FILE=/x/employee.json",
          "export NAME='Nova Li'",
          'URL="http://steward:41010/a?b=c"',
          "EMPTY=",
          "not a line",
          "",
        ].join("\n"),
      ),
      {
        T3CODE_EMPLOYEE_FILE: "/x/employee.json",
        NAME: "Nova Li",
        URL: "http://steward:41010/a?b=c",
        EMPTY: "",
      },
    );
  });

  it("writes a t3 that runs this server's command line against the hosted data, whatever the caller's own home", () => {
    const script = renderHostedCli({
      command: "/Applications/Super Steward.app/Contents/MacOS/it's",
      args: ["/opt/app/bin.mjs"],
      dataDir: `${HOME}/.supersteward`,
      runAsNode: true,
    });
    assert.deepStrictEqual(script.split("\n").slice(2), [
      `export T3CODE_HOME='${HOME}/.supersteward'`,
      "export ELECTRON_RUN_AS_NODE=1",
      `exec '/Applications/Super Steward.app/Contents/MacOS/it'"'"'s' '/opt/app/bin.mjs' "$@"`,
      "",
    ]);
  });
});
