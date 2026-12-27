import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import type {
  AssetProps,
  AtlasSummary,
  CountryProfileProps,
  PowerDriver,
  QuarterMeta,
} from './types';
import {
  buildGlobalMedianSpark,
  getAdoptionForQuarter,
  renderAssetProfileTab,
  renderAssetsTab,
  renderBriefTab,
  renderCountryProfileTab,
  renderKpiStrip,
  type AssetFilter,
} from './ui';

const CHOROPLETH_RAMPS: Record<'dark' | 'light', string[]> = {
  dark: ['#0f1a2b', '#162944', '#1d4ed8', '#0284c7', '#38bdf8', '#7dd3fc'],
  light: ['#edeae2', '#dbeafe', '#93c5fd', '#3b82f6', '#1d4ed8', '#1e3a8a'],
};

const COUNTRY_COORDS: Record<string, [number, number, number]> = {
  USA: [-98, 39, 3.2],
  CAN: [-102, 56, 2.8],
  GBR: [-1.5, 53.5, 4.5],
  FRA: [2.2, 46.6, 4.4],
  DEU: [10.4, 51.1, 4.4],
  NLD: [5.3, 52.1, 5.4],
  NOR: [10.5, 63.5, 3.8],
  ARE: [54.4, 24.4, 5.6],
  SAU: [45.0, 24.0, 4.1],
  SGP: [103.8, 1.35, 6.2],
  MYS: [102.5, 2.5, 4.6],
  CHN: [105.0, 35.8, 3.2],
  TWN: [120.9, 23.7, 5.8],
  KOR: [127.7, 36.4, 5.2],
  JPN: [138.2, 36.2, 4.3],
  IND: [78.9, 21.1, 3.6],
  AUS: [134.5, -25.2, 3.2],
};

interface HubCallout {
  label: string;
  val: string;
  lon: number;
  lat: number;
  iso3: string;
  kind: 'adoption' | 'compute' | 'policy';
}

const HUB_CALLOUTS: HubCallout[] = [
  { label: 'US', val: '13.6 GW', lon: -96.5, lat: 39.2, iso3: 'USA', kind: 'compute' },
  { label: 'UAE', val: '73.3%', lon: 54.4, lat: 24.4, iso3: 'ARE', kind: 'adoption' },
  { label: 'SGP', val: '64.3%', lon: 103.8, lat: 1.35, iso3: 'SGP', kind: 'adoption' },
  { label: 'TSMC', val: '3nm/CoWoS', lon: 120.28, lat: 23.11, iso3: 'TWN', kind: 'policy' },
  { label: 'CHN', val: '1.1 GW', lon: 105.0, lat: 35.8, iso3: 'CHN', kind: 'compute' },
  { label: 'UK', val: '43.7%', lon: -2.0, lat: 53.8, iso3: 'GBR', kind: 'adoption' },
  { label: 'NOR', val: '49.4%', lon: 10.5, lat: 63.5, iso3: 'NOR', kind: 'adoption' },
  { label: 'FRA', val: '49.6%', lon: 2.2, lat: 46.6, iso3: 'FRA', kind: 'adoption' },
  { label: 'ASML', val: 'EUV', lon: 5.41, lat: 51.41, iso3: 'NLD', kind: 'policy' },
  { label: 'IND', val: '18.5%', lon: 78.9, lat: 21.1, iso3: 'IND', kind: 'adoption' },
];

const CORRIDOR_LINKS: Array<[[number, number], [number, number], string]> = [
  [[5.41, 51.41], [120.28, 23.11], 'ASML EUV -> TSMC'],
  [[127.43, 36.64], [120.28, 23.11], 'SK Hynix HBM -> TSMC'],
  [[120.28, 23.11], [-99.73, 32.45], '3nm / CoWoS -> Abilene Stargate'],
  [[120.28, 23.11], [-90.15, 35.06], 'GPU Supply -> Memphis Colossus'],
  [[120.28, 23.11], [54.38, 24.45], 'Compute -> Stargate UAE'],
  [[-122.42, 37.77], [-0.13, 51.51], 'SF <-> London Frontier Axis'],
  [[17.43, 68.44], [2.35, 48.86], 'Nordic Hydro -> EU Compute'],
];

