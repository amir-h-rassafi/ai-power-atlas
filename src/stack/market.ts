import { drawChart, el, fmt, month, shareBar, svg, withUnit, part } from './chart';
import { createTime } from './time';
import type { Bundle, Flows, Market, Move, Region, Tool } from './types';

const $ = (id: string): HTMLElement => document.getElementById(id)!;
const REGIONS: [Region, string][] = [['us', 'United States'], ['china', 'China'], ['rest', 'Everyone else']];
const PART = { hbm: 'High-bandwidth memory', packaging: 'Advanced packaging', logic: 'Leading-edge wafers' };

const title = (text: string, sub = ''): HTMLElement => el('figcaption', {}, el('h2', {}, text), ...(sub ? [el('span', { class: 'sub-cap' }, sub)] : []));
export const cite = (name: string, url: string, extra = ''): HTMLElement => el('p', { class: 'src' }, el('a', { href: url }, name), extra ? ` ${extra}` : '');

function table(caption: string, head: string[], rows: (string | number)[][]): HTMLElement {
  return el('details', { class: 'data' }, el('summary', {}, 'Data table'), el('div', { class: 'scroll' }, el('table', {}, el('caption', {}, caption),
    el('tr', {}, ...head.map((h) => el('th', { scope: 'col' }, h))),
    ...rows.map((r) => el('tr', {}, ...r.map((c, i) => (i ? el('td', { class: 'num' }, String(c)) : el('th', { scope: 'row' }, String(c)))))))));
}

function tug(host: HTMLElement, m: Market): void {
  for (const r of m.powers.rows) {
    const bar = el('div', { class: 'tug-bar' });
    for (const [id, name] of REGIONS) {
      if (!r[id]) continue;
      const part = el('span', { class: r[id] < 5 ? `${id} slim` : id, title: `${name}: ${fmt(r[id])}%` }, r[id] >= 3 ? `${Math.round(r[id])}%` : '');
      part.style.flexGrow = String(r[id]);
      bar.append(part);
    }
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', REGIONS.map(([id, n]) => `${n} ${fmt(r[id])}%`).join(', '));
    host.append(el('div', { class: 'tug-row' }, el('div', {}, el('b', {}, r.name), el('span', {}, r.note)), el('div', {}, bar, el('p', { class: 'tug-more' },
      ...REGIONS.filter(([id]) => id !== 'rest' && r[id] > 0 && r[id] < 5).map(([id, n]) => `${n} ${fmt(r[id])}%. `),
      r.others?.length ? `Everyone else: ${r.others.map(([n, v]) => `${n} ${fmt(v)}%`).join(', ')}` : ''))));
  }
}

function ranks(host: HTMLElement, caption: HTMLElement, rows: { name: string; value: number }[], show: (v: number) => string, foot: HTMLElement, max = Math.max(...rows.map((r) => r.value))): void {
  const list = el('div', { class: 'bars' });
  for (const r of rows) {
    const fill = el('i');
    fill.style.width = `${(r.value / max) * 100}%`;
    list.append(el('span', {}, r.name), el('span', { class: 'num' }, show(r.value)), el('div', { class: 'track' }, fill));
  }
  host.append(caption, list, foot);
}

interface DotOptions { show: (v: number) => string; log?: boolean; words?: [string, string]; tail?: (r: Move) => string; href?: (r: Move) => string; tone?: (r: Move) => string }

