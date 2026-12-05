import { UserRoundIcon } from "lucide-react";

// An ink and the wash of the same hue, each quiet enough to sit on the paper beside the others.
const HUES = [
  ["#3c4a66", "#dfe3ea"],
  ["#2f6b4f", "#dbe7de"],
  ["#8a5a12", "#f1e4c8"],
  ["#9a4a2f", "#f0dcd3"],
  ["#6a4a86", "#e6dcec"],
  ["#1f6b6e", "#d5e8e8"],
] as const;

/** A stable pick from the palette for any id or name (FNV-1a). */
function customerHue(seed: string): (typeof HUES)[number] {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(index), 0x01000193);
  }
  return HUES[(hash >>> 0) % HUES.length]!;
}

/**
 * A mark for someone with no companion picture: their initial on a wash of a colour the seed
 * picks, or a plain figure for an assistant with no name. A person's is round; a team member's is
 * the tile their companion would stand on.
 */
export function CustomerAvatar(props: {
  seed: string;
  size: number;
  label?: string | undefined;
  shape?: "round" | "tile";
}) {
  const [main, tint] = customerHue(props.seed);
  const initial = props.label ? [...props.label.trim()][0]?.toUpperCase() : undefined;
  return (
    <span
      aria-hidden="true"
      className={
        props.shape === "tile"
          ? "flex shrink-0 items-center justify-center rounded-[25%] font-semibold"
          : "flex shrink-0 items-center justify-center rounded-full font-semibold"
      }
      style={{
        width: props.size,
        height: props.size,
        backgroundColor: tint,
        color: main,
        fontSize: Math.round(props.size * 0.44),
      }}
    >
      {initial ?? <UserRoundIcon style={{ width: props.size * 0.5, height: props.size * 0.5 }} />}
    </span>
  );
}
