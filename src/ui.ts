import type {
  AssetProps,
  AtlasSummary,
  CountryProfileProps,
  PowerDriver,
  QuarterMeta,
  ShiftEvent,
} from './types';

import { ownerName } from './names';

export type AssetFilter = 'ALL' | 'COMPUTE_INFRA' | 'ENERGY_GRID' | 'STRATEGIC_POLICY';

const DRIVER_META: Record<Exclude<PowerDriver, 'ALL'>, { label: string; dotClass: string }> = {
  COMPUTE_INFRA: { label: 'Compute & Infra', dotClass: 'dot--compute' },
  ENERGY_GRID: { label: 'Energy & Grid', dotClass: 'dot--energy' },
  MODEL_RESEARCH: { label: 'Models & Research', dotClass: 'dot--model' },
  STRATEGIC_POLICY: { label: 'Strategic Policy', dotClass: 'dot--policy' },
  TRENDING_USE_CASES: { label: 'Use Cases', dotClass: 'dot--usecase' },
};

let gradCounter = 0;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function sanitizeHttpUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    // ignore invalid URL
  }
  return '';
}

export function formatShortDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function getAdoptionForQuarter(
  country: CountryProfileProps,
  qKey: QuarterMeta['key']
): number | null {
  return country[`adoption_${qKey}`] ?? null;
}

export function renderKpiStrip(
  container: HTMLElement,
  atlas: AtlasSummary,
  medianPct: number | null
): void {
  container.textContent = '';
  const items = [
    { label: 'Economies', value: `${atlas.stats.adoptionEconomies}` },
    ...(medianPct === null ? [] : [{ label: 'Global median', value: `${medianPct.toFixed(1)}%` }]),
    { label: 'Campuses', value: `${atlas.stats.epochCampuses}` },
    { label: 'Tracked IT power', value: `${(atlas.stats.totalTrackedMw / 1000).toFixed(1)} GW` },
    ...(atlas.stats.estimatedMw ? [{ label: 'Of it estimated', value: `${((atlas.stats.estimatedMw / atlas.stats.totalTrackedMw) * 100).toFixed(0)}%` }] : []),
    { label: 'News items', value: `${atlas.stats.recentEvents}` },
  ];
  for (const it of items) {
    const cell = el('div', 'telemetry-cell');
    cell.append(el('span', undefined, it.label), el('strong', undefined, it.value));
    container.appendChild(cell);
  }
}

export function buildGlobalMedianSpark(values: number[]): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 46 16');
  svg.setAttribute('width', '46');
  svg.setAttribute('height', '16');

  if (values.length < 2) return svg;
  const min = Math.min(...values) - 1;
  const max = Math.max(min + 2, Math.max(...values) + 0.5);
  const pts = values.map((v, i) => {
    const x = 3 + (i / Math.max(1, values.length - 1)) * 40;
    const y = 13 - ((v - min) / (max - min)) * 10;
    return `${Math.round(x)},${Math.round(y)}`;
  });

  const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  poly.setAttribute('fill', 'none');
  poly.setAttribute('stroke', 'currentColor');
  poly.setAttribute('stroke-width', '1.8');
  poly.setAttribute('stroke-linecap', 'round');
  poly.setAttribute('stroke-linejoin', 'round');
  poly.setAttribute('points', pts.join(' '));
  svg.appendChild(poly);

  const last = pts[pts.length - 1].split(',');
  const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  dot.setAttribute('cx', last[0]);
  dot.setAttribute('cy', last[1]);
  dot.setAttribute('r', '2.2');
  dot.setAttribute('fill', 'currentColor');
  svg.appendChild(dot);

  return svg;
}

