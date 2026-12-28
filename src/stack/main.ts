import '../kit.css';
import './style.css';
import { markTab, setupShell } from '../kit';
import { drawBars, drawChart, el, fmt, month, svg, withUnit, part } from './chart';
import { renderField, renderMatrix } from './overview';
import { renderStory } from './story';
import { marketRows, renderMarket } from './market';
import { mountStage, type Place, type Stage } from './stage';
import { weaveDefs } from '../engrave';
import type { Bundle, Chart, Chip, Layer, Pace, Series, Simulator } from './types';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
/** Pace has two colours, ahead and behind; anything else is neutral. */
const color = (pace: Pace): string => `var(--${pace ?? 'lead'})`;
/** Leader in the layer's colour, everyone else in neutral steps. */
const shades = (pace: Pace, n: number): string[] => [color(pace), 'var(--n1)', 'var(--n2)', 'var(--n3)', 'var(--n4)'].slice(0, n);
const last = (s: Series): number => s.points[s.points.length - 1][1];

function dataTable(charts: Chart[]): HTMLElement {
  const box = el('details', { class: 'data' }, el('summary', {}, 'Data table'));
  box.addEventListener('toggle', () => {
    if (box.childElementCount > 1) return;
    const wrap = el('div', { class: 'scroll' });
    for (const c of charts) {
      const table = el('table', {}, el('caption', {}, c.unit ? `${c.title} (${c.unit})` : c.title));
      if (c.bars) {
        for (const b of c.bars) table.append(el('tr', {}, el('th', { scope: 'row' }, b.name), el('td', {}, fmt(b.value))));
      } else {
        const dates = [...new Set(c.series.flatMap((s) => s.points.map((p) => p[0])))].sort().reverse();
        const maps = c.series.map((s) => new Map(s.points));
        table.append(el('tr', {}, el('th', { scope: 'col' }, 'Date'), ...c.series.map((s) => el('th', { scope: 'col' }, s.name))));
        for (const d of dates) table.append(el('tr', {}, el('th', { scope: 'row' }, d), ...maps.map((m) => el('td', {}, m.has(d) ? fmt(m.get(d)!) : ''))));
      }
      wrap.append(table);
    }
    box.append(wrap);
  });
  return box;
}

function figure(chart: Chart, layer: Layer, main: boolean, sourceName: string): HTMLElement {
  const host = el('figure', { class: main ? 'chart chart-main' : 'chart' });
  const caption = el('figcaption', {}, el('b', {}, chart.title));
  if (!chart.bars && chart.series.length === 1) caption.append(el('span', { class: 'now num' }, withUnit(last(chart.series[0]), chart.unit)));
  host.append(caption);
  if (chart.bars) {
    drawBars(host, chart, color(layer.pace));
  } else {
    const announced = chart.series.some((s) => s.projected);
    drawChart(host, chart, {
      colors: announced ? [color(layer.pace), color(layer.pace)] : shades(layer.pace, chart.series.length),
      height: main ? 400 : 150,
      endLabels: chart.series.length > 1 ? (s) => withUnit(last(s), chart.unit) : undefined
    });
  }
  host.append(el('p', { class: 'src' }, sourceName));
  return host;
}

const PACE_WORDS = { ahead: 'Racing ahead', behind: 'Falling behind' };

function headlineValue(l: Layer): string {
  if (l.unit === '$bn') return `$${fmt(l.value)}bn`;
  const n = `${l.signed && l.value > 0 ? '+' : ''}${fmt(l.value)}`;
  return l.unit === '%' ? `${n}%` : `${n} ${l.unit}`;
}

