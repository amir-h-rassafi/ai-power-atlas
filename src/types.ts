export type PowerDriver =
  | 'ALL'
  | 'COMPUTE_INFRA'
  | 'ENERGY_GRID'
  | 'MODEL_RESEARCH'
  | 'STRATEGIC_POLICY'
  | 'TRENDING_USE_CASES';

export interface QuarterMeta {
  key: string;
  label: string;
}

export interface CountryProfileProps {
  iso3: string;
  name: string;
  /** One figure for each survey period, such as adoption_q2_2026. */
  [period: `adoption_${string}`]: number | null;
  adoption_latest: number | null;
  adoption_delta: number | null;
  tracked_mw: number;
  campus_count: number;
  recent_events: number;
  bottleneck: string;
  programs: string;
  caveat: string;
  tickers: string;
}

export interface AssetProps {
  id: string;
  name: string;
  assetClass: PowerDriver;
  subType: string;
  country: string;
  iso3: string | null;
  city?: string;
  /** Only campuses have these. Places chosen by hand have no sourced size or cost. */
  powerMw?: number;
  h100e?: number | null;
  capexUsdB?: number | null;
  operator: string;
  /** Epoch AI's doubt about the owner. Missing or null: confident. */
  operatorCertainty?: 'likely' | 'speculative' | null;
  users?: string;
  chipTypes?: string;
  energyPartners?: string;
  stage: string;
  tickers?: string;
  sourceUrl: string;
  notes?: string;
  timeline?: Array<{
    date: string;
    powerMw: number | null;
    h100e: number | null;
    status: string;
    /** past: Epoch recorded it. due: its date passed but it is not confirmed. planned: still ahead. */
    state?: 'past' | 'due' | 'planned';
  }>;
  statusText?: string;
  statusDate?: string;
  lat: number;
  lon: number;
}

export interface ShiftEvent {
  id: string;
  title: string;
  excerpt: string;
  sourceName: string;
  sourceUrl: string;
  powerDriver: Exclude<PowerDriver, 'ALL'>;
  trendCategory: string;
  /** Empty when the story names no place; then lat and lon are null and city is "Global". */
  countryIso: string;
  countries?: string[];
  city: string;
  lat: number | null;
  lon: number | null;
  event_ts: string;
  /** When we first saw the story. */
  as_of_ts: string;
  last_seen_ts?: string;
}

export interface WatchlistItem {
  id: string;
  title: string;
  trigger: string;
  tickers: string;
  horizon: string;
  focusIso3: string;
}

export interface AtlasSummary {
  as_of_ts: string;
  quarters: QuarterMeta[];
  deltaSince?: string;
  stats: {
    adoptionEconomies: number;
    epochCampuses: number;
    strategicNodes: number;
    totalTrackedMw: number;
    estimatedMw?: number;
    recentEvents: number;
  };
  topAdoption: CountryProfileProps[];
  topCompute: CountryProfileProps[];
  countries: CountryProfileProps[];
  events: ShiftEvent[];
  watchlist: WatchlistItem[];
}
