import type { TranslationKey } from "../../shared/i18n";

export const WIDGETS = ["traffic", "alerts", "disruptions", "airports", "bookmarks"] as const;
export type WidgetId = (typeof WIDGETS)[number];
export type WidgetPreferences = Partial<Record<WidgetId, boolean>>;
export const WIDGET_TITLES: Record<WidgetId, TranslationKey> = { traffic: "widgets.traffic", alerts: "widgets.alerts", disruptions: "widgets.disruptions", airports: "widgets.airports", bookmarks: "widgets.bookmarks" };
/** A widget is shown until it is switched off. */
export const shownWidgets = (preferences: WidgetPreferences) => WIDGETS.filter((id) => preferences[id] !== false);
