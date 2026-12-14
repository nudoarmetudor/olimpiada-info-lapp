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

  // Cuprinsul din stânga: pe ecran lat stă lipit lângă text, pe telefon se deschide cu butonul „Cuprins”.
  const eticheta = (t) => (t.lectie ? `${t.nr}. ${t.titlu}` : t.titlu);
  const itemiNav = teme.map((t) => h('li', { 'data-tema': t.cheie },
    h('a', { href: `#/dictionar/${t.cheie}`, 'data-tinta': `tema-${t.cheie}`, class: 'nav-tema' }, eticheta(t), t.lectie && stocare.lectie(t.cheie).gata ? ' ✓' : ''),
    h('ul', { class: 'nav-notiuni' }, ...t.notiuni.map((n) => h('li', { 'data-notiune': n.id },
      h('a', { href: `#/dictionar/${t.cheie}`, 'data-tinta': `n-${n.id}` }, n.termen))))));
  const inchide = h('button', { type: 'button', class: 'inchide-nav', 'aria-label': 'Închide cuprinsul' }, '×');
  const cuprins = h('nav', { class: 'nav-dictionar', id: 'nav-dictionar', 'aria-label': 'Cuprinsul dicționarului' },
    h('div', { class: 'nav-dictionar-cap' }, h('span', {}, 'Cuprins'), inchide),
    h('ul', { class: 'nav-teme' }, ...itemiNav));
  const buton = h('button', { type: 'button', class: 'buton-cuprins', 'aria-controls': 'nav-dictionar', 'aria-expanded': 'false' }, '☰ Cuprins');
  const fundal = h('div', { class: 'fundal-nav', hidden: true });
  const deschide = (da) => {
    cuprins.classList.toggle('deschis', da);
    fundal.hidden = !da;
    buton.setAttribute('aria-expanded', String(da));
    if (da) (cuprins.querySelector('li.activ > a') || cuprins.querySelector('a'))?.focus({ preventScroll: true });
    else if (document.activeElement && cuprins.contains(document.activeElement)) buton.focus({ preventScroll: true });
  };
  buton.addEventListener('click', () => deschide(!cuprins.classList.contains('deschis')));
  inchide.addEventListener('click', () => deschide(false));
  fundal.addEventListener('click', () => deschide(false));
  cuprins.addEventListener('keydown', (e) => { if (e.key === 'Escape') deschide(false); });

  let activa = null;
  const marcheaza = (k) => {
    if (k === activa) return;
    activa = k;
    for (const li of itemiNav) li.classList.toggle('activ', li.dataset.tema === k);
    const li = itemiNav.find((x) => x.dataset.tema === k);
    // ținem tema curentă la vedere în cuprins, fără să mișcăm pagina
    if (li && cuprins.isConnected && cuprins.scrollHeight > cuprins.clientHeight) {
      const rel = li.getBoundingClientRect().top - cuprins.getBoundingClientRect().top;
      if (rel < 40 || rel > cuprins.clientHeight * 0.5) cuprins.scrollTop += rel - 40;
    }
  };
  cuprins.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-tinta]');
    if (!a) return;
    e.preventDefault();
    const tinta = document.getElementById(a.dataset.tinta);
    if (!tinta) return;
    deschide(false);
    if (tinta.hidden || tinta.closest('[hidden]')) { cautare.value = ''; cautare.dispatchEvent(new Event('input')); }
    history.replaceState(null, '', a.getAttribute('href'));
    marcheaza(a.closest('[data-tema]').dataset.tema);
    tinta.scrollIntoView({ block: 'start' });
  });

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
    return h('section', { class: 'tema-dictionar', id: `tema-${t.cheie}`, 'data-tema': t.cheie, 'aria-labelledby': `t-${t.cheie}` },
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
        const li = itemiNav.find((x) => x.dataset.tema === s.dataset.tema);
        if (li) {
          li.hidden = q && !inSectiune;
          for (const n of li.querySelectorAll('[data-notiune]')) n.hidden = q && document.getElementById(`n-${n.dataset.notiune}`)?.hidden;
          li.classList.toggle('gasit', !!q && inSectiune > 0);
        }
        gasite += inSectiune;
      }
      nimic.hidden = !q || gasite > 0;
      if (q.length >= 3) stocare.noteaza('cautare-dictionar', { q: q.slice(0, 40), n: gasite });
    }, 250);
  });

  const total = teme.reduce((n, t) => n + t.notiuni.length, 0);
  const el = h('div', { class: 'dictionar' },
    cuprins,
    h('div', { class: 'continut-dictionar' },
      h('nav', { class: 'firimituri', 'aria-label': 'Unde ești' }, h('a', { href: '#/' }, 'Acasă'), ' / Dicționar'),
      h('h1', {}, 'Dicționar'),
      h('p', {}, `Toate noțiunile din lecții, pe scurt: ${total} de noțiuni în ${teme.length} de teme. Fiecare are definiția, cum se scrie, un exemplu și greșelile frecvente. E bun ca să recapitulezi repede sau ca să cauți ceva ce ai uitat. Exercițiile le rezolvi tot singur.`),
      cautare, nimic, ...sectiuni),
    buton, fundal);

  // tema care se citește acum e marcată în cuprins
  const urmarire = new IntersectionObserver((intrari) => {
    if (!el.isConnected) { urmarire.disconnect(); return; }
    const vazute = intrari.filter((x) => x.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
    if (vazute.length) marcheaza(vazute[0].target.dataset.tema);
  }, { rootMargin: '-25% 0px -70% 0px' });
  for (const s of sectiuni) urmarire.observe(s);
  marcheaza(cheie && teme.some((t) => t.cheie === cheie) ? cheie : teme[0]?.cheie);
  requestAnimationFrame(() => {
    const antet = document.querySelector('.antet');
    if (antet) el.style.setProperty('--antet-h', `${antet.offsetHeight}px`);
  });

  if (cheie) requestAnimationFrame(() => document.getElementById(`tema-${cheie}`)?.scrollIntoView({ block: 'start' }));
  return { titlu: 'Dicționar', el, pastreazaDerularea: !!cheie };
}
