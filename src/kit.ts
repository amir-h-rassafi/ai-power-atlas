/** Shared behaviour of the design kit: the theme switch, and kit colours for code that draws on canvas. */
export type Theme = 'light' | 'dark';

export const theme = (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

const seen = new Map<string, string>();
const dab = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;

/** A kit token such as '--us' as plain rgb(), for canvas and map code that cannot read colour blends. */
export function token(name: string, from: Element = document.documentElement): string {
  const raw = getComputedStyle(from).getPropertyValue(name).trim();
  let rgb = seen.get(raw);
  if (!rgb) {
    const probe = document.createElement('i');
    probe.style.color = raw;
    document.body.append(probe);
    dab.fillStyle = getComputedStyle(probe).color;
    probe.remove();
    dab.fillRect(0, 0, 1, 1);
    const [r, g, b] = dab.getImageData(0, 0, 1, 1).data;
    rgb = `rgb(${r}, ${g}, ${b})`;
    seen.set(raw, rgb);
  }
  return rgb;
}

export function setTheme(next: Theme): void {
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('atlas-theme', next); } catch { /* private mode */ }
}

/** The side menu, shared by every page. Every entry is a hash on index.html. */
const MENU: [string, [string, string][]][] = [
  ['', [['overview', 'Overview']]],
  ['Findings', [['powers', 'Countries'], ['blockers', 'Bottlenecks'], ['chips', 'Chips'], ['use', 'Demand'], ['build', 'Where to build'], ['robots', 'Robots']]],
  ['Go deeper', [['layers', 'Eight layers'], ['gigawatt', 'Simulator'], ['news', 'News'], ['data', 'All data']]],
  ['About', [['how', 'How it works'], ['glossary', 'Glossary']]]
];

/** Fill the side menu. index.html marks its own tab with markTab(); the other pages say which page they are. */
export function setupShell(page: 'index' | 'map' | 'kit', changed?: () => void): void {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text: string): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), { textContent: text });
  const home = page === 'index' ? '' : './index.html';
  const brand = Object.assign(make('a', 'AI Power Atlas'), { className: 'brand', href: `${home}#overview` });
  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', 'Sections');
  for (const [group, items] of MENU) {
    if (group) nav.append(make('h2', group));
    for (const [id, label] of items) {
      const link = Object.assign(make('a', label), { href: `${home}#${id}` });
      link.dataset.tab = id;
      nav.append(link);
    }
  }
  const button = Object.assign(make('button', ''), { id: 'theme', type: 'button' });
  const label = (): void => { button.textContent = theme() === 'light' ? 'Dark mode' : 'Light mode'; };
  button.addEventListener('click', () => {
    setTheme(theme() === 'light' ? 'dark' : 'light');
    label();
    changed?.();
  });
  label();
  document.getElementById('side')!.append(brand, nav, button);
  if (page === 'map') markTab('news');
}

export function markTab(id: string): void {
  document.querySelectorAll<HTMLElement>('#side a[data-tab]').forEach((a) => {
    if (a.dataset.tab !== id) return a.removeAttribute('aria-current');
    a.setAttribute('aria-current', 'page');
    const strip = a.parentElement!;
    if (strip.scrollWidth > strip.clientWidth) strip.scrollLeft = a.offsetLeft - strip.clientWidth / 2 + a.offsetWidth / 2;
  });
}
