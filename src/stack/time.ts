/** The time control: play, step or drag through the dates a source really has. It never shows a date in between. */
import { el } from './chart';

export interface Period { label: string; planned?: boolean }
export interface TimeView { periods: Period[]; latest: number; at: number; note: string }

export function createTime(host: HTMLElement, name: string, pick: (i: number) => void): { set(v: TimeView): void; stop(): void } {
  let view: TimeView = { periods: [], latest: 0, at: 0, note: '' };
  let timer = 0;
  const play = el('button', { type: 'button', class: 'quiet time-play' }, 'Play');
  const range = el('input', { type: 'range', min: '0', step: '1', 'aria-label': name }) as HTMLInputElement;
  const now = el('output', { class: 'time-now' });
  const latest = el('button', { type: 'button', class: 'quiet time-latest' }, 'Latest');
  const note = el('p', { class: 'note time-note' });
  const ends = el('div', { class: 'time-ends', 'aria-hidden': 'true' });
  host.classList.add('time');
  host.append(play, el('div', { class: 'time-rail' }, range, ends), now, latest, note);

  const stop = (): void => { clearInterval(timer); timer = 0; play.textContent = 'Play'; note.setAttribute('aria-live', 'polite'); };
  const go = (i: number): void => { if (i !== view.at) pick(i); };
  play.addEventListener('click', () => {
    if (timer) return stop();
    play.textContent = 'Pause';
    note.setAttribute('aria-live', 'off');
    if (view.at >= view.periods.length - 1) go(0);
    timer = window.setInterval(() => { if (view.at >= view.periods.length - 1 || host.hidden || !host.offsetParent) stop(); else go(view.at + 1); }, 900);
  });
  range.addEventListener('input', () => { stop(); go(+range.value); });
  latest.addEventListener('click', () => { stop(); go(view.latest); });

  return {
    stop,
    set(v) {
      view = v;
      const p = v.periods[v.at];
      const single = v.periods.length < 2;
      for (const x of [play, range.parentElement!, latest]) x.hidden = single;
      range.max = String(v.periods.length - 1);
      range.value = String(v.at);
      range.setAttribute('aria-valuetext', p.label + (p.planned ? ', announced plans' : ''));
      now.replaceChildren(el('b', {}, p.label), ...(p.planned ? [' ', el('span', { class: 'time-tag' }, 'Announced')] : single ? [' ', el('span', { class: 'time-tag' }, 'One date only')] : []));
      latest.toggleAttribute('disabled', v.at === v.latest);
      const first = v.periods.findIndex((x) => x.planned);
      const share = first < 0 ? 100 : ((first - 0.5) / (v.periods.length - 1)) * 100;
      range.style.setProperty('--known', `${share}%`);
      ends.replaceChildren(el('span', {}, v.periods[0].label), el('span', {}, v.periods[v.periods.length - 1].label));
      note.textContent = v.note;
    }
  };
}
