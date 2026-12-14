// #/ : titlul, drumul celor 10 etape cu progresul și butonul „continuă”.
import * as date from '../date.js';
import * as stocare from '../stocare.js';
import { h } from '../ui.js';

export async function vedereAcasa() {
  const etape = await date.etape();
  const pas = date.urmatorulPas(etape);
  const inceput = Object.keys(stocare.toate().lectii).length === 0 && Object.keys(stocare.toate().probleme).length === 0;

  const drum = h('ol', { class: 'drum' });
  for (const e of etape) {
    const L = stocare.lectie(e.key);
    const rez = e.probleme.filter((p) => date.rezolvata(p.id)).length;
    const n = e.probleme.length;
    const toate = L.gata && rez === n;
    const stare = toate ? 'gata' : (L.gata || L.pas > 0 || rez > 0) ? 'inceput' : 'nou';
    drum.append(h('li', { class: `drum-etapa drum-${stare}` },
      h('a', { href: `#/etapa/${e.key}`, class: 'drum-link' },
        h('span', { class: 'drum-nr', 'aria-hidden': 'true' }, toate ? '✓' : String(e.nr)),
        h('span', { class: 'drum-text' },
          h('span', { class: 'drum-titlu' }, `${e.nr}. ${e.titlu}`),
          h('span', { class: 'drum-detalii' },
            L.gata ? 'Lecția: gata' : L.pas > 0 ? 'Lecția: începută' : 'Lecția: de parcurs',
            ' · ', `Exerciții: ${rez}/${n}`),
          h('span', { class: 'bara', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(n), 'aria-valuenow': String(rez), 'aria-label': `Exerciții rezolvate în etapa ${e.nr}` },
            h('span', { class: 'bara-plin', style: `width:${n ? (100 * rez) / n : 0}%` }))))));
  }

  const el = h('div', { class: 'acasa' },
    h('header', { class: 'erou' },
      h('h1', {}, 'Pascal pas cu pas'),
      h('p', { class: 'subtitlu' }, 'Antrenament pentru olimpiada de informatică'),
      h('p', {}, 'Zece etape, de la primul program până la cicluri și condiții compuse, apoi problemele date la olimpiadă în anii trecuți. În fiecare etapă ai o lecție scurtă și exerciții pe care le scrii singur, de la zero. Programul tău e verificat pe 100 de teste, ca la concurs.'),
      h('a', { class: 'buton buton-mare', href: pas.link }, inceput ? 'Începe' : 'Continuă de unde ai rămas'),
      h('p', { class: 'mic' }, inceput ? 'Prima oprire: ' : 'Urmează: ', pas.text)),
    h('h2', {}, 'Drumul'),
    drum,
    h('nav', { class: 'carduri', 'aria-label': 'Alte pagini' },
      h('a', { class: 'card', href: '#/simulare' }, h('strong', {}, 'Simulare de olimpiadă'), h('span', {}, '3 probleme, 4 ore, punctajul după fiecare trimitere, ca pe serverul olimpiadei')),
      h('a', { class: 'card', href: '#/arhiva' }, h('strong', {}, 'Arhivă'), h('span', {}, 'Probleme date la olimpiadă în anii trecuți')),
      h('a', { class: 'card', href: '#/ciorna' }, h('strong', {}, 'Ciornă'), h('span', {}, 'Un loc liber unde încerci orice program')),
      h('a', { class: 'card', href: '#/progres' }, h('strong', {}, 'Progres'), h('span', {}, 'Ce ai făcut și cum îl muți pe alt dispozitiv')),
      h('a', { class: 'card', href: '#/despre' }, h('strong', {}, 'Despre'), h('span', {}, 'Cum e olimpiada și cum instalezi Free Pascal'))));
  return { titlu: '', el };
}
