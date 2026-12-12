// #/progres : statistici, export/import într-un fișier .json, ștergerea progresului.
import * as date from '../date.js';
import * as stocare from '../stocare.js';
import { h, caseta, descarca } from '../ui.js';

export async function vedereProgres() {
  const etape = await date.etape();
  const s = stocare.toate();
  const ordine = date.ordine(etape);
  const lectiiGata = etape.filter((e) => stocare.lectie(e.key).gata).length;
  const rezolvate = ordine.filter((p) => date.rezolvata(p.id)).length;
  const idArhiva = Object.keys(s.probleme).filter(date.eArhiva);
  const arhivaRez = idArhiva.filter(date.rezolvata).length;
  const trimiteri = Object.values(s.probleme).reduce((n, p) => n + (p.trimiteri?.length || 0), 0);

  const mesaj = h('div', { 'aria-live': 'polite' });

  const tabel = h('div', { class: 'tabel' }, h('table', {},
    h('thead', {}, h('tr', {}, h('th', {}, 'Etapa'), h('th', {}, 'Lecția'), h('th', {}, 'Exerciții'))),
    h('tbody', {}, ...etape.map((e) => h('tr', {},
      h('td', {}, h('a', { href: `#/etapa/${e.key}` }, `${e.nr}. ${e.titlu}`)),
      h('td', {}, stocare.lectie(e.key).gata ? 'gata' : '–'),
      h('td', {}, `${e.probleme.filter((p) => date.rezolvata(p.id)).length}/${e.probleme.length}`))))));

  const fisier = h('input', { type: 'file', accept: '.json,application/json', class: 'ascuns', id: 'import-progres' });
  fisier.addEventListener('change', async () => {
    const f = fisier.files?.[0];
    fisier.value = '';
    if (!f) return;
    try {
      const text = await f.text();
      JSON.parse(text);
      if (!window.confirm('Progresul din fișier îl înlocuiește pe cel de pe acest dispozitiv. Continui?')) return;
      stocare.importa(text);
      mesaj.replaceChildren(caseta('bine', 'Gata, progresul a fost încărcat.'));
      setTimeout(() => dispatchEvent(new HashChangeEvent('hashchange')), 800);
    } catch (e) {
      mesaj.replaceChildren(caseta('eroare', e instanceof SyntaxError ? 'Fișierul nu e un JSON valid.' : e.message));
    }
  });

  const zonaStergere = h('div', { class: 'butoane' });
  function butonStergere() {
    zonaStergere.replaceChildren(h('button', {
      class: 'buton buton-pericol', type: 'button',
      onclick: () => {
        zonaStergere.replaceChildren(
          h('p', {}, 'Sigur? Se șterg lecțiile parcurse, programele tale, punctajele și ciorna. Nu se poate anula.'),
          h('button', {
            class: 'buton buton-pericol', type: 'button',
            onclick: () => { stocare.reseteaza(); mesaj.replaceChildren(caseta('info', 'Progresul a fost șters.')); setTimeout(() => dispatchEvent(new HashChangeEvent('hashchange')), 800); },
          }, 'Da, șterge tot'),
          h('button', { class: 'buton buton-secundar', type: 'button', onclick: butonStergere }, 'Renunță'));
      },
    }, 'Șterge progresul'));
  }
  butonStergere();

  const zi = new Date();
  const z = (n) => String(n).padStart(2, '0');
  const numeFisier = `progres-pascal-${zi.getFullYear()}-${z(zi.getMonth() + 1)}-${z(zi.getDate())}.json`;

  const el = h('div', { class: 'progres' },
    h('nav', { class: 'firimituri', 'aria-label': 'Unde ești' }, h('a', { href: '#/' }, 'Acasă'), ' / Progres'),
    h('h1', {}, 'Progresul tău'),
    h('div', { class: 'statistici' },
      stat(`${lectiiGata}/${etape.length}`, 'lecții terminate'),
      stat(`${rezolvate}/${ordine.length}`, 'exerciții cu 100 de puncte'),
      stat(String(arhivaRez), 'probleme din arhivă rezolvate'),
      stat(String(trimiteri), 'trimiteri în total')),
    tabel,
    h('p', {}, h('a', { href: '#/analiza' }, 'Analiza progresului, pentru părinte sau profesor →')),
    h('h2', {}, 'Mută progresul pe alt dispozitiv'),
    h('p', {}, 'Progresul stă doar în acest browser, pe acest dispozitiv. Nu pleacă nicăieri. Ca să lucrezi și pe telefon, și pe calculator, salvează-l într-un fișier aici și încarcă fișierul acolo.'),
    h('div', { class: 'butoane' },
      h('button', { class: 'buton', type: 'button', onclick: () => descarca(numeFisier, stocare.exporta()) }, 'Salvează progresul în fișier'),
      h('label', { class: 'buton buton-secundar', for: 'import-progres' }, 'Încarcă progresul din fișier'), fisier),
    mesaj,
    h('h2', {}, 'De la capăt'),
    zonaStergere);
  return { titlu: 'Progres', el };
}

function stat(nr, text) {
  return h('div', { class: 'stat' }, h('span', { class: 'stat-nr' }, nr), h('span', { class: 'stat-text' }, text));
}