/** One line per row: a ring where it was (or the first group), a dot where it is now. */
function dots(host: HTMLElement, rows: Move[], o: DotOptions): void {
  const all = rows.flatMap((r) => (r.from ? [r.from, r.to] : [r.to]));
  const [lo, hi] = [o.log ? Math.min(...all) / 1.3 : 0, Math.max(...all) * (o.log ? 1.1 : 1)];
  const at = (v: number): number => (o.log ? Math.log(v / lo) / Math.log(hi / lo) : v / hi) * 100;
  const list = el('div', { class: 'dots' });
  for (const r of rows) {
    const rail = el('div', { class: `rail ${o.tone?.(r) ?? ''}` });
    const to = el('i', { class: 'to' });
    to.style.left = `${at(r.to)}%`;
    if (r.from) {
      const [a, b] = [at(r.from), at(r.to)];
      const line = el('i', { class: 'span' });
      line.style.left = `${Math.min(a, b)}%`;
      line.style.width = `${Math.abs(a - b)}%`;
      const from = el('i', { class: 'from' });
      from.style.left = `${a}%`;
      rail.append(line, from);
    }
    rail.append(to);
    const name = o.href ? el('a', { href: o.href(r) }, r.name) : r.name;
    const value = o.words
      ? el('span', { class: 'num' }, `${o.show(r.from!)} ${o.words[0]}, `, el('b', {}, `${o.show(r.to)} ${o.words[1]}`))
      : el('span', { class: 'num' }, r.from ? el('span', {}, `${o.show(r.from)} to `) : '', el('b', {}, o.show(r.to)));
    list.append(el('div', { class: 'dot-row' }, el('span', { class: 'dot-name' }, name, ...(o.tail ? [el('small', {}, o.tail(r))] : [])), rail, value));
  }
  host.append(list);
}

/** Redraw an SVG whenever its box changes width. */
export function responsive(host: HTMLElement, draw: (width: number, tip: HTMLElement) => SVGElement): () => void {
  const plot = el('div', { class: 'plot' });
  const tip = el('div', { class: 'tip', hidden: '' });
  host.append(plot);
  let width = 0;
  const run = (): void => {
    if (!plot.clientWidth || plot.clientWidth === width) return;
    width = plot.clientWidth;
    tip.hidden = true;
    plot.replaceChildren(draw(width, tip), tip);
  };
  new ResizeObserver(run).observe(plot);
  return () => { width = 0; run(); };
}

export function place(tip: HTMLElement, e: PointerEvent, name: string, lines: [string, string][]): void {
  const box = tip.parentElement!.getBoundingClientRect();
  tip.replaceChildren(el('b', {}, name), ...lines.flatMap(([k, v]) => [el('span', {}, k), el('span', { class: 'num' }, v)]));
  tip.hidden = false;
  tip.style.left = `${Math.max(0, Math.min(e.clientX - box.left + 14, box.width - tip.offsetWidth))}px`;
  tip.style.top = `${e.clientY - box.top + 14}px`;
}