export function buildAdoptionSparkline(values: Array<number | null>, quarters: QuarterMeta[]): HTMLElement {
  const clean = values.map((v) => (v === null ? 0 : v));
  const box = el('div', 'spark-box');

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 126 44');
  svg.setAttribute('class', 'spark');
  svg.setAttribute('aria-hidden', 'true');

  gradCounter += 1;
  const gid = `sparkGrad-${gradCounter}`;

  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  const grad = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
  grad.setAttribute('id', gid);
  grad.setAttribute('x1', '0');
  grad.setAttribute('y1', '0');
  grad.setAttribute('x2', '0');
  grad.setAttribute('y2', '1');
  const s1 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
  s1.setAttribute('offset', '0%');
  s1.setAttribute('stop-color', 'currentColor');
  s1.setAttribute('stop-opacity', '0.32');
  const s2 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
  s2.setAttribute('offset', '100%');
  s2.setAttribute('stop-color', 'currentColor');
  s2.setAttribute('stop-opacity', '0.02');
  grad.append(s1, s2);
  defs.appendChild(grad);
  svg.appendChild(defs);

  const min = Math.max(0, Math.min(...clean) - 5);
  const max = Math.max(min + 6, Math.max(...clean) + 3);
  const coords = clean.map((v, idx) => {
    const x = 6 + (idx / Math.max(1, clean.length - 1)) * 114;
    const y = 36 - ((v - min) / (max - min)) * 28;
    return [Math.round(x), Math.round(y)];
  });

  const areaPts = [
    `${coords[0][0]},40`,
    ...coords.map(([x, y]) => `${x},${y}`),
    `${coords[coords.length - 1][0]},40`,
  ].join(' ');

  const polyArea = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
  polyArea.setAttribute('fill', `url(#${gid})`);
  polyArea.setAttribute('points', areaPts);
  svg.appendChild(polyArea);

  const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke', 'currentColor');
  line.setAttribute('stroke-width', '2.2');
  line.setAttribute('stroke-linecap', 'round');
  line.setAttribute('stroke-linejoin', 'round');
  line.setAttribute('points', coords.map(([x, y]) => `${x},${y}`).join(' '));
  svg.appendChild(line);

  for (let i = 0; i < coords.length; i += 1) {
    const [cx, cy] = coords[i];
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('cx', String(cx));
    dot.setAttribute('cy', String(cy));
    dot.setAttribute('r', i === coords.length - 1 ? '3.5' : '2');
    dot.setAttribute('fill', 'currentColor');
    svg.appendChild(dot);
  }

  const axis = el('div', 'spark-axis');
  const short = (q?: QuarterMeta): string => (q ? q.label.replace(/ 20(?=\d\d$)/, " '") : '');
  axis.append(el('span', undefined, short(quarters[0])), el('span', undefined, short(quarters[quarters.length - 1])));
  box.append(svg, axis);
  return box;
}

function buildTickerChips(raw: string): HTMLElement {
  const row = el('div', 'ticker-row');
  for (const t of raw.split(',').map((s) => s.trim()).filter(Boolean)) {
    row.appendChild(el('span', 'ticker-chip', t));
  }
  return row;
}

