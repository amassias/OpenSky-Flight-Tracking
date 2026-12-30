export type FlightMode = "departure" | "arrival";
export type FlightStatus = "airborne" | "on_ground" | "completed" | "unknown";
export type MapTheme = "dark" | "light";
export type RouteSource = "opensky" | "callsign" | "flightaware" | "mixed" | "unknown";

export interface FlightAwareAirport {
  code_icao?: string | null;
  code_iata?: string | null;
  code?: string | null;
  name?: string | null;
  city?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  timezone?: string | null;
}

export interface FlightAwareDetails {
  matches_current_flight?: boolean;
  provider: "FlightAware" | string;
  queried_ident?: string | null;
  fa_flight_id?: string | null;
  ident?: string | null;
  atc_ident?: string | null;
  status?: string | null;
  airline_code?: string | null;
  airline_name?: string | null;
  origin?: FlightAwareAirport | null;
  destination?: FlightAwareAirport | null;
  route?: string | null;
  aircraft_type?: string | null;
  registration?: string | null;
  progress_percent?: number | null;
  departure_delay?: number | null;
  arrival_delay?: number | null;
  cancelled?: boolean | null;
  diverted?: boolean | null;
  position_only?: boolean | null;
  foresight_predictions_available?: boolean | null;
  scheduled_out?: string | null;
  estimated_out?: string | null;
  actual_out?: string | null;
  scheduled_off?: string | null;
  estimated_off?: string | null;
  actual_off?: string | null;
  scheduled_on?: string | null;
  estimated_on?: string | null;
  actual_on?: string | null;
  scheduled_in?: string | null;
  estimated_in?: string | null;
  actual_in?: string | null;
  gate_orig?: string | null;
  gate_dest?: string | null;
  terminal_orig?: string | null;
  terminal_dest?: string | null;
  filed_ete?: number | null;
  filed_airspeed?: number | null;
  filed_altitude?: number | null;
  ident_icao?: string | null;
  ident_iata?: string | null;
  codeshares_iata?: string[] | null;
  baggage_claim?: string | null;
  /** Statute miles, as AeroAPI publishes it. */
  route_distance?: number | null;
}

export interface Airport {
  icao: string;
  iata: string;
  name: string;
  display_name: string;
  country: string;
  region: string;
  city?: string;
  timezone?: string;
  airport_type?: string;
  scheduled_service?: boolean;
  military_designation?: boolean;
  website?: string;
  latitude: number | null;
  longitude: number | null;
  /** Search results only: how the query matched. */
  match?: "code" | "name" | "partial" | "close" | "similar";
}

export interface HealthResponse {
  success: boolean;
  airports_loaded: number;
  credentials_configured: boolean;
  flightaware_configured?: boolean;
  live_available?: boolean;
  server_time_utc: string;
}

export interface Flight {
  icao24: string;
  callsign: string;
  airline_code?: string;
  airline_name?: string;
  departure_airport?: string | null;
  departure_airport_name?: string | null;
  arrival_airport?: string | null;
  arrival_airport_name?: string | null;
  first_seen?: number | null;
  last_seen?: number | null;
  primary_time?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  baro_altitude?: number | null;
  geo_altitude?: number | null;
  velocity?: number | null;
  true_track?: number | null;
  vertical_rate?: number | null;
  on_ground?: boolean | null;
  squawk?: string | null;
  category?: number | null;
  last_contact?: number | null;
  time_position?: number | null;
  status?: FlightStatus;
  origin_country?: string | null;
  data_source?: "opensky" | "live-nearby" | "scheduled";
  route_source?: RouteSource;
  route_provider?: string | null;
  departure_latitude?: number | null;
  departure_longitude?: number | null;
  arrival_latitude?: number | null;
  arrival_longitude?: number | null;
  registration?: string | null;
  registration_source?: "adsb" | "schedule" | null;
  aircraft_type?: string | null;
  aircraft_description?: string | null;
  aircraft_owner?: string | null;
  aircraft_year?: string | number | null;
  aircraft_category?: string | number | null;
  emergency?: string | null;
  /** True when the aircraft database marks the airframe as military. Absent means not flagged, not civil. */
  military?: boolean | null;
  nav_qnh?: number | null;
  nav_altitude_mcp?: number | null;
  nav_heading?: number | null;
  nav_modes?: string[] | null;
  messages?: number | null;
  rssi?: number | null;
  seen_seconds?: number | null;
  seen_position_seconds?: number | null;
  nic?: number | null;
  rc?: number | null;
  nac_p?: number | null;
  nac_v?: number | null;
  sil?: number | null;
  sil_type?: string | null;
  source?: string | null;
  flightaware?: FlightAwareDetails | null;
}

export interface FlightsResponse {
  success: boolean;
  airport: string;
  airport_meta: Airport;
  airport_name: string;
  mode: FlightMode;
  date: string;
  date_basis: "UTC";
  count: number;
  summary: {
    total: number;
    live_airborne: number;
    live_on_ground: number;
    unique_airlines: number;
  };
  flights: Flight[];
  generated_at: string;
  source?: "opensky" | "live-nearby" | "unavailable";
  notice?: string;
}

