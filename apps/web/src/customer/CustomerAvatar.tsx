import { UserRoundIcon } from "lucide-react";

// Main colour and the light tint of the same hue.
const HUES = [
  ["#4f6bff", "#cfd8ff"],
  ["#22a06b", "#c9f0dc"],
  ["#f0a020", "#ffe7b8"],
  ["#8b5cf6", "#e2d9ff"],
  ["#e5567a", "#ffd6e0"],
  ["#0e9aa7", "#c5eef2"],
] as const;

/** A stable pick from the palette for any id or name (FNV-1a). */
export function customerHue(seed: string): (typeof HUES)[number] {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(index), 0x01000193);
  }
  return HUES[(hash >>> 0) % HUES.length]!;
}

/**
 * A round mark for someone with no companion picture: their initial on a soft tint of a colour the
 * seed picks, or a plain figure for an assistant with no name.
 */
export function CustomerAvatar(props: { seed: string; size: number; label?: string | undefined }) {
  const [main, tint] = customerHue(props.seed);
  const initial = props.label ? [...props.label.trim()][0]?.toUpperCase() : undefined;
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full font-semibold"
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
