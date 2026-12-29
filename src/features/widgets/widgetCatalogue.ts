import type { TranslationKey } from "../../shared/i18n";

export const WIDGETS = ["traffic", "alerts", "airports", "bookmarks"] as const;
export type WidgetId = (typeof WIDGETS)[number];
export type WidgetPreferences = Partial<Record<WidgetId, boolean>>;
export const WIDGET_TITLES: Record<WidgetId, TranslationKey> = { traffic: "widgets.traffic", alerts: "widgets.alerts", airports: "widgets.airports", bookmarks: "widgets.bookmarks" };
/** Off until asked for: the traffic list already counts what is in view. */
const OFF_BY_DEFAULT: ReadonlySet<WidgetId> = new Set(["traffic"]);
export const shownWidgets = (preferences: WidgetPreferences) => WIDGETS.filter((id) => preferences[id] ?? !OFF_BY_DEFAULT.has(id));
