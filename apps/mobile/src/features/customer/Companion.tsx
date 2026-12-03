import {
  COMPANION_ANIMATIONS,
  COMPANION_COLUMNS,
  COMPANION_FRAME_HEIGHT,
  COMPANION_FRAME_WIDTH,
  companionFrame,
  companionSheetRows,
  companionSheetUrl,
  opsEmployeeAnimation,
  type CompanionAnimation,
} from "@t3tools/client-runtime/supersteward/companionSheet";
import type { OpsEmployee } from "@t3tools/client-runtime/supersteward/teamOverview";
import { useEffect, useState } from "react";
import { Image } from "expo-image";
import { View } from "react-native";

import { CustomerAvatar } from "./CustomerAvatar";
import { useCompanionsShown } from "./customerCompanions";

/** How many rows each sheet has, once measured; null for one that is not a companion sheet. */
const measured = new Map<string, number | null>();

function useSheetRows(url: string | null): number | null {
  // What was measured is kept as state: the list above is only so a sheet is measured once.
  const [rows, setRows] = useState<{ readonly url: string; readonly rows: number | null } | null>(
    null,
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- an image's size is only known by asking the platform to load it
  useEffect(() => {
    if (url === null || measured.has(url)) return;
    let live = true;
    void Image.loadAsync(url)
      .then((sheet) => {
        const count = companionSheetRows(sheet.width, sheet.height);
        measured.set(url, count);
        if (live) setRows({ url, rows: count });
      })
      // A sheet that could not be fetched is asked for again the next time it is shown.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [url]);
  if (url === null) return null;
  return rows !== null && rows.url === url ? rows.rows : (measured.get(url) ?? null);
}

/** The frame showing now: the animation plays a few times from when it starts, then rests. */
function useFrame(animation: CompanionAnimation, playing: boolean): number {
  const [frame, setFrame] = useState(0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the frame follows the clock, which only a timer can tell
  useEffect(() => {
    if (!playing) return;
    const started = Date.now();
    const { frames, durationMs } = COMPANION_ANIMATIONS[animation];
    const timer = setInterval(() => {
      const now = companionFrame(animation, Date.now() - started);
      setFrame(now.frame);
      if (now.done) clearInterval(timer);
    }, durationMs / frames);
    return () => {
      clearInterval(timer);
      setFrame(0);
    };
  }, [animation, playing]);
  return frame;
}

/**
 * A team member's companion acting out what they are doing, drawn from the sheet the service
 * names. Without one, while it loads, when it is not a companion sheet, or when the person has
 * turned companions off, their initial stands in.
 */
export function Companion(props: {
  readonly employee: OpsEmployee;
  /** The service's own address, which the sheet's path is under. */
  readonly base: string | null;
  /** Width; a companion is a little taller than wide. */
  readonly size: number;
  readonly animation?: CompanionAnimation;
}) {
  const shown = useCompanionsShown();
  const path = props.employee.companion;
  const url =
    shown && props.base !== null && path && URL.canParse(path, props.base)
      ? companionSheetUrl(new URL(path, props.base).href)
      : null;
  const rows = useSheetRows(url);
  const animation = props.animation ?? opsEmployeeAnimation(props.employee.state);
  const frame = useFrame(animation, url !== null && rows !== null);
  if (url === null || rows === null) {
    return (
      <CustomerAvatar seed={props.employee.name} name={props.employee.name} size={props.size} />
    );
  }
  const height = (props.size * COMPANION_FRAME_HEIGHT) / COMPANION_FRAME_WIDTH;
  return (
    <View
      accessibilityLabel={props.employee.name}
      style={{ width: props.size, height, overflow: "hidden" }}
    >
      <Image
        source={{ uri: url }}
        contentFit="fill"
        style={{
          position: "absolute",
          width: props.size * COMPANION_COLUMNS,
          height: height * rows,
          left: -frame * props.size,
          top: -COMPANION_ANIMATIONS[animation].row * height,
        }}
      />
    </View>
  );
}
