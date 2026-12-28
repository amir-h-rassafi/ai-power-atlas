/** Overview: four answers and the stack matrix. Also the country field on the Countries page. */
import { el, fmt, svg, withUnit } from './chart';
import type { Place } from './stage';
import { place, responsive } from './market';
import type { Bundle, Layer } from './types';

const $ = (id: string): HTMLElement => document.getElementById(id)!;

/** The layer's main series without axes: enough to compare shapes down a column. */
function spark(layer: Layer): SVGElement {
  const [W, H] = [132, 34];
  const chart = layer.charts[0];
  const lines = chart.series.filter((s) => !s.projected);
  const pts = lines[0].points.map(([d, v], i) => [Date.parse(d), chart.stack ? lines.reduce((t, s) => t + s.points[i][1], 0) : v]);
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const at = ([x, y]: number[]): [number, number] => [3 + ((x - x0) / (x1 - x0)) * (W - 9), H - 4 - ((y - y0) / (y1 - y0)) * (H - 9)];
  const [ex, ey] = at(pts[pts.length - 1]);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: `spark ${layer.pace ?? ''}`, 'aria-hidden': 'true' });
  root.append(svg('path', { d: pts.map((p, i) => `${i ? 'L' : 'M'}${at(p).map((n) => n.toFixed(1)).join()}`).join('') }), svg('circle', { cx: ex, cy: ey, r: 3 }));
  return root;
}

export function renderMatrix(b: Bundle): void {
  $('answers').append(...b.answers.map((a) => el('a', { class: 'answer', href: a.href }, el('span', {}, a.q), ' ', el('b', {}, a.a))));

  const top = Math.max(...b.layers.map((l) => l.growth?.perYear ?? 1));
  const table = el('table', {}, el('thead', {}, el('tr', {}, ...['Layer', 'Trend', 'Latest', 'Growth a year', 'Tightest grip'].map((h) => el('th', { scope: 'col' }, h)))));
  const body = el('tbody');
  for (const l of b.layers) {
    // Log scale, so 1.03 times and 12 times a year can share a column.
    const rate = l.growth?.perYear;
    const fill = el('i', { class: l.pace ?? '' });
    fill.style.width = rate && rate > 1 ? `${Math.max(2, (Math.log(rate) / Math.log(top)) * 100)}%` : '0';
    const grip = b.control.filter((c) => c.layer === l.id).sort((x, y) => y.shares[0][1] - x.shares[0][1])[0];
    const share = el('i', { class: 'grip' });
    if (grip) share.style.width = `${grip.shares[0][1]}%`;
    const link = el('a', { href: `#${l.id}` }, l.name);
    body.append(el('tr', {},
      el('th', { scope: 'row' }, link, el('span', {}, l.headline)),
      el('td', { class: 'm-trend' }, spark(l)),
      el('td', { class: 'num' }, el('b', {}, `${l.signed && l.value > 0 ? '+' : ''}${withUnit(l.value, l.unit)}`), el('span', {}, l.label)),
      el('td', { class: 'num' }, ...(l.growth ? [el('b', {}, l.growth.text.replace(/ (a|per) year$/, '')), el('div', { class: 'track' }, fill)] : [el('span', {}, 'Not a steady rate')])),
      el('td', { class: 'num' }, ...(grip ? [el('b', {}, `${grip.shares[0][0]} ${Math.round(grip.shares[0][1])}%`), el('div', { class: 'track' }, share), el('span', {}, grip.name)] : [el('span', {}, 'No single supplier tracked')]))));
  }
  table.append(body);
  $('matrix').append(table);
}

const NAMED = ['USA', 'CHN', 'IND', 'ARE', 'SGP', 'FRA', 'JPN', 'DEU', 'BRA', 'NOR', 'GBR', 'RUS', 'SAU', 'ZAF', 'KOR', 'IRL', 'NGA', 'MYS', 'CAN', 'AUS', 'IDN', 'ESP', 'NZL', 'MEX', 'ETH', 'QAT'];

