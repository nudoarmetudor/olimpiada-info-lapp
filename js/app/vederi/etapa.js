// #/etapa/<cheie> : lecția, pas cu pas, apoi exercițiile etapei.
import * as date from '../date.js';
import * as stocare from '../stocare.js';
import { markdown, coloreaza } from '../markdown.js';
import { ruleazaSimplu, fisiereDeIntrare } from '../rulare.js';
import { h, pre, afiseazaRulare, caseta } from '../ui.js';

export async function vedereEtapa(cheie) {
  const [etape, L] = await Promise.all([date.etape(), date.lectie(cheie)]);
  const etapa = etape.find((e) => e.key === cheie);
  if (!etapa) throw new Error('Etapa nu există.');
  const pasi = L.pasi || [];
  let st = stocare.lectie(cheie);

  const lista = h('div', { class: 'pasi' });
  const final = h('div', { class: 'final-lectie' });
  const exercitii = h('section', { class: 'exercitii', 'aria-labelledby': 'titlu-ex' });

  function salveaza(modificari) {
    stocare.seteazaLectie(cheie, modificari);
    st = stocare.lectie(cheie);
  }

  function cardPas(i) {
    const p = pasi[i];
    const card = h('section', { class: 'pas', id: `pas-${i + 1}`, 'aria-label': `Pasul ${i + 1}` });
    card.append(h('div', { class: 'pas-nr' }, `Pasul ${i + 1} din ${pasi.length}`), h('h2', {}, p.titlu));
    card.append(h('div', { class: 'text', html: markdown(p.text) }));

    if (p.cod) {
      const iesire = h('div', { class: 'rezultat', 'aria-live': 'polite' });
      const fis = fisiereDeIntrare(p.cod);
      const buton = h('button', {
        class: 'buton', type: 'button',
        onclick: async () => {
          buton.disabled = true;
          stocare.noteaza('lectie-exemplu', { l: cheie, pas: i });
          iesire.replaceChildren(h('p', { class: 'mic' }, 'Rulează...'));
          try {
            afiseazaRulare(iesire, await ruleazaSimplu(p.cod, p.intrare || ''));
          } catch (e) {
            iesire.replaceChildren(caseta('eroare', String(e.message || e)));
          }
          buton.disabled = false;
        },
      }, 'Rulează exemplul');
      card.append(
        h('div', { class: 'eticheta' }, 'Exemplu'),
        h('pre', { class: 'cod', tabindex: '0', 'aria-label': 'Codul exemplului' }, h('code', { html: coloreaza(p.cod.replace(/\n$/, '')) })));
      if (p.intrare) {
        card.append(h('div', { class: 'eticheta' }, fis.length ? `În fișierul ${fis[0]}:` : 'Intrarea (ce se tastează):'), pre(p.intrare, 'intrare'));
      }
      card.append(h('div', { class: 'butoane' }, buton), iesire);
    }

    if (p.incearca) {
      card.append(h('div', { class: 'incearca' },
        h('div', { class: 'eticheta' }, 'Încearcă tu'),
        h('div', { class: 'text', html: markdown(p.incearca) }),
        h('button', {
          class: 'buton buton-secundar', type: 'button',
          onclick: () => {
            stocare.noteaza('incearca', { l: cheie, pas: i });
            const c = stocare.ciorna();
            stocare.seteazaCiorna({
              anterior: c.cod && c.cod.trim() ? c.cod : c.anterior,
              cod: '',
              intrare: p.intrare || '',
              sarcina: p.incearca,
              sursaSarcina: `Lecția ${etapa.nr}, pasul ${i + 1}: ${p.titlu}`,
              legaturaSarcina: `#/etapa/${cheie}`,
              sarcinaLectie: { l: cheie, pas: i },
            }, true);
            location.hash = '#/ciorna';
          },
        }, 'Deschide ciorna'),
        st.incercate?.[i] ? h('p', { class: 'mic incercat' }, '✓ Ai rulat programul tău în ciornă.') : null));
    }

    const urmator = h('div', { class: 'pas-urmator' });
    if (p.intrebare) card.append(intrebare(i, p.intrebare, urmator));
    card.append(urmator);
    if (i === st.pas) puneButon(i, urmator);
    return card;
  }

  function intrebare(i, q, urmator) {
    const raspuns = h('div', { class: 'raspuns', 'aria-live': 'polite' });
    const grup = h('div', { class: 'variante', role: 'group', 'aria-label': 'Variante de răspuns' });
    const deja = st.raspunsuri?.[i];
    q.variante.forEach((v, k) => {
      const b = h('button', {
        type: 'button', class: 'varianta',
        onclick: () => {
          stocare.noteaza('raspuns', { l: cheie, pas: i, v: k, ok: k === q.corect });
          if (k === q.corect) {
            for (const x of grup.children) x.disabled = true;
            b.classList.add('corecta');
            raspuns.replaceChildren(caseta('bine', h('strong', {}, 'Corect. '), h('span', { html: inlineMd(q.explicatie) })));
            salveaza({ raspunsuri: { ...(st.raspunsuri || {}), [i]: true } });
            if (i === st.pas) puneButon(i, urmator);
          } else {
            b.classList.add('gresita');
            b.disabled = true;
            raspuns.replaceChildren(caseta('atentie', h('strong', {}, 'Nu chiar. '), h('span', { html: inlineMd(q.explicatie) }), ' Mai încearcă.'));
          }
        },
      }, h('span', { html: inlineMd(v) }));
      if (deja) { b.disabled = true; if (k === q.corect) b.classList.add('corecta'); }
      grup.append(b);
    });
    return h('div', { class: 'intrebare' },
      h('div', { class: 'eticheta' }, 'Întrebare'),
      h('p', { class: 'intrebare-text', html: inlineMd(q.text) }), grup, raspuns);
  }

  /** Ce mai lipsește ca să treacă de pasul i: întrebarea și programul de la „Încearcă tu”. */
  function lipsuri(i) {
    const p = pasi[i];
    const l = [];
    if (p.intrebare && !st.raspunsuri?.[i]) l.push('Răspunde întâi la întrebare.');
    if (p.incearca && !st.incercate?.[i]) l.push('Scrie programul tău la „Încearcă tu”: apasă „Deschide ciorna” și rulează-l. Trebuie doar să se compileze și să ruleze.');
    return l;
  }

  function puneButon(i, gazda) {
    gazda.replaceChildren();
    const ultimul = i === pasi.length - 1;
    if (st.gata && ultimul) return;
    const lipsa = lipsuri(i);
    const activ = !lipsa.length;
    const b = h('button', {
      class: 'buton', type: 'button', disabled: !activ,
      onclick: () => {
        gazda.replaceChildren();
        if (ultimul) {
          stocare.noteaza('lectie-gata', { l: cheie });
          salveaza({ gata: true, pas: pasi.length - 1 });
          arataFinal(true);
        } else {
          stocare.noteaza('pas', { l: cheie, pas: i + 1 });
          salveaza({ pas: i + 1 });
          const c = cardPas(i + 1);
          lista.append(c);
          c.scrollIntoView({ behavior: 'smooth', block: 'start' });
          c.querySelector('h2')?.setAttribute('tabindex', '-1');
          c.querySelector('h2')?.focus({ preventScroll: true });
        }
      },
    }, ultimul ? 'Am terminat lecția' : 'Mai departe');
    gazda.append(b);
    for (const m of lipsa) gazda.append(h('p', { class: 'mic' }, m));
  }

  function arataFinal(acum) {
    final.replaceChildren(caseta('bine',
      h('strong', {}, acum ? 'Ai terminat lecția. ' : 'Lecția e gata. '),
      etapa.probleme.length ? 'Exercițiile etapei te așteaptă mai jos.' : ''));
    randeazaExercitii();
    if (acum) {
      final.classList.add('sarbatoare');
      exercitii.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function randeazaExercitii() {
    const ul = h('ul', { class: 'lista-ex' });
    for (const p of etapa.probleme) {
      const s = stocare.problema(p.id);
      const d = date.stareDeblocare(p.id, etape);
      const scor = s.scor;
      ul.append(h('li', { class: `ex ${d.deschis ? '' : 'ex-inchis'} ${date.rezolvata(p.id) ? 'ex-gata' : ''}` },
        d.deschis
          ? h('a', { href: `#/problema/${p.id}` }, h('span', { class: 'ex-titlu' }, p.titlu), p.fisiere ? h('span', { class: 'insigna' }, 'fișiere') : null,
            p.id === etapa.control ? h('span', { class: 'insigna' }, 'control') : null,
            h('span', { class: 'ex-scor' }, scor == null ? 'nou' : `${scor}/100`))
          : h('span', { class: 'ex-blocat' }, h('span', { class: 'ex-titlu' }, p.titlu), h('span', { class: 'ex-scor', 'aria-label': 'închis' }, 'închis'))));
    }
    const ctrl = etapa.probleme.find((p) => p.id === etapa.control);
    const extra = [];
    if (date.etapaTrecuta(etapa)) {
      extra.push(caseta('bine', `Ai rezolvat problema de control, deci etapa e trecută. Exercițiile pe care le-ai sărit rămân deschise, dacă vrei să le faci.`));
    } else if (ctrl && date.saltDisponibil(etapa)) {
      extra.push(caseta('bine', 'Ai rezolvat trei exerciții la rând din prima sau a doua încercare. Poți sări la problema de control: dacă o rezolvi cu 100, treci direct la etapa următoare. ',
        h('a', { href: `#/problema/${ctrl.id}` }, `Sari la „${ctrl.titlu}” →`)));
    }
    exercitii.replaceChildren(h('h2', { id: 'titlu-ex' }, 'Exercițiile etapei'),
      h('p', { class: 'mic' }, `Fiecare exercițiu se deschide după ce îl rezolvi pe cel de dinainte cu ${date.PRAG_DEBLOCARE} de puncte.`
        + (ctrl ? ` Ultimul, „${ctrl.titlu}”, e problema de control: cine rezolvă trei exerciții la rând din prima sau a doua încercare poate sări direct la ea.` : '')),
      ...extra, ul);
  }

  const idx = etape.indexOf(etapa);
  const el = h('div', { class: 'etapa' },
    h('nav', { class: 'firimituri', 'aria-label': 'Unde ești' }, h('a', { href: '#/' }, 'Acasă'), ' / ', `Etapa ${etapa.nr}`),
    h('h1', {}, `${etapa.nr}. ${L.titlu}`),
    h('p', { class: 'scop' }, L.scop),
    h('p', { class: 'mic' }, h('a', { href: `#/dictionar/${cheie}` }, 'Noțiunile etapei, pe scurt, în dicționar →')),
    st.gata ? h('p', {}, h('a', { href: '#titlu-ex', onclick: (e) => { e.preventDefault(); exercitii.scrollIntoView({ behavior: 'smooth' }); } }, 'Sari la exerciții')) : null,
    lista, final, exercitii,
    h('nav', { class: 'vecini', 'aria-label': 'Etapele vecine' },
      idx > 0 ? h('a', { href: `#/etapa/${etape[idx - 1].key}` }, `← ${etape[idx - 1].titlu}`) : h('span'),
      idx < etape.length - 1 ? h('a', { href: `#/etapa/${etape[idx + 1].key}` }, `${etape[idx + 1].titlu} →`) : h('span')));

  if (!st.gata && !st.inceput) { stocare.noteaza('pas', { l: cheie, pas: st.pas || 0 }); salveaza({ inceput: Date.now() }); }
  const pana = st.gata ? pasi.length - 1 : Math.min(st.pas || 0, pasi.length - 1);
  for (let i = 0; i <= pana; i++) lista.append(cardPas(i));
  if (st.gata) arataFinal(false);
  else if (pana > 0) requestAnimationFrame(() => document.getElementById(`pas-${pana + 1}`)?.scrollIntoView({ block: 'start' }));
  return { titlu: L.titlu, el, pastreazaDerularea: false };
}

function inlineMd(t) {
  // o singură frază: scoatem <p> din jur
  return markdown(t).replace(/^<p>|<\/p>$/g, '');
}