/** Draws one quarter at a time. Names keep their order and the scale stays that of the latest quarter, so bars can be compared. */
function sankey(host: HTMLElement, m: Market, quarter: () => Flows): () => void {
  const order = m.flows;
  let f = quarter();
  const share = (v: number): string => `${fmt((v / f.total) * 100)}%`;
  return responsive(host, (W, tip) => {
    f = { ...quarter(), makers: order.makers, owners: order.owners };
    const narrow = W < 640;
    const [H, gap, bar] = [narrow ? 460 : 540, 12, narrow ? 8 : 12];
    const [left, right] = narrow ? [92, 140] : [170, 190];
    const sum = (i: 0 | 1, id: string): number => f.links.reduce((t, l) => t + (l[i] === id ? l[2] : 0), 0);
    const scale = (H - gap * (Math.max(f.makers.length, f.owners.length) - 1)) / order.total;
    const stack = (i: 0 | 1, ids: string[]): Map<string, { y: number; h: number; used: number }> => {
      const free = H - f.total * scale - gap * (ids.length - 1);
      let y = free / 2;
      return new Map(ids.map((id) => {
        const h = sum(i, id) * scale;
        const node = { y, h, used: 0 };
        y += h + gap;
        return [id, node];
      }));
    };
    const [from, to] = [stack(0, f.makers), stack(1, f.owners.map((o) => o.id))];
    const root = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Flow of AI compute from chip designers to owners. Values are in the data table below.', class: 'sankey' });
    const [x0, x1] = [left + bar, W - right - bar];
    const mid = (x0 + x1) / 2;
    for (const maker of f.makers) {
      for (const o of f.owners) {
        const link = f.links.find((l) => l[0] === maker && l[1] === o.id);
        if (!link) continue;
        const [a, b, h] = [from.get(maker)!, to.get(o.id)!, link[2] * scale];
        const [y0, y1] = [a.y + a.used, b.y + b.used];
        a.used += h;
        b.used += h;
        const path = svg('path', { d: `M${x0},${y0}C${mid},${y0} ${mid},${y1} ${x1},${y1}V${y1 + h}C${mid},${y1 + h} ${mid},${y0 + h} ${x0},${y0 + h}Z`, class: `flow ${o.region}` });
        path.addEventListener('pointermove', (e) => place(tip, e as PointerEvent, `${maker} to ${o.name}`, [['H100-equivalents', fmt(link[2])], ['Share of all', share(link[2])]]));
        path.addEventListener('pointerleave', () => { tip.hidden = true; });
        root.append(path);
      }
    }
    const label = (x: number, y: number, anchor: string, name: string, v: number): void => {
      const t = svg('text', { x, y: y + 4, 'text-anchor': anchor, class: 'end' });
      t.append(svg('tspan', { class: 'end-v' }, name.replace('Huawei, Cambricon', narrow ? 'Huawei +' : 'Huawei, Cambricon')), svg('tspan', { dx: 5 }, narrow ? `${Math.round((v / f.total) * 100)}%` : share(v)));
      root.append(t);
    };
    // Thin nodes sit closer together than a line of text, so names are nudged apart.
    const spread = (ys: number[]): number[] => {
      const out = [...ys];
      out.forEach((y, i) => { if (i) out[i] = Math.max(y, out[i - 1] + 17); });
      let limit = H - 6;
      for (let i = out.length - 1; i >= 0; i--) { out[i] = Math.min(out[i], limit); limit = out[i] - 17; }
      return out;
    };
    const ly = spread(f.makers.map((id) => from.get(id)!.y + from.get(id)!.h / 2));
    f.makers.forEach((id, i) => {
      const n = from.get(id)!;
      root.append(svg('rect', { x: left, y: n.y, width: bar, height: Math.max(1.5, n.h), class: 'node' }));
      label(left - 8, ly[i], 'end', id, sum(0, id));
    });
    const ry = spread(f.owners.map((o) => to.get(o.id)!.y + to.get(o.id)!.h / 2));
    f.owners.forEach((o, i) => {
      const n = to.get(o.id)!;
      root.append(svg('rect', { x: W - right - bar, y: n.y, width: bar, height: Math.max(1.5, n.h), class: `node ${o.region}` }));
      label(W - right + 8, ry[i], 'start', o.name, sum(1, o.id));
    });
    return root;
  });
}