/** Electricity against AI use, one circle per country. */
export function renderField(places: Place[], b: Bundle): void {
  const rows = places.filter((p) => p.adoption !== null && p.twh && p.twh >= 1).sort((x, y) => y.mw - x.mw);
  $('field').querySelector('.scene-foot')!.append(el('p', { class: 'src' }, `${rows.length} countries with both figures${rows.some((p) => p.iso3 === 'ARE') ? '' : '; the United Arab Emirates, first in AI use, has no electricity figure for this year'}. Electricity generated in ${b.electricity.year}, log scale. AI use is the share of working-age people, mid 2026. Our World in Data, Microsoft, Epoch AI.`));
  responsive($('field-chart'), (W, tip) => {
    const narrow = W < 640;
    const H = narrow ? 420 : 500;
    const M = { l: 42, r: 16, t: 26, b: 46 };
    const [lo, hi] = [Math.min(...rows.map((p) => p.twh!)) * 0.8, Math.max(...rows.map((p) => p.twh!)) * 1.5];
    const top = Math.ceil(Math.max(...rows.map((p) => p.adoption!)) / 10) * 10;
    const x = (v: number): number => M.l + (Math.log(v / lo) / Math.log(hi / lo)) * (W - M.l - M.r);
    const y = (v: number): number => H - M.b - (v / top) * (H - M.t - M.b);
    const big = Math.max(...rows.map((p) => p.mw));
    const r = (mw: number): number => Math.max(narrow ? 3.5 : 4.5, Math.sqrt(mw / big) * (narrow ? 26 : 44));
    const root = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Countries by electricity generated and share of people using AI. Download the countries file on the All data page for the values.' });
    for (let g = 0; g <= top; g += 20) root.append(svg('line', { x1: M.l, x2: W - M.r, y1: y(g), y2: y(g), class: 'grid' }), svg('text', { x: M.l - 8, y: y(g) + 4, 'text-anchor': 'end', class: 'tick' }, `${g}%`));
    for (const g of [1, 10, 100, 1000, 10000]) if (g >= lo && g <= hi) root.append(svg('text', { x: x(g), y: H - 24, 'text-anchor': 'middle', class: 'tick' }, g.toLocaleString('en-US')));
    root.append(svg('text', { x: M.l, y: 12, class: 'tick' }, 'People using AI'), svg('text', { x: W - M.r, y: H - 5, 'text-anchor': 'end', class: 'tick' }, 'Electricity generated, TWh a year'));
    const spots = rows.map((p) => ({ p, x: x(p.twh!), y: y(p.adoption!), r: r(p.mw) }));
    for (const s of spots) {
      const c = svg('circle', { cx: s.x, cy: s.y, r: s.r, class: `country ${s.p.iso3 === 'USA' ? 'us' : s.p.iso3 === 'CHN' ? 'china' : ''}` });
      c.addEventListener('pointermove', (e) => place(tip, e as PointerEvent, s.p.name, [['Using AI', `${fmt(s.p.adoption!)}%`], ['Electricity', `${fmt(s.p.twh!)} TWh`], ['AI campuses', s.p.mw ? `${fmt(s.p.mw)} MW` : 'None tracked']]));
      c.addEventListener('pointerleave', () => { tip.hidden = true; });
      root.append(c);
    }
    // Name the countries people look for, wherever a name fits without covering a circle or another name.
    const taken: { l: number; r: number; t: number; b: number }[] = [];
    for (const iso of narrow ? NAMED.slice(0, 11) : NAMED) {
      const s = spots.find((q) => q.p.iso3 === iso);
      if (!s) continue;
      const w = s.p.name.length * 6.9;
      const hit = (l: number, t: number): boolean => l < M.l || l + w > W - 2 || t < 14 || taken.some((q) => q.l < l + w + 4 && q.r > l - 4 && q.t < t + 15 && q.b > t)
        || spots.some((q) => q.x + q.r > l && q.x - q.r < l + w && q.y + q.r > t + 2 && q.y - q.r < t + 13);
      const spot = [[s.x + s.r + 5, s.y - 7.5], [s.x - w / 2, s.y - s.r - 18], [s.x - s.r - 5 - w, s.y - 7.5], [s.x - w / 2, s.y + s.r + 3]].find(([l, t]) => !hit(l, t));
      if (!spot) continue;
      taken.push({ l: spot[0], r: spot[0] + w, t: spot[1], b: spot[1] + 15 });
      root.append(svg('text', { x: spot[0], y: spot[1] + 12, class: `mark ${iso === 'USA' || iso === 'CHN' ? 'strong' : ''}` }, s.p.name));
    }
    return root;
  });
}
