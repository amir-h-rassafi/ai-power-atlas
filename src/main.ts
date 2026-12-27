import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';
import type {
  AssetProps,
  AtlasSummary,
  CountryProfileProps,
  PowerDriver,
  QuarterMeta,
  ShiftEvent,
} from './types';
import {
  renderAssetProfileTab,
  renderAssetsTab,
  renderBriefTab,
  renderCountryProfileTab,
  renderKpiStrip,
} from './ui';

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
      'sky-color': isDark ? '#060a10' : '#dce6f2',
      'horizon-color': isDark ? '#142a46' : '#f8fafc',
      'sky-horizon-blend': 0.55,
      'atmosphere-blend': 0.65,
    },
    sources: {
      graticule: { type: 'geojson', data: buildGraticule() },
      countries: {
        type: 'geojson',
        data: state.countriesGeo ?? { type: 'FeatureCollection', features: [] },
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
          'background-color': isDark ? '#0d192b' : '#dbe7f3',
        },
      },
      {
        id: 'graticule-lines',
        type: 'line',
        source: 'graticule',
        paint: {
          'line-color': isDark ? 'rgba(56, 189, 248, 0.12)' : 'rgba(15, 23, 42, 0.08)',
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
          'line-color': isDark ? 'rgba(148,163,184,0.38)' : 'rgba(100,116,139,0.4)',
          'line-width': 0.85,
        },
      },
      {
        id: 'countries-highlight',
        type: 'line',
        source: 'countries',
        filter: ['==', ['get', 'iso3'], state.selectedIso3],
        paint: {
          'line-color': isDark ? '#38bdf8' : '#0284c7',
          'line-width': 2.4,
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
            4.5,
            300,
            5.8,
            1000,
            9.0,
            2500,
            13,
          ],
          'circle-color': [
            'match',
            ['get', 'assetClass'],
            'ENERGY_GRID',
            '#34d399',
            'STRATEGIC_POLICY',
            '#fb923c',
            '#38bdf8',
          ],
          'circle-opacity': 0.92,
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
          'circle-radius': 4.2,
          'circle-color': '#f43f5e',
          'circle-opacity': 0.86,
          'circle-stroke-width': 4,
          'circle-stroke-color': 'rgba(244, 63, 94, 0.28)',
        },
      },
    ],
  };
}

const CHOROPLETH_RAMPS: Record<'dark' | 'light', string[]> = {
  dark: ['#192536', '#1b3550', '#155e75', '#0e7490', '#06b6d4', '#22d3ee'],
  light: ['#f1f5f9', '#dbeafe', '#93c5fd', '#38bdf8', '#0284c7', '#0369a1'],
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

type ThemeMode = 'dark' | 'light';
type DrawerTab = 'brief' | 'profile' | 'assets';

const state = {
  theme: 'dark' as ThemeMode,
  tab: 'brief' as DrawerTab,
  driver: 'ALL' as PowerDriver,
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
};

let map: maplibregl.Map;

const dom = {
  syncStatus: document.getElementById('sync-status')!,
  kpiStrip: document.getElementById('kpi-strip')!,
  drawerBody: document.getElementById('drawer-body')!,
  tabBrief: document.getElementById('tab-brief') as HTMLButtonElement,
  tabProfile: document.getElementById('tab-profile') as HTMLButtonElement,
  tabAssets: document.getElementById('tab-assets') as HTMLButtonElement,
  themeToggle: document.getElementById('theme-toggle') as HTMLButtonElement,
  themeLabel: document.getElementById('theme-label')!,
  jumpSearch: document.getElementById('jump-search') as HTMLInputElement,
  searchResults: document.getElementById('search-results')!,
  playBtn: document.getElementById('play-btn') as HTMLButtonElement,
  activeQuarterLabel: document.getElementById('active-quarter-label')!,
  legendQuarterTitle: document.getElementById('legend-quarter-title')!,
  quarterSteps: document.getElementById('quarter-steps')!,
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

function applyDriverFilterToMap(): void {
  if (!map.isStyleLoaded()) return;
  if (map.getLayer('assets-layer')) {
    map.setFilter(
      'assets-layer',
      state.driver === 'ALL' ? null : ['==', ['get', 'assetClass'], state.driver]
    );
  }
  if (map.getLayer('events-layer')) {
    map.setFilter(
      'events-layer',
      state.driver === 'ALL' ? null : ['==', ['get', 'powerDriver'], state.driver]
    );
  }
}

function updateQuarterVisuals(): void {
  const q = currentQuarter();
  dom.activeQuarterLabel.textContent = q.label;
  dom.legendQuarterTitle.textContent = `GenAI Population Adoption (${q.label})`;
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
    map.flyTo({ center: [lon, lat], zoom, duration: 900 });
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
    map.flyTo({ center: [asset.lon, asset.lat], zoom: 5.2, duration: 900 });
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
        map.flyTo({ center: [ev.lon, ev.lat], zoom: 4.5, duration: 850 });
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
  dom.themeLabel.textContent = theme === 'dark' ? 'Light' : 'Dark';
  if (map) {
    map.setStyle(buildAtlasStyle(theme));
  }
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
    dom.themeLabel.textContent = qTheme === 'dark' ? 'Light' : 'Dark';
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

  const syncDate = new Date(atlas.as_of_ts);
  dom.syncStatus.textContent = `PIT ${syncDate.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  const tlNote = document.getElementById('timeline-note');
  if (tlNote) {
    tlNote.textContent = `${atlas.stats.adoptionEconomies} economies · Ages 15–64 GenAI share`;
  }
  renderKpiStrip(dom.kpiStrip, atlas);
  setupQuarterButtons();
  setupSearch();

  const startFocus = qFocus && state.countryMap.has(qFocus.toUpperCase()) ? qFocus.toUpperCase() : '';
  const startCoord = startFocus && COUNTRY_COORDS[startFocus] ? COUNTRY_COORDS[startFocus] : [-15, 28, 1.85];

  map = new maplibregl.Map({
    container: 'globe-map',
    style: buildAtlasStyle(state.theme),
    center: [startCoord[0], startCoord[1]],
    zoom: startCoord[2],
    attributionControl: false,
  });

  map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');

  map.on('load', applyDriverFilterToMap);
  map.on('style.load', applyDriverFilterToMap);
  map.once('idle', () => {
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
  map.on('mouseenter', 'assets-layer', () => {
    map.getCanvas().style.cursor = 'pointer';
  });
  map.on('mouseleave', 'assets-layer', () => {
    map.getCanvas().style.cursor = '';
  });

  // Wire controls
  dom.tabBrief.addEventListener('click', () => setActiveTab('brief'));
  dom.tabProfile.addEventListener('click', () => setActiveTab('profile'));
  dom.tabAssets.addEventListener('click', () => setActiveTab('assets'));
  dom.themeToggle.addEventListener('click', () => setTheme(state.theme === 'dark' ? 'light' : 'dark'));
  dom.playBtn.addEventListener('click', togglePlayback);

  document.querySelectorAll<HTMLButtonElement>('.driver-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.driver-pill').forEach((b) => b.classList.remove('is-active'));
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
