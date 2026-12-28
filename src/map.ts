/** The kit's world map: engraved land, marks, threads and callouts. It knows nothing about the data; a Scene says what to draw. */
import { geoArea, geoCentroid, geoNaturalEarth1, geoPath } from 'd3-geo';
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import { cutLines, shore, thickness } from './engrave';
import { token as kitToken } from './kit';
import { toneOf } from './regions';

export type LngLat = [number, number];
export type Country = Feature<Polygon | MultiPolygon, { iso3: string; name: string; [k: string]: unknown }>;
export type Shape = 'disc' | 'square' | 'ring' | 'news' | 'wedge';
export interface Mark { at: LngLat; r: number; shape: Shape; name: string; lines: [string, string][]; faint?: boolean;
  /** Size a moment ago, so a mark grows from there; and the announced size, drawn as a dashed outline. */
  from?: number; plan?: number; pick?: () => void }
export interface Call { at: LngLat; box: LngLat; big: string; text: string; href?: string; tone?: string }
export interface Thread { from: LngLat; to: LngLat; count: number; tone: string; name: string; lines: [string, string][] }
export interface Scene {
  /** 0 to 1 sets the line weight; null means no data and leaves the land bare. */
  weight: (iso3: string) => number | null;
  read?: (iso3: string) => [string, string][];
  marks?: Mark[]; calls?: Call[]; threads?: Thread[];
  /** Countries to keep bright; the rest fade back. */
  focus?: string[];
}

/** Where to look: a place and how close, or null for the whole world. */
export interface Sight { at: LngLat | null; zoom: number }

/** d3 reads a wrongly wound ring as "everything except this country"; flip those. */
export function readWorld(land: FeatureCollection): Country[] {
  const fix = (poly: number[][][]): number[][][] => geoArea({ type: 'Polygon', coordinates: poly }) > 2 * Math.PI ? poly.map((r) => [...r].reverse()) : poly;
  return (land.features as Country[]).filter((f) => f.properties.iso3 !== 'ATF').map((f) => {
    const g = f.geometry;
    return { ...f, geometry: g.type === 'Polygon' ? { type: 'Polygon', coordinates: fix(g.coordinates) } : { type: 'MultiPolygon', coordinates: g.coordinates.map(fix) } };
  });
}

/** Middle of the largest landmass, so France is not placed in the Atlantic by its territories. */
export function middle(c: Country): LngLat {
  const parts = c.geometry.type === 'Polygon' ? [c.geometry.coordinates] : c.geometry.coordinates;
  return geoCentroid(parts.map((p) => ({ type: 'Polygon' as const, coordinates: p })).sort((x, y) => geoArea(y) - geoArea(x))[0]);
}

const make = (tag: string, cls = '', text = ''): HTMLElement => Object.assign(document.createElement(tag), { className: cls, textContent: text });

