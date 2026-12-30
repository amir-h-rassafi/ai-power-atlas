/** What each page draws on the map. The map itself is the kit's (../map.ts); this file only turns data into scenes. */
import type { FeatureCollection, Point as GeoPoint } from 'geojson';
import { createMap, middle, readWorld, type Call, type LngLat, type Mark, type Scene, type Thread } from '../map';
import { ownerName } from '../names';
import { quartersOf } from '../quarters';
import { REGIONS, toneOf } from '../regions';
import { el, fmt } from './chart';
import { createTime, type Period } from './time';
import { createTour, type Stop } from './tour';
import type { Bundle, Cluster } from './types';

export interface Place { iso3: string; name: string; adoption: number | null; adoptionPeriod: string; before: number | null; beforePeriod: string; mw: number; sites: number; twh: number | null; twhYear: string; chips: number | null }
interface Site { id: string; name: string; iso3: string; mw: number; owner: string; type: string; at: LngLat; kind: 'campus' | 'factory' | 'power' }
interface NewsItem { title: string; excerpt: string; sourceName: string; sourceUrl: string; city: string; lat: number | null; lon: number | null; event_ts: string }
type Metric = 'adoption' | 'chips' | 'mw' | 'twh';
interface View { scene: Scene; label: string; low: string; marks: string[]; note: string }
/** What the map measures at one moment. */
interface Moment { period: Period; date: string; read: (iso: string) => number | null }
export interface Stage { show(id: string): void }

const EU = 'AUT BEL BGR HRV CYP CZE DNK EST FIN FRA DEU GRC HUN IRL ITA LVA LTU LUX MLT NLD POL PRT ROU SVK SVN ESP SWE'.split(' ');
const ALIAS: Record<string, string> = { 'Republic of Serbia': 'Serbia', 'The Bahamas': 'Bahamas', 'East Timor': 'Timor-Leste', eSwatini: 'Eswatini', 'United Republic of Tanzania': 'Tanzania' };
const TAIWAN: LngLat = [121, 23.7];
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const power = (mw: number): string => (mw >= 1000 ? `${fmt(mw / 1000)} GW` : `${fmt(mw)} MW`);
const log = (v: number, lo: number, hi: number): number => Math.max(0.02, Math.min(1, Math.log(v / lo) / Math.log(hi / lo)));
const disc = (mw: number): number => Math.max(2.4, Math.sqrt(mw) / 3.6);

const METRICS: Record<Metric, { label: string; low: string; show: (v: number) => string; weight: (v: number) => number; note: string }> = {
  adoption: { label: 'AI use', low: 'Fewer people using AI', show: (v) => `${fmt(v)}%`, weight: (v) => v / 70, note: 'Share of working-age people using generative AI. Microsoft AI Economy Institute.' },
  chips: { label: 'AI chips', low: 'Fewer AI chips', show: fmt, weight: (v) => log(v, 300, 2e7), note: 'H100-equivalents received since 2022, log scale. The source gives the European Union one total, not split by country, and has no figure for Taiwan. Epoch AI; figures outside the US are rough.' },
  mw: { label: 'AI campuses', low: 'Less campus power', show: (v) => `${power(v)} of IT power`, weight: (v) => log(v, 8, 14_000), note: 'IT power of tracked AI campuses, log scale: what reaches the computers, about three quarters of what the site draws. Epoch AI, Frontier Data Centers. Triangles are the largest other known clusters outside the US and China, to mid 2025, from Epoch AI, GPU Clusters; they are not in the totals. Running power includes many of Epoch AI\'s own estimates.' },
  twh: { label: 'Electricity', low: 'Less electricity', show: (v) => `${fmt(v)} TWh`, weight: (v) => log(v, 3, 10_600), note: 'Electricity generated in a year, log scale. Countries that have not reported the latest year show an earlier one, from 2023 on. Our World in Data.' }
};

const json = async <T>(name: string): Promise<T> => {
  const r = await fetch(`./data/${name}`);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.json() as Promise<T>;
};

