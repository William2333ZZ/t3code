import Constants from "expo-constants";
import { useCustomerNavigation } from "./customerNavigation";
import { T, useGT } from "gt-react-native";
import { Alert, Pressable, ScrollView, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { environmentCatalog } from "../../connection/catalog";
import { useAtomCommand } from "../../state/use-atom-command";
import { useServerConfigs } from "../../state/entities";
import { useEnvironments } from "../../state/environments";
import { CustomerAvatar, LIFTED } from "./CustomerAvatar";
import { setCompanionsShown, useCompanionsShown } from "./customerCompanions";
import { setMobileFace } from "./customerFace";

/** The team this phone is joined to, and the way into the developer app underneath. */
export function CustomerSettingsScreen() {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const navigation = useCustomerNavigation();
  const { environments } = useEnvironments();
  const configs = useServerConfigs();
  const companions = useCompanionsShown();
  const removeEnvironment = useAtomCommand(environmentCatalog.remove, "environment remove");
  // A phone whose invitation was withdrawn needs a way back to the join screen.
  const leave = (environmentId: (typeof environments)[number]["environmentId"], name: string) =>
    Alert.alert(
      gt("Leave {name}?", { name }),
      gt("This phone stops showing this team's projects. To come back you need a new invitation."),
      [
        { text: gt("Cancel"), style: "cancel" },
        {
          text: gt("Leave"),
          style: "destructive",
          onPress: () => {
            void removeEnvironment(environmentId);
            navigation.goBack();
          },
        },
      ],
    );
  return (
    <View className="flex-1 bg-screen" style={{ paddingTop: insets.top + 4 }}>
      <View className="flex-row items-center gap-3 px-4 pt-1.5 pb-3">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt("Back")}
          hitSlop={8}
          onPress={() => navigation.goBack()}
          className="size-9 items-center justify-center rounded-full border border-border-subtle bg-card active:opacity-70"
        >
          <SymbolView name="chevron.left" size={15} tintColorClassName="accent-icon" />
        </Pressable>
        <Text className="font-t3-bold text-lg text-foreground">
          <T>Settings</T>
        </Text>
      </View>
      <ScrollView contentContainerClassName="gap-6 px-4 pt-2 pb-10">
        <View className="gap-2">
          <Text className="px-1 font-t3-bold text-sm text-foreground-secondary">
            <T>Your team</T>
          </Text>
          {environments.map((environment) => {
            const employee = configs.get(environment.environmentId)?.environment.employee;
            const name = employee?.name ?? environment.label;
            return (
              <View
                key={environment.environmentId}
                style={LIFTED}
                className="flex-row items-center gap-3 rounded-2xl border border-border-subtle bg-card px-4 py-3"
              >
                <CustomerAvatar seed={name} name={name} size={36} />
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text className="font-t3-bold text-base text-foreground">{name}</Text>
                  <Text className="text-xs text-foreground-secondary" numberOfLines={1}>
                    {environment.displayUrl ?? ""}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => leave(environment.environmentId, name)}
                  className="rounded-full border border-border px-3 py-1.5 active:opacity-70"
                >
                  <Text className="text-xs text-foreground-secondary">
                    <T context="button: stop using this team on this phone">Leave</T>
                  </Text>
                </Pressable>
              </View>
            );
          })}
          <Text className="px-1 text-xs text-foreground-tertiary">
            <T>
              Your projects and conversations are the same here and on your computer. Join from
              another device with a new invitation.
            </T>
          </Text>
        </View>
        <View className="gap-2">
          <Text className="px-1 font-t3-bold text-sm text-foreground-secondary">
            <T>Appearance</T>
          </Text>
          <View
            style={LIFTED}
            className="flex-row items-center gap-3 rounded-2xl border border-border-subtle bg-card px-4 py-3"
          >
            <View className="min-w-0 flex-1 gap-0.5">
              <Text className="text-base text-foreground">
                <T>Animated companions</T>
              </Text>
              <Text className="text-xs text-foreground-secondary">
                <T>
                  Draw each team member as a small animated character. Off, they are plain marks.
                </T>
              </Text>
            </View>
            <Switch value={companions} onValueChange={setCompanionsShown} />
          </View>
        </View>
        <View className="gap-2">
          <Text className="px-1 font-t3-bold text-sm text-foreground-secondary">
            <T>For administrators</T>
          </Text>
          <Button
            tone="secondary"
            label={gt("Open the developer view")}
            onPress={() => setMobileFace("developer")}
            fullWidth
          />
        </View>
        <Text className="text-center text-xs text-foreground-tertiary">
          SuperSteward {Constants.expoConfig?.version ?? ""}
        </Text>
      </ScrollView>
    </View>
  );
}
