import type { TeamProject } from "@t3tools/client-runtime/supersteward/teamProjects";
import { T, useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { WebView } from "react-native-webview";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { tryOpenExternalUrl } from "../../lib/openExternalUrl";
import { StatusDot } from "./statusDot";

/** The page the team made, as it is live; loaded again when a new version goes up. */
export function CustomerResult(props: { readonly team: TeamProject | null }) {
  const gt = useGT();
  const [failed, setFailed] = useState<string | null>(null);
  const address = props.team?.address ?? null;
  if (address === null) {
    return (
      <View className="flex-1 items-center justify-center gap-2 px-8">
        <Text className="text-center font-t3-bold text-lg text-foreground">
          <T>Nothing is live yet</T>
        </Text>
        <Text className="text-center text-foreground-secondary">
          <T>When the team puts the first version up, it shows here.</T>
        </Text>
      </View>
    );
  }
  return (
    <View className="flex-1">
      <View className="flex-row items-center gap-2 px-4 py-2">
        <StatusDot tone="live" className="size-2" />
        <Text className="min-w-0 flex-1 text-xs text-foreground-secondary" numberOfLines={1}>
          {address}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt("Open in the browser")}
          hitSlop={10}
          onPress={() => void tryOpenExternalUrl(address)}
        >
          <SymbolView name="safari" size={18} tintColorClassName="accent-icon" />
        </Pressable>
      </View>
      {failed !== null ? (
        <View className="flex-1 items-center justify-center gap-2 px-8">
          <Text className="text-center text-foreground-secondary">
            <T>The page didn't open here.</T>
          </Text>
          <Text className="text-center text-xs text-foreground-tertiary">{failed}</Text>
        </View>
      ) : (
        <WebView
          key={`${address}@${props.team?.publishedAt ?? ""}`}
          source={{ uri: address }}
          className="flex-1"
          originWhitelist={["https://*", "http://*"]}
          onError={(event) => setFailed(event.nativeEvent.description)}
          setSupportMultipleWindows={false}
        />
      )}
    </View>
  );
}
