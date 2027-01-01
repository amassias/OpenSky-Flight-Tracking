import { Suspense, useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type ComponentType, type ReactNode } from "react";
import { AnimatePresence, motion, useIsPresent, useMotionValue } from "motion/react";
import { DockIcon } from "./DockIcon";
import { PanelBoundary } from "../../../shared/components/PanelBoundary";
import { X } from "../../../shared/components/icons";
import type { IconProps } from "../../../shared/components/Icon";
import { useT } from "../../../shared/i18n";
import { LEAVE, POPOVER_SPRING, THUMB_SPRING } from "../../../shared/springs";

export type DockMenu = "Jet" | "Settings" | "Weather" | "Filters" | "Widgets";
/** One map menu is open at a time, the nearby-airports list included. */
export type MapMenu = DockMenu | "Nearby" | null;

interface DockEntry { label: string; icon: ComponentType<IconProps>; count?: number }
export type DockItem =
  | (DockEntry & { id: DockMenu; panel: ReactNode })
  | (DockEntry & { id: string; pressed: boolean; onPress: () => void });

interface MapDockProps { items: readonly DockItem[]; menu: MapMenu; onMenuChange: (menu: MapMenu) => void }

// AnimatePresence keeps the previous panel mounted during its exit.
function DockPanel(props: ComponentProps<typeof motion.div>) {
  const present = useIsPresent();
  const panel = useRef<HTMLDivElement>(null);
  // It grows out of the icon that opened it, and goes back there.
  useLayoutEffect(() => {
    const element = panel.current;
    const trigger = element?.parentElement?.querySelector('.dock-bar > [aria-expanded="true"]');
    if (!element?.offsetParent || !trigger) return;
    const left = element.offsetParent.getBoundingClientRect().left + element.offsetLeft;
    const { left: triggerLeft, width } = trigger.getBoundingClientRect();
    element.style.transformOrigin = `${Math.round(triggerLeft + width / 2 - left)}px 100%`;
  }, []);
  return <motion.div {...props} ref={panel} inert={!present} />;
}

/** The bar at the bottom of the map. An item opens its panel above the bar, or acts at once. */
export function MapDock({ items, menu, onMenuChange }: MapDockProps) {
  const t = useT();
  const id = useId();
  const [lastFocused, setLastFocused] = useState<string>();
  const tabStop = items.find(item => item.id === lastFocused)?.id ?? items[0]?.id;

  function navigate(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    let next: number;
    switch (event.key) {
      case "Home": next = 0; break;
      case "End": next = items.length - 1; break;
      case "ArrowLeft": next = (index + items.length - 1) % items.length; break;
      case "ArrowRight": next = (index + 1) % items.length; break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus();
  }

  /** Where the mouse is over the bar; far away when it is not there. */
  const pointerX = useMotionValue(Number.POSITIVE_INFINITY);
  const root = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const keyboardOpen = useRef(false);
  const open = items.find((item) => "panel" in item && item.id === menu);
  const openId = open?.id;
  const panelId = id + "-" + openId;

  useEffect(() => {
    if (!openId) return;
    if (keyboardOpen.current) closeButton.current?.focus();
    keyboardOpen.current = false;
    const focusTrigger = () => root.current?.querySelector<HTMLElement>('.dock-bar > [aria-expanded="true"]')?.focus();
    function dismiss(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) onMenuChange(null);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
      event.stopPropagation();
      focusTrigger();
      onMenuChange(null);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape, true);
    };
  }, [openId, onMenuChange]);

  return (
    <div className="map-dock" ref={root}>
      <AnimatePresence mode="popLayout" initial={false}>
        {open && "panel" in open && (
          <DockPanel key={open.id} id={panelId} className="dock-popover" role="group" aria-label={open.label}
            initial={{ opacity: 0, y: 14, scale: 0.86 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.94, pointerEvents: "none", transition: LEAVE }} transition={POPOVER_SPRING}>
            <header className="map-menu-header">
              <strong>{open.label}</strong>
              <button ref={closeButton} type="button" className="icon-button" aria-label={t("toolbar.close", { name: open.label })}
                onClick={() => { root.current?.querySelector<HTMLElement>('.dock-bar > [aria-expanded="true"]')?.focus(); onMenuChange(null); }}><X size={15} /></button>
            </header>
            <div className="dock-popover-body"><PanelBoundary label={open.label} resetKey={open.id}><Suspense fallback={<span role="status" className="conditions-note">{t("toolbar.loading", { name: open.label })}</span>}>{open.panel}</Suspense></PanelBoundary></div>
          </DockPanel>
        )}
      </AnimatePresence>
      <div className="dock-bar" role="toolbar" aria-label={t("toolbar.aria")}
        onPointerMove={event => { if (event.pointerType === "mouse") pointerX.set(event.clientX); }}
        onPointerLeave={() => pointerX.set(Number.POSITIVE_INFINITY)}>
        {items.map((item, index) => {
          const active = "panel" in item ? item.id === menu : item.pressed;
          const state = "panel" in item ? { "aria-expanded": active, "aria-controls": active ? panelId : undefined } : { "aria-pressed": active };
          return (
            <button key={item.id} type="button" className={[(active ? "active" : ""), item.id === "Jet" ? "jet-trigger" : ""].join(" ").trim()} {...state}
              tabIndex={item.id === tabStop ? 0 : -1}
              onFocus={() => setLastFocused(item.id)}
              onKeyDown={(event) => navigate(event, index)}
              onClick={(event) => {
                setLastFocused(item.id);
                if ("panel" in item) {
                  keyboardOpen.current = !active && event.detail === 0;
                  onMenuChange(active ? null : item.id);
                } else {
                  item.onPress();
                }
              }}>
              {active && <motion.span layoutId="dock-thumb" className="dock-thumb" transition={THUMB_SPRING} />}
              <DockIcon pointerX={pointerX}><item.icon size={17} /></DockIcon>
              <span>{item.label}</span>
              {Boolean(item.count) && <b key={item.count} className="dock-count">{item.count}</b>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
