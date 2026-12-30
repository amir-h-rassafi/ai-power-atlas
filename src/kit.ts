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

const REPO = 'https://github.com/amir-h-rassafi/ai-power-atlas';
const CAT = 'M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z';
const STAR = 'M8 .8l2.2 4.6 5 .7-3.6 3.5.9 5L8 12.2l-4.5 2.4.9-5L.8 6.1l5-.7z';

/** The GitHub icon beside the theme switch. No star count: that would need a request to GitHub on every visit. */
function repoLink(): HTMLAnchorElement {
  const link = Object.assign(document.createElement('a'), { className: 'repo', href: REPO, target: '_blank', rel: 'noopener', title: 'Star on GitHub' });
  link.setAttribute('aria-label', 'Star on GitHub (opens in a new tab)');
  const icon = (path: string): string => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg>`;
  link.innerHTML = icon(CAT) + icon(STAR);
  return link;
}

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
  const foot = Object.assign(document.createElement('div'), { className: 'side-foot' });
  foot.append(button, repoLink());
  document.getElementById('side')!.append(brand, nav, foot);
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
