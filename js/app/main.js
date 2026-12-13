// Pornirea aplicației și rutarea pe hash (#/...).
import { opresteTot } from './rulare.js';
import { h } from './ui.js';
import { vedereAcasa } from './vederi/acasa.js';
import { vedereEtapa } from './vederi/etapa.js';
import { vedereProblema } from './vederi/problema.js';
import { vedereArhiva } from './vederi/arhiva.js';
import { vedereCiorna } from './vederi/ciorna.js';
import { vedereProgres } from './vederi/progres.js';
import { vedereDespre } from './vederi/despre.js';
import { vedereSimulari, vedereSimulare } from './vederi/simulare.js';
import { vedereAnaliza } from './vederi/analiza.js';
import { vedereDictionar } from './vederi/dictionar.js';
import { seteazaContext } from './activitate.js';

const TITLU = 'Pascal pas cu pas';

const rute = [
  [/^\/?$/, () => vedereAcasa()],
  [/^\/etapa\/([\w-]+)$/, (m) => vedereEtapa(m[1])],
  [/^\/problema\/([\w-]+)$/, (m) => vedereProblema(m[1])],
  [/^\/arhiva$/, () => vedereArhiva()],
  [/^\/ciorna$/, () => vedereCiorna()],
  [/^\/progres$/, () => vedereProgres()],
  [/^\/despre$/, () => vedereDespre()],
  [/^\/simulare$/, () => vedereSimulari()],
  [/^\/simulare\/([\w-]+)$/, (m) => vedereSimulare(m[1])],
  [/^\/analiza$/, () => vedereAnaliza()],
  [/^\/dictionar(?:\/([\w-]+))?$/, (m) => vedereDictionar(m[1])],
];

const main = document.getElementById('continut');
let generatie = 0;

async function randeaza() {
  opresteTot();
  const gen = ++generatie;
  const cale = decodeURIComponent(location.hash.replace(/^#/, '')) || '/';
  seteazaContext(cale);
  let vedere = null;
  for (const [re, f] of rute) {
    const m = re.exec(cale);
    if (m) { vedere = () => f(m); break; }
  }
  for (const a of document.querySelectorAll('.nav a')) {
    const tinta = a.getAttribute('href').replace(/^#/, '');
    a.toggleAttribute('aria-current', tinta === '/' ? cale === '/' : cale.startsWith(tinta));
  }
  main.setAttribute('aria-busy', 'true');
  let rezultat;
  try {
    rezultat = vedere ? await vedere() : { titlu: 'Pagina nu există', el: h('div', {}, h('h1', {}, 'Pagina nu există'), h('p', {}, h('a', { href: '#/' }, 'Înapoi la început'))) };
  } catch (e) {
    console.warn(e);
    rezultat = {
      titlu: 'Ceva nu a mers',
      el: h('div', {}, h('h1', {}, 'Ceva nu a mers'), h('p', {}, String(e.message || e)),
        h('p', {}, 'Verifică dacă ai internet și reîncarcă pagina.'), h('p', {}, h('a', { href: '#/' }, 'Înapoi la început'))),
    };
  }
  if (gen !== generatie) return;
  main.replaceChildren(rezultat.el);
  main.removeAttribute('aria-busy');
  document.title = rezultat.titlu ? `${rezultat.titlu} · ${TITLU}` : `${TITLU}: antrenament pentru olimpiada de informatică`;
  if (!rezultat.pastreazaDerularea) window.scrollTo(0, 0);
  const titlu = main.querySelector('h1');
  if (titlu) { titlu.setAttribute('tabindex', '-1'); titlu.focus({ preventScroll: true }); }
}

addEventListener('hashchange', randeaza);
randeaza();