type ThemeMode = 'dark' | 'light';
type DrawerTab = 'brief' | 'profile' | 'assets';

const state = {
  theme: 'dark' as ThemeMode,
  tab: 'brief' as DrawerTab,
  driver: 'ALL' as PowerDriver,
  assetFilter: 'ALL' as AssetFilter,
  showCorridors: true,
  quarterIdx: 3,
  selectedIso3: 'ARE',
  selectedAsset: null as AssetProps | null,
  isPlaying: false,
  playTimer: 0 as number | undefined,
  atlas: null as AtlasSummary | null,
  countriesGeo: null as GeoJSON.FeatureCollection | null,
  assetsGeo: null as GeoJSON.FeatureCollection | null,
  assets: [] as AssetProps[],
  countryMap: new Map<string, CountryProfileProps>(),
  mediansByQuarter: {} as Record<QuarterMeta['key'], number>,
};

let map: maplibregl.Map;
const hubDomMap = new Map<string, HTMLButtonElement>();

const dom = {
  syncStatus: document.getElementById('sync-status')!,
  mapStage: document.getElementById('map-stage')!,
  hubLabels: document.getElementById('hub-labels')!,
  kpiStrip: document.getElementById('kpi-strip')!,
  mapTooltip: document.getElementById('map-tooltip')!,
  drawerBody: document.getElementById('drawer-body')!,
  tabBrief: document.getElementById('tab-brief') as HTMLButtonElement,
  tabProfile: document.getElementById('tab-profile') as HTMLButtonElement,
  tabAssets: document.getElementById('tab-assets') as HTMLButtonElement,
  themeToggle: document.getElementById('theme-toggle') as HTMLButtonElement,
  themeLabel: document.getElementById('theme-label')!,
  corridorsToggle: document.getElementById('corridors-toggle') as HTMLButtonElement,
  jumpSearch: document.getElementById('jump-search') as HTMLInputElement,
  searchResults: document.getElementById('search-results')!,
  playBtn: document.getElementById('play-btn') as HTMLButtonElement,
  activeQuarterLabel: document.getElementById('active-quarter-label')!,
  legendQuarterTitle: document.getElementById('legend-quarter-title')!,
  quarterSteps: document.getElementById('quarter-steps')!,
  globalMedianStat: document.getElementById('global-median-stat')!,
  globalSpark: document.getElementById('global-spark')!,
  timelineNote: document.getElementById('timeline-note')!,
};

function currentQuarter(): QuarterMeta {
  const qs = state.atlas?.quarters ?? [
    { key: 'h1_2025', label: 'H1 2025' },
    { key: 'h2_2025', label: 'H2 2025' },
    { key: 'q1_2026', label: 'Q1 2026' },
    { key: 'q2_2026', label: 'Q2 2026' },
  ];
  return qs[Math.min(state.quarterIdx, qs.length - 1)];
}

function adoptionFieldForQuarter(q: QuarterMeta): string {
  return `adoption_${q.key}`;
}

function buildFillColorExpr(q: QuarterMeta, theme: ThemeMode): maplibregl.ExpressionSpecification {
  const field = adoptionFieldForQuarter(q);
  const r = CHOROPLETH_RAMPS[theme];
  return [
    'case',
    ['==', ['get', field], null],
    r[0],
    [
      'step',
      ['get', field],
      r[1],
      12,
      r[2],
      25,
      r[3],
      40,
      r[4],
      55,
      r[5],
    ],
  ] as unknown as maplibregl.ExpressionSpecification;
}

function buildGraticule(): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (let lon = -180; lon < 180; lon += 30) {
    const coords: number[][] = [];
    for (let lat = -85; lat <= 85; lat += 5) coords.push([lon, lat]);
    features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } });
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const coords: number[][] = [];
    for (let lon = -180; lon <= 180; lon += 5) coords.push([lon, lat]);
    features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } });
  }
  return { type: 'FeatureCollection', features };
}

