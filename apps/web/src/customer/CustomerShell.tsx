import { SYSTEM_LANGUAGE } from "@t3tools/client-runtime/locales";
import { useEffect, type CSSProperties, type ReactNode } from "react";

import markUrl from "../../../../assets/supersteward/mark.svg";
import { APP_BASE_NAME } from "../branding";
import {
  ensureClientSettingsHydrated,
  getClientSettings,
  updateClientSettings,
} from "../hooks/useSettings";
import { getThemeSnapshot } from "../hooks/useTheme";
import { useMacWindowFullscreen, useNativeTitlebarHeight } from "../lib/windowControlsOverlay";

/**
 * The frame every screen of both faces sits in: the light token scope (see `[data-customer-ui]`
 * in index.css), the sidebar, and nothing of the developer app around it.
 */
export function CustomerShell(props: {
  /** For a member: they have no settings page, so the language is the browser's, not the default. */
  followBrowserLanguage: boolean;
  sidebar: ReactNode;
  children: ReactNode;
}) {
  const { followBrowserLanguage, children } = props;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- writes the saved language setting once the stored settings have loaded
  useEffect(() => {
    if (!followBrowserLanguage) return;
    let cancelled = false;
    void ensureClientSettingsHydrated().then(() => {
      if (cancelled || getClientSettings().language === SYSTEM_LANGUAGE) return;
      void updateClientSettings({ language: SYSTEM_LANGUAGE });
    });
    return () => {
      cancelled = true;
    };
  }, [followBrowserLanguage]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds the document out of dark mode while mounted: reused components style themselves with `dark:` variants, which read the class on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("dark");
    // Dialogs, menus and tooltips are drawn on the body, outside this frame; marked, it gives them the same tokens.
    document.body.toggleAttribute("data-customer-ui", true);
    // The theme hook puts the class back when the system scheme or the theme setting changes.
    const observer = new MutationObserver(() => root.classList.remove("dark"));
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => {
      observer.disconnect();
      document.body.removeAttribute("data-customer-ui");
      root.classList.toggle("dark", getThemeSnapshot().resolvedTheme === "dark");
    };
  }, []);

  // A frameless desktop window: the window buttons sit over the sidebar, whose top stays clear for
  // them; a strip along the top drags the window. Full screen hides the buttons, so nothing is kept.
  const nativeTitlebarHeight = useNativeTitlebarHeight();
  const fullscreen = useMacWindowFullscreen();
  const titlebarHeight = fullscreen ? 0 : nativeTitlebarHeight;
  return (
    <div
      data-customer-ui
      style={
        {
          "--customer-titlebar": `${titlebarHeight}px`,
          // The sidebar's top: clear of the window buttons, then its own margin.
          "--customer-sidebar-top": `calc(${titlebarHeight}px + 0.875rem)`,
        } as CSSProperties
      }
      className="flex h-dvh min-h-0 w-full overflow-hidden bg-background font-sans text-sm/[22px] text-foreground"
    >
      {titlebarHeight > 0 ? (
        <div
          aria-hidden
          // The system drags the window by its app-region whatever is drawn above it; letting
          // clicks through keeps the controls under the strip (the project's tabs) clickable.
          className="drag-region pointer-events-none fixed inset-x-0 top-0 z-10 h-(--customer-titlebar)"
        />
      ) : null}
      {props.sidebar}
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}

/** The product's own mark, as the app icons are drawn from it. */
export function BrandMark(props: { className?: string }) {
  return <img src={markUrl} alt="" className={props.className} />;
}

export function CustomerBrandName() {
  return <span className="text-(length:--customer-body) font-semibold">{APP_BASE_NAME}</span>;
}
