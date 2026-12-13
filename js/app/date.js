// Datele publice (folderul date/, generat de tools/construieste.py) și regula de deblocare.
import * as stocare from './stocare.js';

/** Punctajul de la care un exercițiu e „rezolvat” și îl deschide pe următorul. */
export const PRAG_DEBLOCARE = 100;

const cache = new Map();
async function json(cale) {
  if (!cache.has(cale)) {
    cache.set(cale, fetch(cale).then((r) => {
      if (!r.ok) throw new Error(`Nu am putut încărca ${cale} (${r.status}).`);
      return r.json();
    }).catch((e) => { cache.delete(cale); throw e; }));
  }
  return cache.get(cale);
}

const ID_VALID = /^[a-z0-9][a-z0-9_-]*$/i;

export const etape = () => json('date/etape.json');
export const arhiva = () => json('date/arhiva.json');
export const arbori = () => json('date/arbori.json').catch(() => ({}));
export const legaturi = () => json('date/legaturi.json').catch(() => ({}));
export const dictionar = () => json('date/dictionar.json');
export function lectie(cheie) {
  if (!ID_VALID.test(cheie)) return Promise.reject(new Error('Etapă necunoscută.'));
  return json(`date/lectii/${cheie}.json`);
}
export function problema(id) {
  if (!ID_VALID.test(id)) return Promise.reject(new Error('Problemă necunoscută.'));
  return json(`date/probleme/${id}.json`);
}

export const eArhiva = (id) => id.startsWith('a-');
export const eNod = (id) => id.startsWith('t-');

/** Câte încercări (trimiteri) i-au trebuit până la primul 100; null dacă nu are 100. */
export function incercariPana100(id) {
  const t = [...(stocare.problema(id).trimiteri || [])].reverse(); // cele mai vechi întâi
  const i = t.findIndex((x) => x.scor >= PRAG_DEBLOCARE);
  return i < 0 ? null : i + 1;
}

/**
 * Saltul: dacă în etapă a rezolvat 3 exerciții la rând, fiecare din prima sau a doua încercare,
 * i se deschide problema de control (ultima din etapă). Cu ea rezolvată, etapa e trecută.
 */
export function saltDisponibil(etapa) {
  if (!etapa?.control) return false;
  let sir = 0;
  for (const p of etapa.probleme) {
    if (p.id === etapa.control) break;
    const n = incercariPana100(p.id);
    sir = n != null && n <= 2 ? sir + 1 : 0;
    if (sir >= 3) return true;
  }
  return false;
}

export const etapaTrecuta = (etapa) => !!etapa?.control && rezolvata(etapa.control);

/**
 * Se blochează la problema asta? 3 trimiteri compilate fără 100, același punctaj parțial de 3 ori
 * sau 15 minute active fără 100. Atunci îi arătăm „Drum pe pași”.
 */
export function blocat(id) {
  if (rezolvata(id)) return false;
  const st = stocare.problema(id);
  const t = (st.trimiteri || []).filter((x) => !x.compilare);
  if (t.length >= 3) return true;
  const frecv = {};
  for (const x of t) if (x.scor > 0) frecv[x.scor] = (frecv[x.scor] || 0) + 1;
  if (Object.values(frecv).some((n) => n >= 3)) return true;
  return (stocare.toate().timp?.[`p:${id}`] || 0) >= 15 * 60;
}

export function rezolvata(id) {
  return (stocare.problema(id).scor ?? 0) >= PRAG_DEBLOCARE;
}

/** Ordinea exercițiilor din sprint, cu etapa fiecăruia. */
export function ordine(listaEtape) {
  const o = [];
  for (const e of listaEtape) for (const p of e.probleme) o.push({ ...p, etapa: e.key, titluEtapa: e.titlu, nrEtapa: e.nr });
  return o;
}

/**
 * Se poate deschide exercițiul? Arhiva e liberă. În sprint: lecția etapei e gata și
 * exercițiul de dinainte (în ordinea globală) are cel puțin PRAG_DEBLOCARE puncte.
 * @returns {{deschis: boolean, motiv?: string, link?: string}}
 */
export function stareDeblocare(id, listaEtape) {
  if (eArhiva(id)) return { deschis: true };
  const o = ordine(listaEtape);
  const i = o.findIndex((p) => p.id === id);
  if (i < 0) return { deschis: true };
  const p = o[i];
  if (!stocare.lectie(p.etapa).gata) {
    return { deschis: false, motiv: `Se deschide după ce termini lecția „${p.titluEtapa}”.`, link: `#/etapa/${p.etapa}` };
  }
  const e = listaEtape.find((x) => x.key === p.etapa);
  // Etapa trecută prin problema de control: tot ce a sărit rămâne deschis.
  if (etapaTrecuta(e)) return { deschis: true };
  // Saltul: problema de control se deschide mai devreme.
  if (e?.control === id && saltDisponibil(e)) return { deschis: true, salt: true };
  // Recomandat de la o problemă de olimpiadă la care s-a blocat.
  if (stocare.toate().recomandate?.[id]) return { deschis: true };
  if (i > 0 && !rezolvata(o[i - 1].id)) {
    return { deschis: false, motiv: `Se deschide după ce iei ${PRAG_DEBLOCARE} de puncte la „${o[i - 1].titlu}”.`, link: `#/problema/${o[i - 1].id}` };
  }
  return { deschis: true };
}

/** Următorul pas firesc: o lecție neterminată sau primul exercițiu deschis și nerezolvat. */
export function urmatorulPas(listaEtape) {
  for (const e of listaEtape) {
    if (!stocare.lectie(e.key).gata) return { link: `#/etapa/${e.key}`, text: `Lecția ${e.nr}: ${e.titlu}` };
    if (etapaTrecuta(e)) continue;
    for (const p of e.probleme) {
      if (!rezolvata(p.id)) {
        if (stareDeblocare(p.id, listaEtape).deschis) return { link: `#/problema/${p.id}`, text: `Exercițiul „${p.titlu}”` };
        return { link: `#/etapa/${e.key}`, text: `Etapa ${e.nr}: ${e.titlu}` };
      }
    }
  }
  return { link: '#/arhiva', text: 'Problemele din arhivă' };
}
