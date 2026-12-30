export type Point = [string, number];
export type Pace = 'ahead' | 'behind' | null;
export interface Answer { q: string; a: string; href: string; pace: Pace }
export interface Series { name: string; points: Point[]; projected?: boolean }
export interface Bar { name: string; value: number }
export interface Chart {
  id: string; title: string; unit: string; source: string; series: Series[]; bars?: Bar[];
  step?: boolean; log?: boolean; area?: boolean; stack?: boolean; fromZero?: boolean; note?: string;
}
export interface Growth { perYear: number; doublingMonths: number | null; text: string }
export interface Layer {
  id: string; name: string; value: number; unit: string; label: string; asOf: string; growth: Growth | null;
  signed?: boolean; pace: Pace; headline: string; body: string; charts: Chart[];
}
export interface Lane { id: string; name: string; points: Point[]; growth: Growth; pace: Pace; source: string }
export interface Control {
  id: string; layer: string; name: string; basis: string; asOf: string; shares: [string, number][];
  source: string; url: string; reviewDue: boolean; note?: string;
}
export interface Chip {
  name: string; maker: string; watts: number; fp16: number; memory: number; bandwidth: number; cost: number; h100e: number; released: string;
}
export interface Simulator {
  chips: Chip[]; facilityRatio: number; buildUsdPerWatt: number; worldTwh: number;
  frontier: { name: string; org: string; flop: number };
}
export interface Source { id: string; name: string; url: string; license: string; fetchedAt: string; /** The newest figure in it. */ dataTo?: string | null; status: 'live' | 'cached'; gives?: string; how?: string; every?: string; pages?: string[] }
export interface Change { id: string; since: string; from: number; to: number; unit: string }
export type Region = 'us' | 'china' | 'rest';
export interface Move { name: string; from?: number | null; to: number }
export interface Cited { source: string; url: string; asOf: string }
export interface Company { name: string; domain: string; usdBn: number; asOf: string; fromBn?: number; fromDate?: string; /** Page that gives the earlier figure, when the main link does not. */ fromUrl?: string; basis: 'company' | 'reported' | 'estimate'; how?: string; url: string }
export interface Flows { asOf: string; total: number; makers: string[]; owners: { id: string; name: string; region: Region }[]; links: [string, string, number][] }
export interface Market {
  powers: { headline: string; rows: ({ name: string; note: string; source: string | null; url?: string; others?: [string, number][] } & Record<Region, number>)[] };
  abroad: { asOf: string; chips: Bar[]; all: Bar[]; use: Bar[] };
  squeeze: { asOf: string; headline: string; body: string; series: Series[]; nvidia: Record<'hbm' | 'packaging' | 'logic', number> };
  flows: Flows & { headline: string; history: Flows[] };
  labs: { asOf: string; before: string; rows: Move[] };
  usage: { month: string; headline: string; rows: Move[] };
  domains: Cited & { headline: string; note: string; totalBn: number; previousBn: number; domains: [string, number, number][]; incumbentLed: string[] };
  openings: { title: string; text: string }[];
  openModels: { asOf: string; downloads: number; labs: number; shares: [string, number][] };
  labRevenue: { name: string; from: number | null; fromDate: string | null; to: number; asOf: string }[];
  companiesLeftOut: string;
  modelShare: Cited & { basis: string; previous: string; now: string; othersNote: string; shares: [string, number, number][]; openShare: number; chinaShareOfOpen: number };
  vc: Cited & { period: string; totalBn: number; aiBn: number; aiShare: number; physicalUrl: string; physicalBn: number; physicalPreviousBn: number };
  companies: Company[];
  startups: { now: string; before: string; companies: number; rows: Move[] };
  developers: { asOf: string; models: Tool[]; rows: Tool[] };
}
export interface Gap { name: string; demand: number; before: number; now: number; founders: number; from: number; to: number; /** Too few startups in the earlier year for the change to mean much. */ few: boolean }
interface Finding { headline: string; body: string }
export interface Story {
  race: Finding & { chips: { us: number; china: number }; power: { us: number; china: number } };
  use: Finding & { period: string; countries: [string, string, number][] };
  wall: Finding & { now: number; limit: number; years: number | null; range: number[]; series: Series[] };
  price: Finding & { cheaper: number; since: string; spend: number; spendBn: [number, number] };
  gap: Finding & { before: string; now: string; rows: Gap[] };
}
export interface Hub { place: string; iso3: string; lat: number; lon: number; who: string; kind: string; url: string }
export interface Robots {
  headline: string; body: string; source: string; url: string; installsUrl: string; densityUrl: string; rounded: string[]; year: string; world: number; stock: number; worldDensity: number; chinaShare: number;
  installs: [string, string, number][]; density: [string, number][]; hubs: Hub[]; models: Point[]; modelsTotal: number;
}
export interface Cluster { name: string; iso3: string; country: string; h100e: number; owner: string; since: string; likely: boolean; lat: number | null; lon: number | null }
export interface Bundle {
  designers: Designers; robots: Robots; clusters: Cluster[]; campusSteps: Record<string, Point[]>; campusDue: Record<string, Point>;
  story: Story;
  market: Market;
  generatedAt: string; base: string; headline: string; answers: Answer[]; electricity: { year: string; twh: Record<string, number>; asOf: Record<string, string>; world: Record<string, number>; history: Record<string, Record<string, number>> }; divergence: Lane[]; layers: Layer[]; control: Control[];
  simulator: Simulator; sources: Source[]; changes: Change[];
}

/** Installs in 28 days from npm (js) and PyPI (py). */
export interface Tool { name: string; js: number; py: number }

/** In-house and other AI chips that no public estimate sizes. */
export interface Designers {
  asOf: string; reviewDue: boolean; counted: [string, string][]; leftOut: string;
  rows: { who: string; chip: string; stage: 'running' | 'planned' | 'design'; text: string; asOf: string; source: string; url: string }[];
}