function slerpGreatCircle(a: [number, number], b: [number, number], steps = 36): number[][] {
  const rad = Math.PI / 180;
  const deg = 180 / Math.PI;
  const toVec = (lon: number, lat: number): [number, number, number] => {
    const la = lat * rad;
    const lo = lon * rad;
    return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  };
  const v1 = toVec(a[0], a[1]);
  const v2 = toVec(b[0], b[1]);
  const dot = Math.max(-1, Math.min(1, v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]));
  const omega = Math.acos(dot);
  const sinO = Math.sin(omega);
  const pts: number[][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const k1 = sinO < 1e-4 ? 1 - t : Math.sin((1 - t) * omega) / sinO;
    const k2 = sinO < 1e-4 ? t : Math.sin(t * omega) / sinO;
    const x = k1 * v1[0] + k2 * v2[0];
    const y = k1 * v1[1] + k2 * v2[1];
    const z = k1 * v1[2] + k2 * v2[2];
    const lat = Math.atan2(z, Math.hypot(x, y)) * deg;
    const lon = Math.atan2(y, x) * deg;
    pts.push([Number(lon.toFixed(2)), Number(lat.toFixed(2))]);
  }
  return pts;
}

function buildCorridorsGeo(): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: CORRIDOR_LINKS.map(([start, end, label]) => ({
      type: 'Feature',
      properties: { label },
      geometry: { type: 'LineString', coordinates: slerpGreatCircle(start, end, 36) },
    })),
  };
}

function buildAtlasStyle(theme: ThemeMode): maplibregl.StyleSpecification {
  const isDark = theme === 'dark';
  const q = currentQuarter();
  const eventGeo: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: (state.atlas?.events ?? []).map((ev) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [ev.lon, ev.lat] },
      properties: { ...ev },
    })),
  };

  return {
    version: 8,
    projection: { type: 'globe' },
    sky: {
      'sky-color': isDark ? '#060a10' : '#dde5ef',
      'horizon-color': isDark ? '#152540' : '#f5f2eb',
      'sky-horizon-blend': 0.52,
      'atmosphere-blend': 0.65,
    },
    sources: {
      graticule: { type: 'geojson', data: buildGraticule() },
      countries: {
        type: 'geojson',
        data: state.countriesGeo ?? { type: 'FeatureCollection', features: [] },
      },
      corridors: {
        type: 'geojson',
        data: buildCorridorsGeo(),
      },
      assets: {
        type: 'geojson',
        data: state.assetsGeo ?? { type: 'FeatureCollection', features: [] },
      },
      events: { type: 'geojson', data: eventGeo },
    },
    layers: [
      {
        id: 'ocean-bg',
        type: 'background',
        paint: {
          'background-color': isDark ? '#0a1524' : '#dce4ef',
        },
      },
      {
        id: 'graticule-lines',
        type: 'line',
        source: 'graticule',
        paint: {
          'line-color': isDark ? 'rgba(56, 189, 248, 0.1)' : 'rgba(17, 24, 39, 0.08)',
          'line-width': 0.7,
        },
      },
      {
        id: 'countries-fill',
        type: 'fill',
        source: 'countries',
        paint: {
          'fill-color': buildFillColorExpr(q, theme),
          'fill-opacity': 0.92,
        },
      },
      {
        id: 'countries-outline',
        type: 'line',
        source: 'countries',
        paint: {
          'line-color': isDark ? 'rgba(148, 163, 184, 0.34)' : 'rgba(100, 116, 139, 0.38)',
          'line-width': 0.8,
        },
      },
      {
        id: 'countries-highlight',
        type: 'line',
        source: 'countries',
        filter: ['==', ['get', 'iso3'], state.selectedIso3],
        paint: {
          'line-color': isDark ? '#7dd3fc' : '#1e3a8a',
          'line-width': 2.4,
        },
      },
      {
        id: 'corridors-layer',
        type: 'line',
        source: 'corridors',
        layout: {
          visibility: state.showCorridors ? 'visible' : 'none',
        },
        paint: {
          'line-color': isDark ? 'rgba(251, 191, 36, 0.48)' : 'rgba(14, 116, 144, 0.44)',
          'line-width': 1.35,
          'line-dasharray': [3, 2.5],
        },
      },
      {
        id: 'assets-halo',
        type: 'circle',
        source: 'assets',
        filter: state.driver === 'ALL' ? true : ['==', ['get', 'assetClass'], state.driver],
        paint: {
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['coalesce', ['get', 'powerMw'], 200],
            0,
            8,
            300,
            10,
            1000,
            16,
            2500,
            22,
          ],
          'circle-color': [
            'match',
            ['get', 'assetClass'],
            'ENERGY_GRID',
            '#10b981',
            'STRATEGIC_POLICY',
            '#c084fc',
            '#f59e0b',
          ],
          'circle-opacity': isDark ? 0.36 : 0.24,
          'circle-blur': 0.75,
        },
      },
      {
        id: 'assets-layer',
        type: 'circle',
        source: 'assets',
        filter: state.driver === 'ALL' ? true : ['==', ['get', 'assetClass'], state.driver],
        paint: {
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['coalesce', ['get', 'powerMw'], 200],
            0,
            4,
            300,
            5,
            1000,
            8.5,
            2500,
            11.5,
          ],
          'circle-color': [
            'match',
            ['get', 'assetClass'],
            'ENERGY_GRID',
            '#10b981',
            'STRATEGIC_POLICY',
            '#c084fc',
            isDark ? '#fde68a' : '#d97706',
          ],
          'circle-opacity': 0.94,
          'circle-stroke-width': 1.2,
          'circle-stroke-color': isDark ? '#0b0f14' : '#ffffff',
        },
      },
      {
        id: 'events-layer',
        type: 'circle',
        source: 'events',
        filter: state.driver === 'ALL' ? true : ['==', ['get', 'powerDriver'], state.driver],
        paint: {
          'circle-radius': 4,
          'circle-color': isDark ? '#fb7185' : '#e11d48',
          'circle-opacity': 0.88,
          'circle-stroke-width': 4,
          'circle-stroke-color': 'rgba(251, 113, 133, 0.26)',
        },
      },
    ],
  };
}

