import { readPairingAppLink, resolveRemotePairingTarget } from "@t3tools/shared/remote";
import { useGT } from "gt-react";
import { useEffect, useEffectEvent, useRef } from "react";

import { toastManager } from "../components/ui/toast";
import { requestConfirmDialog } from "../confirmDialog";
import { connectPairing } from "../connection/onboarding";
import { usePrimaryEnvironment } from "../state/environments";
import { useAtomCommand } from "../state/use-atom-command";
import { consoleLinkOf } from "./opsOverview.logic";
import { connectOps } from "./opsSource";

/**
 * Links the desktop app is handed while SuperSteward's own pages are showing: an invitation's
 * Connect link pairs with the team (after the person confirms the host), anything else opens in the
 * system browser. The developer shell's link handling is not mounted here.
 */
export function CustomerLinkCoordinator() {
  const gt = useGT();
  const webLinks = window.desktopBridge?.webLinks;
  const primary = usePrimaryEnvironment();
  const connect = useAtomCommand(connectPairing, { reportFailure: true });
  const paired = useRef(new Set<string>());
  const ready =
    webLinks !== undefined &&
    primary?.connection.phase === "connected" &&
    primary.serverConfig !== null;

  const receive = useEffectEvent(async (url: string) => {
    const pairingUrl = readPairingAppLink(url);
    if (pairingUrl === null) {
      void window.desktopBridge?.openExternal(url);
      return;
    }
    // A one-time token: a second click would only fail on it.
    if (paired.current.has(pairingUrl)) return;
    let origin: string;
    try {
      origin = new URL(resolveRemotePairingTarget({ pairingUrl }).httpBaseUrl).origin;
    } catch {
      toastManager.add({ type: "error", title: gt("This link isn't an invitation link.") });
      return;
    }
    // Any page can open such a link, so the person confirms where it leads before it is used.
    const confirmed =
      (await requestConfirmDialog(gt("Connect to your team at {origin}?", { origin }))) ?? false;
    if (!confirmed) return;
    const result = await connect({ pairingUrl });
    if (result._tag !== "Success") return;
    paired.current.add(pairingUrl);
    // A manager's invitation opens their console too; if that fails, the operator pages ask for a link.
    const consoleLink = consoleLinkOf(url, origin);
    if (consoleLink !== null) void connectOps(consoleLink).catch(() => undefined);
    toastManager.add({ type: "success", title: gt("Connected to your team") });
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to the links the desktop app is handed and tells it the page is ready for them
  useEffect(() => {
    if (!ready || webLinks === undefined) return;
    let subscribed = true;
    const unsubscribe = webLinks.onOpen((url) => void receive(url));
    queueMicrotask(() => {
      if (subscribed) void webLinks.setReady(true).catch(() => undefined);
    });
    return () => {
      subscribed = false;
      void webLinks.setReady(false).catch(() => undefined);
      unsubscribe();
    };
  }, [ready, webLinks]);

  return null;
}
