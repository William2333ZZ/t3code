import { T, useGT, Var } from "gt-react";
import { useState } from "react";

import { isElectron } from "../env";
import { cn } from "../lib/utils";
import { useDesktopUpdateState } from "../state/desktopUpdate";
import { downloadLocalUpdate, installLocalUpdate } from "../components/sidebar/SidebarUpdatePill";
import { resolveDesktopUpdateButtonAction } from "../components/desktopUpdate.logic";

/**
 * The desktop app's version and its one next update step, at the foot of SuperSteward's sidebar:
 * check, download, or restart into the downloaded version.
 */
export function AppUpdateRow() {
  const gt = useGT();
  const state = useDesktopUpdateState();
  const [checking, setChecking] = useState(false);
  const bridge = window.desktopBridge;
  if (!isElectron || bridge === undefined || state === null || state.status === "disabled") {
    return null;
  }

  const action = resolveDesktopUpdateButtonAction(state);
  const busy = checking || state.status === "checking" || state.status === "downloading";
  const label = (() => {
    if (action === "install") {
      return gt("Restart to update to {version}", {
        version: state.downloadedVersion ?? state.availableVersion ?? "",
      });
    }
    if (action === "download") {
      return gt("Download version {version}", { version: state.availableVersion ?? "" });
    }
    if (state.status === "downloading") {
      return gt("Downloading {percent}%", {
        percent: Math.round(state.downloadPercent ?? 0),
      });
    }
    if (busy) return gt("Checking for updates…");
    if (state.status === "error") return gt("Could not check. Try again");
    return gt("Check for updates");
  })();

  const run = async () => {
    if (action === "install") {
      await installLocalUpdate(bridge, undefined, state.downloadedVersion ?? undefined);
      return;
    }
    if (action === "download") {
      await downloadLocalUpdate(bridge, { notifyDownloaded: false });
      return;
    }
    setChecking(true);
    try {
      await bridge.checkForUpdate();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="mt-1.5 flex items-center gap-2 px-2.5 py-1 text-(length:--customer-note)">
      <span className="text-muted-foreground">
        <T>
          Version <Var>{state.currentVersion}</Var>
        </T>
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={() => void run()}
        className={cn(
          "ml-auto truncate",
          action === "none"
            ? "text-muted-foreground hover:text-foreground disabled:hover:text-muted-foreground"
            : "cursor-pointer rounded-md bg-primary px-2 py-0.5 font-medium text-primary-foreground",
        )}
      >
        {label}
      </button>
    </div>
  );
}