function setupHubLabels(): void {
  dom.hubLabels.textContent = '';
  hubDomMap.clear();
  for (const hub of HUB_CALLOUTS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `hub-tag is-${hub.kind}`;
    const nameSpan = document.createElement('span');
    nameSpan.textContent = hub.label;
    const valSpan = document.createElement('span');
    valSpan.className = 'hub-val';
    valSpan.textContent = hub.val;
    btn.append(nameSpan, valSpan);
    btn.addEventListener('click', () => focusCountry(hub.iso3, true));
    dom.hubLabels.appendChild(btn);
    hubDomMap.set(hub.label, btn);
  }
}

function syncHubLabels(): void {
  if (!map) return;
  const center = map.getCenter();
  const zoom = map.getZoom();
  const rad = Math.PI / 180;
  const lat1 = center.lat * rad;
  const lon1 = center.lng * rad;
  const w = dom.mapStage.clientWidth;
  const h = dom.mapStage.clientHeight;
  const placed: Array<{ x: number; y: number }> = [];

  for (const hub of HUB_CALLOUTS) {
    const el = hubDomMap.get(hub.label);
    if (!el) continue;

    const lat2 = hub.lat * rad;
    const lon2 = hub.lon * rad;
    const cosD =
      Math.sin(lat1) * Math.sin(lat2) + Math.cos(lat1) * Math.cos(lat2) * Math.cos(lon2 - lon1);
    const angleDeg = Math.acos(Math.max(-1, Math.min(1, cosD))) * (180 / Math.PI);

    if (angleDeg > 70 || (zoom > 4.2 && angleDeg > 34)) {
      el.style.display = 'none';
      continue;
    }

    const pt = map.project([hub.lon, hub.lat]);
    if (pt.x < 44 || pt.x > w - 44 || pt.y < 64 || pt.y > h - 68) {
      el.style.display = 'none';
      continue;
    }

    const collides = placed.some((p) => Math.abs(p.x - pt.x) < 88 && Math.abs(p.y - pt.y) < 28);
    if (collides) {
      el.style.display = 'none';
      continue;
    }

    placed.push({ x: pt.x, y: pt.y });
    el.style.display = 'inline-flex';
    el.style.left = `${Math.round(pt.x)}px`;
    el.style.top = `${Math.round(pt.y)}px`;
    el.style.opacity = angleDeg > 60 ? '0.68' : '0.96';
  }
}

