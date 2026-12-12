// #/arhiva : problemele de la olimpiadele trecute, pe ani; etapa raională întâi.
import * as date from '../date.js';
import * as stocare from '../stocare.js';
import { h } from '../ui.js';

export async function vedereArhiva() {
  const grupe = await date.arhiva();
  const ro = (g) => g.loc === 'România';
  const cses = (g) => g.loc === 'CSES';
  const md = (g) => !ro(g) && !cses(g);
  const raionale = grupe.filter((g) => md(g) && !String(g.etapa).startsWith('republican'));
  const republicane = grupe.filter((g) => md(g) && String(g.etapa).startsWith('republican'));
  const romania = grupe.filter(ro);
  const antrenament = grupe.filter(cses);

  const sectiune = (titlu, descriere, lista) => h('section', { class: 'arhiva-sectiune' },
    h('h2', {}, titlu), h('p', { class: 'mic' }, descriere),
    ...lista.map((g) => h('div', { class: 'arhiva-an' },
      cses(g) ? h('h3', {}, g.etapa)
        : h('h3', {}, `${g.an}`, h('span', { class: 'mic' }, ` · ${ro(g) ? `${String(g.etapa).replace(/\s*\(România\)/, '')}, ` : ''}${numeClasa(g.clasa)}`)),
      h('ul', { class: 'lista-ex' }, ...g.probleme.map((p) => {
        const s = stocare.problema(p.id);
        return h('li', { class: `ex ${date.rezolvata(p.id) ? 'ex-gata' : ''}` },
          h('a', { href: `#/problema/${p.id}` }, h('span', { class: 'ex-titlu' }, p.titlu),
            p.fisiere ? h('span', { class: 'insigna' }, 'fișiere') : null,
            h('span', { class: 'ex-scor' }, s.scor == null ? 'nou' : `${s.scor}/100`)),
          p.url ? h('a', { class: 'sursa-link', href: p.url, target: '_blank', rel: 'noopener noreferrer' }, 'sursa') : null);
      })))));

  const el = h('div', { class: 'arhiva' },
    h('nav', { class: 'firimituri', 'aria-label': 'Unde ești' }, h('a', { href: '#/' }, 'Acasă'), ' / Arhivă'),
    h('h1', {}, 'Arhiva olimpiadelor'),
    h('p', {}, 'Probleme date la olimpiada de informatică din Republica Moldova și, mai jos, din România, cu enunțul original. Le poți deschide oricând, în orice ordine. Punctajul se păstrează la fel ca la exerciții.'),
    h('p', { class: 'mic' }, 'La unele probleme am micșorat limitele, ca testele să ruleze în browser. Fiecare problemă spune ce s-a schimbat, la „Ce am adaptat”.'),
    raionale.length ? sectiune('Etapa raională / municipală', 'Din 2022, toate raioanele par să fi primit același test. Așa arată proba la care mergi.', raionale) : null,
    republicane.length ? sectiune('Etapa republicană', 'Probleme mai grele, de la etapa națională. Bune pentru după ce te simți sigur pe cele raionale.', republicane) : null,
    antrenament.length ? sectiune('Antrenament, după idei din CSES', 'Probleme scrise de noi după ideile din CSES Problem Set (cses.fi), o colecție cunoscută de probleme de algoritmică. Bune ca exercițiu în plus pe câte o idee: sortare, căutare, programare dinamică, grafuri.', antrenament) : null,
    romania.length ? sectiune('România: OJI și ONI, clasele 7–8', 'Olimpiada județeană (OJI) și cea națională (ONI) din România, pentru antrenament în plus. ONI e mai grea decât OJI.', romania) : null);
  return { titlu: 'Arhivă', el };
}

function numeClasa(c) {
  c = String(c || '');
  return /^\d+$/.test(c) ? `clasa a ${c}-a` : `clasele ${c.replace('-', '–')}`;
}