/** Shape of the layer's main series, for the closed row. */
function spark(chart: Chart, pace: Pace): SVGElement {
  const [W, H] = [150, 40];
  const main = chart.series.filter((s) => !s.projected);
  const pts = main[0].points.map(([d, v], i) => [Date.parse(d), chart.stack ? main.reduce((t, s) => t + s.points[i][1], 0) : v]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(3 + ((x - x0) / (x1 - x0)) * (W - 6)).toFixed(1)},${(H - 3 - ((y - y0) / (y1 - y0)) * (H - 6)).toFixed(1)}`).join('');
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'spark', 'aria-hidden': 'true' });
  root.append(svg('path', { d, fill: 'none', stroke: color(pace), 'stroke-width': 2, 'stroke-linejoin': 'round' }));
  return root;
}

function renderLayers(b: Bundle): void {
  const names = new Map(b.sources.map((s) => [s.id, s.name]));
  const moved = new Map(b.changes.map((c) => [c.id, c]));
  for (const layer of b.layers) {
    const g = layer.growth;
    const badge = el('span', { class: `badge ${layer.pace ?? ''}` }, !layer.pace ? '' : layer.growth ? PACE_WORDS[layer.pace] : 'Supply is tight');
    const row = el('summary', {},
      el('span', { class: 'l-name' }, layer.name, badge),
      el('span', { class: 'l-head' }, layer.headline),
      spark(layer.charts[0], layer.pace),
      el('span', { class: 'l-value' }, el('b', {}, headlineValue(layer)), el('span', {}, layer.label)));

    const c = moved.get(layer.id);
    const facts = el('p', {}, ...(g ? [el('b', {}, `Growing ${g.text}${g.doublingMonths && g.doublingMonths < 60 ? `, doubling every ${Math.round(g.doublingMonths)} months` : ''}. `)] : []),
      `${layer.body} Latest data ${month(layer.asOf)}.${c ? ` Was ${withUnit(c.from, c.unit)} on ${c.since}.` : ''}`);
    const charts = el('div', { class: 'charts' });
    const box = el('details', { id: layer.id, class: 'layer' }, row, el('div', { class: 'l-body' }, facts, charts, dataTable(layer.charts)));
    // Charts are drawn on first open; they need a visible box to measure.
    box.addEventListener('toggle', () => {
      if (box.open && !charts.childElementCount) layer.charts.forEach((ch, i) => charts.append(figure(ch, layer, i === 0, names.get(ch.source) ?? ch.source)));
    });
    $('layer-list').append(box);
  }
}

const TITLE = document.title;
let stage: Stage | null = null;

/** The page's heading sits on the map. Data tables have no map, so there it stays on the page. */
function seatHeading(id: string): void {
  const slot = $('stage-head');
  const seated = slot.firstElementChild as HTMLElement | null;
  if (seated?.dataset.page === id) return;
  if (seated) $(seated.dataset.page!).prepend(seated);
  const head = $(id).querySelector<HTMLElement>('.page-head')!;
  head.dataset.page = id;
  $('stage').hidden = id === 'data';
  if (id !== 'data') slot.append(head);
}

/** Show one page at a time; charts inside draw themselves once they have a width. */
function showPanel(id: string): void {
  document.querySelectorAll<HTMLElement>('.panel').forEach((p) => { p.hidden = p.id !== id; });
  seatHeading(id);
  markTab(id);
  stage?.show(id);
  const name = document.querySelector(`#side a[data-tab="${id}"]`)?.textContent;
  document.title = id === 'overview' || !name ? TITLE : `${name} | ${TITLE}`;
}

/** The address decides the page. '#chips' opens a page; '#compute' opens the page that holds that layer and scrolls to it. */
function route(): void {
  const target = document.getElementById(location.hash.slice(1) || 'overview');
  const panel = target?.closest<HTMLElement>('.panel') ?? $('overview');
  showPanel(panel.id);
  if (target instanceof HTMLDetailsElement) target.open = true;
  // Charts take their height as they draw, so wait two frames before scrolling to something inside the page.
  if (target && target !== panel && panel.contains(target)) requestAnimationFrame(() => requestAnimationFrame(() => target.scrollIntoView({ behavior: 'instant' })));
  else scrollTo({ top: 0, behavior: 'instant' });
}