function applyDriverFilterToMap(): void {
  if (!map.isStyleLoaded()) return;
  const assetFilter = (
    state.driver === 'ALL' ? null : ['==', ['get', 'assetClass'], state.driver]
  ) as maplibregl.FilterSpecification | null;
  if (map.getLayer('assets-layer')) map.setFilter('assets-layer', assetFilter);
  if (map.getLayer('assets-halo')) map.setFilter('assets-halo', assetFilter);
  if (map.getLayer('events-layer')) {
    map.setFilter(
      'events-layer',
      (state.driver === 'ALL'
        ? null
        : ['==', ['get', 'powerDriver'], state.driver]) as maplibregl.FilterSpecification | null
    );
  }
}

function computeMedians(atlas: AtlasSummary): void {
  const keys: Array<QuarterMeta['key']> = ['h1_2025', 'h2_2025', 'q1_2026', 'q2_2026'];
  for (const k of keys) {
    const vals = atlas.countries
      .map((c) => getAdoptionForQuarter(c, k))
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);
    const mid = Math.floor(vals.length / 2);
    const med = vals.length % 2 !== 0 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2;
    state.mediansByQuarter[k] = Number(med.toFixed(1));
  }
}

function updateQuarterVisuals(): void {
  const q = currentQuarter();
  const med = state.mediansByQuarter[q.key] ?? 15.4;
  dom.activeQuarterLabel.textContent = q.label;
  dom.legendQuarterTitle.textContent = `GenAI Population Adoption (${q.label})`;
  dom.globalMedianStat.textContent = `Median ${med.toFixed(1)}%`;
  if (state.atlas) {
    renderKpiStrip(dom.kpiStrip, state.atlas, med);
  }
  for (const btn of Array.from(dom.quarterSteps.children)) {
    btn.classList.toggle('is-active', btn.getAttribute('data-qkey') === q.key);
  }
  if (map.isStyleLoaded() && map.getLayer('countries-fill')) {
    map.setPaintProperty('countries-fill', 'fill-color', buildFillColorExpr(q, state.theme));
  }
  renderActiveDrawer();
}

function setActiveTab(tab: DrawerTab): void {
  state.tab = tab;
  dom.tabBrief.classList.toggle('is-active', tab === 'brief');
  dom.tabProfile.classList.toggle('is-active', tab === 'profile');
  dom.tabAssets.classList.toggle('is-active', tab === 'assets');
  dom.tabBrief.setAttribute('aria-selected', String(tab === 'brief'));
  dom.tabProfile.setAttribute('aria-selected', String(tab === 'profile'));
  dom.tabAssets.setAttribute('aria-selected', String(tab === 'assets'));
  renderActiveDrawer();
}

function focusCountry(iso3: string, fly = true): void {
  const country = state.countryMap.get(iso3);
  if (!country) return;
  state.selectedIso3 = iso3;
  state.selectedAsset = null;
  if (map.isStyleLoaded() && map.getLayer('countries-highlight')) {
    map.setFilter('countries-highlight', ['==', ['get', 'iso3'], iso3]);
  }
  if (fly && COUNTRY_COORDS[iso3]) {
    const [lon, lat, zoom] = COUNTRY_COORDS[iso3];
    map.flyTo({ center: [lon, lat], zoom, duration: 850 });
  }
  setActiveTab('profile');
}

function focusAsset(asset: AssetProps, fly = true): void {
  state.selectedAsset = asset;
  if (asset.iso3) {
    state.selectedIso3 = asset.iso3;
    if (map.isStyleLoaded() && map.getLayer('countries-highlight')) {
      map.setFilter('countries-highlight', ['==', ['get', 'iso3'], asset.iso3]);
    }
  }
  if (fly) {
    map.flyTo({ center: [asset.lon, asset.lat], zoom: 5.2, duration: 850 });
  }
  setActiveTab('profile');
}

