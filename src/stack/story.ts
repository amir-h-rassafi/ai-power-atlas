import { drawChart, el, fmt, month, part, svg, withUnit } from './chart';
import { cite, place, responsive } from './market';
import type { Bundle, Gap, Story } from './types';

const $ = (id: string): HTMLElement => document.getElementById(id)!;

function scene(id: string, headline: string, body: string, ...sources: HTMLElement[]): void {
  const box = $(id);
  box.querySelector('h2')!.textContent = headline;
  box.querySelector('.lead')!.textContent = body;
  box.querySelector('.scene-foot')!.prepend(...sources);
}

/** Two countries, two resources. Circle area is the share of the world total. */
function race(s: Story['race']): void {
  const max = Math.max(s.chips.us, s.chips.china, s.power.us, s.power.china);
  const disc = (kind: 'us' | 'china', v: number, label: string): HTMLElement => {
    const c = el('div', { class: `disc ${kind}` });
    c.style.width = `${Math.sqrt(v / max) * 100}%`;
    return el('div', { class: 'disc-cell' }, el('div', { class: 'disc-box' }, c), el('b', {}, `${Math.round(v)}%`), el('span', {}, label));
  };
  const side = (kind: 'us' | 'china', name: string): HTMLElement => el('div', { class: 'race-side' }, el('h3', {}, name),
    el('div', { class: 'race-pair' }, disc(kind, s.chips[kind], "of the world's AI chips"), disc(kind, s.power[kind], "of the world's electricity")));
  $('race-chart').append(side('us', 'United States'), side('china', 'China'));
}

