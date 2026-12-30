/** The two reference pages: how the data gets here, and the glossary. */
import { el, part, svg } from './chart';
import type { Bundle, Source } from './types';

const $ = (id: string): HTMLElement => document.getElementById(id)!;
const PAGES: [string, string][] = [['overview', 'Overview'], ['powers', 'Countries'], ['blockers', 'Bottlenecks'], ['chips', 'Chips'], ['use', 'Demand'], ['build', 'Where to build'],
  ['robots', 'Robots'], ['layers', 'Eight layers'], ['gigawatt', 'Simulator'], ['news', 'News']];
const pageName = new Map(PAGES);

interface Feed extends Pick<Source, 'id' | 'name' | 'url' | 'gives' | 'how' | 'every' | 'pages' | 'license'> { state: string; live: boolean; day: string; to: string }

function feeds(b: Bundle): Feed[] {
  const hand = (id: string, name: string, url: string, gives: string, day: string, pages: string[]): Feed => ({ id, name, url, gives, how: 'Read and entered by hand', every: 'At each review date', pages, license: 'Cited', state: 'Checked by hand', live: true, day: '', to: day });
  const control = (id: string): { url: string; asOf: string } => b.control.find((c) => c.id === id)!;
  return [
    ...b.sources.map((s) => ({ ...s, state: s.status === 'live' ? 'Live' : 'Last good copy', live: s.status === 'live', day: s.fetchedAt.slice(0, 10), to: s.dataTo ?? '' })),
    { id: 'news', name: 'News feeds and the US Federal Register', url: './feed.xml', gives: 'Recent stories and rules, placed on the map', how: 'RSS feeds and a public API', every: 'Every 6 hours', pages: ['news'], license: 'Headlines link to publishers', state: 'Refreshed separately', live: true, day: '', to: '' },
    { id: 'earth', name: 'Natural Earth', url: 'https://www.naturalearthdata.com/', gives: 'Country shapes for the map', how: 'Stored copy', every: 'When borders change', pages: PAGES.map(([id]) => id), license: 'Public domain', state: 'Stored copy', live: true, day: '', to: '' },
    hand('trendforce', 'TrendForce', control('foundry').url, 'Shares of contract chipmaking and enterprise SSDs', control('foundry').asOf, ['overview', 'blockers', 'chips']),
    hand('counterpoint', 'Counterpoint Research', control('hbm').url, 'Shares of high-bandwidth memory', control('hbm').asOf, ['overview', 'powers', 'chips']),
    hand('delloro', "Dell'Oro Group and ASML", control('aiswitch').url, 'Shares of AI switches and chipmaking machines', control('aiswitch').asOf, ['overview', 'powers', 'chips']),
    hand('menlo', 'Menlo Ventures, Crunchbase and company statements', b.market.modelShare.url, 'Spending on AI, funding and company revenue', b.market.modelShare.asOf, ['overview', 'use', 'build']),
    hand('designers', 'Company and press reports on in-house chips', b.designers.rows[0].url, 'Which other companies design AI chips, and how far they are', b.designers.asOf, ['chips']),
    hand('ifr', 'International Federation of Robotics', b.robots.url, 'Factory robots by country', `${b.robots.year}-12-31`, ['robots'])
  ];
}