function renderActiveDrawer(): void {
  if (!state.atlas) return;
  const q = currentQuarter();
  if (state.tab === 'brief') {
    renderBriefTab(
      dom.drawerBody,
      state.atlas,
      q,
      state.driver,
      (iso3) => focusCountry(iso3, true),
      (ev) => {
        if (ev.countryIso) {
          focusCountry(ev.countryIso, false);
        }
        map.flyTo({ center: [ev.lon, ev.lat], zoom: 4.5, duration: 800 });
      }
    );
  } else if (state.tab === 'profile') {
    if (state.selectedAsset) {
      renderAssetProfileTab(dom.drawerBody, state.selectedAsset);
    } else {
      const c = state.countryMap.get(state.selectedIso3) ?? state.atlas.topAdoption[0];
      if (c) {
        renderCountryProfileTab(
          dom.drawerBody,
          c,
          q,
          state.assets,
          state.atlas.events,
          (asset) => focusAsset(asset, true)
        );
      }
    }
  } else {
    renderAssetsTab(
      dom.drawerBody,
      state.atlas,
      state.assets,
      state.assetFilter,
      (f) => {
        state.assetFilter = f;
        renderActiveDrawer();
      },
      (asset) => focusAsset(asset, true),
      (iso3) => focusCountry(iso3, true)
    );
  }
}

function setupQuarterButtons(): void {
  const qs = state.atlas?.quarters ?? [];
  dom.quarterSteps.textContent = '';
  qs.forEach((q, idx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `q-btn${idx === state.quarterIdx ? ' is-active' : ''}`;
    b.textContent = q.label;
    b.setAttribute('data-qkey', q.key);
    b.addEventListener('click', () => {
      state.quarterIdx = idx;
      stopPlayback();
      updateQuarterVisuals();
    });
    dom.quarterSteps.appendChild(b);
  });
}

function stopPlayback(): void {
  state.isPlaying = false;
  dom.playBtn.textContent = 'Play';
  if (state.playTimer !== undefined) {
    window.clearInterval(state.playTimer);
    state.playTimer = undefined;
  }
}

function togglePlayback(): void {
  if (state.isPlaying) {
    stopPlayback();
    return;
  }
  state.isPlaying = true;
  dom.playBtn.textContent = 'Pause';
  const count = state.atlas?.quarters.length ?? 4;
  state.playTimer = window.setInterval(() => {
    state.quarterIdx = (state.quarterIdx + 1) % count;
    updateQuarterVisuals();
  }, 1500);
}

function setTheme(theme: ThemeMode): void {
  state.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  dom.themeLabel.textContent = theme === 'dark' ? 'Paper' : 'Obsidian';
  if (map) {
    map.setStyle(buildAtlasStyle(theme));
  }
}

function showTooltip(point: { x: number; y: number }, title: string, metric: string, sub: string): void {
  dom.mapTooltip.textContent = '';
  const t = document.createElement('div');
  t.className = 'tooltip-title';
  t.textContent = title;
  const m = document.createElement('div');
  m.className = 'tooltip-metric';
  m.textContent = metric;
  const s = document.createElement('div');
  s.className = 'tooltip-sub';
  s.textContent = sub;
  dom.mapTooltip.append(t, m, s);

  const maxX = Math.max(16, dom.mapStage.clientWidth - 260);
  const maxY = Math.max(16, dom.mapStage.clientHeight - 90);
  dom.mapTooltip.style.left = `${Math.min(maxX, Math.max(12, point.x + 14))}px`;
  dom.mapTooltip.style.top = `${Math.min(maxY, Math.max(60, point.y - 12))}px`;
  dom.mapTooltip.hidden = false;
}