function scatter(host: HTMLElement, m: Market): void {
  const d = m.domains;
  responsive(host, (W, tip) => {
    const narrow = W < 640;
    const H = narrow ? 420 : 440;
    const M = { l: 40, r: narrow ? 14 : 30, t: 24, b: 48 };
    const [xs, ys] = [d.domains.map((p) => p[1]), d.domains.map((p) => p[2])];
    const [lo, hi, top] = [Math.min(...xs) / 1.25, Math.max(...xs) * 1.6, Math.ceil(Math.max(...ys)) + 0.5];
    const x = (v: number): number => M.l + (Math.log(v / lo) / Math.log(hi / lo)) * (W - M.l - M.r);
    const y = (v: number): number => H - M.b - ((v - 1) / (top - 1)) * (H - M.t - M.b);
    const root = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'AI product categories by yearly spending and growth. Values are in the data table below.' });
    for (let g = 1; g < top; g++) {
      root.append(svg('line', { x1: M.l, x2: W - M.r, y1: y(g), y2: y(g), class: 'grid' }), svg('text', { x: M.l - 8, y: y(g) + 4, 'text-anchor': 'end', class: 'tick' }, `${g}×`));
    }
    for (const v of [1, 3, 10, 30]) if (v > lo && v < hi) root.append(svg('text', { x: x(v), y: H - 26, 'text-anchor': 'middle', class: 'tick' }, `$${v}bn`));
    root.append(svg('text', { x: W - M.r, y: H - 6, 'text-anchor': 'end', class: 'tick' }, 'Yearly enterprise spending'), svg('text', { x: M.l, y: 12, class: 'tick' }, 'Growth in a year'));
    for (const [name, spend, growth] of d.domains) {
      const old = d.incumbentLed.includes(name);
      const [px, py] = [x(spend), y(growth)];
      const flip = px > W * 0.72;
      const dot = svg('circle', { cx: px, cy: py, r: 8, class: `bubble ${old ? 'old' : 'new'}` });
      const hit = svg('circle', { cx: px, cy: py, r: 20, fill: 'transparent' });
      hit.addEventListener('pointermove', (e) => place(tip, e as PointerEvent, name, [['Spending', `$${spend}bn`], ['Growth', `${growth}×`], ['Led by', old ? 'established firms' : 'startups and labs']]));
      hit.addEventListener('pointerleave', () => { tip.hidden = true; });
      root.append(dot, name === 'HR' ? svg('text', { x: px, y: py - 14, 'text-anchor': 'middle', class: 'mark' }, name)
        : svg('text', { x: px + (flip ? -14 : 14), y: py + 5, 'text-anchor': flip ? 'end' : 'start', class: 'mark' }, narrow ? name.replace('Enterprise chatbots', 'Chatbots') : name), hit);
    }
    return root;
  });
}

function evidence(b: Bundle): void {
  const layer = (id: string) => b.layers.find((l) => l.id === id)!;
  const points = (lid: string, cid: string) => layer(lid).charts.find((c) => c.id === cid)!.series[0].points;
  const since = (p: [string, number][], d: string): number => p[p.length - 1][1] / [...p].reverse().find((q) => q[0] <= d)![1];
  const efficiency = points('compute', 'efficiency');
  const rows: [string, string, string][] = [
    ['Storage prices', `${layer('storage').value > 0 ? '+' : ''}${Math.round(layer('storage').value)}%`, 'in 12 months, US producer prices'],
    ['Transformers', `${since(points('energy', 'transformers'), '2020-01-31').toFixed(1)}×`, 'their January 2020 price, slowing grid connections'],
    ['Chip efficiency', `+${Math.round((since(efficiency, '2022-12-31') - 1) * 100)}%`, 'best 16-bit work per watt since late 2022, so more AI needs more power'],
    ['Electricity', `+${Math.round((b.divergence.find((d) => d.id === 'grid')!.growth.perYear - 1) * 100)}%`, 'a year worldwide, for every use']
  ];
  $('evidence').append(...rows.map(([k, v, note]) => el('div', {}, el('span', {}, k), el('b', {}, v), el('span', { class: 'note' }, note))));
}

