import gtConfig from "../../gt.config.json";

export const DEFAULT_LOCALE = gtConfig.defaultLocale;
export const SUPPORTED_LOCALES: ReadonlyArray<string> = [DEFAULT_LOCALE, ...gtConfig.locales];

/** What an unset language preference means, as on the desktop: SuperSteward speaks Chinese first. */
export const DEFAULT_LANGUAGE_PREFERENCE = "zh";