export function renderBriefTab(
  body: HTMLElement,
  atlas: AtlasSummary,
  quarter: QuarterMeta,
  driverFilter: PowerDriver,
  onSelectCountry: (iso3: string) => void,
  onSelectEvent: (ev: ShiftEvent) => void
): void {
  body.textContent = '';

  const sortedAd = [...atlas.countries]
    .filter((c) => getAdoptionForQuarter(c, quarter.key) !== null)
    .sort((a, b) => (getAdoptionForQuarter(b, quarter.key) ?? 0) - (getAdoptionForQuarter(a, quarter.key) ?? 0))
    .slice(0, 6);

  // Editorial Divergence Hero Card
  const us = atlas.countries.find((c) => c.iso3 === 'USA');
  const first = sortedAd[0];
  const usShare =
    us && atlas.stats.totalTrackedMw > 0
      ? ((us.tracked_mw / atlas.stats.totalTrackedMw) * 100).toFixed(1)
      : null;
  const firstVal = first ? getAdoptionForQuarter(first, quarter.key) : null;
  const usVal = us ? getAdoptionForQuarter(us, quarter.key) : null;

  const divCard = el('article', 'divergence-card');
  divCard.append(
    el('span', 'divergence-kicker', `Who uses AI, ${quarter.label}`),
    el('h2', 'divergence-title', `${first?.name ?? ''} uses AI most. The US has most of the tracked AI power.`),
    el(
      'p',
      'divergence-copy',
      `${firstVal?.toFixed(1)}% of working-age people there use AI, Microsoft estimates, against ${usVal?.toFixed(1)}% in the United States. The US holds ${usShare}% (${((us?.tracked_mw ?? 0) / 1000).toFixed(1)} GW) of tracked IT power.`
    )
  );
  // The card makes one claim from three figures, so it needs all three.
  if (Number(usShare) > 50 && firstVal !== null && usVal !== null && first.iso3 !== 'USA') body.appendChild(divCard);

  // Dual Adoption vs Compute Leaderboard with inline bars
  const rankGrid = el('div', 'rank-grid');
  const maxAd = Math.max(1, (sortedAd[0] ? getAdoptionForQuarter(sortedAd[0], quarter.key) : null) ?? 1);

  const adCard = el('div', 'rank-card');
  adCard.appendChild(el('h3', 'section-heading', `Most AI use`));
  const adList = el('ul', 'rank-list');
  for (const c of sortedAd) {
    const val = getAdoptionForQuarter(c, quarter.key) ?? 0;
    const li = el('li');
    const btn = el('button', 'rank-btn');
    btn.type = 'button';
    const top = el('div', 'rank-top');
    top.append(el('span', undefined, c.name), el('span', 'rank-val', `${val.toFixed(1)}%`));
    const meter = el('div', 'mini-meter');
    const fill = el('i');
    fill.style.width = `${Math.round((val / maxAd) * 100)}%`;
    meter.appendChild(fill);
    btn.append(top, meter);
    btn.addEventListener('click', () => onSelectCountry(c.iso3));
    li.appendChild(btn);
    adList.appendChild(li);
  }
  adCard.appendChild(adList);

  const maxMw = Math.max(1, atlas.topCompute[0]?.tracked_mw ?? 1);
  const compCard = el('div', 'rank-card');
  compCard.appendChild(el('h3', 'section-heading', 'Most AI power (MW)'));
  const compList = el('ul', 'rank-list');
  for (const c of atlas.topCompute.slice(0, 6)) {
    const li = el('li');
    const btn = el('button', 'rank-btn');
    btn.type = 'button';
    const gwLabel = c.tracked_mw >= 1000 ? `${(c.tracked_mw / 1000).toFixed(1)} GW` : `${Math.round(c.tracked_mw)} MW`;
    const top = el('div', 'rank-top');
    top.append(el('span', undefined, c.name), el('span', 'rank-val is-compute', gwLabel));
    const meter = el('div', 'mini-meter is-compute');
    const fill = el('i');
    fill.style.width = `${Math.max(4, Math.round((c.tracked_mw / maxMw) * 100))}%`;
    meter.appendChild(fill);
    btn.append(top, meter);
    btn.addEventListener('click', () => onSelectCountry(c.iso3));
    li.appendChild(btn);
    compList.appendChild(li);
  }
  compCard.appendChild(compList);
  rankGrid.append(adCard, compCard);
  body.appendChild(rankGrid);

  // Recent Cited Events
  const filteredEvents =
    driverFilter === 'ALL' ? atlas.events : atlas.events.filter((e) => e.powerDriver === driverFilter);
  body.appendChild(el('h2', 'section-heading', `News (${filteredEvents.length})`));

  for (const ev of filteredEvents.slice(0, 22)) {
    const card = el('article', 'card card-clickable');
    card.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('a')) return;
      onSelectEvent(ev);
    });

    const tagRow = el('div', 'tag-row');
    const badge = el('span', 'badge');
    const meta = DRIVER_META[ev.powerDriver];
    badge.append(el('i', `dot ${meta.dotClass}`), el('span', undefined, meta.label));
    tagRow.append(badge, el('span', undefined, `${ev.countryIso || 'Global'} · ${formatShortDate(ev.event_ts)}`));

    const title = el('h3', 'card-title');
    const safeHref = sanitizeHttpUrl(ev.sourceUrl);
    if (safeHref) {
      const a = el('a', undefined, ev.title);
      a.href = safeHref;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      title.appendChild(a);
    } else {
      title.textContent = ev.title;
    }

    const metaDesc = el('p', 'card-desc', `${ev.sourceName} · ${ev.city}. ${ev.excerpt}`);
    card.append(tagRow, title, metaDesc);
    body.appendChild(card);
  }
}

