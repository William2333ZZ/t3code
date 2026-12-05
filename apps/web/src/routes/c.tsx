import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect } from "react";

import { CustomerFaceContext } from "../customer/customerFace";
import { canUseOperatorFace, type UiModeOverride } from "../customer/customerMode";
import { currentUiFace } from "../customer/customerRedirect";
import { JoinTeamScreen } from "../customer/ConnectTeamCard";
import { CustomerShell } from "../customer/CustomerShell";
import { SecretDialogHost } from "../customer/SecretDialogHost";
import { useJoinedTeam } from "../customer/useJoinedTeam";
import { openDeveloperWindow } from "../customer/developerWindow";
import { FaceSidebar } from "../customer/FaceSidebar";
import { registerMenuAction } from "../shortcuts/dispatcher";

// The root route reads and remembers `?ui=`; it is declared here so links can carry it.
function validateCustomerSearch(search: Record<string, unknown>): { ui?: UiModeOverride } {
  return search.ui === "simple" || search.ui === "ops" ? { ui: search.ui } : {};
}

export const Route = createFileRoute("/c")({
  validateSearch: validateCustomerSearch,
  beforeLoad: ({ context, search }) => {
    // Both faces work on the primary environment, so they need that session.
    if (context.authGateState.status !== "authenticated") {
      throw redirect({ to: "/pair", replace: true });
    }
    const identity = context.authGateState.identity;
    return {
      customerFace: {
        face: currentUiFace(identity, search),
        identity,
        canOperate: canUseOperatorFace(identity),
      },
    };
  },
  component: CustomerRouteLayout,
});

function CustomerRouteLayout() {
  const { customerFace } = Route.useRouteContext();
  // The developer UI is a menu-bar command (View), not something on SuperSteward's pages.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to the desktop menu while SuperSteward is mounted
  useEffect(() => {
    if (!customerFace.canOperate) return;
    return registerMenuAction("open-developer-window", openDeveloperWindow);
  }, [customerFace.canOperate]);
  const joined = useJoinedTeam(customerFace.identity);
  if (customerFace.face === "customer" && joined === false) {
    return (
      <CustomerFaceContext value={customerFace}>
        <CustomerShell
          followBrowserLanguage={customerFace.identity?.manager === false}
          sidebar={null}
        >
          <JoinTeamScreen />
        </CustomerShell>
      </CustomerFaceContext>
    );
  }
  return (
    <CustomerFaceContext value={customerFace}>
      <CustomerShell
        followBrowserLanguage={customerFace.identity?.manager === false}
        sidebar={<FaceSidebar />}
      >
        <Outlet />
        <SecretDialogHost />
      </CustomerShell>
    </CustomerFaceContext>
  );
}
