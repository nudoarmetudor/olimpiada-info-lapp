// #/ciorna : un editor liber, cu intrare și Rulează. Ține minte ultimul conținut.
import * as stocare from '../stocare.js';
import { markdown } from '../markdown.js';
import { creeazaEditor } from '../editor.js';
import { ruleazaSimplu, fisiereDeIntrare } from '../rulare.js';
import { h, afiseazaRulare, caseta } from '../ui.js';

export async function vedereCiorna() {
  const c = stocare.ciorna();
  const sarcina = h('div');
  const gazda = h('div');
  const editor = creeazaEditor(gazda, {
    valoare: c.cod || '',
    eticheta: 'Ciorna',
    laSchimbare: (v) => { stocare.seteazaCiorna({ cod: v }); actualizeazaEticheta(); },
  });
  const etichetaIntrare = h('label', { for: 'ciorna-intrare', class: 'eticheta' });
  const intrare = h('textarea', {
    id: 'ciorna-intrare', class: 'intrare-text', rows: '4', spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off', autocomplete: 'off',
  });
  intrare.value = c.intrare || '';
  intrare.addEventListener('input', () => stocare.seteazaCiorna({ intrare: intrare.value }));
  const iesire = h('div', { class: 'rezultat', 'aria-live': 'polite' });
  const anterior = h('div', { class: 'butoane' });

  function actualizeazaEticheta() {
    const fis = fisiereDeIntrare(editor.valoare);
    etichetaIntrare.textContent = fis.length ? `Conținutul fișierului ${fis[0]}:` : 'Intrarea (ce s-ar tasta la tastatură):';
  }
  actualizeazaEticheta();

  function randeazaSarcina() {
    const s = stocare.ciorna();
    if (!s.sarcina) { sarcina.replaceChildren(); return; }
    sarcina.replaceChildren(h('div', { class: 'incearca' },
      h('div', { class: 'eticheta' }, s.sursaSarcina || 'Sarcina ta'),
      h('div', { class: 'text', html: markdown(s.sarcina) }),
      h('div', { class: 'butoane' },
        s.legaturaSarcina ? h('a', { class: 'buton buton-secundar', href: s.legaturaSarcina }, '← Înapoi la lecție') : null,
        h('button', { class: 'buton buton-secundar', type: 'button', onclick: () => { stocare.seteazaCiorna({ sarcina: '', sursaSarcina: '', legaturaSarcina: '', sarcinaLectie: null }, true); randeazaSarcina(); } }, 'Ascunde sarcina'))));
  }
  randeazaSarcina();

  function randeazaAnterior() {
    const s = stocare.ciorna();
    anterior.replaceChildren();
    if (s.anterior && s.anterior.trim()) {
      anterior.append(h('button', {
        class: 'buton buton-secundar', type: 'button',
        onclick: () => {
          const acum = editor.valoare;
          editor.valoare = s.anterior;
          stocare.seteazaCiorna({ cod: s.anterior, anterior: acum.trim() ? acum : null }, true);
          randeazaAnterior();
        },
      }, 'Adu înapoi ciorna de dinainte'));
    }
    if (editor.valoare.trim()) {
      anterior.append(h('button', {
        class: 'buton buton-secundar', type: 'button',
        onclick: () => {
          stocare.seteazaCiorna({ anterior: editor.valoare, cod: '' }, true);
          editor.valoare = '';
          iesire.replaceChildren();
          randeazaAnterior();
          editor.focus();
        },
      }, 'Pagină nouă'));
    }
  }
  randeazaAnterior();
  editor.element.addEventListener('change', randeazaAnterior);

  const btn = h('button', {
    class: 'buton buton-principal', type: 'button',
    onclick: async () => {
      if (!editor.valoare.trim()) { iesire.replaceChildren(caseta('atentie', 'Ciorna e goală. Scrie un program și apasă din nou.')); return; }
      btn.disabled = true;
      editor.marcheaza(0);
      iesire.replaceChildren(h('p', { class: 'mic' }, 'Rulează...'));
      try {
        const rez = await ruleazaSimplu(editor.valoare, intrare.value);
        afiseazaRulare(iesire, rez, editor);
        if (!rez.oprit) {
          const s = stocare.ciorna();
          const leg = s.sarcina && s.sarcinaLectie ? s.sarcinaLectie : null;
          stocare.noteaza('ciorna', { ok: !rez.compileError, ...(rez.compileError ? { ce: rez.compileError.message } : {}), ...(leg ? { l: leg.l, pas: leg.pas } : {}) });
          if (leg && !rez.compileError) {
            const L = stocare.lectie(leg.l);
            if (!L.incercate?.[leg.pas]) {
              stocare.seteazaLectie(leg.l, { incercate: { ...(L.incercate || {}), [leg.pas]: true } });
              iesire.append(caseta('bine', 'Programul tău a rulat. ', h('a', { href: s.legaturaSarcina || '#/' }, 'Înapoi la lecție'), ', unde poți merge mai departe.'));
            }
          }
        }
      } catch (e) {
        iesire.replaceChildren(caseta('eroare', String(e.message || e)));
      }
      btn.disabled = false;
    },
  }, 'Rulează');

  const el = h('div', { class: 'ciorna' },
    h('nav', { class: 'firimituri', 'aria-label': 'Unde ești' }, h('a', { href: '#/' }, 'Acasă'), ' / Ciornă'),
    h('h1', {}, 'Ciornă'),
    h('p', { class: 'mic' }, 'Aici încerci orice program. Nu se punctează nimic. Ce scrii rămâne aici până îl ștergi.'),
    sarcina, gazda, etichetaIntrare, intrare,
    h('div', { class: 'butoane' }, btn), iesire, anterior);
  return { titlu: 'Ciornă', el };
}
