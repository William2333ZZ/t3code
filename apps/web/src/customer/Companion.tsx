import type { EnvironmentEmployee } from "@t3tools/contracts";
import { useState, type CSSProperties } from "react";

import {
  COMPANION_ANIMATIONS,
  COMPANION_PLAYS,
  companionSheetFits,
  companionSheetUrl,
  type CompanionAnimation,
} from "./companion.logic";
import { useCompanionsShown } from "./companionsShown";
import { CustomerAvatar } from "./CustomerAvatar";

/**
 * An employee's companion acting out `animation`, drawn from the spritesheet the employee
 * profile links. Without one, or while it loads, or when it fails or is not a Petdex sheet, the
 * employee's initial stands in. The same when the person has turned companions off.
 */
export function Companion(props: {
  employee: EnvironmentEmployee | undefined;
  animation: CompanionAnimation;
  /** Width in pixels; the companion is a little taller than wide. With `tile`, the tile's side. */
  size: number;
  /** Picks the robot's colour when there is no companion. */
  seed: string;
  label?: string;
  /** Stands the companion on a rounded tile: the quiet fill, or white where the ground is the fill. */
  tile?: "fill" | "surface";
  /** Holds the first frame instead of acting: for a face that is one of many in a list. */
  still?: boolean;
}) {
  const shown = useCompanionsShown();
  const companion = props.employee?.companion;
  // Turned off, nothing is fetched and everyone gets the plain mark.
  const url = shown ? companionSheetUrl(companion?.sheetUrl) : null;
  const [loaded, setLoaded] = useState<{ url: string; fits: boolean } | null>(null);
  const ready = url !== null && loaded?.url === url && loaded.fits;

  if (!ready) {
    return (
      <>
        {url !== null && loaded?.url !== url ? (
          <img
            src={url}
            alt=""
            hidden
            onLoad={(event) =>
              setLoaded({
                url,
                fits: companionSheetFits(
                  event.currentTarget.naturalWidth,
                  event.currentTarget.naturalHeight,
                  companion?.version,
                ),
              })
            }
            onError={() => setLoaded({ url, fits: false })}
          />
        ) : null}
        <CustomerAvatar
          seed={props.seed}
          size={props.size}
          label={props.employee?.name}
          shape={props.tile === undefined ? "round" : "tile"}
        />
      </>
    );
  }

  const { row, frames, durationMs } = COMPANION_ANIMATIONS[props.animation];
  const style = {
    backgroundImage: `url(${JSON.stringify(url)})`,
    // On a tile the companion keeps a margin: it is taller than wide, and the tile is square.
    "--companion-width": `${props.tile === undefined ? props.size : Math.round(props.size * 0.83)}px`,
    "--companion-row": row,
    "--companion-frames": frames,
    "--companion-duration": `${durationMs}ms`,
    "--companion-iterations": props.still ? 0 : COMPANION_PLAYS,
  } as CSSProperties;
  const figure = (
    <span
      key={props.animation}
      className="customer-companion"
      role={props.label === undefined ? undefined : "img"}
      aria-label={props.label}
      aria-hidden={props.label === undefined ? true : undefined}
      style={style}
    />
  );
  if (props.tile === undefined) return figure;
  return (
    <span
      className={
        props.tile === "surface"
          ? "flex shrink-0 items-center justify-center overflow-hidden rounded-[25%] bg-card"
          : "flex shrink-0 items-center justify-center overflow-hidden rounded-[25%] bg-muted"
      }
      style={{ width: props.size, height: props.size }}
    >
      {figure}
    </span>
  );
}