function lineUp(b: Bundle, all: Feed[]): void {
  const auto = b.sources.length;
  const live = b.sources.filter((s) => s.status === 'live').length;
  const built = new Date(b.generatedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
  const stations: [string, string, string][] = [
    ['Public sources', 'Research groups, statistics offices, open APIs and news feeds publish the numbers. A few facts have no open feed, so a person reads them and records the source.', `${auto} datasets fetched, ${all.filter((f) => f.how === 'Read and entered by hand').length} groups checked by hand`],
    ['Fetch', 'Scheduled jobs download each source on its own and keep only the columns used here. News runs every 6 hours, most datasets every day, AI use every Sunday.', `${live} of ${auto} fetched live in the last build`],
    ['Check', 'If a source is down or changes format, its last good copy is used and marked. If a source table shrinks sharply, the old copy stays. If a key figure moves more than is believable, nothing is published until a person looks.', 'One failure never empties the site'],
    ['Calculate', 'Shares, growth rates and headlines are worked out from the checked numbers, so the words change when the data does. A snapshot is kept every day.', 'Same method for every layer'],
    ['This page', 'The results are saved as open files that the map and charts read. You can download all of them.', `Built ${built} UTC`]
  ];
  $('line-up').append(...stations.map(([name, text, fact]) => el('li', {}, el('h3', {}, name), el('p', {}, text), el('b', {}, fact))));
}

/** Sources on the left, pages on the right, one thread for each use. The table below says the same in words. */
function follow(all: Feed[]): void {
  const host = $('follow');
  const from = el('div', { class: 'follow-from' });
  const to = el('div', { class: 'follow-to' });
  const root = svg('svg', { 'aria-hidden': 'true' });
  const threads: { path: SVGElement; feed: string; page: string }[] = [];
  const pages = new Map(PAGES.map(([id, name]) => [id, el('a', { href: `#${id}` }, name)]));
  let pinned = '';
  const light = (id: string): void => {
    host.toggleAttribute('data-on', !!id);
    for (const t of threads) t.path.classList.toggle('on', t.feed === id);
    for (const [page, a] of pages) a.classList.toggle('on', threads.some((t) => t.feed === id && t.page === page));
  };
  // The country shapes are under every map; threads to all pages would hide the rest.
  const shown = all.filter((f) => f.id !== 'earth');
  const buttons = new Map(shown.map((f) => {
    const button = el('button', { type: 'button', 'aria-pressed': 'false', 'aria-label': `${f.name}: ${f.gives}. Used on ${(f.pages ?? []).map((p) => pageName.get(p)).join(', ')}` }, f.name, el('small', {}, f.gives ?? ''));
    button.addEventListener('pointerenter', () => light(f.id));
    button.addEventListener('pointerleave', () => light(pinned));
    button.addEventListener('click', () => {
      pinned = pinned === f.id ? '' : f.id;
      for (const [id, x] of buttons) x.setAttribute('aria-pressed', String(id === pinned));
      light(pinned);
    });
    for (const page of f.pages ?? []) if (pages.has(page)) { const path = svg('path', {}); root.append(path); threads.push({ path, feed: f.id, page }); }
    return [f.id, button] as const;
  }));
  from.append(...buttons.values());
  to.append(...pages.values());
  host.append(root, from, to);
  const place = (): void => {
    const box = host.getBoundingClientRect();
    if (!box.width) return;
    for (const t of threads) {
      const [a, c] = [buttons.get(t.feed)!.getBoundingClientRect(), pages.get(t.page)!.getBoundingClientRect()];
      const [x0, y0, x1, y1] = [a.right - box.left, a.top + a.height / 2 - box.top, c.left - box.left, c.top + c.height / 2 - box.top];
      const mid = (x0 + x1) / 2;
      t.path.setAttribute('d', `M${x0},${y0}C${mid},${y0} ${mid},${y1} ${x1},${y1}`);
    }
  };
  new ResizeObserver(place).observe(host);
}

function sourceTable(all: Feed[]): void {
  $('source-table').append(el('tr', {}, ...['Source', 'What it gives', 'How it arrives', 'How often', 'Pages', 'Fetched', 'Newest figure', 'State', 'Licence'].map((h) => el('th', { scope: 'col' }, h))),
    ...all.map((f) => el('tr', {}, el('td', {}, el('a', { href: f.url }, f.name)), el('td', {}, f.gives ?? ''), el('td', {}, f.how ?? ''), el('td', {}, f.every ?? ''),
      el('td', {}, f.id === 'earth' ? 'Every map' : (f.pages ?? []).map((p) => pageName.get(p) ?? p).join(', ')), el('td', { class: 'num' }, f.day), el('td', { class: 'num' }, f.to), el('td', {}, el('span', { class: `state ${f.live ? 'live' : 'cached'}` }, f.state)), el('td', {}, f.license))));
}

/** Group, then [id, term, meaning, page where it matters]. */
const TERMS: [string, [string, string, string, string?][]][] = [
  ['Compute and chips', [
    ['h100e', 'H100-equivalent (H100e)', "A way to add up different AI chips. One H100e is the computing power of one Nvidia H100, a chip from 2022. A newer chip can count as several.", 'chips'],
    ['accelerator', 'AI chip, or accelerator', 'A chip built for the maths behind AI. Nvidia, Google, AMD, Amazon and Huawei design the most used ones. Microsoft, Meta and others also design their own, but nobody publishes how many are in use.', 'chips'],
    ['foundry', 'Contract chipmaking, or foundry', 'Making chips that other companies design. TSMC makes most of the advanced ones.', 'chips'],
    ['euv', 'EUV lithography', 'Printing the smallest chip patterns with extreme ultraviolet light. Only ASML, in the Netherlands, makes the machines.', 'chips'],
    ['wafer', 'Leading-edge wafer', 'A disc of silicon processed with the newest methods, then cut into chips.', 'blockers'],
    ['packaging', 'Advanced packaging', 'Joining processors and memory into one unit so data moves quickly between them. A limited step in making AI chips.', 'blockers'],
    ['hbm', 'High-bandwidth memory (HBM)', 'Very fast memory stacked next to the processor. An AI chip without enough of it waits instead of working.', 'blockers'],
    ['ssd', 'Enterprise SSD', 'Fast storage built for data centres.', 'chips'],
    ['switch', 'AI Ethernet switch', 'The network box that connects AI chips so thousands can work on one job.', 'chips']]],
  ['Power and places', [
    ['campus', 'AI campus', "A large data centre site built for AI. This site follows the ones Epoch AI tracks, which are the biggest, not all of them.", 'powers'],
    ['cluster', 'Cluster', 'A group of AI chips connected to work as one computer. A campus can hold several. Triangles on the map are known clusters that are not tracked campuses.', 'powers'],
    ['itpower', 'IT power', 'Electricity that reaches the computers. The map and the simulator use this figure.', 'powers'],
    ['facility', 'Facility power', 'Everything a site draws: computers, cooling and losses. It is about 1.3 times IT power. The layers and share charts use this figure.', 'campuses'],
    ['gw', 'Megawatt and gigawatt (MW, GW)', 'Rates of power use. 1 GW is 1,000 MW, about the output of one large nuclear reactor.', 'gigawatt'],
    ['twh', 'Terawatt-hour (TWh)', 'An amount of electricity over time. 1 GW running all year uses 8.76 TWh.', 'energy'],
    ['announced', 'Announced', 'Planned by the owner but not running yet. Dashed rings and engraved lines mark it. Plans slip and change, so a plan whose date has passed is shown as due and is not counted until the source confirms it.', 'powers'],
    ['ixp', 'Internet exchange', 'A place where networks meet to swap traffic. Its capacity shows how fast the public internet grows.', 'network']]],
  ['Models and use', [
    ['frontier', 'Frontier model', 'One of the most capable AI models at a given time.', 'models'],
    ['eci', 'Epoch Capabilities Index (ECI)', 'One score per model, combined by Epoch AI from many tests. Use it to compare models; the points have no unit.', 'models'],
    ['horizon', 'Task length, or time horizon', 'How long a task takes a skilled person, for tasks an AI finishes half the time. Measured by METR.', 'models'],
    ['arc', 'ARC-AGI-1', 'A puzzle test of reasoning. This site uses it to compare what the same quality of answer costs over time.', 'economics'],
    ['flop', 'FLOP', 'One calculation. The size of a training run is the number of calculations it used.', 'models'],
    ['open', 'Open model', 'A model whose files anyone can download and run. Downloads show interest, not spending.', 'build'],
    ['api', 'Chat and API', 'Chat is people typing into an app. The API is software calling the model directly, often with nobody watching.', 'use'],
    ['aiuse', 'AI use', "Microsoft's estimate of the share of people aged 15 to 64 who use generative AI. It is not a survey: it starts from anonymous usage data, mostly from Windows PCs, and scales up for computer and phone access. Small gaps between countries mean little, and use in China, Russia and Iran is hard to see.", 'use'],
    ['lerobot', 'LeRobot', 'An open toolkit for teaching robots from examples. New models made with it show how active open robotics is.', 'robots'],
    ['density', 'Robot density', 'Factory robots for every 10,000 people working in manufacturing.', 'robots']]],
  ['Money', [
    ['arr', 'Annualised revenue', "A recent month or quarter scaled up to a year. It shows today's pace, not money already earned.", 'build'],
    ['ppi', 'Producer price index', 'What US factories charge, tracked monthly by the Bureau of Labor Statistics. Here it covers storage devices and transformers.', 'blockers'],
    ['transformer', 'Transformer (power)', 'Equipment that changes voltage so a site can connect to the grid. Not the AI model design of the same name.', 'blockers']]],
  ['Reading the charts', [
    ['log', 'Log scale', 'Equal steps multiply instead of add: 1, 10, 100. It lets small and very large values share one chart, but makes big gaps look smaller.', 'blockers'],
    ['points', 'Percentage point', 'The plain difference between two percentages. From 20% to 25% is 5 points.', 'build'],
    ['pace', 'Racing ahead, falling behind', 'Racing ahead means doubling every year or faster. Falling behind means growing less than 30% a year.', 'blockers'],
    ['others', 'Others and everyone else', 'Whatever is left after the named shares, so each bar adds up to 100%. Drawn as engraved lines.', 'chips'],
    ['lastgood', 'Last good copy', 'The source could not be read in the last build, so the previous version is shown.', 'how'],
    ['spacexai', 'xAI (SpaceXAI)', 'The lab behind Grok. Epoch AI lists it as SpaceXAI or SpaceXSI; most readers know it as xAI.', 'chips']]]
];

function glossary(): void {
  const names = new Map<string, string>([...PAGES, ['how', 'How it works'], ['campuses', 'AI campuses layer'], ['energy', 'Energy layer'], ['network', 'Network layer'], ['models', 'Models layer'], ['economics', 'Demand layer']]);
  const groups = TERMS.map(([group, terms]) => {
    const rows = terms.map(([id, term, text, page]) => ({ text: `${term} ${text}`.toLowerCase(), row: el('div', { id: `term-${id}` }, el('dt', {}, term), el('dd', {}, text, ...(page ? [' ', el('a', { href: `#${page}` }, `See ${names.get(page)}`)] : []))) }));
    return { rows, box: el('section', {}, el('h2', {}, group), el('dl', {}, ...rows.map((r) => r.row))) };
  });
  $('terms').append(...groups.map((g) => g.box));
  const find = $('terms-find') as HTMLInputElement;
  find.addEventListener('input', () => {
    const words = find.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const g of groups) {
      let here = 0;
      for (const r of g.rows) { r.row.hidden = !words.every((w) => r.text.includes(w)); here += r.row.hidden ? 0 : 1; }
      g.box.hidden = !here;
      shown += here;
    }
    $('terms-none').hidden = shown > 0;
  });
}

export function renderAbout(b: Bundle): void {
  part('terms', glossary);
  part('line-up', () => lineUp(b, feeds(b)));
  part('follow', () => follow(feeds(b)));
  part('source-table', () => sourceTable(feeds(b)));
}