export interface LiveAircraft extends Flight {
  origin_country?: string;
}

/** Why the Global snapshot is stale: the OpenSky credit budget or rate limit (quota), or OpenSky failing (provider). */
export type DegradedReason = "quota" | "provider";

export interface LiveFlightsResponse {
  success: boolean;
  time: number | null;
  time_iso: string | null;
  count: number;
  states: LiveAircraft[];
  degraded?: boolean;
  notice?: string;
  provider?: "opensky" | "adsb.fi" | "adsb.lol" | string;
  credit_cost?: number;
  refresh_after_seconds?: number;
  /**
   * Global snapshot only: seconds since OpenSky last answered, as of when the server built the answer.
   * A CDN may serve the answer later, so show ages from `time`, never from this field.
   */
  age_seconds?: number;
  /** Global snapshot only: why it is degraded. */
  degraded_reason?: DegradedReason;
  coverage_tiles?: number;
  coverage_complete?: boolean;
}

export interface EmergencyFeedResponse extends LiveFlightsResponse {
  time: number;
  status: "fresh" | "delayed";
  observed_at: number;
  last_success_at: number;
  retry_after_seconds: number;
}

export interface FlightInfoResponse {
  success: boolean;
  icao24: string;
  callsign: string;
  airline_code?: string;
  airline_name?: string;
  departure_airport?: string | null;
  departure_airport_name?: string | null;
  arrival_airport?: string | null;
  arrival_airport_name?: string | null;
  first_seen?: number | null;
  last_seen?: number | null;
  first_seen_iso?: string | null;
  last_seen_iso?: string | null;
  route_source?: RouteSource;
  route_provider?: string | null;
  departure_latitude?: number | null;
  departure_longitude?: number | null;
  arrival_latitude?: number | null;
  arrival_longitude?: number | null;
  live_state?: LiveAircraft | null;
  latitude?: number | null;
  longitude?: number | null;
  baro_altitude?: number | null;
  geo_altitude?: number | null;
  velocity?: number | null;
  true_track?: number | null;
  vertical_rate?: number | null;
  on_ground?: boolean | null;
  status?: FlightStatus;
  squawk?: string | null;
  category?: number | null;
  last_contact?: number | null;
  time_position?: number | null;
  registration?: string | null;
  registration_source?: "adsb" | "schedule" | null;
  aircraft_type?: string | null;
  aircraft_description?: string | null;
  aircraft_owner?: string | null;
  aircraft_year?: string | number | null;
  aircraft_category?: string | number | null;
  emergency?: string | null;
  /** True when the aircraft database marks the airframe as military. Absent means not flagged, not civil. */
  military?: boolean | null;
  nav_qnh?: number | null;
  nav_altitude_mcp?: number | null;
  nav_heading?: number | null;
  nav_modes?: string[] | null;
  messages?: number | null;
  rssi?: number | null;
  seen_seconds?: number | null;
  seen_position_seconds?: number | null;
  nic?: number | null;
  rc?: number | null;
  nac_p?: number | null;
  nac_v?: number | null;
  sil?: number | null;
  sil_type?: string | null;
  source?: string | null;
  flightaware?: FlightAwareDetails | null;
}

export type TrackPoint = [number, number, number, number | null, number | null, boolean | null];

export interface TrackResponse {
  success: boolean;
  track: {
    icao24?: string;
    callsign?: string;
    startTime?: number;
    endTime?: number;
    path?: TrackPoint[];
    trace_kind?: "full" | "recent" | string;
    source?: string;
    emergency_events?: Array<{ code: string; callsign: string; first_seen: number; last_seen: number; ended_at: number | null }>;
  };
  path_count: number;
  message?: string;
  resolved_time?: number;
  summary?: {
    path_count: number;
    start_time?: number;
    end_time?: number;
    duration_seconds?: number | null;
    max_altitude_m?: number | null;
    min_altitude_m?: number | null;
  };
}

export interface Bounds {
  lamin: number;
  lomin: number;
  lamax: number;
  /** Continuous east edge; may exceed 180 for a date-line crossing. Provider requests split it first. */
  lomax: number;
}

export interface MetarReport {
  source?: string;
  station: string;
  station_name?: string | null;
  /** Set when the report comes from a nearby station instead of the airport itself. */
  station_distance_km?: number | null;
  observed_at?: number | null;
  raw?: string | null;
  flight_category?: "VFR" | "MVFR" | "IFR" | "LIFR" | string | null;
  wind_dir?: number | null;
  wind_variable?: boolean;
  wind_kt?: number | null;
  gust_kt?: number | null;
  visibility?: { meters: number; at_least: boolean } | null;
  cover?: string | null;
  clouds: { cover: string; base_ft: number | null }[];
  ceiling_ft?: number | null;
  temperature_c?: number | null;
  dewpoint_c?: number | null;
  qnh_hpa?: number | null;
  weather?: string | null;
  taf?: string | null;
}

