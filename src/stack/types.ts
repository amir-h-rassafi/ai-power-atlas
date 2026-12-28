export type Point = [string, number];
export type Pace = 'ahead' | 'behind' | null;
export interface Answer { q: string; a: string; href: string; pace: Pace }
export interface Series { name: string; points: Point[]; projected?: boolean }
export interface Bar { name: string; value: number }
export interface Chart {
  id: string; title: string; unit: string; source: string; series: Series[]; bars?: Bar[];
  step?: boolean; log?: boolean; area?: boolean; stack?: boolean; fromZero?: boolean;
}
export interface Growth { perYear: number; doublingMonths: number | null; text: string }
export interface Layer {
  id: string; name: string; value: number; unit: string; label: string; asOf: string; growth: Growth | null;
  signed?: boolean; pace: Pace; headline: string; body: string; charts: Chart[];
}
export interface Lane { id: string; name: string; points: Point[]; growth: Growth; pace: Pace; source: string }
export interface Control {
  id: string; layer: string; name: string; basis: string; asOf: string; shares: [string, number][];
  source: string; url: string; reviewDue: boolean;
}
export interface Chip {
  name: string; maker: string; watts: number; fp16: number; memory: number; bandwidth: number; cost: number; h100e: number; released: string;
}
export interface Simulator {
  chips: Chip[]; facilityRatio: number; buildUsdPerWatt: number; worldTwh: number;
  frontier: { name: string; org: string; flop: number };
}
export interface Source { id: string; name: string; url: string; license: string; fetchedAt: string; status: 'live' | 'cached' }
export interface Change { id: string; since: string; from: number; to: number; unit: string }
export type Region = 'us' | 'china' | 'rest';
export interface Move { name: string; from?: number | null; to: number }
export interface Cited { source: string; url: string; asOf: string }
export interface Company { name: string; domain: string; usdBn: number; asOf: string; fromBn?: number; fromDate?: string; basis: 'company' | 'reported'; url: string }
export interface Market {
  powers: { headline: string; rows: ({ name: string; note: string; source: string | null; url?: string } & Record<Region, number>)[] };
  abroad: { asOf: string; chips: Bar[]; all: Bar[]; use: Bar[] };
  squeeze: { asOf: string; headline: string; body: string; series: Series[]; nvidia: Record<'hbm' | 'packaging' | 'logic', number> };
  flows: { asOf: string; total: number; headline: string; makers: string[]; owners: { id: string; name: string; region: Region }[]; links: [string, string, number][] };
  labs: { asOf: string; before: string; rows: Move[] };
  usage: { month: string; headline: string; rows: Move[] };
  domains: Cited & { headline: string; note: string; totalBn: number; previousBn: number; domains: [string, number, number][]; incumbentLed: string[] };
  openings: { title: string; text: string }[];
  modelShare: Cited & { shares: [string, number, number][]; openShare: number; chinaShareOfOpen: number };
  vc: Cited & { period: string; totalBn: number; aiBn: number; aiShare: number; physicalUrl: string; physicalBn: number; physicalPreviousBn: number };
  companies: Company[];
  startups: { now: string; before: string; companies: number; rows: Move[] };
  developers: { asOf: string; rows: Move[] };
}
export interface Gap { name: string; demand: number; before: number; now: number; founders: number }
interface Finding { headline: string; body: string }
export interface Story {
  race: Finding & { chips: { us: number; china: number }; power: { us: number; china: number } };
  use: Finding & { countries: [string, string, number][] };
  wall: Finding & { now: number; limit: number; years: number | null; series: Series[] };
  price: Finding & { cheaper: number; since: string; spend: number };
  gap: Finding & { before: string; now: string; rows: Gap[] };
}
export interface Bundle {
  story: Story;
  market: Market;
  generatedAt: string; base: string; headline: string; answers: Answer[]; electricity: { year: string; twh: Record<string, number> }; divergence: Lane[]; layers: Layer[]; control: Control[];
  simulator: Simulator; sources: Source[]; changes: Change[];
}
