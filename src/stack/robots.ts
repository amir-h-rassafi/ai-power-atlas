/** The Robots page: factory robots by country, and robot models published in the open. */
import { drawChart, el, fmt, part } from './chart';
import { cite } from './market';
import type { Bundle } from './types';

const $ = (id: string): HTMLElement => document.getElementById(id)!;

function ranked(host: HTMLElement, name: string, sub: string, rows: [string, number][], foot: HTMLElement): void {
  const top = Math.max(...rows.map((r) => r[1]));
  const list = el('div', { class: 'bars' });
  for (const [who, v] of rows) {
    const fill = el('i');
    fill.style.width = `${(v / top) * 100}%`;
    list.append(el('span', {}, who), el('span', { class: 'num' }, v.toLocaleString('en-US')), el('div', { class: 'track' }, fill));
  }
  host.append(el('figcaption', {}, el('h2', {}, name), el('span', { class: 'sub-cap' }, sub)), list, foot);
}

export function renderRobots(b: Bundle): void {
  const r = b.robots;
  part('robots-head', () => { $('robots-head').textContent = r.headline; $('robots-body').textContent = r.body; });
  part('robot-installs', () => ranked($('robot-installs'), 'New factory robots', `Installed in ${r.year}`, r.installs.map(([, n, v]) => [n, v]),
    cite(r.source, r.installsUrl, `${fmt(r.world)} worldwide, ${fmt(r.stock)} now at work. Only these countries are published openly. Rounded by the source: ${r.rounded.join(", ")}.`)));
  part('robot-density', () => ranked($('robot-density'), 'Robots per 10,000 manufacturing workers', `In ${r.year}`, r.density,
    cite('International Federation of Robotics', r.densityUrl, `World average ${r.worldDensity}. Other countries rank between these but their figures are not published as text.`)));
  part('robot-models', () => {
    $('robot-models').append(el('figcaption', {}, el('h2', {}, 'Robot models published in the open'), el('span', { class: 'sub-cap' }, 'New LeRobot models on Hugging Face each month')));
    drawChart($('robot-models'), { id: 'robot-models', title: 'New LeRobot models each month', unit: '', source: 'hf_robots', series: [{ name: 'Models', points: r.models }], area: true }, { colors: ['var(--ahead)'], height: 300 });
    const s = b.sources.find((x) => x.id === 'hf_robots')!;
    $('robot-models').append(el('details', { class: 'data' }, el('summary', {}, 'Data table'), el('div', { class: 'scroll' }, el('table', {}, ...[...r.models].reverse().map(([d, v]) => el('tr', {}, el('th', { scope: 'row' }, d.slice(0, 7)), el('td', { class: 'num' }, v.toLocaleString('en-US'))))))),
      cite(s.name, s.url, `${fmt(r.modelsTotal)} so far. Anyone can publish one, so this counts activity, not quality. The current month is left out until it ends.`));
  });
  part('robot-hubs', () => {
    $('robot-hubs').append(el('h2', {}, 'Where robots are made'), el('dl', { class: 'hubs' }, ...r.hubs.map((h) => el('div', {}, el('dt', {}, el('a', { href: h.url }, h.who)), el('dd', {}, `${h.kind}. ${h.place}`)))),
      el('p', { class: 'src' }, 'Selected by hand, not a ranking.'));
  });
}