export interface RunwayEnd {
  ident: string;
  heading: number | null;
  headwind_kt?: number;
  crosswind_kt?: number;
}

export interface Runway {
  ends: RunwayEnd[];
  length_ft: number | null;
  width_ft: number | null;
  surface: string | null;
  lighted: boolean;
}

export interface FaaDelay {
  category: string;
  reason?: string;
  direction?: string;
  avg?: string;
  min?: string;
  max?: string;
  trend?: string;
  end_time?: string;
  start?: string;
  reopen?: string;
}

export interface AirportConditionsResponse {
  success: boolean;
  airport: Airport & { elevation_ft?: number | null; wikipedia?: string | null };
  weather: MetarReport | null;
  runways: Runway[];
  favoured_runways: string[];
  runway_basis: "wind" | "calm" | "no-wind" | "no-geometry";
  frequencies: { type: string; description: string | null; mhz: number }[];
  /** null when the FAA feed does not cover this airport; [] when it reports nothing. */
  delays: FaaDelay[] | null;
  unavailable: string[];
  generated_at: string;
}

export interface BoardAirport {
  icao: string;
  iata?: string | null;
  name?: string | null;
  city?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export type BoardPhase = "parked" | "taxiing" | "departed" | "inbound" | "approach" | "final" | "landed";

export interface BoardFlight extends LiveAircraft {
  phase: BoardPhase;
  origin: BoardAirport | null;
  destination: BoardAirport | null;
  distance_km: number;
  route_known: boolean;
  eta?: number | null;
}

export interface AirportBoardResponse {
  success: boolean;
  airport: string;
  time: number;
  provider?: string | null;
  degraded?: boolean;
  departures: BoardFlight[];
  arrivals: BoardFlight[];
  radius_nm: number;
  aircraft_scanned: number;
  routes_pending: number;
  generated_at: string;
}

export interface AirportScheduleResponse {
  success: boolean;
  airport: string;
  direction: FlightMode | "departed";
  provider: string;
  available: boolean;
  /** Why the schedule is empty: no key, budget reached or a provider error. */
  reason?: "unconfigured" | "budget" | "error";
  stale?: boolean;
  fetched_at?: number;
  flights: FlightAwareDetails[];
}

export interface AirframeEntry {
  source: "opensky" | "faa";
  /** The ICAO24 code the airframe carried under this registration. */
  icao24: string;
  registration: string | null;
  /** "YYYY-MM" (OpenSky snapshots) or "YYYY-MM-DD" (FAA). */
  from: string | null;
  to: string | null;
  precision: "month" | "day";
  owner: string | null;
  operator: string | null;
  /** The registrant looks like a person, so no name is shown. */
  private: boolean;
  location?: string | null;
  event?: string | null;
  model?: string | null;
  current: boolean;
}

export interface AirframeRegistry {
  icao24?: string;
  registration?: string;
  type?: string;
  type_code?: string;
  manufacturer?: string;
  owner?: string;
  owner_country?: string;
  operator_code?: string;
}

export interface AirframeHistoryResponse {
  success: boolean;
  icao24: string;
  found: boolean;
  registration: string | null;
  airframe: { manufacturer?: string; model?: string; type_code?: string; serial?: string; built?: string; engines?: string; seats?: string; country?: string };
  history: AirframeEntry[];
  linked_icao24: string[];
  snapshots: { first: string; last: string; count: number } | null;
  registry: AirframeRegistry | null;
  sources: string[];
}

export interface AircraftFlightsResponse {
  success: boolean;
  registration: string;
  provider: string;
  available: boolean;
  reason?: "unconfigured" | "budget" | "error" | "invalid";
  stale?: boolean;
  fetched_at?: number;
  flights: FlightAwareDetails[];
}

export interface AircraftLookupResponse {
  success: boolean;
  icao24: string;
  registration: string | null;
  registry: AirframeRegistry | null;
}

export interface CallsignLookupResponse {
  success: boolean;
  found: boolean;
  aircraft: LiveAircraft | null;
}

/** A map position: centre and zoom level (256 px tiles, as in shared links). */
export interface MapView {
  latitude: number;
  longitude: number;
  zoom: number;
}

export type FlightRouteResponse = Partial<Flight> & {
  success: boolean;
  callsign: string;
  departure_airport_iata?: string | null;
  departure_airport_city?: string | null;
  arrival_airport_iata?: string | null;
  arrival_airport_city?: string | null;
};

/** Usual routes beside the Global snapshot; see backend/world_routes.py. */
export interface GlobalRoutesResponse {
  time: number;
  airborne: number;
  /** Callsign to ICAO airports in order: "LFPG-KJFK". */
  routes: Record<string, string>;
  /** Out of receiver range and not due yet: icao24, callsign, route, last heard, latitude, longitude. */
  lost: [string, string, string, number, number, number][];
}
