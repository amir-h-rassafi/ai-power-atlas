/** The first-visit guide: a one-minute flight around the map, then a choice of where to go next. */
import { el } from './chart';
import { trackEvent } from '../analytics';
import type { Scene, Sight } from '../map';

export interface Stop { place: string; big: string; tone: string; title: string; text: string; source?: { name: string; url: string }; sight: Sight; scene: Scene;
  /** What the map measures at this stop, and any marks and source line its legend needs. */
  metric: 'adoption' | 'chips' | 'mw' | 'twh'; dots?: string[]; note?: string }
const KEY = 'atlas-tour';
const PATHS: [string, string, string][] = [['#build', 'I want to build something', 'Where demand grows, and what founders start'], ['#chips', 'I follow the money and power', 'Who owns the chips, and who depends on whom'], ['#use', 'I am just curious', 'Where people use AI, and what for']];

export function createTour(stops: Stop[], show: (s: Stop) => void, home: (bare: boolean) => void): { start(): void; close(): void; welcome(): void; running(): boolean } {
  const box = document.getElementById('tour')!;
  let at = -1;
  const seen = (): void => { try { localStorage.setItem(KEY, 'seen'); } catch { /* private mode */ } };
  const button = (text: string, cls: string, run: () => void): HTMLElement => { const b = el('button', { type: 'button', class: cls }, text); b.addEventListener('click', run); return b; };
  const stage = box.closest<HTMLElement>('.stage')!;
  const fill = (...parts: (HTMLElement | string)[]): void => { box.replaceChildren(...parts); box.hidden = false; stage.dataset.tour = at < 0 ? 'offer' : 'on'; };
  const focus = (): void => { const h = box.querySelector<HTMLElement>('h2')!; h.tabIndex = -1; h.focus({ preventScroll: true }); };

  function close(): void {
    if (box.hidden) return;
    seen();
    box.hidden = true;
    delete stage.dataset.tour;
    const was = at;
    at = -1;
    if (was >= 0) home(false);
  }
  function go(i: number): void {
    const was = at;
    at = i;
    if (i === 0 && was < 0) trackEvent('tour_start');
    if (i >= stops.length) {
      trackEvent('tour_complete');
      home(true);
      fill(el('p', { class: 'tour-place' }, 'Now it is your turn'), el('h2', {}, 'What brings you here?'),
        el('div', { class: 'tour-paths' }, ...PATHS.map(([href, name, note]) => el('a', { href }, el('b', {}, name), ' ', el('span', {}, note)))),
        el('div', { class: 'tour-foot' }, button('Back', 'quiet', () => go(stops.length - 1)), button('Stay on the map', 'quiet', close)));
      focus();
      return;
    }
    const s = stops[i];
    const big = el('strong', {}, s.big);
    box.style.setProperty('--tone', `var(${s.tone})`);
    fill(el('p', { class: 'tour-place' }, `${i + 1} of ${stops.length}: ${s.place}`), big, el('h2', {}, s.title), el('p', {}, s.text, ...(s.source ? [' ', el('a', { href: s.source.url }, s.source.name)] : [])),
      el('div', { class: 'tour-bar', 'aria-hidden': 'true' }, ...stops.map((_, n) => el('i', { class: n <= i ? 'on' : '' }))),
      el('div', { class: 'tour-foot' }, button('Skip', 'quiet', close), ...(i ? [button('Back', 'quiet', () => go(i - 1))] : []), button(i === stops.length - 1 ? 'Finish' : 'Next', 'solid', () => go(i + 1))));
    show(s);
    focus();
  }
  document.addEventListener('keydown', (e) => {
    if (at < 0 || (e.target as Element).closest?.('input, select')) return;
    if (e.key === 'ArrowRight' && at < stops.length) go(at + 1);
    else if (e.key === 'ArrowLeft' && at > 0) go(at - 1);
    else if (e.key === 'Escape') close();
  });

  return {
    running: () => at >= 0,
    start: () => { if (stops.length) go(0); },
    close,
    welcome(): void {
      let done = false;
      try { done = localStorage.getItem(KEY) === 'seen'; } catch { /* private mode: offer it every time */ }
      if (done || !stops.length || !box.hidden) return;
      box.style.setProperty('--tone', 'var(--us)');
      fill(el('h2', {}, 'New here? See who runs AI in one minute.'), el('p', {}, `${stops.length} stops around the world, from the machine every chip depends on to the country that uses AI most.`),
        el('div', { class: 'tour-foot' }, button('Start the tour', 'solid', () => go(0)), button('Explore on my own', 'quiet', close)));
    }
  };
}
