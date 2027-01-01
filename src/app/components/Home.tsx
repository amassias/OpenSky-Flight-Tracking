import { useLayoutEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { LiveValue } from "../../shared/components/LiveValue";
import { ChevronDown, MapPin, Navigation, Search } from "../../shared/components/icons";
import { useT, type TranslationKey } from "../../shared/i18n";
import { THUMB_SPRING } from "../../shared/springs";
import BlurText from "../../vendor/react-bits/BlurText";
import "./home.css";

/** Where the visitor goes from the home page. */
export type HomeExit = "map" | "search" | "airport" | "above" | "tour";

const STARTS = [
  { exit: "search", icon: Search, title: "home.search.title", body: "home.search.body" },
  { exit: "airport", icon: MapPin, title: "home.airport.title", body: "home.airport.body" },
  { exit: "above", icon: Navigation, title: "home.above.title", body: "home.above.body" },
] as const satisfies ReadonlyArray<{ exit: HomeExit; icon: typeof Search; title: TranslationKey; body: TranslationKey }>;

interface HomeProps {
  /** Aircraft the map shows behind the page; null until the feed has answered or while it is late. */
  aircraft: number | null;
  leaving: boolean;
  onLeave: (exit: HomeExit) => void;
}

/** The first screen: what SkyTrace is, beside the live map it opens on. */
export function Home({ aircraft, leaving, onLeave }: HomeProps) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const enter = useRef<HTMLButtonElement>(null);
  const reducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState<HomeExit | null>(null);

  /** React replays effects in development, sometimes after the visitor has left: the page must not open again then. */
  const left = useRef(false);

  // The browser's own modal: the interface behind is out of reach.
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element || element.open || left.current) return;
    if (element.showModal) element.showModal(); else element.setAttribute("open", "");
    enter.current?.focus();
  }, []);

  function leave(exit: HomeExit) {
    if (left.current) return;
    left.current = true;
    dialog.current?.close?.();
    onLeave(exit);
  }

  return (
    <dialog ref={dialog} className={`home ${leaving ? "is-leaving" : ""}`} aria-labelledby="home-title"
      onCancel={event => { event.preventDefault(); leave("map"); }}
      onKeyDown={event => event.stopPropagation()}
      // The map beside the page is the way in as well.
      onClick={event => { if (event.target === event.currentTarget) leave("map"); }}>
      <div className="home-panel">
        <div className="home-brand"><img src="/favicon.svg" width="30" height="30" alt="" /><strong>SkyTrace</strong></div>
        <div className="home-intro">
          <h1 id="home-title"><BlurText text={t("home.title")} trigger="load" direction="bottom" delay={60} distance={28} blur={8} /></h1>
          <p>{t("home.body")}</p>
          <div className="home-actions">
            <button type="button" ref={enter} className="home-enter" onClick={() => leave("map")}>{t("home.enter")}</button>
            <button type="button" className="home-tour" onClick={() => leave("tour")}>{t("tour.begin")}</button>
          </div>
          <p className="home-live">{aircraft ? <LiveValue text={t("home.live", { count: aircraft })} value={aircraft} /> : t("home.waiting")}</p>
        </div>
        <ul className="home-starts" onPointerLeave={() => setHovered(null)}>
          {STARTS.map(({ exit, icon: Icon, title, body }) => (
            <li key={exit}>
              <button type="button" onClick={() => leave(exit)} onPointerEnter={() => setHovered(exit)} onFocus={() => setHovered(exit)} onBlur={() => setHovered(null)}>
                {hovered === exit && <motion.span layoutId={reducedMotion ? undefined : "home-start"} className="home-start-light" transition={THUMB_SPRING} />}
                <Icon size={18} />
                <span><strong>{t(title)}</strong><small>{t(body)}</small></span>
                <ChevronDown size={14} className="home-start-arrow" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}
