import type { Chart, Point, Series } from './types';

const NS = 'http://www.w3.org/2000/svg';
const DAY = 86_400_000;
export const time = (d: string): number => Date.parse(`${d}T00:00:00Z`);

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...kids);
  return node;
}

/** Draw one section. If its data is missing or malformed, that section says so and the rest of the page carries on. */
export function part(host: string, draw: () => void): void {
  try { draw(); } catch (err) {
    console.error(`Section "${host}" was not drawn.`, err);
    document.getElementById(host)?.replaceChildren(el('p', { class: 'note' }, 'These figures are missing from the latest update.'));
  }
}

export function svg(tag: string, attrs: Record<string, string | number>, text?: string): SVGElement {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text !== undefined) node.textContent = text;
  return node;
}

const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };

/** Compact number: 31,650,000 → 31.7M, 9.4e26 → 9.4×10²⁶, 0.06 → 0.06 */
export function fmt(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e15) {
    const e = Math.floor(Math.log10(a) + 1e-9);
    const m = +(v / 10 ** e).toFixed(1);
    const power = `10${[...String(e)].map((c) => SUP[c]).join('')}`;
    return m === 1 ? power : `${m}×${power}`;
  }
  for (const [n, s] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e4, 'k']] as const) {
    if (a >= n) return `${+(v / (s === 'k' ? 1e3 : n)).toPrecision(3)}${s}`;
  }
  if (a >= 1000) return Math.round(v).toLocaleString('en-US');
  if (a >= 100) return String(Math.round(v));
  return String(+v.toPrecision(a >= 10 ? 3 : 2));
}

export function withUnit(v: number, unit: string): string {
  if (unit.startsWith('$')) return unit === '$bn' ? `$${fmt(v)}bn` : `$${fmt(v)}${unit.slice(1)}`;
  if (unit === '%' || unit === '×') return `${fmt(v)}${unit}`;
  return unit && unit !== 'index' ? `${fmt(v)} ${unit}` : fmt(v);
}

export const month = (d: string): string =>
  new Date(time(d)).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

function linearTicks(lo: number, hi: number, n: number): number[] {
  const raw = (hi - lo) / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(+v.toPrecision(12));
  return out;
}

function logTicks(lo: number, hi: number, max: number): number[] {
  const a = Math.ceil(Math.log10(lo) - 1e-9);
  const b = Math.floor(Math.log10(hi) + 1e-9);
  const skip = Math.max(1, Math.ceil((b - a + 1) / max));
  const out: number[] = [];
  for (let e = a; e <= b; e += skip) out.push(10 ** e);
  return out;
}

const pen = document.createElement('canvas').getContext('2d')!;
function textWidth(text: string, size: number, weight = 400): number {
  pen.font = `${weight} ${size}px Inter, system-ui, sans-serif`;
  return pen.measureText(text).width;
}

/** Latest value at or before t (steps) or interpolated (lines); null outside the series. */
function valueAt(pts: Point[], t: number, step: boolean): number | null {
  if (!pts.length || t < time(pts[0][0]) || (t > time(pts[pts.length - 1][0]) && !step)) return null;
  let i = pts.length - 1;
  while (i > 0 && time(pts[i][0]) > t) i--;
  if (step || i === pts.length - 1) return pts[i][1];
  const [t0, t1] = [time(pts[i][0]), time(pts[i + 1][0])];
  return pts[i][1] + ((t - t0) / (t1 - t0)) * (pts[i + 1][1] - pts[i][1]);
}

export interface Options {
  colors: string[];
  height: number;
  /** Name each line at its right end, with this value text. */
  endLabels?: (s: Series) => string;
}

