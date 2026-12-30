import { useLanguage } from "../../shared/i18n";
import { useNow } from "../../shared/hooks/useNow";
import type { LiveAircraft } from "../../shared/types";
import { relativeAge } from "../airports/airportLive";

const CURRENT_SECONDS = 120;

/** Tells how long ago an aircraft was observed, or null while that is recent. */
export function useEmergencyAge() {
  const language = useLanguage();
  const now = useNow(10_000);
  return (aircraft: LiveAircraft) => {
    const seen = aircraft.time_position ?? aircraft.last_contact;
    return seen == null || now / 1000 - seen <= CURRENT_SECONDS ? null : relativeAge(seen, now, language);
  };
}