export function renderMarket(b: Bundle): void {
  const m = b.market;
  const src = new Map((b.sources ?? []).map((s) => [s.id, s]));
  const by = (id: string, extra = ''): HTMLElement => cite(src.get(id)!.name, src.get(id)!.url, extra);
  const bn = (v: number): string => (v < 1 ? `$${Math.round(v * 1000)}M` : `$${fmt(v)}bn`);
  const when = (d: string): string => month(d.length === 7 ? `${d}-28` : d);

  part('powers-head', () => {
    $('powers-head').textContent = m.powers.headline;
  });
  part('powers-chart', () => {
    tug($('powers-chart'), m);
  });
  part('powers-note', () => {
    const links = new Map(m.powers.rows.map((r) => [r.source ? src.get(r.source)!.name : new URL(r.url!).hostname.replace('www.', ''), r.source ? src.get(r.source)!.url : r.url!]));
    $('powers-note').append(`On open models China leads: ${m.modelShare.chinaShareOfOpen}% of enterprise spending on open models goes to Chinese ones, though open models are only ${m.modelShare.openShare}% of the total. Sources: `,
      ...[...links].flatMap(([n, u], i) => [i ? ', ' : '', el('a', { href: u }, n)]), '.');
  });
  part('abroad-chips', () => {
    ranks($('abroad-chips'), title('AI chips received', `H100-equivalents to ${m.abroad.asOf}`), m.abroad.chips, fmt, by('epoch_imports', 'Figures outside the US are rough estimates.'));
  });
  part('blockers-head', () => {
    $('blockers-head').textContent = m.squeeze.headline;
    $('blockers-body').textContent = m.squeeze.body;
  });
  part('squeeze', () => {
    $('squeeze').append(title('Share of world supply used by Nvidia, Google, Amazon and AMD'));
    drawChart($('squeeze'), { id: 'squeeze', title: 'Share of world supply', unit: '%', source: '', series: m.squeeze.series }, {
      colors: ['var(--ahead)', 'var(--lead)', 'var(--n1)'], height: 330, endLabels: (s) => withUnit(s.points[s.points.length - 1][1], '%') });
    $('squeeze').append(table('Share of world supply (%)', ['Quarter end', ...m.squeeze.series.map((s) => s.name)], m.squeeze.series[0].points.map(([d], i) => [d, ...m.squeeze.series.map((s) => s.points[i][1])])), by('epoch_components', `Estimates to ${month(m.squeeze.asOf)}.`));
  });
  part('evidence', () => {
    evidence(b);
  });
  part('chips-head', () => {
    $('chips-head').textContent = m.flows.headline;
  });
  part('flows', () => {
    const past = m.flows.history;
    let at = past.length - 1;
    const quarter = (d: string): string => `${d.slice(0, 4)} Q${Math.ceil(+d.slice(5, 7) / 3)}`;
    const bar = el('div');
    $('flows').append(bar);
    const redraw = sankey($('flows'), m, () => past[at]);
    const show = (): void => {
      const f = past[at];
      const china = f.links.reduce((t, l) => t + (l[1] === 'China' ? l[2] : 0), 0);
      const nvidia = f.links.reduce((t, l) => t + (l[0] === 'Nvidia' ? l[2] : 0), 0);
      time.set({ periods: past.map((p) => ({ label: quarter(p.asOf) })), latest: past.length - 1, at,
        note: `${fmt(f.total)} H100-equivalents in place. Of these, Nvidia designed ${Math.round((nvidia / f.total) * 100)}%; China owned ${Math.round((china / f.total) * 100)}%. Starts in 2024, the first year with figures for all six designers.` });
    };
    const time = createTime(bar, 'Quarter', (i) => { at = i; show(); redraw(); });
    show();
    $('flows').append(table('Compute in place (H100-equivalents)', ['Designer to owner', 'Compute'], [...m.flows.links].sort((x, y) => y[2] - x[2]).map(([a, c, v]) => [`${a} to ${m.flows.owners.find((o) => o.id === c)!.name}`, v.toLocaleString('en-US')])),
      by('epoch_owners', `Estimates to ${month(m.flows.asOf)}. China includes smuggled chips. Everyone else includes buyers whose country is not known. Chips from Microsoft, Meta, Alibaba, Baidu and others are not in these totals, so every share here is of the six designers, not of all AI chips.`));
  });
  part('designers', () => {
    const d = b.designers;
    const stages = [['running', 'In use, size not published'], ['planned', 'Announced, not confirmed in use'], ['design', 'Being designed']] as const;
    $('designers').append(title('More companies now design their own AI chips', 'These are missing from the chart above because nobody publishes how many are in use.'),
      el('div', { class: 'stages' }, ...stages.map(([id, name]) => el('div', {}, el('h3', {}, name), el('dl', { class: 'hubs' }, ...d.rows.filter((r) => r.stage === id).map((r) => el('div', {},
        el('dt', {}, r.chip ? `${r.who}, ${r.chip}` : r.who), el('dd', {}, `${r.text} `, el('a', { href: r.url }, `${r.source}, ${month(r.asOf)}`)))))))),
      el('p', { class: 'src' }, `Already in the chart above: ${d.counted.map(([w, c]) => `${w} (${c})`).join(', ')}, plus Nvidia and AMD. ${d.leftOut} Checked by hand ${d.asOf}.${d.reviewDue ? ' Due for review.' : ''}`));
  });
  part('labs', () => {
    $('labs').append(title('Compute each lab can use', `H100-equivalents, end of ${m.labs.before.slice(0, 4)} to end of ${m.labs.asOf.slice(0, 4)}`));
    dots($('labs'), m.labs.rows, { show: fmt });
    $('labs').append(by('epoch_users', 'These five are the only labs in this source. Nothing comparable is published for DeepSeek, Alibaba, ByteDance or Mistral. Epoch lists xAI as SpaceXAI.'));
  });
  part('nvidia', () => {
    ranks($('nvidia'), title("Nvidia's share of the scarce parts", `World supply, quarter to ${month(m.squeeze.asOf)}`),
      (Object.keys(PART) as (keyof typeof PART)[]).map((k) => ({ name: PART[k], value: m.squeeze.nvidia[k] })), (v) => `${fmt(v)}%`, by('epoch_components', 'Rivals must buy from what is left.'), 100);
  });
  part('use-head', () => {
    $('use-head').textContent = m.usage.headline;
  });
  part('usage', () => {
    $('usage').append(el('p', { class: 'legend' }, el('span', { class: 'k ring' }, 'Chat app: share of Claude chats'), el('span', { class: 'k ahead' }, 'API: share of Claude API traffic')));
    dots($('usage'), m.usage.rows, { words: ['chat', 'API'], show: (v) => `${fmt(v)}%`, tone: (r) => (r.to >= r.from! ? '' : 'down') });
    $('usage').append(by('aei', `Share of use in ${month(m.usage.month)}, two groups at the same time rather than a change over time. One provider only; other models will differ. Claude Code is not included in the API figures.`));
  });
  part('build-head', () => {
    $('build-head').textContent = m.domains.headline;
  });
  part('openings', () => {
    $('openings').append(...m.openings.map((o) => el('div', {}, el('h2', {}, o.title), el('p', {}, o.text))));
  });
  part('domains', () => {
    $('domains').append(title('What companies spend on AI products'), el('p', { class: 'legend' }, el('span', { class: 'k ahead' }, 'Startups and labs lead'), el('span', { class: 'k old' }, 'Established software firms lead')));
    scatter($('domains'), m);
    $('domains').append(table('AI product categories', ['Category', 'Spending ($bn)', 'Growth (×)'], m.domains.domains), cite(m.domains.source, m.domains.url, m.domains.note));
  });
  part('companies', () => {
    const firms = new Map(m.companies.map((c) => [c.name, c]));
    $('companies').append(title('AI products, infrastructure and machines', 'Annualised revenue, earlier figure to latest'));
    dots($('companies'), m.companies.map((c) => ({ name: c.name, from: c.fromBn, to: c.usdBn })), {
      show: bn, href: (r) => firms.get(r.name)!.url,
      tail: (r) => { const c = firms.get(r.name)!; return `${c.domain}, ${when(c.asOf)}${c.how ? `, ${c.how}` : ''}${c.basis === 'reported' ? ', unconfirmed' : c.basis === 'estimate' ? ', outside estimate' : ''}`; }, log: true });
    $('companies').append(el('p', { class: 'src' }, 'Company statements to the press unless marked. Log scale. Definitions of revenue vary, dates differ, and the list is not complete. ' + m.companiesLeftOut + ' Earlier figures from another page: ', ...m.companies.filter((c) => c.fromUrl).flatMap((c, i) => [i ? ', ' : '', el('a', { href: c.fromUrl! }, c.name)]), '.'));
  });
  part('labrevenue', () => {
    const info = new Map(m.labRevenue.map((r) => [r.name, r]));
    $('labrevenue').append(title('AI labs', 'Annualised revenue, about a year earlier to latest'));
    dots($('labrevenue'), m.labRevenue, { show: bn, log: true, tail: (r) => { const l = info.get(r.name)!; return l.fromDate ? `${when(l.fromDate)} to ${when(l.asOf)}` : when(l.asOf); } });
    $('labrevenue').append(by('epoch_companies', 'Company statements and press reports, not audited accounts. Log scale. Labs without a published figure are missing.'));
  });
  part('modelshare', () => {
    const s = m.modelShare;
    $('modelshare').append(title('Who companies pay, and what developers download'),
      el('h3', {}, `Paid: enterprise spending on model APIs, ${s.now}, from a US survey`), shareBar(s.shares.map(([n, , v]) => [n, v]), s.othersNote),
      el('p', { class: 'src' }, `In ${s.previous}: ${s.shares.map(([n, v]) => `${n} ${v}%`).join(', ')}, others ${100 - s.shares.reduce((t, r) => t + r[1], 0)}%. ${s.basis}, by `, el('a', { href: s.url }, 'Menlo Ventures'), ', an Anthropic investor.'),
      el('h3', {}, `Open: downloads worldwide in 30 days, to ${month(m.openModels.asOf)}`), shareBar(m.openModels.shares, `${m.openModels.labs - m.openModels.shares.length} other labs`),
      by('hf_open', `${fmt(m.openModels.downloads)} downloads of open text models from ${m.openModels.labs} leading labs. Counts include automated downloads, and downloads are not spending.`));
  });
  part('developers', () => {
    const d = m.developers;
    const list = (rows: Tool[]): HTMLElement => {
      const top = Math.max(...rows.map((r) => r.js + r.py));
      return el('div', { class: 'installs' }, ...rows.map((r) => {
        const bar = el('div', { class: 'tool-bar', 'aria-hidden': 'true' });
        for (const [v, cls] of [[r.py, 'py'], [r.js, 'js']] as const) if (v) { const i = el('i', { class: cls }); i.style.width = `${(v / top) * 100}%`; bar.append(i); }
        return el('div', { class: 'tool' }, el('span', {}, r.name), bar,
          el('span', { class: 'num' }, el('b', {}, fmt(r.js + r.py)), el('small', {}, !r.js ? 'Python only' : !r.py ? 'JavaScript only' : `${Math.round((r.py / (r.js + r.py)) * 100)}% Python`)));
      }));
    };
    $('developers').append(title('What developers install', `Downloads in the 28 days to ${d.asOf}`),
      el('p', { class: 'tool-key' }, el('i', { class: 'py' }), 'Python', el('i', { class: 'js' }), 'JavaScript'),
      el('h3', {}, 'To call a model'), list(d.models), el('h3', {}, 'To build apps and agents'), list(d.rows),
      el('p', { class: 'src' }, ...['npm', 'pypi'].flatMap((id) => { const s = b.sources.find((x) => x.id === id)!; return [el('a', { href: s.url }, s.name), ' ']; }),
        "Downloads are not users: automated builds count, and one tool can install another. No growth is shown because Python counts for nearly every package fell together in autumn 2026, which looks like automated traffic, not people leaving. OpenAI's kit is also used to call other companies' models. Go, Java, direct web calls and cloud kits such as AWS Bedrock are not counted."));
  });
  part('startups', () => {
    $('startups').append(title('Where new startups are heading', `Share of Y Combinator companies, ${m.startups.before} to ${m.startups.now}`));
    dots($('startups'), m.startups.rows, { show: (v) => `${fmt(v)}%`, tone: (r) => (r.to >= r.from! ? '' : 'down') });
    $('startups').append(by('yc', 'The largest risers and fallers. One accelerator, not the whole market.'));
  });
  part('money', () => {
    const stat = (v: string, text: string): HTMLElement => el('div', {}, el('b', {}, v), el('span', {}, text));
    $('money').append(title('Where the money goes'), el('div', { class: 'stats' },
      stat(`${m.vc.aiShare}%`, `of global venture funding went to AI in ${m.vc.period}: $${m.vc.aiBn}bn of $${m.vc.totalBn}bn`),
      stat(`$${m.vc.physicalBn}bn`, `for robots, vehicles and aerospace in the first half of 2026, up from $${m.vc.physicalPreviousBn}bn a year earlier`)),
    el('p', { class: 'src' }, el('a', { href: m.vc.url }, 'Crunchbase News'), ', ', el('a', { href: m.vc.physicalUrl }, 'its physical AI report'), '.'));
  });
}

