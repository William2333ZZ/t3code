import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { readPairingAppLink } from "@t3tools/shared/remote";

import * as DesktopEnvironment from "../../app/DesktopEnvironment.ts";
import * as DesktopWebLinks from "../../app/DesktopWebLinks.ts";
import {
  linkedAuthoritiesPath,
  readLinkedAuthority,
  rememberLinkedAuthority,
} from "../../window/LinkedAuthorities.ts";
import * as IpcChannels from "../channels.ts";
import * as DesktopIpc from "../DesktopIpc.ts";

export const setReady = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.WEB_LINK_READY_CHANNEL,
  payload: Schema.Boolean,
  result: Schema.Void,
  handler: Effect.fn("desktop.ipc.webLinks.setReady")(function* (ready) {
    const webLinks = yield* DesktopWebLinks.DesktopWebLinks;
    yield* webLinks.setRendererReady(ready);
  }),
});

/**
 * A `supersteward://pair` link the person pasted, handled exactly like one the system opened: its
 * certificate authority is remembered for its host first, then the page asks before pairing.
 */
export const pair = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.WEB_LINK_PAIR_CHANNEL,
  payload: Schema.String,
  result: Schema.Boolean,
  handler: Effect.fn("desktop.ipc.webLinks.pair")(function* (link) {
    if (readPairingAppLink(link) === null) return false;
    const environment = yield* DesktopEnvironment.DesktopEnvironment;
    const authority = readLinkedAuthority(link);
    if (authority !== null) {
      rememberLinkedAuthority(linkedAuthoritiesPath(environment.stateDir), authority);
    }
    const webLinks = yield* DesktopWebLinks.DesktopWebLinks;
    yield* webLinks.receive(link);
    return true;
  }),
});