function setupSearch(): void {
  const updateList = () => {
    const q = dom.jumpSearch.value.trim().toLowerCase();
    dom.searchResults.textContent = '';
    if (!q || !state.atlas) {
      dom.searchResults.hidden = true;
      return;
    }

    const matches: Array<{ title: string; meta: string; onPick: () => void }> = [];
    for (const c of state.atlas.countries) {
      if (c.name.toLowerCase().includes(q) || c.iso3.toLowerCase() === q) {
        matches.push({
          title: c.name,
          meta: c.adoption_q2_2026 !== null ? `${c.adoption_q2_2026}%` : c.iso3,
          onPick: () => focusCountry(c.iso3, true),
        });
      }
      if (matches.length >= 6) break;
    }
    for (const a of state.assets) {
      if (a.name.toLowerCase().includes(q) || (a.city ?? '').toLowerCase().includes(q)) {
        matches.push({
          title: a.name,
          meta: a.powerMw ? `${a.powerMw} MW` : a.iso3 ?? '',
          onPick: () => focusAsset(a, true),
        });
      }
      if (matches.length >= 10) break;
    }

    if (matches.length === 0) {
      dom.searchResults.hidden = true;
      return;
    }
    for (const m of matches) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-item';
      const left = document.createElement('span');
      left.textContent = m.title;
      const right = document.createElement('small');
      right.textContent = m.meta;
      btn.append(left, right);
      btn.addEventListener('click', () => {
        dom.jumpSearch.value = '';
        dom.searchResults.hidden = true;
        m.onPick();
      });
      dom.searchResults.appendChild(btn);
    }
    dom.searchResults.hidden = false;
  };

  dom.jumpSearch.addEventListener('input', updateList);
  document.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
      e.preventDefault();
      dom.jumpSearch.focus();
    } else if (e.key === 'Escape') {
      dom.searchResults.hidden = true;
      dom.jumpSearch.blur();
    }
  });
}

