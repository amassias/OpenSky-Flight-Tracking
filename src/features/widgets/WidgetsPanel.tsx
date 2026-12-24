import { Switch } from "../../shared/components/Switch";
import { useT } from "../../shared/i18n";
import { WIDGETS, WIDGET_TITLES, shownWidgets, type WidgetPreferences } from "./widgetCatalogue";

export function WidgetsPanel({ preferences, onChange }: { preferences: WidgetPreferences; onChange: (preferences: WidgetPreferences) => void }) {
  const t = useT();
  const shown = shownWidgets(preferences);
  return <>{WIDGETS.map((id) => <Switch key={id} label={t(WIDGET_TITLES[id])} checked={shown.includes(id)} onChange={(on) => onChange({ ...preferences, [id]: on })} />)}</>;
}
