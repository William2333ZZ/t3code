import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

export type CustomerProjectParams = {
  readonly environmentId: string;
  readonly projectId: string;
  readonly threadId: string;
};

export type CustomerParamList = {
  CustomerHome: undefined;
  CustomerJoin: { readonly link: string };
  CustomerProject: CustomerProjectParams;
  CustomerSettings: undefined;
};

export function useCustomerNavigation() {
  return useNavigation<NativeStackNavigationProp<CustomerParamList>>();
}