function saveCsv(name: string, rows: (string | number | null)[][]): void {
  const cell = (v: string | number | null): string => (v === null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const link = el('a', { href: URL.createObjectURL(new Blob([rows.map((r) => r.map(cell).join(',')).join('\n')], { type: 'text/csv' })), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function renderData(b: Bundle): void {
  const source = new Map(b.sources.map((s) => [s.id, s]));
  const all = b.layers.flatMap((l) => l.charts.flatMap((c) => c.series.filter((s) => s.points.length).map((s) => ({
    layer: l.name, name: c.series.length > 1 ? `${c.title}: ${s.name}` : c.title, unit: c.unit, points: s.points, source: source.get(c.source)!, projected: !!s.projected
  }))));
  const parts = b.market.squeeze.series;
  all.push(...parts.map((p) => ({ layer: 'Blockers', name: `Share of world supply used by four AI chip designers: ${p.name}`, unit: '%', points: p.points, source: source.get('epoch_components')!, projected: false })));
  const head = ['Layer', 'Series', 'Latest', 'Date', 'Source', 'Download'];
  const table = $('data-table');
  const body = el('tbody');
  table.append(el('thead', {}, el('tr', {}, ...head.map((h) => el('th', { scope: 'col' }, h)))), body);
  const lines = all.map((s) => {
    const [d, v] = s.points[s.points.length - 1];
    const save = el('button', { type: 'button', 'aria-label': `Download ${s.name} as CSV` }, 'CSV');
    save.addEventListener('click', () => saveCsv(`${s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`, [['date', `value (${s.unit || 'index'})`], ...s.points]));
    const tr = el('tr', {}, el('td', {}, s.layer), el('td', {}, s.name), el('td', { class: 'num' }, withUnit(v, s.unit)),
      el('td', { class: 'num' }, `${month(d)}${s.projected ? ' (announced)' : ''}`), el('td', {}, el('a', { href: s.source.url }, s.source.name)), el('td', {}, save));
    body.append(tr);
    return { tr, text: `${s.layer} ${s.name} ${s.source.name}`.toLowerCase() };
  });
  const box = $<HTMLInputElement>('data-find');
  box.addEventListener('input', () => {
    const words = box.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const l of lines) { l.tr.hidden = !words.every((w) => l.text.includes(w)); shown += l.tr.hidden ? 0 : 1; }
    $('data-none').hidden = shown > 0;
  });
  $('dl-market').addEventListener('click', () => saveCsv('ai-power-atlas-market.csv', marketRows(b)));
  $('dl-series').addEventListener('click', () => saveCsv('ai-power-atlas-series.csv',
    [['layer', 'series', 'unit', 'date', 'value', 'announced', 'source'], ...all.flatMap((s) => s.points.map(([d, v]) => [s.layer, s.name, s.unit, d, v, String(s.projected), s.source.name]))]));
}

function offerCountries(places: Place[], year: string): void {
  $('dl-countries').addEventListener('click', () => saveCsv('ai-power-atlas-countries.csv',
    [['iso3', 'country', 'ai_use_pct_q2_2026', 'ai_use_pct_h1_2025', 'campus_it_mw', 'campuses', `electricity_twh_${year}`],
      ...places.map((p) => [p.iso3, p.name, p.adoption, p.before, p.mw, p.sites, p.twh])]));
}

function renderControl(b: Bundle): void {
  const layerName = new Map(b.layers.map((l) => [l.id, l.name]));
  for (const c of b.control) {
    const bar = el('div', { class: 'share' });
    const legend = el('p', { class: 'share-names' });
    c.shares.forEach(([name, v], i) => {
      const seg = el('i');
      seg.style.width = `${v}%`;
      seg.style.background = i === 0 ? 'var(--lead)' : `var(--n${i + 1})`;
      bar.append(seg);
      legend.append(el(i === 0 ? 'b' : 'span', {}, `${name} ${fmt(v)}%`));
    });
    $('control-list').append(el('div', { class: 'control-row' },
      el('div', {}, el('h3', {}, c.name), el('p', { class: 'src' }, layerName.get(c.layer) ?? '')),
      el('div', {}, bar, legend),
      el('p', { class: 'src' }, `${c.basis}. `, el('a', { href: c.url }, c.source), c.reviewDue ? ' Due for review.' : '')));
  }
}

interface Campus { chips: number; days: number; usd: number; hbm: number; twh: number }

/** One campus full of one chip. */
function campus(sim: Simulator, chip: Chip, gw: number, server: number, use: number): Campus {
  const wattsEach = chip.watts * server * sim.facilityRatio;
  const chips = (gw * 1e9) / wattsEach;
  return {
    chips,
    days: sim.frontier.flop / (chips * chip.fp16 * use) / 86_400,
    usd: chips * chip.cost + gw * 1e9 * sim.buildUsdPerWatt,
    hbm: chips * chip.memory,
    twh: gw * 8.76
  };
}

function levers(sim: Simulator, chip: Chip, server: number): { name: string; power: number; money: number }[] {
  // Output per watt and output per dollar for one chip; a 10% change in each input moves them differently.
  const perWatt = (speed: number, srv: number): number => speed / (chip.watts * srv * sim.facilityRatio);
  const perUsd = (speed: number, srv: number, price: number, shell: number): number =>
    speed / (chip.cost * price + chip.watts * srv * sim.facilityRatio * sim.buildUsdPerWatt * shell);
  const [w0, d0] = [perWatt(1, server), perUsd(1, server, 1, 1)];
  const gain = (v: number, base: number): number => (v / base - 1) * 100;
  return [
    { name: 'Faster chips, same watts and price', power: gain(perWatt(1.1, server), w0), money: gain(perUsd(1.1, server, 1, 1), d0) },
    { name: 'Better utilisation (network, storage, software)', power: gain(perWatt(1.1, server), w0), money: gain(perUsd(1.1, server, 1, 1), d0) },
    { name: 'Less server overhead', power: gain(perWatt(1, server * 0.9), w0), money: gain(perUsd(1, server * 0.9, 1, 1), d0) },
    { name: 'Cheaper chips', power: 0, money: gain(perUsd(1, server, 0.9, 1), d0) },
    { name: 'Cheaper buildings and power gear', power: 0, money: gain(perUsd(1, server, 1, 0.9), d0) }
  ];
}

function renderSimulator(sim: Simulator): void {
  const select = $<HTMLSelectElement>('sim-chip');
  for (const c of sim.chips) select.append(el('option', { value: c.name }, `${c.maker} ${c.name}`));
  select.value = sim.chips.some((c) => c.name === 'B300') ? 'B300' : sim.chips[sim.chips.length - 1].name;
  $('sim-note').textContent = `Site power is ${sim.facilityRatio}× IT power and buildings cost $${sim.buildUsdPerWatt} per watt, the medians across Epoch's tracked campuses. Server overhead and utilisation are assumptions you can change. Cost covers chips and buildings, not servers or networking.`;

  const update = (): void => {
    const chip = sim.chips.find((c) => c.name === select.value)!;
    const read = (id: string): number => +$<HTMLInputElement>(id).value;
    const [gw, server, use] = [read('sim-gw'), read('sim-server'), read('sim-use') / 100];
    $('out-gw').textContent = `${gw} GW`;
    $('out-server').textContent = `${server.toFixed(2)}×`;
    $('out-use').textContent = `${Math.round(use * 100)}%`;
    const r = campus(sim, chip, gw, server, use);
    const facts: [string, string][] = [
      [fmt(r.chips), `${chip.name} accelerators`],
      [`$${fmt(r.usd / 1e9)}bn`, 'chips and buildings'],
      [r.days < 1 ? `${fmt(r.days * 24)} hours` : `${fmt(r.days)} days`, `to repeat the largest known training run (${sim.frontier.name})`],
      [`${fmt(r.hbm / 1e15)} PB`, 'of high-bandwidth memory'],
      [`${fmt(r.twh)} TWh`, `a year at full load, ${fmt((r.twh / sim.worldTwh) * 100)}% of world electricity`]
    ];
    $('sim-out').replaceChildren(...facts.map(([v, k]) => el('div', {}, el('dt', {}, k), el('dd', {}, v))));

    const rows = levers(sim, chip, server);
    const max = Math.max(...rows.flatMap((x) => [x.power, x.money]));
    const table = el('div', { class: 'levers' },
      el('p', { class: 'sim-key' }, el('span', { class: 'k-power' }, 'Power is the limit'), el('span', { class: 'k-money' }, 'Money is the limit')));
    for (const row of rows) {
      const bars = el('div', { class: 'lever-bars' });
      for (const kind of ['power', 'money'] as const) {
        const fill = el('i', { class: `k-${kind}` });
        fill.style.width = `${(row[kind] / max) * 100}%`;
        bars.append(el('div', { class: 'track' }, fill), el('span', { class: 'num' }, row[kind] < 0.05 ? 'nothing' : `+${row[kind].toFixed(1)}%`));
      }
      table.append(el('div', { class: 'lever' }, el('span', {}, row.name), bars));
    }
    $('sim-levers').replaceChildren(table);
  };
  $('sim-form').addEventListener('input', update);
  $('sim-form').addEventListener('submit', (e) => e.preventDefault());
  update();
}

function renderSources(b: Bundle): void {
  const table = $('source-table');
  table.append(el('tr', {}, ...['Source', 'Fetched', 'State', 'Licence'].map((h) => el('th', { scope: 'col' }, h))));
  for (const s of b.sources) {
    table.append(el('tr', {}, el('td', {}, el('a', { href: s.url }, s.name)), el('td', { class: 'num' }, s.fetchedAt.slice(0, 10)),
      el('td', {}, el('span', { class: `state ${s.status}` }, s.status === 'live' ? 'Live' : 'Last good copy')), el('td', {}, s.license)));
  }
  const age = (Date.now() - Date.parse(b.generatedAt)) / 86_400_000;
  $('built').textContent = !b.generatedAt ? '' : `Built ${new Date(b.generatedAt ?? 0).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' })} UTC.${age > 3 ? ' The daily rebuild has not run for several days.' : ''}`;
}

async function start(): Promise<void> {
  setupShell('index');
  const reply = await fetch('./data/stack.json');
  if (!reply.ok) throw new Error(`stack.json: ${reply.status}`);
  const b = (await reply.json()) as Bundle;
  $('headline').textContent = b.headline;

  part('divergence', () => {
    const lanes: Chart = {
      id: 'divergence', title: 'Growth of each layer since March 2024', unit: '×', source: '', log: true,
      series: b.divergence.map((d) => ({ name: d.name, points: d.points }))
    };
    drawChart($('divergence'), lanes, {
      colors: b.divergence.map((d) => color(d.pace)),
      height: 440,
      endLabels: (s) => `${fmt(last(s))}×`
    });
    $('divergence').after(dataTable([lanes]));
  });

  weaveDefs();
  mountStage(b).then(({ stage: ready, places }) => { stage = ready; stage.show(document.querySelector('.panel:not([hidden])')?.id ?? 'overview'); offerCountries(places, b.electricity?.year); part('field-chart', () => renderField(places, b)); }).catch((err) => {
    console.error(err);
    $('world').replaceChildren(el('p', { class: 'note' }, 'The map data did not load. The rest of the page still works.'));
    $('dl-countries').remove();
    $('field').remove();
  });
  part('matrix', () => renderMatrix(b));
  renderStory(b);
  renderMarket(b);
  part('layer-list', () => renderLayers(b));
  part('control-list', () => renderControl(b));
  part('sim-out', () => renderSimulator(b.simulator));
  part('source-table', () => renderSources(b));
  part('data-table', () => renderData(b));
  addEventListener('hashchange', () => {
    route();
    // Screen readers are not told when a page swaps in place, so move focus to its heading, or to the layer that opened.
    const layer = document.querySelector<HTMLElement>('.panel:not([hidden]) .layer[id="' + CSS.escape(location.hash.slice(1)) + '"] > summary');
    const spot = layer ?? document.querySelector<HTMLElement>('#stage:not([hidden]) h1, .panel:not([hidden]) > .page-head h1');
    if (spot && !layer) spot.tabIndex = -1;
    spot?.focus({ preventScroll: true });
  });
  // A second click on the same link does not change the address, but should still work.
  document.addEventListener('click', (e) => { if (location.hash && (e.target as Element).closest?.(`a[href="${location.hash}"]`)) route(); });
  // Chart labels are measured in the web font, but a slow network must not hold the page back.
  await Promise.race([document.fonts.ready, new Promise((done) => setTimeout(done, 300))]);
  $('page').hidden = false;
  route();
}

start().catch((err) => {
  console.error(err);
  $('page').hidden = false;
  $('top').replaceChildren(el('h1', { class: 'failed' }, 'The data did not load. Reload the page to try again.'));
});