export async function mountStage(b: Bundle): Promise<{ stage: Stage; places: Place[] }> {
  // The map needs only the country shapes. Without sites or news it still opens, just emptier.
  const or = <T>(empty: T) => (err: unknown): T => { console.error(err); return empty; };
  const [land, assets, atlas] = await Promise.all([json<FeatureCollection>('countries.geojson'),
    json<FeatureCollection<GeoPoint, Record<string, any>>>('assets.geojson').catch(or({ type: 'FeatureCollection' as const, features: [] })),
    json<{ events: NewsItem[] }>('atlas.json').catch(or({ events: [] as NewsItem[] }))]);
  const world = readWorld(land);
  const surveys = quartersOf(world[0]?.properties);
  const [oldest, newest] = [surveys[0], surveys[surveys.length - 1]];
  if (newest) METRICS.adoption.note = `Share of working-age people using generative AI, ${newest.label}. Microsoft AI Economy Institute.`;
  const num = (v: unknown): number | null => (typeof v === 'number' ? v : null);
  const received = new Map((b.market?.abroad?.all ?? []).map((r) => [r.name, r.value]));
  const places = new Map<string, Place>(world.map(({ properties: p }) => [p.iso3, {
    iso3: p.iso3, name: p.name, adoption: num(p.adoption_latest), adoptionPeriod: newest?.label ?? '', before: oldest && oldest !== newest ? num(p[`adoption_${oldest.key}`]) : null, beforePeriod: oldest?.label ?? '', mw: num(p.tracked_mw) ?? 0, sites: num(p.campus_count) ?? 0,
    twh: b.electricity?.twh?.[p.iso3] ?? null, twhYear: b.electricity?.asOf?.[p.iso3] === b.electricity?.year ? '' : b.electricity?.asOf?.[p.iso3] ?? '', chips: received.get(EU.includes(p.iso3) ? 'European Union' : ALIAS[p.name] ?? p.name) ?? null
  }]));
  const listed: Site[] = assets.features.filter((f) => !String(f.properties.id).startsWith('sov-')).map((f) => {
    const id = String(f.properties.id);
    return { id, name: f.properties.name, iso3: f.properties.iso3, mw: num(f.properties.powerMw) ?? 0, owner: ownerName(f.properties.operator || 'Not disclosed') + (f.properties.operatorCertainty ? `, ${f.properties.operatorCertainty}` : ''), type: f.properties.subType, at: f.geometry.coordinates as LngLat, kind: (id.startsWith('dc-') ? 'campus' : id.startsWith('fab-') ? 'factory' : 'power') as Site['kind'] };
  }).sort((x, y) => y.mw - x.mw);
  // Factories and power plants are chosen by hand and carry no size, so only campuses need one to be drawn.
  const sites = listed.filter((s) => s.kind !== 'campus' || s.mw > 0);
  const campuses = sites.filter((s) => s.kind === 'campus');
  /** Also the campuses that are announced but not running yet. */
  const everyCampus = listed.filter((s) => s.kind === 'campus');
  const spot = (iso: string): LngLat => (iso === 'USA' ? [-98, 39] : middle(world.find((c) => c.properties.iso3 === iso)!));

  const value = (iso: string, m: Metric): number | null => { const p = places.get(iso)!; return m === 'mw' ? p.mw || null : p[m]; };
  const none = (m: Metric): string => (m === 'mw' ? 'None tracked' : 'Not in the source');
  const by = (m: Metric): Pick<Scene, 'weight' | 'read'> => ({
    weight: (iso) => { const v = value(iso, m); return v === null ? null : METRICS[m].weight(v); },
    read: (iso) => { const v = value(iso, m); return [[METRICS[m].label + (m === 'chips' && EU.includes(iso) ? ', whole EU' : ''), v === null ? none(m) : METRICS[m].show(v) + (m === 'twh' && places.get(iso)!.twhYear ? ` (${places.get(iso)!.twhYear})` : '')]]; }
  });
  const mark = (s: Site, faint = false): Mark => ({
    at: s.at, r: s.kind === 'campus' ? disc(s.mw) : s.kind === 'factory' ? 6 : 6.5, shape: s.kind === 'campus' ? 'disc' : s.kind === 'factory' ? 'square' : 'ring', name: s.name, faint,
    lines: s.kind === 'factory' ? [['Type', 'Chip supply site']] : s.kind === 'power' ? [['Operator', s.owner], ['Type', s.type]] : [['Owner', s.owner], ['IT power', power(s.mw)]]
  });
  // Known clusters outside the US and China, so countries without a tracked campus are not shown as empty.
  const known = new Map<string, Cluster[]>();
  for (const c of b.clusters ?? []) known.set(c.iso3, [...(known.get(c.iso3) ?? []), c]);
  const wedges: Mark[] = (b.clusters ?? []).filter((c) => c.lat !== null || places.has(c.iso3)).map((c) => ({
    at: c.lat !== null ? [c.lon!, c.lat] : spot(c.iso3), r: 5, shape: 'wedge', name: c.name,
    lines: [['Owner', c.owner || 'Not disclosed'], ['Size', `${fmt(c.h100e)} H100-equivalents`], ['Since', c.since.slice(0, 4) + (c.likely ? ', likely' : '')], ...(c.lat === null ? [['Place', 'Country only'] as [string, string]] : [])]
  }));

  const began = new Map(wedges.map((w) => [w, (b.clusters ?? []).find((c) => c.name === w.name)!.since]));

  // Time. Each measure has its own dates, taken from its source.
  const today = b.generatedAt.slice(0, 10);
  const steps = new Map(Object.entries(b.campusSteps ?? {}));
  const sized = (name: string, when: string): number => { let v = 0; for (const [d, mw] of steps.get(name) ?? []) { if (d > when) break; v = mw; } const late = b.campusDue?.[name]; if (late && when > today && !(steps.get(name) ?? []).some(([d]) => d > today && d <= when)) v = late[1]; return v; };
  const lateNow = everyCampus.filter((s) => b.campusDue?.[s.name]);
  const moments: Record<Metric, Moment[]> = {
    adoption: surveys.map(({ key: period, label }) => {
      const key = `adoption_${period}`;
      const col = new Map(world.map(({ properties: p }) => [p.iso3, num(p[key])]));
      return { period: { label }, date: key, read: (iso) => col.get(iso) ?? null };
    }),
    chips: [{ period: { label: b.market?.abroad?.asOf ?? 'Latest' }, date: '', read: (iso) => places.get(iso)!.chips }],
    twh: Object.entries(b.electricity?.history ?? {}).map(([year, col], i, all) => ({ period: { label: year }, date: year, read: (iso) => (i === all.length - 1 ? places.get(iso)!.twh : col[iso] ?? null) })),
    mw: []
  };
  const ends = ['03-31', '06-30', '09-30', '12-31'];
  const year = +today.slice(0, 4);
  const quarters = Array.from({ length: (year - 2022) * 4 }, (_, i) => ({ date: `${2023 + Math.floor(i / 4)}-${ends[i % 4]}`, label: `Q${(i % 4) + 1} ${2023 + Math.floor(i / 4)}` })).filter((q) => q.date < today);
  const last = [...steps.values()].flat().reduce((d, [x]) => (x > d ? x : d), today);
  const years = Array.from({ length: Math.max(0, +last.slice(0, 4) - year) }, (_, i) => ({ date: `${year + 1 + i}-12-31`, label: `End of ${year + 1 + i}`, planned: true }));
  if (steps.size) moments.mw = [...quarters, { date: today, label: 'Today' }, ...years].map((q) => {
    const sums = new Map<string, number>();
    for (const s of everyCampus) sums.set(s.iso3, (sums.get(s.iso3) ?? 0) + sized(s.name, q.date));
    return { period: { label: q.label, planned: 'planned' in q }, date: q.date, read: (iso) => sums.get(iso) || null };
  });
  const latest = (m: Metric): number => Math.max(0, m === 'mw' ? moments.mw.findIndex((x) => x.date === today) : moments[m].length - 1);
  const when: Record<Metric, number> = { adoption: latest('adoption'), chips: 0, mw: latest('mw'), twh: latest('twh') };
  let before = '';
  const share = (part: number | null, whole: number): string => `${Math.round(((part ?? 0) / whole) * 100)}%`;
  /** One sentence that reads the map at this moment. */
  const readout = (m: Metric, x: Moment): string => {
    const col = [...places.keys()].map((iso) => [iso, x.read(iso)] as const).filter((r): r is readonly [string, number] => r[1] !== null);
    if (m === 'chips') return 'The source gives one running total since 2022 and no earlier figures by country, so there is nothing to play here. The Chips page shows owners by quarter.';
    if (m === 'mw') {
      const total = everyCampus.reduce((t, s) => t + sized(s.name, x.date), 0);
      const text = `${everyCampus.filter((s) => sized(s.name, x.date) > 0).length} campuses, ${power(total)} of IT power, ${share(x.read('USA'), total)} in the US.`;
      return x.period.planned ? `${text} Dashed rings are announced sizes. Later years look flat because few projects are announced that far ahead, not because building stops.` : `${text}${x.date === today && lateNow.length ? ` Another ${power(lateNow.reduce((t, s) => t + b.campusDue[s.name][1] - sized(s.name, today), 0))} at ${lateNow.length} ${lateNow.length === 1 ? 'campus' : 'campuses'} was due by now but is not confirmed, so it is not counted.` : ''} Early growth partly reflects which sites are tracked.`;
    }
    if (m === 'twh') { const total = b.electricity.world[x.date]; return `World output ${total.toLocaleString('en-US', { maximumFractionDigits: 0 })} TWh. China made ${share(x.read('CHN'), total)}, the US ${share(x.read('USA'), total)}.`; }
    const top = col.sort((p, q) => q[1] - p[1])[0];
    return `${places.get(top[0])!.name} leads at ${fmt(top[1])}%. US ${fmt(x.read('USA') ?? 0)}%, China ${fmt(x.read('CHN') ?? 0)}%.`;
  };
  const atMoment = (m: Metric): Scene => {
    const x = moments[m][when[m]];
    if (!x) return { ...by(m), marks: m === 'mw' ? [...wedges, ...campuses.map((s) => mark(s))] : [] };
    const past = before;
    const marks = m !== 'mw' ? [] : [...wedges.filter((w) => (began.get(w) ?? '') <= x.date).map((w) => ({ ...w, from: past ? w.r : 0 })),
      ...everyCampus.flatMap((s): Mark[] => {
        const [size, real, old] = [sized(s.name, x.date), x.period.planned ? sized(s.name, today) : sized(s.name, x.date), past ? sized(s.name, past < today ? past : today) : 0];
        if (!size) return [];
        return [{ ...mark(s), r: real ? disc(real) : 0, from: old ? disc(old) : 0, ...(x.period.planned && size > real ? { plan: disc(size) } : {}),
          lines: [['Owner', s.owner], ['IT power', x.period.planned ? `${real ? power(real) : 'none'} now, ${power(size)} announced` : power(size)]] }];
      })];
    before = m === 'mw' ? x.date : '';
    const late = m === 'twh' && when.twh === latest('twh');
    return { marks, weight: (iso) => { const v = x.read(iso); return v === null ? null : METRICS[m].weight(v); },
      read: (iso) => late || m === 'chips' ? by(m).read!(iso) : [[METRICS[m].label, x.read(iso) === null ? (m === 'mw' ? 'None tracked' : 'Not in the source') : METRICS[m].show(x.read(iso)!)], ['Date', x.period.label + (x.period.planned ? ', announced' : '')]] };
  };
  const split = (name: string, who: 'us' | 'china'): string => `${Math.round(b.market.powers.rows.find((r) => r.name === name)![who])}%`;
  const grip = (name: string): [string, string] => { const s = b.control.find((c) => c.name === name)!.shares[0]; return [s[0], `${Math.round(s[1])}%`]; };
  const used = (name: string): string => { const s = b.market.squeeze.series.find((x) => x.name.startsWith(name))!; return `${Math.round(s.points[s.points.length - 1][1])}%`; };
  const supply = b.market.squeeze.asOf;
  const part = `Q${Math.ceil(+supply.slice(5, 7) / 3)} ${supply.slice(0, 4)}`;
  const CHIP: LngLat = [150, 12];
  const MEM: LngLat = [160, 47];

  /** Countries at the top of a list, called out where the sea leaves room. */
  const ROOM: Record<string, LngLat> = { ARE: [48, -2], SGP: [84, -24], KOR: [160, 47], FRA: [-60, 44], IRL: [-60, 44], JPN: [150, 14], QAT: [48, -2], SAU: [48, -2], USA: [-164, 22], CHN: [150, 14], NOR: [-20, 76] };
  const callout = (iso: string, big: string, text: string): Call => ({ at: iso === 'SGP' ? [103.8, 1.35] : spot(iso), box: ROOM[iso] ?? [-40, 10], big, text, tone: toneOf(iso) });

  const rising = (p: Place): number | null => (p.adoption === null || p.before === null ? null : p.adoption - p.before);
  const views: Record<string, () => View> = {
    overview: () => {
      const [asml, euv] = grip('EUV lithography');
      const [tsmc, fab] = grip('Contract chipmaking');
      const [hynix, hbm] = grip('High-bandwidth memory');
      return {
        scene: { ...by('chips'), marks: [...wedges, ...campuses.map((s) => mark(s))], calls: [
          { at: [-98, 39], box: [-164, 33], big: split('AI campus power', 'us'), text: 'of tracked AI campus power is in the US', href: '#powers', tone: '--us' },
          { at: [5.4, 51.4], box: [-60, 44], big: euv, text: `of the machines that print advanced chips: ${asml}`, href: '#chips', tone: '--europe' },
          { at: [104, 35], box: [56, -8], big: split('Electricity', 'china'), text: 'of world electricity is made in China', href: '#powers', tone: '--china' },
          { at: [127.4, 36.6], box: MEM, big: hbm, text: `of the fastest memory: ${hynix}`, href: '#blockers', tone: '--asia' },
          { at: TAIWAN, box: CHIP, big: fab, text: `of contract chipmaking: ${tsmc}`, href: '#chips', tone: '--asia' }] },
        label: 'World map of AI chips received, with AI campuses and the places that hold the most leverage', low: METRICS.chips.low, marks: ['disc', 'wedge'], note: `${METRICS.chips.note} Triangles are the largest known clusters outside the US and China, to mid 2025.`
      };
    },
    powers: () => ({ scene: atMoment(metric), label: `World map of ${METRICS[metric].label}, ${moments[metric][when[metric]]?.period.label ?? 'latest'}`, low: METRICS[metric].low, marks: metric === 'mw' ? ['disc', ...(moments.mw[when.mw]?.period.planned ? ['plan'] : []), 'wedge'] : [], note: METRICS[metric].note }),
    blockers: () => ({
      scene: { ...by('twh'), marks: sites.filter((s) => s.kind !== 'campus').map((s) => mark(s)), calls: [
        { at: [127.4, 36.6], box: MEM, big: used('High-bandwidth'), text: `of the fastest memory went to four chip designers in ${part}`, href: '#squeeze', tone: '--asia' },
        { at: TAIWAN, box: CHIP, big: used('Advanced'), text: `of advanced chip packaging went to the same four in ${part}`, href: '#squeeze', tone: '--asia' },
        { at: [-98, 39], box: [-164, 22], big: split('Electricity', 'us'), text: `of world electricity, for ${split('AI campus power', 'us')} of AI campus power`, href: '#pace', tone: '--us' }] },
      label: 'World map of electricity generated, with chip supply sites and power sites for AI', low: METRICS.twh.low, marks: ['square', 'ring'], note: `${METRICS.twh.note} Supply and power sites are a curated selection.`
    }),
    chips: () => {
      const threads: Thread[] = b.market.abroad.all.filter((r) => r.value > 90_000).map((r): Thread | null => {
        const iso = [...places.values()].find((p) => p.name === r.name)?.iso3;
        if (!iso && r.name !== 'European Union') return null;
        return { from: TAIWAN, to: iso ? (iso === 'SGP' ? [103.8, 1.35] : spot(iso)) : [9, 50], count: Math.max(1, Math.round(r.value / 1e6)), tone: iso ? toneOf(iso) : '--europe', name: r.name, lines: [['Chips received', fmt(r.value)]] };
      }).filter((t): t is Thread => t !== null);
      return { scene: { ...by('chips'), threads, calls: [{ at: TAIWAN, box: CHIP, big: 'Taiwan', text: `${grip('Contract chipmaking')[0]} makes ${grip('Contract chipmaking')[1]} of contract chips`, href: '#control', tone: '--asia' }] },
        label: 'World map of AI chips flowing from Taiwan to the countries that receive them', low: METRICS.chips.low, marks: ['thread'],
        note: 'One thread is about 1 million H100-equivalents received since 2022; places under 1 million get one thread, under 90,000 none. Threads start in Taiwan, where most are made; real routes and factories vary. Epoch AI.' };
    },
    use: () => {
      const top = [...places.values()].filter((p) => p.adoption !== null).sort((x, y) => y.adoption! - x.adoption!);
      const us = top.findIndex((p) => p.iso3 === 'USA');
      return { scene: { ...by('adoption'), calls: [...top.slice(0, 2).map((p) => callout(p.iso3, `${fmt(p.adoption!)}%`, `use AI in ${p.iso3 === 'ARE' ? 'the UAE' : p.name}, no. ${top.indexOf(p) + 1}`)), callout('USA', `${fmt(top[us].adoption!)}%`, `use AI in the US, no. ${us + 1}`)] },
        label: 'World map of the share of people using AI', low: METRICS.adoption.low, marks: [], note: METRICS.adoption.note };
    },
    build: () => {
      const top = [...places.values()].filter((p) => rising(p) !== null).sort((x, y) => rising(y)! - rising(x)!);
      return { scene: { weight: (iso) => { const v = rising(places.get(iso)!); return v === null ? null : Math.max(0.02, v / 14); }, read: (iso) => { const v = rising(places.get(iso)!); return [['Gain since early 2025', v === null ? 'No data' : `${v > 0 ? '+' : ''}${fmt(v)} points`]]; },
        calls: top.slice(0, 3).map((p) => callout(p.iso3, `+${fmt(rising(p)!)}`, `points of AI use gained in ${p.iso3 === 'ARE' ? 'the UAE' : p.name}`)) },
      label: 'World map of where AI use is growing fastest', low: 'Slower growth in AI use', marks: [], note: `Percentage points gained in the share of people using AI, ${oldest?.label} to ${newest?.label}. Microsoft AI Economy Institute.` };
    },
    robots: () => {
      const got = new Map(b.robots.installs.map(([iso, , v]) => [iso, v]));
      const call = (iso: string, text: string): Call => callout(iso, fmt(got.get(iso)!), text);
      return { scene: { weight: (iso) => { const v = got.get(iso); return v ? log(v, 2000, 400_000) : null; },
        read: (iso) => [['New factory robots', got.has(iso) ? got.get(iso)!.toLocaleString('en-US') : 'Not published openly']],
        marks: b.robots.hubs.map((h) => ({ at: [h.lon, h.lat], r: 6, shape: 'square', name: h.who, lines: [['Makes', h.kind], ['Place', h.place]] })),
        calls: [call('CHN', `factory robots installed in China in ${b.robots.year}`), call('USA', 'installed in the US'), call('KOR', 'in South Korea, first in robots per worker')] },
      label: 'World map of new factory robots, with places where robots are made', low: 'Fewer new robots', marks: ['maker'], note: `Factory robots installed in ${b.robots.year}, log scale, for the ${got.size} countries whose figures are published openly. International Federation of Robotics. Robot makers are a curated selection.` };
    },
    layers: () => ({ scene: { ...by('twh'), marks: sites.map((s) => mark(s)) }, label: 'World map of electricity, AI campuses, chip supply sites and power sites', low: METRICS.twh.low, marks: ['disc', 'square', 'ring'], note: `${METRICS.twh.note} Campuses: Epoch AI. Supply and power sites are a curated selection.` }),
    gigawatt: () => {
      const mw = +$<HTMLInputElement>('sim-gw').value * 1000;
      const big = campuses.filter((s) => s.mw >= mw);
      return { scene: { weight: () => 0, read: (iso) => [['AI campuses', power(places.get(iso)!.mw)]], marks: [...campuses.filter((s) => s.mw < mw).map((s) => mark(s, true)), ...big.map((s) => mark(s))] },
        label: 'World map of tracked AI campuses, with those at least as large as yours in bold', low: '', marks: ['disc'], note: `${big.length ? `${big.length} of ${campuses.length}` : `None of the ${campuses.length}`} tracked campuses ${big.length === 1 ? 'runs' : 'run'} at ${fmt(mw / 1000)} GW of IT power or more; the rest are faded. Epoch AI.` };
    },
    news: () => ({ scene: { ...by('adoption'), marks: pins }, label: 'World map of recent AI news by place', low: METRICS.adoption.low, marks: ['news'], note: `Bigger pins hold more stories. Stories that name no place are only in the list. ${METRICS.adoption.note}` })
  };

  // News, grouped by place.
  const groups: NewsItem[][] = [];
  for (const e of atlas.events) {
    if (e.lat === null || e.lon === null) continue; // names no place: in the list, not on the map
    const near = groups.find(([g]) => Math.hypot(+g.lat! - +e.lat!, +g.lon! - +e.lon!) < 2);
    if (near) near.push(e); else groups.push([e]);
  }
  // Some feeds send the picture's description as the summary. Show a summary only if it shares a word with its title.
  const words = (t: string): string[] => t.toLowerCase().match(/[a-z0-9]{5,}/g) ?? [];
  const related = (e: NewsItem): boolean => { const title = new Set(words(e.title)); return words(e.excerpt ?? '').some((w) => title.has(w)); };
  const list = (items: NewsItem[], where?: string): void => {
    $('news-head').textContent = where ? `${items.length} ${items.length === 1 ? 'story' : 'stories'} from ${where}` : `${items.length} stories, newest first`;
    $('news-all').hidden = !where;
    $('news-list').replaceChildren(...[...items].sort((x, y) => y.event_ts.localeCompare(x.event_ts)).map((e) => el('article', {},
      el('h3', {}, /^https?:/.test(e.sourceUrl) ? el('a', { href: e.sourceUrl }, e.title) : e.title), ...(related(e) ? [el('p', {}, e.excerpt)] : []),
      el('p', { class: 'src' }, `${e.sourceName}, ${e.city}, ${new Date(e.event_ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`))));
  };
  const pins: Mark[] = groups.sort((x, y) => y.length - x.length).map((g) => ({
    at: [+g[0].lon!, +g[0].lat!], r: 5 + Math.sqrt(g.length) * 2.2, shape: 'news', name: g[0].city, lines: [['Stories', String(g.length)]],
    pick: () => { list(g, g[0].city); $('news-head').scrollIntoView({ block: 'center' }); }
  }));
  $('news-all').addEventListener('click', () => list(atlas.events));
  list(atlas.events);

  // Country card, on every page.
  const panel = $('place');
  const find = $<HTMLInputElement>('find');
  const all = [...places.values()].sort((x, y) => x.name.localeCompare(y.name));
  const choose = (iso: string | null, go = false): void => {
    map.pick(iso, go);
    find.value = iso ? places.get(iso)!.name : '';
    panel.hidden = !iso;
    if (!iso) return map.home();
    const p = places.get(iso)!;
    // Chips are ranked on the source's own list, where the European Union is one entry, not once per member.
    const field = (m: Metric): number[] => (m === 'chips' ? [...received.values()] : all.map((o) => value(o.iso3, m) ?? 0));
    const rank = (m: Metric): string => `no. ${1 + field(m).filter((v) => v > value(iso, m)!).length} worldwide`;
    const shut = el('button', { type: 'button', 'aria-label': 'Close' }, '×');
    shut.addEventListener('click', () => choose(null));
    const row = (m: Metric, extra = ''): HTMLElement => {
      const v = value(iso, m);
      const eu = m === 'chips' && EU.includes(iso);
      return el('div', {}, el('dt', {}, METRICS[m].label + (eu ? ', whole EU' : '')), el('dd', {}, v === null ? none(m) : METRICS[m].show(v)), ...(eu && v !== null ? [el('dd', { class: 'note' }, 'One total for all 27 members; the source does not split it by country')] : v === null ? [] : [el('dd', { class: 'note' }, extra + rank(m))]));
    };
    panel.replaceChildren(el('header', {}, el('h2', {}, p.name), shut), el('dl', {},
      row('adoption', p.before === null ? '' : `from ${fmt(p.before)}% in ${p.beforePeriod}, `), row('chips'), row('mw', `${p.sites} ${p.sites === 1 ? 'campus' : 'campuses'}, `), row('twh', p.twhYear ? `${p.twhYear} figure, ` : ''),
      ...(known.has(iso) ? [el('div', {}, el('dt', {}, 'Other known clusters'), el('dd', { class: 'note' }, known.get(iso)!.map((c) => `${c.name} (${fmt(c.h100e)} H100-equivalents)`).join('; '), '. To mid 2025.'))] : [])));
  };
  const map = createMap($('world'), world, choose);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) choose(null); });
  $('places').append(...all.map((p) => el('option', { value: p.name })));
  const lookup = (partial: boolean): void => {
    const q = find.value.trim().toLowerCase();
    const hit = q && (all.find((p) => p.name.toLowerCase() === q) ?? (partial ? all.find((p) => p.name.toLowerCase().startsWith(q)) ?? all.find((p) => p.name.toLowerCase().includes(q)) : undefined));
    if (hit) choose(hit.iso3, true); else if (!q) choose(null);
  };
  find.addEventListener('input', () => lookup(false));
  find.addEventListener('keydown', (e) => { if (e.key === 'Enter') lookup(true); });

  let metric: Metric = 'adoption';
  let current = 'overview';
  const MARKS: Record<string, string> = { disc: 'AI campus, by size', square: 'Chip supply site', ring: 'Power site', news: 'News', wedge: 'Other known cluster', plan: 'Announced size', maker: 'Robot maker', thread: 'Chips on the move' };
  const swatch = (cls: string, tone: string, text: string): HTMLElement => el('span', {}, el('i', { class: cls, style: `--tone:var(${tone})` }), text);
  const legend = (v: Pick<View, 'low' | 'marks' | 'note'>): void => {
    $('key').replaceChildren(...REGIONS.map(([tone, name]) => swatch('', tone, name)),
      ...(v.low ? [el('span', { class: 'steps' }, el('span', {}, v.low), ...[1, 2, 3, 4, 5].map((n) => el('i', { class: `weave-${n}` })), el('span', {}, 'More'))] : []),
      ...v.marks.map((m) => swatch(m === 'maker' ? 'square' : m, '--lead', MARKS[m])));
    $('map-note').textContent = v.note;
    $('stage-foot').hidden = false;
  };
  const render = (still = false): void => {
    let v: View;
    // A renamed or missing figure must cost a callout, never the map.
    try { v = views[current](); } catch (err) { console.error(err); v = { scene: by('adoption'), label: 'World map of AI use', low: METRICS.adoption.low, marks: [], note: METRICS.adoption.note }; }
    map.show(v.scene, `${v.label}. Search for a country to read its figures.`, still);
    legend(v);
    clock.hidden = current !== 'powers' || !moments[metric].length;
    if (!clock.hidden) time.set({ periods: moments[metric].map((x) => x.period), at: when[metric], latest: latest(metric), note: readout(metric, moments[metric][when[metric]]) });
  };
  const clock = $('time');
  const time = createTime(clock, 'Date shown on the map', (i) => { when[metric] = i; render(); });
  const seg = $('metrics');
  for (const key of Object.keys(METRICS) as Metric[]) {
    const button = el('button', { type: 'button', 'aria-pressed': String(key === metric) }, METRICS[key].label);
    button.addEventListener('click', () => { time.stop(); before = ''; metric = key; seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === button))); render(); });
    seg.append(button);
  }
  $('sim-gw').addEventListener('input', () => { if (current === 'gigawatt') render(true); });

  // The guided tour. Each stop reads its figure from the data; a stop whose figure is missing is left out.
  const only = (m: Metric, focus: string[], more: Partial<Scene> = {}): Scene => ({ ...by(m), focus, ...more });
  const dot = (at: LngLat, name: string): Mark => ({ at, r: 7, shape: 'square', name, lines: [] });
  const stop = (make: () => Stop): Stop[] => { try { return [make()]; } catch (err) { console.error(err); return []; } };
  const NL: LngLat = [5.4, 51.4];
  const KR: LngLat = [127.4, 36.6];
  const stops = [
    ...stop(() => { const [who, share] = grip('EUV lithography'); return { place: 'Netherlands', big: share, tone: '--europe', title: 'It starts with one machine', text: `Every advanced AI chip is printed by a machine that only ${who} makes. No other company in the world sells one.`, sight: { at: NL, zoom: 5 }, metric: 'chips', scene: only('chips', ['NLD'], { marks: [dot(NL, who)] }) }; }),
    ...stop(() => { const [who, share] = grip('Contract chipmaking'); return { place: 'Taiwan', big: share, tone: '--asia', title: 'One island makes the chips', text: `${who} earns ${share} of the world's contract chipmaking revenue. Most AI chips start their journey here.`, sight: { at: TAIWAN, zoom: 4.5 }, metric: 'chips', scene: only('chips', ['TWN'], { marks: [dot(TAIWAN, who)] }) }; }),
    ...stop(() => ({ place: 'South Korea', big: used('High-bandwidth'), tone: '--asia', title: 'The memory is almost sold out', text: `Four chip designers take ${used('High-bandwidth')} of the world's fastest memory. ${grip('High-bandwidth memory')[0]} is its biggest maker. This is the tightest limit on AI today.`, sight: { at: KR, zoom: 4.5 }, metric: 'chips', scene: only('chips', ['KOR'], { marks: [dot(KR, 'Memory')] }) })),
    ...stop(() => ({ place: 'United States', big: split('AI campus power', 'us'), tone: '--us', title: 'Most of it lands in America', text: `The US has ${split('AI campus power', 'us')} of the power running at tracked AI campuses. Each white dot is one of them.`, dots: ['disc'], note: METRICS.mw.note, sight: { at: [-96, 38], zoom: 2.8 }, metric: 'mw', scene: only('mw', ['USA'], { marks: campuses.map((s) => mark(s)) }) })),
    ...stop(() => ({ place: 'China', big: split('Electricity', 'china'), tone: '--china', title: 'China has the power, not the chips', text: `China makes ${split('Electricity', 'china')} of the world's electricity but has received about ${split('AI chips received', 'china')} of its AI chips.`, sight: { at: [104, 35], zoom: 2.8 }, metric: 'twh', scene: only('twh', ['CHN']) })),
    ...stop(() => {
      const top = all.filter((p) => p.adoption !== null).sort((x, y) => y.adoption! - x.adoption!);
      const [first, us] = [top[0], places.get('USA')!];
      const name = first.iso3 === 'ARE' ? 'the UAE' : first.name;
      return { place: first.name, big: `${fmt(first.adoption!)}%`, tone: toneOf(first.iso3), title: 'But someone else uses it most', source: { name: 'Source: Microsoft', url: b.sources.find((s) => s.id === 'microsoft')?.url ?? '#how' }, text: `Microsoft estimates that ${fmt(first.adoption!)}% of working-age people in ${name} use AI. In the US it is ${fmt(us.adoption!)}%, only no. ${top.indexOf(us) + 1} in the world.`, sight: { at: spot(first.iso3), zoom: 4 }, metric: 'adoption', scene: only('adoption', [first.iso3]) };
    })
  ];
  const tour = createTour(stops, (s) => { panel.hidden = true; map.pick(null); const m = METRICS[s.metric]; legend({ low: m.low, marks: s.dots ?? [], note: s.note ?? m.note }); map.show(s.scene, s.title, false, s.sight); }, (bare) => { const v = views[current](); legend(v); map.show(bare ? { ...v.scene, calls: [] } : v.scene, v.label, false, { at: null, zoom: 1 }); });
  let waiting = false;
  $('tour-open').addEventListener('click', () => { if (current === 'overview') tour.start(); else { waiting = true; location.hash = '#overview'; } });

  return {
    places: all,
    stage: {
      show(id) {
        if (!views[id]) return;
        // The page can be drawn again without the reader moving (a theme change, late data). Only a real move ends the tour.
        if (id !== current) tour.close();
        else if (tour.running()) return;
        time.stop(); before = '';
        current = id; choose(null); seg.hidden = id !== 'powers'; render();
        if (waiting) { waiting = false; setTimeout(tour.start); } else if (id === 'overview') tour.welcome();
      }
    }
  };
}
