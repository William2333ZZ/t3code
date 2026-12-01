import type { FaceProject } from "@t3tools/client-runtime/supersteward/teamProjects";
import { useGT } from "gt-react-native";
import { View } from "react-native";

import { cn } from "../../lib/cn";

/** Status colors the app theme has no tokens for: the same in light and dark. */
const TONES = {
  live: { dot: "#16a34a", text: "#15803d" },
  waiting: { dot: "#e8890c", text: "#b45309" },
  problem: { dot: "#dc2626", text: "#dc2626" },
} as const;

export type StatusTone = keyof typeof TONES | "busy" | "idle";

/** Where a project stands, as one tone for its dot and its status line. */
export function projectTone(project: FaceProject): StatusTone {
  switch (project.status) {
    case "needs-answer":
    case "blocked":
      return "waiting";
    case "failed":
      return "problem";
    case "working":
      return "busy";
    case "idle":
      return project.team?.address ? "live" : "idle";
  }
}

/** The colour a status line is written in; undefined keeps the theme's secondary text. */
export function toneTextColor(tone: StatusTone): string | undefined {
  return tone === "busy" || tone === "idle" ? undefined : TONES[tone].text;
}

/** A small round marker of where something stands. */
export function StatusDot(props: { readonly tone: StatusTone; readonly className?: string }) {
  if (props.tone === "busy" || props.tone === "idle") {
    return (
      <View
        className={cn(
          "size-2.5 rounded-full",
          props.tone === "busy" ? "bg-primary" : "bg-border",
          props.className,
        )}
      />
    );
  }
  return (
    <View
      className={cn("size-2.5 rounded-full", props.className)}
      style={{ backgroundColor: TONES[props.tone].dot }}
    />
  );
}

/** A project's status in a few words, the same on its card and its own screen. */
export function useStatusLine() {
  const gt = useGT();
  return (project: FaceProject): string => {
    switch (project.status) {
      case "working":
        return gt("The team is working on it");
      case "needs-answer":
        return gt("Waiting for your answer");
      case "blocked":
        return gt("Paused, waiting for a permission");
      case "failed":
        return gt("Something went wrong");
      case "idle":
        return project.team?.address ? gt("Live") : gt("Nothing under way");
    }
  };
}
