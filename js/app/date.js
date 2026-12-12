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
export function lectie(cheie) {
  if (!ID_VALID.test(cheie)) return Promise.reject(new Error('Etapă necunoscută.'));
  return json(`date/lectii/${cheie}.json`);
}
export function problema(id) {
  if (!ID_VALID.test(id)) return Promise.reject(new Error('Problemă necunoscută.'));
  return json(`date/probleme/${id}.json`);
}

export const eArhiva = (id) => id.startsWith('a-');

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
  if (i > 0 && !rezolvata(o[i - 1].id)) {
    return { deschis: false, motiv: `Se deschide după ce iei ${PRAG_DEBLOCARE} de puncte la „${o[i - 1].titlu}”.`, link: `#/problema/${o[i - 1].id}` };
  }
  return { deschis: true };
}

/** Următorul pas firesc: o lecție neterminată sau primul exercițiu deschis și nerezolvat. */
export function urmatorulPas(listaEtape) {
  for (const e of listaEtape) {
    if (!stocare.lectie(e.key).gata) return { link: `#/etapa/${e.key}`, text: `Lecția ${e.nr}: ${e.titlu}` };
    for (const p of e.probleme) {
      if (!rezolvata(p.id)) {
        if (stareDeblocare(p.id, listaEtape).deschis) return { link: `#/problema/${p.id}`, text: `Exercițiul „${p.titlu}”` };
        return { link: `#/etapa/${e.key}`, text: `Etapa ${e.nr}: ${e.titlu}` };
      }
    }
  }
  return { link: '#/arhiva', text: 'Problemele din arhivă' };
}