export function drawChart(host: HTMLElement, chart: Chart, opt: Options): void {
  const plot = el('div', { class: 'plot' });
  const tip = el('div', { class: 'tip', role: 'status', hidden: '' });
  plot.append(tip);
  host.append(plot);
  let drawnWidth = 0;

  const draw = (): void => {
    const W = plot.clientWidth;
    if (!W || W === drawnWidth) return;
    drawnWidth = W;
    plot.querySelector('svg')?.remove();
    const H = opt.height;
    const shown = chart.series.filter((s) => s.points.length);
    const narrow = W < 560;

    // Stacked series are drawn as bands between running totals on the shared date grid.
    const bands = chart.stack
      ? shown.map((s, i) => s.points.map(([d], k): [string, number, number] => {
          const below = shown.slice(0, i).reduce((sum, o) => sum + o.points[k][1], 0);
          return [d, below, below + s.points[k][1]];
        }))
      : [];
    const values = chart.stack ? bands.flat().map((b) => b[2]) : shown.flatMap((s) => s.points.map((p) => p[1]));
    const dates = shown.flatMap((s) => s.points.map((p) => time(p[0])));
    const [t0, t1] = [Math.min(...dates), chart.step ? Math.max(...dates, Date.now()) : Math.max(...dates)];
    let hi = Math.max(...values);
    let lo = chart.log ? Math.min(...values) : chart.fromZero === false ? Math.min(...values) * 0.95 : 0;
    if (chart.log) { hi *= 1.3; lo /= 1.15; } else hi += (hi - lo) * 0.06;

    const labels = opt.endLabels ? shown.map((s) => ({ name: s.name, value: opt.endLabels!(s) })) : [];
    const labelW = labels.length ? Math.max(...labels.map((l) => {
      const [n, v] = [textWidth(l.name, 13), textWidth(l.value, 13, 600)];
      return narrow ? Math.max(n, v) : n + v + 7;
    })) + 18 : 8;
    const ticks = chart.log ? logTicks(lo, hi, 5) : linearTicks(lo, hi, H > 220 ? 5 : 3);
    const left = Math.max(...ticks.map((t) => textWidth(fmt(t), 12))) + 12;
    const M = { l: left, r: labelW, t: 10, b: 24 };
    const x = (t: number): number => M.l + ((t - t0) / (t1 - t0)) * (W - M.l - M.r);
    const f = chart.log ? Math.log : (v: number): number => v;
    const y = (v: number): number => H - M.b - ((f(v) - f(lo)) / (f(hi) - f(lo))) * (H - M.t - M.b);

    const root = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${chart.title}. Values are in the data table below.` });
    for (const t of ticks) {
      root.append(svg('line', { x1: M.l, x2: W - M.r, y1: y(t), y2: y(t), class: 'grid' }));
      root.append(svg('text', { x: M.l - 8, y: y(t) + 4, 'text-anchor': 'end', class: 'tick' }, fmt(t)));
    }
    const [y0, y1] = [new Date(t0).getUTCFullYear(), new Date(t1).getUTCFullYear()];
    const every = Math.max(1, Math.ceil((y1 - y0 + 1) / Math.max(2, Math.floor((W - M.l - M.r) / 56))));
    for (let yr = y0; yr <= y1; yr += every) {
      const t = Date.UTC(yr, 0, 1);
      if (t >= t0 - 40 * DAY && x(t) < W - M.r + 4) root.append(svg('text', { x: Math.max(x(t), M.l), y: H - 6, class: 'tick' }, String(yr)));
    }

    const line = (pts: Point[], s: Series): string => pts.map(([d, v], i) => {
      const [px, py] = [x(time(d)).toFixed(1), y(v).toFixed(1)];
      return i === 0 ? `M${px},${py}` : chart.step ? `H${px}V${py}` : `L${px},${py}`;
    }).join('') + (chart.step && !s.projected ? `H${x(t1).toFixed(1)}` : '');

    if (chart.stack) {
      bands.forEach((band, i) => {
        const up = band.map((b) => `${x(time(b[0])).toFixed(1)},${y(b[2]).toFixed(1)}`).join('L');
        const down = [...band].reverse().map((b) => `${x(time(b[0])).toFixed(1)},${y(b[1]).toFixed(1)}`).join('L');
        root.append(svg('path', { d: `M${up}L${down}Z`, fill: opt.colors[i], class: 'band' }));
      });
    } else {
      shown.forEach((s, i) => {
        if (chart.area) {
          const p = s.points;
          root.append(svg('path', { d: `${line(p, s)}V${y(lo)}H${x(time(p[0][0]))}Z`, fill: s.projected ? 'url(#weave-us)' : opt.colors[i], opacity: s.projected ? 0.55 : 0.2 }));
        }
        root.append(svg('path', { d: line(s.points, s), fill: 'none', stroke: opt.colors[i], class: s.projected ? 'line projected' : 'line' }));
        if (!s.projected && s.points.length < 60) {
          const [d, v] = s.points[s.points.length - 1];
          root.append(svg('circle', { cx: x(time(d)), cy: y(v), r: 4, fill: opt.colors[i], class: 'dot' }));
        }
      });
    }

    if (labels.length) {
      // End labels sit at their line's last value, pushed apart where they would overlap.
      const gap = narrow ? 32 : 19;
      const spots = shown.map((s, i) => {
        const [d, v] = s.points[s.points.length - 1];
        const at = chart.stack ? (y(bands[i][bands[i].length - 1][1]) + y(bands[i][bands[i].length - 1][2])) / 2 : y(v);
        return { i, x: chart.step ? x(t1) : x(time(d)), at, y: at };
      }).sort((a, b) => a.y - b.y);
      spots.forEach((s, k) => { if (k) s.y = Math.max(s.y, spots[k - 1].y + gap); });
      const over = spots.length ? spots[spots.length - 1].y - (H - M.b - (narrow ? 12 : 0)) : 0;
      if (over > 0) {
        spots[spots.length - 1].y -= over;
        for (let k = spots.length - 2; k >= 0; k--) spots[k].y = Math.min(spots[k].y, spots[k + 1].y - gap);
      }
      for (const s of spots) {
        const lx = W - M.r + 12;
        if (lx - s.x > 16 || Math.abs(s.y - s.at) > 3) root.append(svg('path', { d: `M${s.x + 6},${s.at}L${lx - 4},${s.y}`, class: 'leader' }));
        const name = svg('text', { x: lx, y: s.y + 4, class: 'end' });
        name.append(svg('tspan', { class: 'end-v' }, labels[s.i].value), svg('tspan', narrow ? { x: lx, dy: 14 } : { dx: 7 }, labels[s.i].name));
        root.append(name);
      }
    }

    const cross = svg('line', { y1: M.t, y2: H - M.b, class: 'cross', visibility: 'hidden' });
    root.append(cross);
    const hide = (): void => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); };
    const show = (clientX: number): void => {
      const px = clientX - root.getBoundingClientRect().left;
      const t = Math.min(t1, Math.max(t0, t0 + ((px - M.l) / (W - M.l - M.r)) * (t1 - t0)));
      const rows = shown.map((s, i) => ({ s, i, v: valueAt(s.points, t, !!chart.step) })).filter((r) => r.v !== null);
      if (!rows.length) return hide();
      if (!chart.stack) rows.sort((a, b) => b.v! - a.v!);
      cross.setAttribute('x1', String(x(t)));
      cross.setAttribute('x2', String(x(t)));
      cross.setAttribute('visibility', 'visible');
      tip.replaceChildren(el('b', {}, month(new Date(t).toISOString().slice(0, 10))));
      for (const r of rows) {
        const key = el('i');
        key.style.background = opt.colors[r.i];
        tip.append(el('span', {}, key, r.s.name), el('span', { class: 'num' }, withUnit(r.v!, chart.unit)));
      }
      tip.hidden = false;
      const w = tip.offsetWidth;
      tip.style.left = `${Math.max(0, x(t) + 14 + w > W ? x(t) - w - 14 : x(t) + 14)}px`;
    };
    root.addEventListener('pointermove', (e) => show((e as PointerEvent).clientX));
    root.addEventListener('pointerdown', (e) => show((e as PointerEvent).clientX));
    root.addEventListener('pointerleave', hide);
    plot.prepend(root);
  };
  new ResizeObserver(draw).observe(plot);
  // Label widths depend on Inter, which can arrive after the first draw.
  document.fonts?.ready.then(() => { drawnWidth = 0; draw(); });
}

export function drawBars(host: HTMLElement, chart: Chart, color: string): void {
  const max = Math.max(...chart.bars!.map((b) => b.value));
  const list = el('div', { class: 'bars' });
  for (const b of chart.bars!) {
    const fill = el('i');
    fill.style.width = `${(b.value / max) * 100}%`;
    fill.style.background = color;
    list.append(el('span', {}, b.name), el('span', { class: 'num' }, withUnit(b.value, chart.unit)), el('div', { class: 'track' }, fill));
  }
  host.append(list);
}

/** A bar that always adds up to 100%: named shares are solid, whatever is left is engraved and labelled. */
export function shareBar(shares: [string, number][], others = 'Others'): HTMLElement {
  const bar = el('div', { class: 'share', 'aria-hidden': 'true' });
  const names = el('p', { class: 'share-names' });
  shares.forEach(([name, v], i) => {
    const seg = el('i');
    seg.style.width = `${v}%`;
    seg.style.background = i === 0 ? 'var(--lead)' : `var(--n${Math.min(i, 4)})`;
    bar.append(seg);
    names.append(el(i === 0 ? 'b' : 'span', {}, `${name} ${fmt(v)}%`));
  });
  const rest = 100 - shares.reduce((t, [, v]) => t + v, 0);
  if (rest >= 0.05) names.append(el('span', { class: 'share-rest' }, `${others} ${fmt(+rest.toFixed(1))}%`));
  return el('div', {}, bar, names);
}
