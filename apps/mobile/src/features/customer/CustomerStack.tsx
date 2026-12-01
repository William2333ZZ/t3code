import {
  createStaticNavigation,
  getStateFromPath,
  type NavigationState,
  type PartialState,
  type StaticScreenProps,
} from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import * as Linking from "expo-linking";
import { useGT } from "gt-react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SymbolView } from "../../components/ui/AppSymbol";
import { rememberLinkedAuthority } from "../../native/linkedAuthorities";
import { CustomerHomeScreen } from "./CustomerHomeScreen";
import { CustomerJoin } from "./CustomerJoin";
import { useCustomerNavigation } from "./customerNavigation";
import { CustomerProjectScreen } from "./CustomerProjectScreen";
import { CustomerSettingsScreen } from "./CustomerSettingsScreen";

function CustomerJoinScreen(props: StaticScreenProps<{ readonly link: string }>) {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const navigation = useCustomerNavigation();
  return (
    <KeyboardAvoidingView behavior="padding" className="flex-1 bg-screen">
      <View className="px-3" style={{ paddingTop: insets.top + 4 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt("Back")}
          hitSlop={12}
          onPress={() =>
            navigation.canGoBack() ? navigation.goBack() : navigation.replace("CustomerHome")
          }
          className="size-9 items-center justify-center"
        >
          <SymbolView name="chevron.left" size={18} tintColorClassName="accent-icon" />
        </Pressable>
      </View>
      <CustomerJoin
        initialLink={props.route.params.link}
        onJoined={() => navigation.popTo("CustomerHome")}
      />
    </KeyboardAvoidingView>
  );
}

const CustomerStack = createNativeStackNavigator({
  initialRouteName: "CustomerHome",
  screenOptions: { headerShown: false },
  screens: {
    CustomerHome: { screen: CustomerHomeScreen, linking: "" },
    CustomerJoin: { screen: CustomerJoinScreen },
    CustomerProject: {
      screen: CustomerProjectScreen,
      linking: "c/:environmentId/:projectId/:threadId",
    },
    CustomerSettings: { screen: CustomerSettingsScreen, linking: "c/settings" },
  },
});

export const CustomerNavigation = createStaticNavigation(CustomerStack);

type CustomerState = PartialState<NavigationState>;

/**
 * An invitation's `pair?pairingUrl=…&ca=…` link opens the join screen filled with it; the person
 * still presses Join and confirms where it leads. The certificate it carries is remembered first.
 */
function customerStateFromPath(path: string): CustomerState | undefined {
  const trimmed = path.replace(/^\/+/, "");
  if (trimmed.split("?", 1)[0]!.replace(/\/+$/, "") === "pair") {
    rememberLinkedAuthority(trimmed);
    return {
      routes: [
        { name: "CustomerHome" },
        { name: "CustomerJoin", params: { link: `supersteward://${trimmed}` } },
      ],
      index: 1,
    };
  }
  if (trimmed === "" || trimmed === "c/settings" || trimmed.startsWith("c/")) return undefined;
  // Developer links (threads, settings pages) mean nothing here; they land on the home screen.
  return { routes: [{ name: "CustomerHome" }], index: 0 };
}

export const customerLinking = {
  prefixes: [
    Linking.createURL("/"),
    "supersteward://",
    "supersteward-dev://",
    "supersteward-preview://",
    "t3code://",
    "t3code-dev://",
    "t3code-preview://",
  ],
  getStateFromPath: (path: string, options: Parameters<typeof getStateFromPath>[1]) =>
    customerStateFromPath(path) ?? getStateFromPath(path, options),
};