/** Every market figure on the page as flat rows for download. */
export function marketRows(b: Bundle): (string | number | null)[][] {
  const m = b.market;
  const out: (string | number | null)[][] = [['section', 'item', 'measure', 'value', 'unit', 'as_of', 'source']];
  const name = (id: string): string => b.sources.find((s) => s.id === id)?.name ?? id;
  for (const r of m.powers.rows) for (const [id, n] of REGIONS) out.push(['US, China and rest', r.name, n, r[id], '%', r.note, r.source ? name(r.source) : r.url!]);
  for (const r of m.abroad.chips) out.push(['Chips received', r.name, 'compute', r.value, 'H100e', m.abroad.asOf, name('epoch_imports')]);
  for (const [a, c, v] of m.flows.links) out.push(['Chip flows', a, `owned by ${c}`, v, 'H100e', m.flows.asOf, name('epoch_owners')]);
  const pairs: [string, Move[], string, string, string, string][] = [
    ['Lab compute', m.labs.rows, m.labs.before, m.labs.asOf, 'H100e', 'epoch_users'], ['Claude use', m.usage.rows, 'chat app', 'API', '%', 'aei'],
    ['Startup fields', m.startups.rows, m.startups.before, m.startups.now, '%', 'yc'], ];
  for (const r of [...m.developers.models, ...m.developers.rows]) out.push(['Developer downloads', r.name, 'JavaScript, 28 days', r.js, 'downloads', m.developers.asOf, name('npm')], ['Developer downloads', r.name, 'Python, 28 days', r.py, 'downloads', m.developers.asOf, name('pypi')]);
  for (const [section, rows, a, c, unit, id] of pairs) for (const r of rows) out.push([section, r.name, a, r.from ?? null, unit, '', name(id)], [section, r.name, c, r.to, unit, '', name(id)]);
  for (const [n, spend, growth] of m.domains.domains) out.push(['AI product spending', n, 'spending', spend, '$bn', m.domains.asOf, m.domains.source], ['AI product spending', n, 'growth', growth, '×', m.domains.asOf, m.domains.source]);
  for (const [n, a, c] of m.modelShare.shares) out.push(['Enterprise model spending', n, '2025', a, '%', '2025', m.modelShare.source], ['Enterprise model spending', n, '2026', c, '%', m.modelShare.asOf, m.modelShare.source]);
  for (const c of m.companies) out.push(['Company revenue', c.name, 'annualised', c.usdBn, '$bn', c.asOf, c.url]);
  for (const [n, v] of m.openModels.shares) out.push(['Open model downloads', n, 'share, 30 days', v, '%', m.openModels.asOf, name('hf_open')]);
  for (const r of m.labRevenue) out.push(['Lab revenue', r.name, 'annualised', r.to, '$bn', r.asOf, name('epoch_companies')]);
  for (const [, n, v] of b.robots.installs) out.push(['Factory robots', n, 'installed in the year', v, 'units', b.robots.year, b.robots.url]);
  for (const [n, v] of b.robots.density) out.push(['Factory robots', n, 'per 10,000 manufacturing workers', v, 'robots', b.robots.year, b.robots.densityUrl]);
  return out;
}
