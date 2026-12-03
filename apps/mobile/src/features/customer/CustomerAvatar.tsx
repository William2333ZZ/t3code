import type { OpsEmployee } from "@t3tools/client-runtime/supersteward/teamOverview";
import { View, type ViewStyle } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { Companion } from "./Companion";
import { useCompanionsShown } from "./customerCompanions";

// The desktop's avatar palette: main colour and a light tint of the same hue.
const HUES = [
  ["#4f6bff", "#e4e9ff"],
  ["#22a06b", "#dcf5e8"],
  ["#e08a10", "#ffefd1"],
  ["#8b5cf6", "#ece6ff"],
  ["#e5567a", "#ffe2e9"],
  ["#0e9aa7", "#d8f3f6"],
] as const;

/** A stable pick from the palette for any id or name (FNV-1a), as the desktop picks it. */
export function customerHue(seed: string): (typeof HUES)[number] {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(index), 0x01000193);
  }
  return HUES[(hash >>> 0) % HUES.length]!;
}

/** Soft lift for cards on the light screen; flat on Android, where elevation draws a hard edge. */
export const RAISED: ViewStyle = {
  shadowColor: "#101828",
  shadowOpacity: 0.07,
  shadowRadius: 18,
  shadowOffset: { width: 0, height: 6 },
};

export const LIFTED: ViewStyle = {
  shadowColor: "#101828",
  shadowOpacity: 0.05,
  shadowRadius: 6,
  shadowOffset: { width: 0, height: 2 },
};

/** A round mark with someone's first letter on a tint of their colour. */
export function CustomerAvatar(props: {
  readonly seed: string;
  readonly name: string;
  readonly size: number;
  readonly ring?: boolean;
}) {
  const [main, tint] = customerHue(props.seed);
  return (
    <View
      accessibilityLabel={props.name}
      className={props.ring ? "border-2 border-screen" : undefined}
      style={{
        width: props.size,
        height: props.size,
        borderRadius: props.size / 2,
        backgroundColor: tint,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text
        className="font-t3-bold"
        style={{ color: main, fontSize: Math.round(props.size * 0.42) }}
      >
        {props.name.trim().slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}

/**
 * The front desk first, then the rest of the team: side by side as their companions, or
 * overlapping like a group photo when they are plain marks.
 */
export function TeamFaces(props: {
  readonly employees: ReadonlyArray<OpsEmployee>;
  readonly size: number;
  /** The service's address; with it and companions on, each member is drawn as theirs. */
  readonly base?: string | null;
}) {
  const companions = useCompanionsShown() && (props.base ?? null) !== null;
  const desk = props.employees.find((employee) => employee.role === "desk");
  const crew = [
    ...(desk === undefined ? [] : [desk]),
    ...props.employees.filter((employee) => employee !== desk),
  ].slice(0, 5);
  if (companions && crew.some((member) => member.companion)) {
    return (
      <View className="flex-row items-end gap-1">
        {crew.map((member, index) => (
          <Companion
            key={member.id}
            employee={member}
            base={props.base ?? null}
            size={props.size}
            {...(index === 0 ? { animation: "waving" as const } : {})}
          />
        ))}
      </View>
    );
  }
  return (
    <View className="flex-row">
      {crew.map((member, index) => (
        <View key={member.id} style={{ marginLeft: index === 0 ? 0 : -props.size * 0.28 }}>
          <CustomerAvatar seed={member.name} name={member.name} size={props.size} ring />
        </View>
      ))}
    </View>
  );
}