export function createMap(host: HTMLElement, world: Country[], onPick: (iso3: string | null) => void) {
  host.classList.add('map');
  const token = (name: string): string => kitToken(name, host);
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  const calls = make('div', 'calls');
  const tip = make('div', 'tip');
  tip.hidden = true;
  const zoomBox = make('div', 'zoom');
  // Nothing shows until the map has its size, so nothing jumps.
  canvas.hidden = zoomBox.hidden = calls.hidden = true;
  host.append(canvas, zoomBox, tip, calls);
  const ctx = canvas.getContext('2d')!;
  const base = document.createElement('canvas');
  const pen = base.getContext('2d')!;
  const sheet = document.createElement('canvas');
  const sheetPen = sheet.getContext('2d')!;
  const ids = document.createElement('canvas');
  const idPen = ids.getContext('2d', { willReadFrequently: true })!;
  const proj = geoNaturalEarth1().rotate([-11, 0]);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let [W, H] = [0, 0];
  let [k, tx, ty] = [1, 0, 0];
  const codes = world.map((c) => c.properties.iso3);
  let flat: Path2D[] = [];
  let shapes = new Map<string, Path2D>();
  let lines: Path2D[] = [];
  let pixels = new Uint8ClampedArray(0);
  let coast = new Path2D();
  let scene: Scene = { weight: () => null };
  let shown = new Map<string, number>();
  let grown = 1;
  let hover: string | null = null;
  let chosen: string | null = null;
  let run = 0;
  let pulse = -1;

  const at = (p: LngLat): [number, number] => { const [x, y] = proj(p)!; return [x * k + tx, y * k + ty]; };
  const bend = (t: Thread, i: number): { a: [number, number]; b: [number, number]; c: [number, number] } => {
    const [a, b] = [at(t.from), at(t.to)];
    const far = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const off = i - (t.count - 1) / 2;
    return { a, b, c: [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - far * 0.2 + off * 5.5] };
  };

  /** Keep the world filling its box: the map may be wider than the box on phones, but its edge never comes inside. */
  function clamp(z: number, x: number, y: number): [number, number, number] {
    const full = proj.scale() * 5.5 * z;
    return [z, Math.max(Math.min(x, Math.max(0, (full - W * z) / 2)), Math.min(W - W * z, -(full - W) / 2 - (W * z - W) / 2)), Math.max(Math.min(y, 0), H - H * z)];
  }
  /** Pan and zoom that put a place in view, to the right of any card on wide screens. */
  function aim(s: Sight): [number, number, number] {
    if (!s.at) return [1, 0, 0];
    const [x, y] = proj(s.at)!;
    return clamp(s.zoom, W * (W < 700 ? 0.5 : 0.62) - x * s.zoom, H / 2 - y * s.zoom);
  }

  /** Move the land to the current pan and zoom, keeping line spacing constant. */
  function place(): void {
    [k, tx, ty] = clamp(k, tx, ty);
    coast = new Path2D();
    const at0 = new DOMMatrix([k, 0, 0, k, tx, ty]);
    shapes = new Map(flat.map((path, i) => { const p = new Path2D(); p.addPath(path, at0); coast.addPath(p); return [codes[i], p]; }));
    // Paint each country in a colour that encodes its number, then read the pixels back: who owns each point.
    idPen.clearRect(0, 0, W, H);
    codes.forEach((iso, i) => { idPen.fillStyle = `rgb(${i}, ${255 - i}, 77)`; idPen.fill(shapes.get(iso)!); });
    pixels = idPen.getImageData(0, 0, W, H).data;
    lines = cutLines(W, H, codes.length, owner);
    drawSheet();
  }
  /** Number of the country at a point, or -1. Blended edge pixels fail the check and count as sea. */
  const owner = (x: number, y: number): number => {
    const i = (Math.min(H - 1, y) * W + x) * 4;
    return pixels[i + 3] === 255 && pixels[i + 2] === 77 && pixels[i] + pixels[i + 1] === 255 && pixels[i] < codes.length ? pixels[i] : -1;
  };

  /** Everything that only changes with the view or theme: sea, ripples, bare land. */
  function drawSheet(): void {
    const dpr = devicePixelRatio || 1;
    sheetPen.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sea = token('--sea');
    sheetPen.fillStyle = sea; sheetPen.fillRect(0, 0, W, H);
    shore(sheetPen, coast, token('--shore'), sea);
    sheetPen.fillStyle = token('--land'); sheetPen.fill(coast);
  }

  function drawBase(): void {
    const dpr = devicePixelRatio || 1;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.drawImage(sheet, 0, 0);
    pen.setTransform(dpr, 0, 0, dpr, 0, 0);
    codes.forEach((iso, i) => {
      const w = shown.get(iso) ?? -1;
      if (w < 0) return;
      pen.globalAlpha = scene.focus && !scene.focus.includes(iso) ? 0.25 : 1;
      pen.strokeStyle = token(toneOf(iso)); pen.lineWidth = thickness(w); pen.stroke(lines[i]);
    });
    pen.globalAlpha = 1;
    pen.strokeStyle = token('--coast'); pen.lineWidth = 1.3; pen.stroke(coast);
  }

  function paint(): void {
    if (!W) return;
    const dpr = devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(base, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const [ink, sea] = [token('--text'), token('--surface')];
    for (const iso of [hover, chosen]) if (iso && shapes.has(iso)) { ctx.strokeStyle = ink; ctx.lineWidth = iso === chosen ? 2.2 : 1.4; ctx.stroke(shapes.get(iso)!); }
    ctx.lineCap = 'round';
    for (const t of scene.threads ?? []) for (let i = 0; i < t.count; i++) {
      const { a, b, c } = bend(t, i);
      ctx.beginPath(); ctx.moveTo(...a);
      // Grow each thread from its start by cutting the curve at `grown`.
      const g = grown;
      const mix = (p: number, q: number): number => p + (q - p) * g;
      const m: [number, number] = [mix(a[0], c[0]), mix(a[1], c[1])];
      const n: [number, number] = [mix(c[0], b[0]), mix(c[1], b[1])];
      ctx.quadraticCurveTo(...m, mix(m[0], n[0]), mix(m[1], n[1]));
      ctx.strokeStyle = token('--land'); ctx.lineWidth = 3.4; ctx.stroke();
      ctx.strokeStyle = token(t.tone); ctx.lineWidth = 1.7; ctx.stroke();
    }
    if (pulse >= 0) for (const t of scene.threads ?? []) for (let i = 0; i < t.count; i += 3) {
      const { a, b, c } = bend(t, i);
      const s = (pulse + i * 0.137) % 1;
      const [x, y] = [0, 1].map((j) => (1 - s) ** 2 * a[j] + 2 * s * (1 - s) * c[j] + s * s * b[j]);
      ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 7); ctx.fillStyle = ink; ctx.fill();
    }
    for (const m of scene.marks ?? []) {
      const [x, y] = at(m.at);
      const close = Math.sqrt(Math.min(k, 3));
      const r = ((m.from ?? 0) + (m.r - (m.from ?? 0)) * grown) * close;
      ctx.globalAlpha = m.faint ? 0.3 : 1;
      ctx.beginPath();
      if (m.shape === 'square') { ctx.moveTo(x, y - r * 1.25); ctx.lineTo(x + r * 1.25, y); ctx.lineTo(x, y + r * 1.25); ctx.lineTo(x - r * 1.25, y); ctx.closePath(); } else if (m.shape === 'wedge') { ctx.moveTo(x, y - r); ctx.lineTo(x + r, y + r * 0.8); ctx.lineTo(x - r, y + r * 0.8); ctx.closePath(); } else ctx.arc(x, y, r, 0, 7);
      if (m.shape === 'ring') { ctx.strokeStyle = sea; ctx.lineWidth = 5; ctx.stroke(); ctx.strokeStyle = token('--behind'); ctx.lineWidth = 3; ctx.stroke(); } else if (r > 0) {
        ctx.fillStyle = token({ disc: '--cat-compute', square: '--cat-compute', news: '--cat-news', wedge: '--cat-site' }[m.shape]);
        ctx.fill(); ctx.strokeStyle = sea; ctx.lineWidth = 1.3; ctx.stroke();
      }
      if (m.plan && m.plan > m.r) { ctx.beginPath(); ctx.arc(x, y, m.plan * close, 0, 7); ctx.setLineDash([3, 3]); ctx.strokeStyle = token('--cat-compute'); ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]); }
      ctx.globalAlpha = 1;
    }
    const narrow = W < 700;
    (scene.calls ?? []).forEach((c, i) => {
      const box = calls.children[i] as HTMLElement;
      const [x, y] = at(c.at);
      ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fillStyle = sea; ctx.fill(); ctx.strokeStyle = token(c.tone ?? '--lead'); ctx.lineWidth = 2.5; ctx.stroke();
      if (narrow) return;
      const [w, h] = [box.offsetWidth, box.offsetHeight];
      const [bx, by] = at(c.box);
      const [l, t] = k > 1 ? [bx, by] : [Math.max(12, Math.min(W - w - 12, bx)), Math.max(8, Math.min(H - h - 8, by))];
      box.style.left = `${l}px`; box.style.top = `${t}px`;
      const [ex, ey] = [Math.max(l, Math.min(l + w, x)), Math.max(t, Math.min(t + h, y))];
      const d = Math.hypot(ex - x, ey - y) || 1;
      ctx.beginPath(); ctx.moveTo(x + ((ex - x) / d) * 6, y + ((ey - y) / d) * 6); ctx.lineTo(ex, ey); ctx.strokeStyle = sea; ctx.lineWidth = 3.5; ctx.stroke(); ctx.strokeStyle = ink; ctx.lineWidth = 1.2; ctx.stroke();
    });
  }
  const redraw = (): void => { drawBase(); paint(); };

  /** Fly from one view to another on a picture of the map, then draw the new view sharply. */
  function fly(to: [number, number, number], done: () => void): void {
    const mine = ++run;
    const from: [number, number, number] = [k, tx, ty];
    if (calm || from.every((v, i) => Math.abs(v - to[i]) < 0.5)) { [k, tx, ty] = to; place(); done(); return; }
    const snap = document.createElement('canvas');
    snap.width = base.width; snap.height = base.height;
    snap.getContext('2d')!.drawImage(base, 0, 0);
    calls.style.visibility = 'hidden'; tip.hidden = true;
    const t0 = performance.now();
    const dpr = devicePixelRatio || 1;
    const step = (now: number): void => {
      if (mine !== run) return;
      const t = Math.min(1, Math.max(0, (now - t0) / 850));
      const e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      const z = from[0] * (to[0] / from[0]) ** e;
      // Move the middle of the view in a straight line while the zoom changes.
      const mid = [0, 1].map((i) => { const half = [W, H][i] / 2; const p = (half - from[i + 1]) / from[0]; const q = (half - to[i + 1]) / to[0]; return half - (p + (q - p) * e) * z; });
      const s = z / from[0];
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = token('--sea'); ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(s, 0, 0, s, (mid[0] - from[1] * s) * dpr, (mid[1] - from[2] * s) * dpr);
      ctx.drawImage(snap, 0, 0);
      if (t < 1) { requestAnimationFrame(step); return; }
      [k, tx, ty] = to; place(); done();
    };
    requestAnimationFrame(step);
  }

  function show(next: Scene, label: string, still = false, sight?: Sight): void {
    if (!W) fit();
    canvas.setAttribute('aria-label', label);
    if (sight && W) fly(aim(sight), () => begin(next, still)); else begin(next, still);
  }

  function begin(next: Scene, still: boolean): void {
    scene = next;
    pulse = -1;
    calls.style.visibility = '';
    calls.replaceChildren(...(next.calls ?? []).map((c) => {
      const box = make(c.href ? 'a' : 'div', 'call');
      if (c.href) box.setAttribute('href', c.href);
      if (c.tone) box.style.setProperty('--tone', `var(${c.tone})`);
      box.append(make('b', '', c.big), ` ${c.text}`);
      return box;
    }));
    tip.hidden = true;
    const from = shown;
    const to = new Map(codes.map((iso) => [iso, next.weight(iso) ?? -1]));
    const mine = ++run;
    const t0 = performance.now();
    const step = (now: number): void => {
      if (mine !== run) return;
      const t = calm || still ? 1 : Math.min(1, Math.max(0, (now - t0) / 620));
      const e = 1 - (1 - t) ** 3;
      if (grown !== 1 || t < 1 || calm || still) {
        grown = e;
        shown = new Map([...to].map(([iso, w]) => { const f = Math.max(0, from.get(iso) ?? 0); return [iso, w < 0 ? (t < 1 && (from.get(iso) ?? -1) >= 0 ? f * (1 - e) : -1) : f + (w - f) * e]; }));
        redraw();
      }
      if (t < 1) { requestAnimationFrame(step); return; }
      // Threads carry moving lights for a few seconds, then rest.
      if (calm || still || !next.threads?.length || now - t0 > 4900) { if (pulse >= 0) { pulse = -1; paint(); } return; }
      pulse = (now - t0) / 1700;
      paint();
      requestAnimationFrame(step);
    };
    if (W) step(t0); else shown = to;
  }

  const under = (x: number, y: number): { mark?: Mark; thread?: Thread; iso: string | null } => {
    const mark = [...(scene.marks ?? [])].reverse().find((m) => { const [mx, my] = at(m.at); return Math.hypot(mx - x, my - y) < Math.max(8, Math.max(m.r, m.plan ?? 0) * Math.sqrt(Math.min(k, 3)) + 2); });
    if (mark) return { mark, iso: null };
    const thread = (scene.threads ?? []).find((t) => {
      const { a, b, c } = bend(t, (t.count - 1) / 2);
      for (let s = 0.08; s < 0.95; s += 0.02) {
        const [px, py] = [0, 1].map((i) => (1 - s) ** 2 * a[i] + 2 * s * (1 - s) * c[i] + s * s * b[i]);
        if (Math.hypot(px - x, py - y) < 5 + t.count * 2.75 * 2 * s * (1 - s)) return true;
      }
      return false;
    });
    if (thread) return { thread, iso: null };
    const i = x >= 0 && y >= 0 && x < W && y < H ? owner(Math.floor(x), Math.floor(y)) : -1;
    return { iso: i < 0 ? null : codes[i] };
  };

  const names = new Map(world.map((c) => [c.properties.iso3, c.properties.name]));
  let drag: { x: number; y: number; tx: number; ty: number; moved: boolean } | null = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, tx, ty, moved: false }; canvas.setPointerCapture(e.pointerId); });
  let queued = false;
  canvas.addEventListener('pointermove', (e) => {
    if (drag) {
      const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
      if (Math.hypot(dx, dy) > 4) drag.moved = true;
      if (!drag.moved) return;
      tx = drag.tx + dx; ty = drag.ty + dy; tip.hidden = true;
      if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; place(); redraw(); }); }
      return;
    }
    const r = canvas.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    const h = under(x, y);
    if (h.iso !== hover) { hover = h.iso; paint(); }
    canvas.style.cursor = h.iso || h.mark?.pick ? 'pointer' : 'grab';
    const [title, rows] = h.mark ? [h.mark.name, h.mark.lines] : h.thread ? [h.thread.name, h.thread.lines] : h.iso ? [names.get(h.iso)!, scene.read?.(h.iso) ?? []] : ['', []];
    tip.hidden = !title;
    if (!title) return;
    tip.replaceChildren(make('b', '', title), ...rows.flatMap(([a, b]) => [make('span', '', a), make('span', 'num', b)]));
    tip.style.left = `${Math.max(4, Math.min(x + 16, W - tip.offsetWidth - 4))}px`;
    tip.style.top = `${Math.max(4, y + 18 + tip.offsetHeight > H ? y - tip.offsetHeight - 12 : y + 18)}px`;
  });
  canvas.addEventListener('pointerup', (e) => {
    const click = drag && !drag.moved;
    drag = null;
    if (!click) return;
    const r = canvas.getBoundingClientRect();
    const h = under(e.clientX - r.left, e.clientY - r.top);
    if (h.mark?.pick) h.mark.pick(); else if (!h.mark && !h.thread) onPick(h.iso);
  });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('pointerleave', () => { tip.hidden = true; if (hover) { hover = null; paint(); } });

  function zoomTo(next: number, cx = W / 2, cy = H / 2): void {
    const z = Math.max(1, Math.min(8, next));
    tx = W / 2 - ((cx - tx) / k) * z; ty = H / 2 - ((cy - ty) / k) * z; k = z;
    place(); redraw();
  }
  for (const [text, label, by] of [['+', 'Zoom in', 1.7], ['−', 'Zoom out', 1 / 1.7]] as [string, string, number][]) {
    const b = make('button', '', text);
    b.setAttribute('type', 'button'); b.setAttribute('aria-label', label);
    b.addEventListener('click', () => zoomTo(k * by));
    zoomBox.append(b);
  }

  /** Size the map to its box. Runs before the first scene too, so map and callouts appear together. */
  function fit(): void {
    const w = host.clientWidth;
    if (!w || w === W) return;
    // Phones show the inhabited middle of the map and pan sideways; the open Pacific falls outside the first view.
    // On large screens the map stays short enough to leave the evidence below in sight.
    const wide = w < 700 ? w * 1.42 : Math.min(w, Math.max(900, innerHeight * 0.64 / 0.455));
    [W, H] = [w, Math.round(wide * 0.455)];
    [k, tx, ty] = [1, 0, 0];
    proj.fitExtent([[(w - wide) / 2 + 4, 10], [(w + wide) / 2 - 4, H - 6]], { type: 'FeatureCollection', features: world });
    const draw = geoPath(proj);
    flat = world.map((c) => new Path2D(draw(c) ?? ''));
    const dpr = devicePixelRatio || 1;
    for (const c of [canvas, base, sheet]) { c.width = W * dpr; c.height = H * dpr; }
    ids.width = W; ids.height = H;
    canvas.hidden = zoomBox.hidden = calls.hidden = false;
    canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    place();
    shown = new Map(codes.map((iso) => [iso, scene.weight(iso) ?? -1]));
    grown = 1; run++;
    redraw();
  }
  new ResizeObserver(fit).observe(host);
  document.fonts.ready.then(paint);
  new MutationObserver(() => { drawSheet(); redraw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  return {
    show,
    /** Back to the whole world. */
    home(): void { if (k > 1 && W) { [k, tx, ty] = [1, 0, 0]; place(); redraw(); } },
    /** Outline a country; with `go`, also bring it to the middle. */
    pick(iso: string | null, go = false): void {
      chosen = iso;
      const s = iso && shapes.get(iso);
      if (s && go && W) { const c = at(middle(world.find((w) => w.properties.iso3 === iso)!)); zoomTo(Math.max(k, 2.6), ...c); } else paint();
    }
  };
}
export type WorldMap = ReturnType<typeof createMap>;
