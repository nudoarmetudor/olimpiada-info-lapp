// Timpul de lucru activ, pe pagini: se numără doar cât pagina e vizibilă și elevul a atins
// tastatura, mouse-ul sau ecranul în ultimele 90 de secunde. Rezultatul stă în browser
// (stocare.timp și stocare.zile) și ajunge în pagina „Analiză”.
import * as stocare from './stocare.js';

const PAS_S = 5;
const INACTIV_MS = 90_000;

let context = null;
let ultimaAtingere = Date.now();

for (const ev of ['keydown', 'pointerdown', 'input', 'scroll', 'wheel', 'touchstart']) {
  addEventListener(ev, () => { ultimaAtingere = Date.now(); }, { passive: true, capture: true });
}

setInterval(() => {
  if (!context || document.visibilityState !== 'visible') return;
  if (Date.now() - ultimaAtingere > INACTIV_MS) return;
  stocare.adaugaTimp(context, PAS_S);
}, PAS_S * 1000);

/** Cheia paginii curente, din calea hash-ului: p:s004, l:for, ciorna, sim:..., arhiva... */
export function seteazaContext(cale) {
  let m;
  if ((m = /^\/problema\/([\w-]+)$/.exec(cale))) context = `p:${m[1]}`;
  else if ((m = /^\/etapa\/([\w-]+)$/.exec(cale))) context = `l:${m[1]}`;
  else if ((m = /^\/simulare\/([\w-]+)$/.exec(cale))) context = `sim:${m[1]}`;
  else if (cale === '/ciorna') context = 'ciorna';
  else if (cale.startsWith('/dictionar')) context = 'dictionar';
  else if (cale === '/analiza') context = null;
  else context = 'altele';
  ultimaAtingere = Date.now();
}