export function renderCountryProfileTab(
  body: HTMLElement,
  country: CountryProfileProps,
  quarter: QuarterMeta,
  quarters: QuarterMeta[],
  since: string,
  assets: AssetProps[],
  events: ShiftEvent[],
  onSelectAsset: (asset: AssetProps) => void
): void {
  body.textContent = '';

  const topMeta = el('div', 'tag-row');
  topMeta.append(
    el('span', 'section-heading', `Country`),
    ...(country.bottleneck ? [el('span', 'badge', country.bottleneck)] : [])
  );
  body.append(topMeta, el('h2', 'profile-serif-title', country.name));

  // Hero AI Adoption % + Gradient Area Sparkline
  const activeVal = getAdoptionForQuarter(country, quarter.key);
  const hero = el('div', 'hero-stat');
  const heroLeft = el('div');
  heroLeft.appendChild(el('div', 'section-heading', `People using AI, ${quarter.label}`));

  const numRow = el('div');
  numRow.appendChild(
    el('span', 'hero-num', activeVal !== null ? `${activeVal.toFixed(1)}%` : 'N/A')
  );
  if (country.adoption_delta !== null) {
    const sign = country.adoption_delta >= 0 ? '+' : '';
    numRow.appendChild(el('span', 'delta-up', `${sign}${country.adoption_delta.toFixed(1)} points${since ? ` since ${since}` : ''}`));
  }
  heroLeft.appendChild(numRow);
  heroLeft.appendChild(
    el(
      'div',
      'card-desc',
      `${country.campus_count} Epoch campuses · ${(country.tracked_mw / 1000).toFixed(2)} GW tracked`
    )
  );
  hero.append(
    heroLeft,
    buildAdoptionSparkline(quarters.map((q) => getAdoptionForQuarter(country, q.key)), quarters)
  );
  body.appendChild(hero);

  if (country.caveat) {
    body.appendChild(el('div', 'caveat-box', country.caveat));
  }

  if (country.programs || country.tickers) {
    const scoreCard = el('div', 'card');
    scoreCard.appendChild(el('h3', 'section-heading', 'Programmes and companies'));
    if (country.programs) {
      scoreCard.appendChild(el('p', 'card-desc', country.programs));
    }
    if (country.tickers) {
      scoreCard.appendChild(buildTickerChips(country.tickers));
    }
    body.appendChild(scoreCard);
  }

  // Physical Assets inside country
  const localAssets = assets.filter((a) => a.iso3 === country.iso3);
  body.appendChild(el('h3', 'section-heading', `Sites (${localAssets.length})`));
  for (const a of localAssets.slice(0, 10)) {
    const card = el('article', 'card card-clickable');
    card.addEventListener('click', () => onSelectAsset(a));
    const tr = el('div', 'tag-row');
    tr.append(el('span', 'badge', a.subType), el('span', 'rank-val is-compute', a.powerMw ? `${a.powerMw} MW` : a.stage));
    card.append(
      tr,
      el('h4', 'card-title', a.name),
      el('p', 'card-desc', `${ownerName(a.operator || 'Not disclosed')} · ${a.city || a.country}`)
    );
    body.appendChild(card);
  }

  const localEvents = events.filter((e) => (e.countries ?? [e.countryIso]).includes(country.iso3));
  if (localEvents.length > 0) {
    body.appendChild(el('h3', 'section-heading', `Recent news (${localEvents.length})`));
    for (const ev of localEvents.slice(0, 6)) {
      const card = el('article', 'card');
      const tr = el('div', 'tag-row');
      tr.append(el('span', undefined, ev.sourceName), el('span', undefined, formatShortDate(ev.event_ts)));
      const t = el('h4', 'card-title');
      const href = sanitizeHttpUrl(ev.sourceUrl);
      if (href) {
        const link = el('a', undefined, ev.title);
        link.href = href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        t.appendChild(link);
      } else {
        t.textContent = ev.title;
      }
      card.append(tr, t, el('p', 'card-desc', ev.excerpt));
      body.appendChild(card);
    }
  }
}