async function bootstrap(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const qTheme = params.get('theme');
  const qTab = params.get('tab');
  const qFocus = params.get('focus');

  if (qTheme === 'light' || qTheme === 'dark') {
    state.theme = qTheme;
    document.documentElement.setAttribute('data-theme', qTheme);
    dom.themeLabel.textContent = qTheme === 'dark' ? 'Paper' : 'Obsidian';
  }

  const [atlasRes, countriesRes, assetsRes] = await Promise.all([
    fetch('./data/atlas.json'),
    fetch('./data/countries.geojson'),
    fetch('./data/assets.geojson'),
  ]);
  const atlas = (await atlasRes.json()) as AtlasSummary;
  const countriesGeo = (await countriesRes.json()) as GeoJSON.FeatureCollection;
  const assetsGeo = (await assetsRes.json()) as GeoJSON.FeatureCollection;

  state.atlas = atlas;
  state.countriesGeo = countriesGeo;
  state.assetsGeo = assetsGeo;
  state.assets = assetsGeo.features.map((f) => {
    const coords = (f.geometry as GeoJSON.Point).coordinates;
    return { ...(f.properties as Omit<AssetProps, 'lat' | 'lon'>), lon: coords[0], lat: coords[1] };
  });
  for (const c of atlas.countries) {
    state.countryMap.set(c.iso3, c);
  }
  computeMedians(atlas);

  const syncDate = new Date(atlas.as_of_ts);
  dom.syncStatus.textContent = `PIT ${syncDate.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  dom.timelineNote.textContent = `${atlas.stats.adoptionEconomies} economies · Ages 15–64 GenAI share`;

  const q = currentQuarter();
  const med = state.mediansByQuarter[q.key] ?? 15.4;
  dom.globalMedianStat.textContent = `Median ${med.toFixed(1)}%`;
  dom.globalSpark.textContent = '';
  dom.globalSpark.appendChild(
    buildGlobalMedianSpark([
      state.mediansByQuarter.h1_2025,
      state.mediansByQuarter.h2_2025,
      state.mediansByQuarter.q1_2026,
      state.mediansByQuarter.q2_2026,
    ])
  );
  renderKpiStrip(dom.kpiStrip, atlas, med);
  setupQuarterButtons();
  setupHubLabels();
  setupSearch();

  const startFocus = qFocus && state.countryMap.has(qFocus.toUpperCase()) ? qFocus.toUpperCase() : '';
  const startCoord = startFocus && COUNTRY_COORDS[startFocus] ? COUNTRY_COORDS[startFocus] : [-24, 28, 1.92];

  map = new maplibregl.Map({
    container: 'globe-map',
    style: buildAtlasStyle(state.theme),
    center: [startCoord[0], startCoord[1]],
    zoom: startCoord[2],
    attributionControl: false,
  });

  map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');

  map.on('load', () => {
    applyDriverFilterToMap();
    syncHubLabels();
  });
  map.on('style.load', () => {
    applyDriverFilterToMap();
    syncHubLabels();
  });
  map.on('move', syncHubLabels);
  map.on('render', syncHubLabels);
  map.once('idle', () => {
    syncHubLabels();
    document.body.setAttribute('data-atlas-ready', 'true');
  });

  map.on('click', 'assets-layer', (e) => {
    const feat = e.features?.[0];
    if (!feat) return;
    const coords = (feat.geometry as GeoJSON.Point).coordinates;
    focusAsset({ ...(feat.properties as Omit<AssetProps, 'lat' | 'lon'>), lon: coords[0], lat: coords[1] }, true);
  });
  map.on('click', 'countries-fill', (e) => {
    const feat = e.features?.[0];
    const iso3 = feat?.properties?.iso3 as string | undefined;
    if (iso3 && state.countryMap.has(iso3)) {
      focusCountry(iso3, true);
    }
  });
  map.on('mousemove', (e) => {
    const assetHits = map.queryRenderedFeatures(e.point, { layers: ['assets-layer'] });
    if (assetHits.length > 0) {
      map.getCanvas().style.cursor = 'pointer';
      const p = assetHits[0].properties as AssetProps;
      showTooltip(
        e.point,
        p.name,
        p.powerMw ? `${p.powerMw} MW · ${p.subType}` : p.subType,
        p.operator || p.country
      );
      return;
    }
    const cHits = map.queryRenderedFeatures(e.point, { layers: ['countries-fill'] });
    if (cHits.length > 0) {
      map.getCanvas().style.cursor = 'pointer';
      const cp = cHits[0].properties as CountryProfileProps;
      const val = getAdoptionForQuarter(cp, currentQuarter().key);
      showTooltip(
        e.point,
        cp.name,
        val !== null ? `GenAI Adoption: ${Number(val).toFixed(1)}%` : 'Adoption N/A',
        cp.tracked_mw > 0
          ? `${(Number(cp.tracked_mw) / 1000).toFixed(1)} GW tracked · ${cp.bottleneck}`
          : cp.bottleneck || 'Tracked economy'
      );
      return;
    }
    map.getCanvas().style.cursor = '';
    dom.mapTooltip.hidden = true;
  });
  map.on('mouseleave', 'countries-fill', () => {
    dom.mapTooltip.hidden = true;
  });

  // Wire controls
  dom.tabBrief.addEventListener('click', () => setActiveTab('brief'));
  dom.tabProfile.addEventListener('click', () => setActiveTab('profile'));
  dom.tabAssets.addEventListener('click', () => setActiveTab('assets'));
  dom.themeToggle.addEventListener('click', () => setTheme(state.theme === 'dark' ? 'light' : 'dark'));
  dom.playBtn.addEventListener('click', togglePlayback);

  dom.corridorsToggle.addEventListener('click', () => {
    state.showCorridors = !state.showCorridors;
    dom.corridorsToggle.classList.toggle('is-active', state.showCorridors);
    dom.corridorsToggle.setAttribute('aria-pressed', String(state.showCorridors));
    if (map.isStyleLoaded() && map.getLayer('corridors-layer')) {
      map.setLayoutProperty('corridors-layer', 'visibility', state.showCorridors ? 'visible' : 'none');
    }
  });

  document.querySelectorAll<HTMLButtonElement>('.driver-pill[data-driver]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.driver-pill[data-driver]').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      state.driver = (btn.dataset.driver as PowerDriver) || 'ALL';
      applyDriverFilterToMap();
      renderActiveDrawer();
    });
  });

  if (startFocus) {
    state.selectedIso3 = startFocus;
    setActiveTab('profile');
  } else if (qTab === 'assets' || qTab === 'profile' || qTab === 'brief') {
    setActiveTab(qTab);
  } else {
    renderActiveDrawer();
  }
}

bootstrap().catch((err) => {
  dom.syncStatus.textContent = `Load error: ${err instanceof Error ? err.message : String(err)}`;
});
