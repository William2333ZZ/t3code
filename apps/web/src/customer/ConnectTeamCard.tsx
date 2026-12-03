import { readInvitationPageUrl, readPairingAppLink } from "@t3tools/shared/remote";
import { T, useGT } from "gt-react";
import { useState } from "react";

import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { connectPairing } from "../connection/onboarding";
import { useMacWindowFullscreen, useNativeTitlebarHeight } from "../lib/windowControlsOverlay";
import { useAtomCommand } from "../state/use-atom-command";

/**
 * Where a customer pastes the invitation link they were sent, when opening it did not bring them
 * here by itself. The customer face has no settings page, so without this they would have no way in.
 */
export function ConnectTeamCard(props: { full?: boolean } = {}) {
  const gt = useGT();
  const [link, setLink] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const connect = useAtomCommand(connectPairing, { reportFailure: true });

  const submit = async () => {
    const value = link.trim();
    setProblem(null);
    const appLink = readPairingAppLink(value);
    const bridge = window.desktopBridge?.webLinks;
    setBusy(true);
    try {
      // The app link carries the team's certificate; the desktop app takes it the way it takes a click.
      // It takes the invitation page's own address too, and reads the app link from it.
      const invitation = readInvitationPageUrl(value) !== null;
      if ((appLink !== null || invitation) && bridge !== undefined) {
        if (await bridge.pair(value)) setLink("");
        else if (invitation) {
          setProblem(
            gt(
              "This invitation has run out or was already used. Ask whoever sent it for a new one.",
            ),
          );
        } else setProblem(gt("This link isn't an invitation link."));
        return;
      }
      if (invitation) {
        setProblem(gt("Open this link in your browser and press Join there."));
        return;
      }
      const pairingUrl = appLink ?? value;
      if (!/^https?:\/\//.test(pairingUrl)) {
        setProblem(gt("This link isn't an invitation link."));
        return;
      }
      const result = await connect({ pairingUrl });
      if (result._tag === "Success") setLink("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className={
        props.full
          ? "w-[520px] max-w-full rounded-2xl bg-card px-7 py-6 shadow-(--customer-shadow-card)"
          : "w-[760px] max-w-full rounded-2xl bg-card px-5 py-4 shadow-(--customer-shadow-line)"
      }
    >
      <h2 className={props.full ? "text-2xl font-bold" : "font-semibold"}>
        <T>Connect your team</T>
      </h2>
      <p className="mt-0.5 text-(length:--customer-note) text-muted-foreground">
        <T>
          Paste the invitation link you were sent. Opening that link in a browser joins you too.
        </T>
      </p>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Input
          className="flex-1"
          value={link}
          onChange={(event) => setLink(event.target.value)}
          placeholder={gt("Paste your invitation link")}
          aria-label={gt("Invitation link")}
        />
        <Button type="submit" disabled={busy || link.trim() === ""}>
          <T>Connect</T>
        </Button>
      </form>
      {problem !== null ? (
        <p className="mt-2 text-(length:--customer-note) text-error-foreground" role="alert">
          {problem}
        </p>
      ) : null}
    </section>
  );
}

/**
 * The first screen of someone who has not joined a team yet: SuperSteward is the team's app, so
 * there is nothing to show before it. Once a team is connected the app opens as usual.
 */
export function JoinTeamScreen() {
  // This screen stands outside the shell, so it brings the strip the desktop window is dragged by.
  const nativeTitlebarHeight = useNativeTitlebarHeight();
  const fullscreen = useMacWindowFullscreen();
  return (
    <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 overflow-y-auto scrollbar-gutter-both bg-background px-6 py-10">
      {nativeTitlebarHeight > 0 && !fullscreen ? (
        <div
          aria-hidden
          style={{ height: nativeTitlebarHeight }}
          className="drag-region pointer-events-none fixed inset-x-0 top-0 z-10"
        />
      ) : null}
      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="text-4xl/11 font-bold tracking-tight">
          <T>Join your team</T>
        </h1>
        <p className="max-w-[520px] text-base text-muted-foreground">
          <T>Whoever invited you sent you a link. Paste it below, and your team appears here.</T>
        </p>
      </div>
      <ConnectTeamCard full />
    </main>
  );
}
