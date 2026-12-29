export type PowerDriver =
  | 'ALL'
  | 'COMPUTE_INFRA'
  | 'ENERGY_GRID'
  | 'MODEL_RESEARCH'
  | 'STRATEGIC_POLICY'
  | 'TRENDING_USE_CASES';

export interface QuarterMeta {
  key: 'h1_2025' | 'h2_2025' | 'q1_2026' | 'q2_2026';
  label: string;
}

export interface CountryProfileProps {
  iso3: string;
  name: string;
  adoption_h1_2025: number | null;
  adoption_h2_2025: number | null;
  adoption_q1_2026: number | null;
  adoption_q2_2026: number | null;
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
  powerMw: number;
  h100e: number | null;
  capexUsdB: number | null;
  operator: string;
  users?: string;
  chipTypes?: string;
  energyPartners?: string;
  powerSource?: string;
  cooling?: string;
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
  countryIso: string;
  city: string;
  lat: number;
  lon: number;
  event_ts: string;
  as_of_ts: string;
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
  stats: {
    adoptionEconomies: number;
    epochCampuses: number;
    strategicNodes: number;
    totalTrackedMw: number;
    recentEvents: number;
  };
  topAdoption: CountryProfileProps[];
  topCompute: CountryProfileProps[];
  countries: CountryProfileProps[];
  events: ShiftEvent[];
  watchlist: WatchlistItem[];
}