/** One dot per country, stacked where they share a value. */
function users(s: Story['use']): void {
  const named: Record<string, string> = { USA: 'us', CHN: 'china' };
  const labels = new Set(['USA', 'CHN', 'FRA', 'SGP', s.countries[0][1]]);
  responsive($('users-chart'), (W, tip) => {
    const narrow = W < 640;
    const [r, H, pad] = [narrow ? 4 : 6.5, narrow ? 300 : 330, narrow ? 14 : 30];
    const top = Math.ceil(s.countries[0][2] / 10) * 10;
    const x = (v: number): number => pad + (v / top) * (W - pad * 2);
    const base = H - 48;
    const root = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Share of working-age people using AI in ${s.countries.length} countries. Search the globe above for any country.` });
    for (let v = 0; v <= top; v += narrow ? 20 : 10) root.append(svg('text', { x: x(v), y: H - 14, 'text-anchor': 'middle', class: 'tick' }, `${v}%`));
    root.append(svg('line', { x1: pad, x2: W - pad, y1: base + r + 5, y2: base + r + 5, class: 'grid' }));
    const placed: { x: number; y: number }[] = [];
    const marks: { px: number; py: number; name: string; iso: string; v: number }[] = [];
    s.countries.forEach(([name, iso, v], i) => {
      const px = x(v);
      let py = base;
      while (placed.some((p) => Math.hypot(p.x - px, p.y - py) < r * 2 + 1.5)) py -= 2;
      placed.push({ x: px, y: py });
      const dot = svg('circle', { cx: px, cy: py, r: named[iso] ? r * 1.35 : r, class: `person ${named[iso] ? `named ${named[iso]}` : ''}` });
      dot.addEventListener('pointermove', (e) => place(tip, e as PointerEvent, name, [['Using AI', `${fmt(v)}%`], ['Rank', `${i + 1} of ${s.countries.length}`]]));
      dot.addEventListener('pointerleave', () => { tip.hidden = true; });
      root.append(dot);
      if (labels.has(iso) && !(narrow && iso === 'SGP')) marks.push({ px, py, name, iso, v });
    });
    // Names stand on stalks above the pile. Each rises until it clears the dots and the other names.
    const boxes: { l: number; r: number; y: number }[] = [];
    marks.sort((a, b) => b.px - a.px).forEach((m) => {
      const text = `${m.name.replace('United States', narrow ? 'US' : 'United States').replace('United Arab Emirates', 'UAE')} ${Math.round(m.v)}%`;
      const w = text.length * 8.2;
      const cx = Math.min(W - w / 2 - 2, Math.max(w / 2 + 2, narrow && m.iso === 'CHN' ? m.px + w / 2 - 6 : m.px));
      const [l, r2] = [cx - w / 2 - 6, cx + w / 2 + 6];
      let ty = m.py - 30;
      const hit = (): boolean => placed.some((p) => p.x > l - r && p.x < r2 + r && p.y - r < ty + 8 && p.y + r > ty - 16) || boxes.some((q) => q.l < r2 && q.r > l && Math.abs(q.y - ty) < 22);
      while (ty > 20 && hit()) ty -= 4;
      boxes.push({ l, r: r2, y: ty });
      root.append(svg('line', { x1: m.px, x2: m.px, y1: ty + 7, y2: m.py - r - 2, class: 'stalk' }),
        svg('text', { x: cx, y: ty, 'text-anchor': 'middle', class: 'flag' }, text));
    });
    return root;
  });
}

function gap(s: Story['gap']): void {
  responsive($('gap-chart'), (W, tip) => {
    const narrow = W < 640;
    const H = narrow ? 400 : 440;
    const M = { l: narrow ? 34 : 60, r: narrow ? 12 : 40, t: 34, b: 58 };
    const [lo, hi] = [Math.min(-70, ...s.rows.map((r) => r.founders - 10)), Math.max(40, ...s.rows.map((r) => r.founders + 20))];
    const top = Math.ceil(Math.max(...s.rows.map((r) => r.demand))) + 0.5;
    const x = (v: number): number => M.l + ((v - lo) / (hi - lo)) * (W - M.l - M.r);
    const y = (v: number): number => H - M.b - ((v - 1) / (top - 1)) * (H - M.t - M.b);
    const root = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': s.rows.map((r) => `${r.name}${r.few ? ' (few startups)' : ''}: spending up ${r.demand} times, startup share ${r.founders}%`).join('. ') });
    root.append(svg('rect', { x: M.l, y: M.t, width: x(0) - M.l, height: H - M.b - M.t, rx: 16, class: 'zone' }),
      svg('text', { x: M.l + 16, y: H - M.b - 14, class: 'zone-name' }, narrow ? 'Losing share' : 'Buyers arriving, startup share falling'),
      svg('text', { x: x(0) + 14, y: H - M.b - 14, class: 'tick' }, narrow ? '' : 'Startup share rising'));
    for (let g = 2; g < top; g += 2) root.append(svg('line', { x1: M.l, x2: W - M.r, y1: y(g), y2: y(g), class: 'grid' }), svg('text', { x: M.l - 8, y: y(g) + 4, 'text-anchor': 'end', class: 'tick' }, `${g}×`));
    for (const v of [-50, 0]) root.append(svg('text', { x: x(v), y: H - 34, 'text-anchor': 'middle', class: 'tick' }, v ? `${v}%` : 'No change'));
    root.append(svg('text', { x: M.l, y: 16, class: 'tick' }, 'Growth in spending, one year'), svg('text', { x: W - M.r, y: H - 10, 'text-anchor': 'end', class: 'tick' }, `Change in share of Y Combinator startups, ${s.before} to ${s.now}`));
    const names: { l: number; r: number; y: number }[] = [];
    for (const r of s.rows) dot(r);
    function dot(r: Gap): void {
      const [px, py] = [x(r.founders), y(r.demand)];
      const w = r.name.length * 9;
      const near = s.rows.filter((o) => o !== r).map((o) => [x(o.founders), y(o.demand)]);
      const clear = (l: number, t: number): boolean => l > M.l && l + w < W - 4 && !near.some(([ox, oy]) => ox > l - 14 && ox < l + w + 14 && Math.abs(oy - t) < 18) && !names.some((q) => q.l < l + w + 6 && q.r > l - 6 && Math.abs(q.y - t) < 18);
      // Beside the dot if there is room, otherwise above it.
      const [tx, ty] = [[px + 24, py], [px - w / 2, py - 28], [px - w / 2, py + 27], [px - 24 - w, py]].find(([l, t]) => clear(l, t)) ?? [px - w / 2, py + 27];
      names.push({ l: tx, r: tx + w, y: ty });
      const mark = svg('circle', { cx: px, cy: py, r: narrow ? 9 : 12, class: `opp ${r.founders < 0 && !r.few ? 'open' : ''}`, ...(r.few ? { opacity: 0.35 } : {}) });
      mark.addEventListener('pointermove', (e) => place(tip, e as PointerEvent, r.name, [['Spending growth', `${r.demand}×`], ['Startup share', `${r.before}% to ${r.now}%`], ['Startups', `${r.from} to ${r.to}`]]));
      mark.addEventListener('pointerleave', () => { tip.hidden = true; });
      root.append(mark, svg('text', { x: tx + (tx < px - w ? w : tx < px ? w / 2 : 0), y: ty + 6, 'text-anchor': tx < px - w ? 'end' : tx < px ? 'middle' : 'start', class: 'mark big' }, r.name));
    }
    return root;
  });
}

export function renderStory(b: Bundle): void {
  const s = b.story;
  const src = (id: string): HTMLElement => { const x = b.sources.find((q) => q.id === id)!; return cite(x.name, x.url); };
  const note = (text: string): HTMLElement => el('p', { class: 'src' }, text);

  part('race', () => {
    scene('race', s.race.headline, s.race.body, src('epoch_imports'), src('owid_energy'), note('Chips are counted by computing power received since 2022. China\'s figure is a rough estimate.'));
    race(s.race);
  });
  part('users', () => {
    scene('users', s.use.headline, s.use.body, src('microsoft'), note(`Each dot is a country. Share of working-age people, ${s.use.period}.`));
    users(s.use);
  });
  part('wall', () => {
    scene('wall', s.wall.headline, s.wall.body, src('epoch_dc'), src('owid_energy'), note('Arithmetic, not a forecast. Counts tracked campuses at full power against today\'s world output; plans beyond two years are incomplete.'));
    drawChart($('wall-chart'), { id: 'wall', area: true, title: "AI campuses' share of world electricity", unit: '%', source: '', series: s.wall.series }, {
      colors: ['var(--lead)', 'var(--ahead)', 'var(--mid)'], height: 340, endLabels: (x) => withUnit(x.points[x.points.length - 1][1], '%') });
  });
  part('price', () => {
    scene('price', s.price.headline, s.price.body, src('epoch_bench'), cite(b.market.domains.source, b.market.domains.url));
    const demand = b.layers.find((l) => l.id === 'economics')!;
    const half = (id: string, big: string, what: string, tone: string): HTMLElement => {
      const chart = demand.charts.find((c) => c.id === id)!;
      const box = el('div', {}, el('p', { class: 'big' }, el('b', {}, big), ` ${what}`), el('p', { class: 'src' }, `${chart.title}${chart.unit ? `, ${chart.unit}` : ''}`));
      const n = chart.series.length;
      drawChart(box, chart, { colors: [tone, 'var(--n1)', 'var(--n2)'].slice(0, n), height: 260, endLabels: n > 1 ? (x) => withUnit(x.points[x.points.length - 1][1], chart.unit) : undefined });
      return box;
    };
    $('price-chart').append(
      half('taskcost', `${s.price.cheaper}×`, `cheaper for the same reasoning task since ${month(s.price.since)}`, 'var(--lead)'),
      el('div', {}, el('p', { class: 'big' }, el('b', {}, `${fmt(s.price.spend)}×`), ' as much spent by companies on AI products as a year earlier'),
        el('p', { class: 'src' }, `Yearly spending rate, estimated by Menlo Ventures, ${month(b.market.domains.asOf)}`),
        el('div', { class: 'spend' }, ...s.price.spendBn.map((v, i) => { const bar = el('i'); bar.style.width = `${(v / Math.max(...s.price.spendBn)) * 100}%`; return el('div', {}, el('span', {}, i ? 'Now' : 'A year earlier'), el('b', {}, `$${fmt(v)}bn`), bar); }))));
  });
  part('gap', () => {
    scene('gap', s.gap.headline, s.gap.body, cite(b.market.domains.source, b.market.domains.url), src('yc'), note('One accelerator, not the whole market. Faded fields had fewer than 20 startups in the earlier year, so their change may be chance.'));
    gap(s.gap);
  });
}
