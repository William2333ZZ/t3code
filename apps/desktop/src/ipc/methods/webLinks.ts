import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import { HttpClient } from "effect/http";
import * as Schema from "effect/Schema";

import {
  invitationAppLinks,
  readInvitationPageUrl,
  readPairingAppLink,
} from "@t3tools/shared/remote";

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

const INVITATION_TIMEOUT = Duration.seconds(15);

/**
 * The app links behind an invitation page. Asked here, not from the page: the app's own pages are
 * served securely and may not read a plain-http address, which an invitation page is.
 */
const invitationLinks = Effect.fn("desktop.ipc.webLinks.invitationLinks")(function* (page: string) {
  const http = yield* HttpClient.HttpClient;
  return yield* http.get(page, { headers: { accept: "application/json" } }).pipe(
    Effect.flatMap((response) => (response.status === 200 ? response.json : Effect.succeed(null))),
    Effect.map(invitationAppLinks),
    Effect.timeout(INVITATION_TIMEOUT),
    Effect.orElseSucceed((): ReadonlyArray<string> => []),
  );
});

/**
 * A link the person pasted: a `supersteward://pair` link, or the invitation page they were sent,
 * whose links are fetched first. Each is handled exactly like one the system opened: its certificate
 * authority is remembered for its host, then the page asks before pairing.
 */
export const pair = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.WEB_LINK_PAIR_CHANNEL,
  payload: Schema.String,
  result: Schema.Boolean,
  handler: Effect.fn("desktop.ipc.webLinks.pair")(function* (link) {
    const invitation = readInvitationPageUrl(link);
    const links =
      invitation !== null
        ? yield* invitationLinks(invitation)
        : readPairingAppLink(link) !== null
          ? [link]
          : [];
    if (links.length === 0) return false;
    const environment = yield* DesktopEnvironment.DesktopEnvironment;
    const webLinks = yield* DesktopWebLinks.DesktopWebLinks;
    for (const appLink of links) {
      const authority = readLinkedAuthority(appLink);
      if (authority !== null) {
        rememberLinkedAuthority(linkedAuthoritiesPath(environment.stateDir), authority);
      }
      yield* webLinks.receive(appLink);
    }
    return true;
  }),
});