export function renderAssetProfileTab(body: HTMLElement, asset: AssetProps): void {
  body.textContent = '';
  const top = el('div', 'tag-row');
  top.append(el('span', 'section-heading', asset.subType), el('span', 'badge', asset.stage));
  body.append(top, el('h2', 'profile-serif-title', asset.name));

  const hero = el('div', 'card');
  hero.append(el('p', 'card-desc', `${asset.city || asset.country} · Coordinates: ${asset.lat}, ${asset.lon}`));
  const href = sanitizeHttpUrl(asset.sourceUrl);
  if (href) {
    const a = el('a', 'icon-pill', asset.id.startsWith('dc-') ? 'Source' : 'Operator or agency site');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    hero.appendChild(a);
  }
  body.appendChild(hero);

  const specs = el('div', 'card');
  specs.appendChild(el('h3', 'section-heading', 'Site details'));
  const owner = `${ownerName(asset.operator || '—')}${asset.operatorCertainty ? `, ${asset.operatorCertainty}` : ''}`;
  const campus = asset.id.startsWith('dc-');
  const rows: Array<[string, string]> = campus ? [
    ['IT power', asset.powerMw ? `${asset.powerMw} MW` : 'None yet'],
    ['H100 equivalents', asset.h100e ? `${asset.h100e.toLocaleString()}` : '—'],
    ['Cost, modelled by Epoch AI', asset.capexUsdB ? `$${asset.capexUsdB}B` : '—'],
    ['Owner', owner],
  ] : [['Operator', owner]];
  if (asset.users) rows.push(['Users', ownerName(asset.users)]);
  if (asset.chipTypes) rows.push(['Chip Types', asset.chipTypes]);
  if (asset.energyPartners) rows.push(['Energy Partner', asset.energyPartners]);

  for (const [label, value] of rows) {
    const r = el('div', 'tag-row');
    r.append(el('span', undefined, label), el('strong', undefined, value));
    specs.appendChild(r);
  }
  if (asset.tickers) specs.appendChild(buildTickerChips(asset.tickers));
  if (asset.notes) specs.appendChild(el('p', 'card-desc', asset.notes));
  if (!campus) specs.appendChild(el('p', 'card-desc', 'Chosen by hand. Power and cost are not in our sources, so they are not shown.'));
  body.appendChild(specs);
  if (asset.statusText) {
    const now = el('div', 'card');
    now.append(el('h3', 'section-heading', `Latest status from Epoch AI, ${asset.statusDate}`), el('p', 'card-desc', asset.statusText));
    body.appendChild(now);
  }

  if (asset.timeline && asset.timeline.length > 0) {
    const tl = el('div', 'card');
    tl.appendChild(el('h3', 'section-heading', 'Build history and plans, IT power, Epoch AI'));
    const words = { past: '', due: 'Was due, not confirmed: ', planned: 'Expected: ' };
    for (const step of asset.timeline) {
      const r = el('div', 'tag-row');
      r.append(
        el('span', undefined, `${step.date} · ${words[step.state ?? 'past']}${step.status || 'Update'}`),
        el('span', 'rank-val is-compute', step.powerMw ? `${step.powerMw} MW` : '—')
      );
      tl.appendChild(r);
    }
    body.appendChild(tl);
  }
}

export function renderAssetsTab(
  body: HTMLElement,
  atlas: AtlasSummary,
  assets: AssetProps[],
  assetFilter: AssetFilter,
  onChangeFilter: (f: AssetFilter) => void,
  onSelectAsset: (asset: AssetProps) => void,
  onSelectCountry: (iso3: string) => void
): void {
  body.textContent = '';

  body.appendChild(el('h2', 'section-heading', `Companies to watch (${atlas.watchlist.length})`));
  for (const w of atlas.watchlist) {
    const card = el('article', 'card card-clickable');
    card.addEventListener('click', () => onSelectCountry(w.focusIso3));
    const tr = el('div', 'tag-row');
    tr.append(el('span', 'badge', w.horizon), el('span', 'rank-val', w.focusIso3));
    card.append(tr, el('h3', 'card-title', w.title), el('p', 'card-desc', w.trigger), buildTickerChips(w.tickers));
    body.appendChild(card);
  }

  const filterRow = el('div', 'filter-row');
  for (const [id, label] of [
    ['ALL', 'All Nodes'],
    ['COMPUTE_INFRA', 'Campuses'],
    ['ENERGY_GRID', 'Energy & Grid'],
    ['STRATEGIC_POLICY', 'Fabs & Sovereign'],
  ] as const) {
    const btn = el('button', `filter-chip${assetFilter === id ? ' is-active' : ''}`, label);
    btn.type = 'button';
    btn.addEventListener('click', () => onChangeFilter(id));
    filterRow.appendChild(btn);
  }
  body.appendChild(filterRow);

  const visibleAssets =
    assetFilter === 'ALL' ? assets : assets.filter((a) => a.assetClass === assetFilter);
  const sortedAssets = [...visibleAssets].sort((a, b) => (b.powerMw || 0) - (a.powerMw || 0));
  body.appendChild(el('h2', 'section-heading', `Sites (${sortedAssets.length})`));
  for (const a of sortedAssets.slice(0, 28)) {
    const card = el('article', 'card card-clickable');
    card.addEventListener('click', () => onSelectAsset(a));
    const tr = el('div', 'tag-row');
    const meta = DRIVER_META[a.assetClass === 'ALL' ? 'COMPUTE_INFRA' : a.assetClass];
    const b = el('span', 'badge');
    b.append(el('i', `dot ${meta.dotClass}`), el('span', undefined, a.subType));
    tr.append(b, el('span', `rank-val${a.assetClass === 'COMPUTE_INFRA' ? ' is-compute' : ''}`, a.powerMw ? `${a.powerMw} MW` : a.stage));
    card.append(
      tr,
      el('h3', 'card-title', a.name),
      el('p', 'card-desc', `${ownerName(a.operator || 'Not disclosed')} · ${a.city || a.country}`)
    );
    body.appendChild(card);
  }
}
