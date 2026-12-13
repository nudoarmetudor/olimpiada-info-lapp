// #/dictionar[/<cheie>] : toate noțiunile din lecții, pe teme, cu căutare. Un rezumat de referință.
import * as date from '../date.js';
import * as stocare from '../stocare.js';
import { markdown, coloreaza } from '../markdown.js';
import { h, pre } from '../ui.js';

const fara = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export async function vedereDictionar(cheie) {
  const teme = await date.dictionar();
  const lectii = teme.filter((t) => t.lectie);
  const extra = teme.filter((t) => !t.lectie);

  const cautare = h('input', {
    type: 'search', class: 'cautare-dictionar', placeholder: 'Caută o noțiune: mod, string, while, sortare...',
    'aria-label': 'Caută în dicționar', autocomplete: 'off', spellcheck: 'false',
  });
  const nimic = h('p', { class: 'mic', hidden: true }, 'Nimic găsit. Încearcă alt cuvânt.');

  const cuprins = h('nav', { class: 'cuprins-dictionar', 'aria-label': 'Cuprins' },
    h('h2', {}, 'Cuprins'),
    h('ol', { class: 'cuprins-lista' }, ...lectii.map((t) => h('li', {}, h('a', { href: `#/dictionar/${t.cheie}` }, `${t.nr}. ${t.titlu}`), stocare.lectie(t.cheie).gata ? ' ✓' : ''))),
    h('ul', { class: 'cuprins-lista' }, ...extra.map((t) => h('li', {}, h('a', { href: `#/dictionar/${t.cheie}` }, t.titlu)))));

  const sectiuni = teme.map((t) => {
    const carduri = t.notiuni.map((n) => {
      const card = h('article', { class: 'notiune', id: `n-${n.id}` },
        h('h3', {}, h('a', { href: `#/dictionar/${t.cheie}`, class: 'ancora', 'aria-hidden': 'true', tabindex: '-1' }, ''), n.termen),
        h('div', { class: 'text', html: markdown(n.definitie) }),
        n.sintaxa ? h('pre', { class: 'cod' }, h('code', { html: coloreaza(n.sintaxa.replace(/\n$/, '')) })) : null,
        n.exemplu ? h('details', { class: 'exemplu-dictionar' }, h('summary', {}, 'Exemplu'),
          h('pre', { class: 'cod' }, h('code', { html: coloreaza(n.exemplu.replace(/\n$/, '')) })),
          n.intrare ? [h('div', { class: 'eticheta' }, t.cheie === 'fisiere' ? 'În fișierul de intrare' : 'Intrarea'), pre(n.intrare, 'intrare')] : null,
          n.iesire != null ? [h('div', { class: 'eticheta' }, t.cheie === 'fisiere' ? 'În fișierul de ieșire' : 'Afișează'), pre(n.iesire)] : null) : null,
        n.capcane?.length ? h('div', { class: 'capcane' }, h('div', { class: 'eticheta' }, 'Atenție'),
          h('ul', {}, ...n.capcane.map((c) => h('li', { html: markdown(c).replace(/^<p>|<\/p>$/g, '') })))) : null,
        t.lectie && n.pas != null ? h('p', { class: 'mic' }, h('a', { href: `#/etapa/${t.cheie}` }, `În lecția ${t.nr}, pasul ${n.pas + 1} →`)) : null);
      card.dataset.text = fara([n.termen, n.definitie, n.sintaxa, t.titlu, ...(n.capcane || [])].join(' '));
      return card;
    });
    return h('section', { class: 'tema-dictionar', id: `tema-${t.cheie}`, 'aria-labelledby': `t-${t.cheie}` },
      h('h2', { id: `t-${t.cheie}` }, t.lectie ? `${t.nr}. ${t.titlu}` : t.titlu),
      h('div', { class: 'text pe-scurt', html: markdown(t.pe_scurt || '') }),
      t.lectie ? h('p', { class: 'mic' }, h('a', { href: `#/etapa/${t.cheie}` }, `Lecția ${t.nr} →`)) : null,
      ...carduri);
  });

  let temporizator = null;
  cautare.addEventListener('input', () => {
    clearTimeout(temporizator);
    temporizator = setTimeout(() => {
      const q = fara(cautare.value.trim());
      let gasite = 0;
      for (const s of sectiuni) {
        let inSectiune = 0;
        for (const c of s.querySelectorAll('.notiune')) {
          const da = !q || c.dataset.text.includes(q);
          c.hidden = !da;
          if (da) inSectiune++;
        }
        s.hidden = q && !inSectiune;
        s.querySelector('.pe-scurt').hidden = !!q;
        gasite += inSectiune;
      }
      cuprins.hidden = !!q;
      nimic.hidden = !q || gasite > 0;
      if (q.length >= 3) stocare.noteaza('cautare-dictionar', { q: q.slice(0, 40), n: gasite });
    }, 250);
  });

  const total = teme.reduce((n, t) => n + t.notiuni.length, 0);
  const el = h('div', { class: 'dictionar' },
    h('nav', { class: 'firimituri', 'aria-label': 'Unde ești' }, h('a', { href: '#/' }, 'Acasă'), ' / Dicționar'),
    h('h1', {}, 'Dicționar'),
    h('p', {}, `Toate noțiunile din lecții, pe scurt: ${total} de noțiuni în ${teme.length} de teme. Fiecare are definiția, cum se scrie, un exemplu și greșelile frecvente. E bun ca să recapitulezi repede sau ca să cauți ceva ce ai uitat. Exercițiile le rezolvi tot singur.`),
    cautare, nimic, cuprins, ...sectiuni);

  if (cheie) requestAnimationFrame(() => document.getElementById(`tema-${cheie}`)?.scrollIntoView({ block: 'start' }));
  return { titlu: 'Dicționar', el, pastreazaDerularea: !!cheie };
}
