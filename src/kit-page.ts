/** The kit, live: this page imports the same files as the site, so it cannot drift from it. */
import './kit.css';
import './kit-page.css';
import { setupShell } from './kit';
import { createMap, readWorld } from './map';
import { REGIONS } from './regions';

const $ = (id: string): HTMLElement => document.getElementById(id)!;
const INKS: [string, string][] = [...REGIONS, ['--sea', 'Sea'], ['--land', 'Land'], ['--text', 'Words on the map']];

setupShell('kit');
$('inks').innerHTML = INKS.map(([t, use]) => `<div><i style="background:var(${t})"></i><b>${t.slice(2)}</b><span>${use}</span></div>`).join('');
$('weaves').innerHTML = ['--us', '--china', '--europe'].map((t) => `<div>${[1, 2, 3, 4, 5].map((n) => `<i class="weave-${n}" style="--tone:var(${t})"></i>`).join('')}</div>`).join('');
$('marks').innerHTML = '<span><i class="disc"></i>AI campus</span><span><i class="square"></i>Factory</span><span><i class="ring"></i>Power site</span><span><i class="news"></i>News</span><span><i class="thread" style="--tone:var(--us)"></i>Chips on the move</span>';
$('specimen-key').innerHTML = REGIONS.map(([t, n]) => `<span><i style="--tone:var(${t})"></i>${n}</span>`).join('') + '<span class="steps"><span>Less electricity</span><i class="weave-1"></i><i class="weave-2"></i><i class="weave-3"></i><i class="weave-4"></i><i class="weave-5"></i><span>More</span></span>';

const [land, stack] = await Promise.all(['countries.geojson', 'stack.json'].map(async (f) => (await fetch(`./data/${f}`)).json()));
const twh = stack.electricity.twh as Record<string, number>;
const share = (name: string, side: 'us' | 'china'): string => `${Math.round(stack.market.powers.rows.find((r: { name: string }) => r.name === name)[side])}%`;
const euv = stack.control.find((c: { id: string }) => c.id === 'euv').shares[0][1] as number;
const map = createMap($('specimen'), readWorld(land), (iso) => map.pick(iso));
map.show({
  weight: (iso) => (twh[iso] ? Math.max(0.03, Math.log10(twh[iso] / 3) / 3.55) : null),
  read: (iso) => [['Electricity', twh[iso] ? `${Math.round(twh[iso]).toLocaleString('en-US')} TWh` : 'No data']],
  calls: [
    { at: [-98, 39], box: [-168, 20], big: share('AI campus power', 'us'), text: 'of tracked AI campus power', tone: '--us' },
    { at: [104, 35], box: [66, -10], big: share('Electricity', 'china'), text: "of the world's electricity", tone: '--china' },
    { at: [5.4, 51.4], box: [-46, 57], big: `${Math.round(euv)}%`, text: 'of the machines that print advanced chips', tone: '--europe' }
  ]
}, 'Specimen map shaded by electricity generated');
