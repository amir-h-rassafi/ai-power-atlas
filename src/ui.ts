import type {
  AssetProps,
  AtlasSummary,
  CountryProfileProps,
  PowerDriver,
  QuarterMeta,
  ShiftEvent,
} from './types';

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
  switch (qKey) {
    case 'h1_2025':
      return country.adoption_h1_2025;
    case 'h2_2025':
      return country.adoption_h2_2025;
    case 'q1_2026':
      return country.adoption_q1_2026;
    default:
      return country.adoption_q2_2026;
  }
}

export function renderKpiStrip(
  container: HTMLElement,
  atlas: AtlasSummary,
  medianPct: number
): void {
  container.textContent = '';
  const items = [
    { label: 'Economies', value: `${atlas.stats.adoptionEconomies}` },
    { label: 'Global Median', value: `${medianPct.toFixed(1)}%` },
    { label: 'Campuses', value: `${atlas.stats.epochCampuses}` },
    { label: 'Tracked Power', value: `${(atlas.stats.totalTrackedMw / 1000).toFixed(1)} GW` },
    { label: 'Cited Shifts', value: `${atlas.stats.recentEvents}` },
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

export function buildAdoptionSparkline(values: Array<number | null>): HTMLElement {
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
  axis.append(el('span', undefined, "H1 '25"), el('span', undefined, "Q2 '26"));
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
  const uae = atlas.countries.find((c) => c.iso3 === 'ARE');
  const usShare =
    us && atlas.stats.totalTrackedMw > 0
      ? ((us.tracked_mw / atlas.stats.totalTrackedMw) * 100).toFixed(1)
      : '82.2';
  const uaeVal = uae ? getAdoptionForQuarter(uae, quarter.key) : null;
  const usVal = us ? getAdoptionForQuarter(us, quarter.key) : null;

  const divCard = el('article', 'divergence-card');
  divCard.append(
    el('span', 'divergence-kicker', `Structural Divergence · ${quarter.label}`),
    el('h2', 'divergence-title', 'Usage concentrates in smaller digital hubs while US anchors global compute.'),
    el(
      'p',
      'divergence-copy',
      `UAE (${uaeVal?.toFixed(1) ?? '73.3'}%) leads working-age GenAI diffusion—over 2x the United States (${usVal?.toFixed(1) ?? '33.0'}%)—yet the US concentrates ${usShare}% (${((us?.tracked_mw ?? 13552) / 1000).toFixed(1)} GW) of tracked training power.`
    )
  );
  body.appendChild(divCard);

  // Dual Adoption vs Compute Leaderboard with inline bars
  const rankGrid = el('div', 'rank-grid');
  const maxAd = Math.max(1, getAdoptionForQuarter(sortedAd[0] ?? atlas.topAdoption[0], quarter.key) ?? 75);

  const adCard = el('div', 'rank-card');
  adCard.appendChild(el('h3', 'section-heading', `Top Adoption (${quarter.label})`));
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

  const maxMw = Math.max(1, atlas.topCompute[0]?.tracked_mw ?? 13552);
  const compCard = el('div', 'rank-card');
  compCard.appendChild(el('h3', 'section-heading', 'Top Compute (MW)'));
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
  body.appendChild(el('h2', 'section-heading', `Cited Global Shifts (${filteredEvents.length})`));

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
    tagRow.append(badge, el('span', undefined, `${ev.countryIso} · ${formatShortDate(ev.event_ts)}`));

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

    const metaDesc = el('p', 'card-desc', `${ev.sourceName} · ${ev.city} — ${ev.excerpt}`);
    card.append(tagRow, title, metaDesc);
    body.appendChild(card);
  }
}

export function renderCountryProfileTab(
  body: HTMLElement,
  country: CountryProfileProps,
  quarter: QuarterMeta,
  assets: AssetProps[],
  events: ShiftEvent[],
  onSelectAsset: (asset: AssetProps) => void
): void {
  body.textContent = '';

  const topMeta = el('div', 'tag-row');
  topMeta.append(
    el('span', 'section-heading', `Country Dossier · ${country.iso3}`),
    el('span', 'badge', country.bottleneck || 'Tracked')
  );
  body.append(topMeta, el('h2', 'profile-serif-title', country.name));

  // Hero AI Adoption % + Gradient Area Sparkline
  const activeVal = getAdoptionForQuarter(country, quarter.key);
  const hero = el('div', 'hero-stat');
  const heroLeft = el('div');
  heroLeft.appendChild(el('div', 'section-heading', `GenAI Adoption · ${quarter.label}`));

  const numRow = el('div');
  numRow.appendChild(
    el('span', 'hero-num', activeVal !== null ? `${activeVal.toFixed(1)}%` : 'N/A')
  );
  if (country.adoption_delta !== null) {
    const sign = country.adoption_delta >= 0 ? '+' : '';
    numRow.appendChild(el('span', 'delta-up', `${sign}${country.adoption_delta.toFixed(1)}pp YoY`));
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
    buildAdoptionSparkline([
      country.adoption_h1_2025,
      country.adoption_h2_2025,
      country.adoption_q1_2026,
      country.adoption_q2_2026,
    ])
  );
  body.appendChild(hero);

  if (country.caveat) {
    body.appendChild(el('div', 'caveat-box', country.caveat));
  }

  // Color-coded 5-Pillar Scores
  const scores = country.scores || {};
  if (Object.keys(scores).length > 0) {
    const scoreCard = el('div', 'card');
    scoreCard.appendChild(el('h3', 'section-heading', '5-Pillar AI Power Breakdown'));
    for (const [k, label] of [
      ['compute', 'Compute'],
      ['energy', 'Energy'],
      ['models', 'Models'],
      ['policy', 'Policy'],
      ['adoption', 'Adoption'],
    ]) {
      const val = Number(scores[k] ?? 0);
      const row = el('div', 'pillar-row');
      const track = el('div', 'bar-track');
      const fill = el('div', `bar-fill bar-fill--${k}`);
      fill.style.width = `${Math.min(100, Math.max(0, val))}%`;
      track.appendChild(fill);
      row.append(el('span', undefined, label), track, el('span', 'rank-val', `${val}`));
      scoreCard.appendChild(row);
    }
    if (country.programs) {
      scoreCard.appendChild(el('p', 'card-desc', `Programs: ${country.programs}`));
    }
    if (country.tickers) {
      scoreCard.appendChild(buildTickerChips(country.tickers));
    }
    body.appendChild(scoreCard);
  }

  // Physical Assets inside country
  const localAssets = assets.filter((a) => a.iso3 === country.iso3);
  body.appendChild(el('h3', 'section-heading', `Strategic Assets in ${country.iso3} (${localAssets.length})`));
  for (const a of localAssets.slice(0, 10)) {
    const card = el('article', 'card card-clickable');
    card.addEventListener('click', () => onSelectAsset(a));
    const tr = el('div', 'tag-row');
    tr.append(el('span', 'badge', a.subType), el('span', 'rank-val is-compute', a.powerMw ? `${a.powerMw} MW` : a.stage));
    card.append(
      tr,
      el('h4', 'card-title', a.name),
      el('p', 'card-desc', `${a.operator || 'Tracked operator'} · ${a.city || a.country}`)
    );
    body.appendChild(card);
  }

  const localEvents = events.filter((e) => e.countryIso === country.iso3);
  if (localEvents.length > 0) {
    body.appendChild(el('h3', 'section-heading', `Recent Shifts (${localEvents.length})`));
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
    const a = el('a', 'icon-pill', 'Primary Source ↗');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    hero.appendChild(a);
  }
  body.appendChild(hero);

  const specs = el('div', 'card');
  specs.appendChild(el('h3', 'section-heading', 'Physical & Infrastructure Telemetry'));
  const rows: Array<[string, string]> = [
    ['Power Capacity', asset.powerMw ? `${asset.powerMw} MW` : 'Strategic Fab / Policy'],
    ['H100 Equivalents', asset.h100e ? `${asset.h100e.toLocaleString()}` : '—'],
    ['Capex Est.', asset.capexUsdB ? `$${asset.capexUsdB}B USD` : '—'],
    ['Operator', asset.operator || '—'],
    ['Power Source', asset.powerSource || '—'],
    ['Cooling', asset.cooling || '—'],
  ];
  if (asset.chipTypes) rows.push(['Chip Types', asset.chipTypes]);
  if (asset.energyPartners) rows.push(['Energy Partner', asset.energyPartners]);

  for (const [label, value] of rows) {
    const r = el('div', 'tag-row');
    r.append(el('span', undefined, label), el('strong', undefined, value));
    specs.appendChild(r);
  }
  if (asset.tickers) specs.appendChild(buildTickerChips(asset.tickers));
  if (asset.notes) specs.appendChild(el('p', 'card-desc', asset.notes));
  body.appendChild(specs);

  if (asset.timeline && asset.timeline.length > 0) {
    const tl = el('div', 'card');
    tl.appendChild(el('h3', 'section-heading', 'Epoch AI Buildout History (PIT)'));
    for (const step of asset.timeline) {
      const r = el('div', 'tag-row');
      r.append(
        el('span', undefined, `${step.date} · ${step.status || 'Update'}`),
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

  body.appendChild(el('h2', 'section-heading', `Strategic Watchlist (${atlas.watchlist.length})`));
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
  body.appendChild(el('h2', 'section-heading', `Physical & Strategic Nodes (${sortedAssets.length})`));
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
      el('p', 'card-desc', `${a.operator || 'Tracked'} · ${a.city || a.country}`)
    );
    body.appendChild(card);
  }
}
