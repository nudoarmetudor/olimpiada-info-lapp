// #/simulare și #/simulare/<an> : o olimpiadă raională simulată. 3 probleme, 4 ore,
// trimiți oricât, contează ultima trimitere, punctajul apare abia la final.
import * as date from '../date.js';
import * as stocare from '../stocare.js';
import { markdown } from '../markdown.js';
import { creeazaEditor } from '../editor.js';
import { ruleaza, evalueaza, intrareTest, iesireDin, normalizeaza } from '../rulare.js';
import { h, pre, caseta, textEroareCompilare, textEroareRulare, formatData } from '../ui.js';

const DURATA_MS = 4 * 60 * 60 * 1000;

// Seturile raionale pentru clasele 7-9 (teste naționale comune). 2026 e cel mai apropiat de regulile de acum.
const SETURI = [
  { id: '2026', titlu: 'Etapa raională 2026, clasele 7–9', nota: 'Tastatură și ecran, ca în regulile din 2026.', probleme: ['a-2026-raionala-7_9-1', 'a-2026-raionala-7_9-2', 'a-2026-raionala-7_9-3'] },
  { id: '2023', titlu: 'Etapa raională 2023, clasele 7–9', nota: 'Cu fișiere de intrare și ieșire, ca în 2023.', probleme: ['a-2023-raionala-7_9-1', 'a-2023-raionala-7_9-2', 'a-2023-raionala-7_9-3'] },
  { id: '2022', titlu: 'Etapa raională 2022, clasele 7–9', nota: 'Cu fișiere de intrare și ieșire, ca în 2022.', probleme: ['a-2022-raionala-7_9-1', 'a-2022-raionala-7_9-2', 'a-2022-raionala-7_9-3'] },
];

const fmtTimp = (ms) => {
  ms = Math.max(0, ms);
  const s = Math.floor(ms / 1000);
  const z = (n) => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${z(Math.floor(s / 60) % 60)}:${z(s % 60)}`;
};

export async function vedereSimulari() {
  const lista = h('div', { class: 'carduri' });
  for (const set of SETURI) {
    const st = stocare.simulare(set.id);
    const ultim = st.rezultate[st.rezultate.length - 1];
    const inCurs = st.start && Date.now() - st.start < DURATA_MS;
    lista.append(h('a', { class: 'card', href: `#/simulare/${set.id}` },
      h('strong', {}, set.titlu),
      h('span', {}, set.nota),
      h('span', { class: 'mic' }, inCurs ? 'În desfășurare' : ultim ? `Ultima dată: ${ultim.total} din 300 (${formatData(ultim.cand)})` : 'Încă neîncercată')));
  }
  const el = h('div', { class: 'simulari' },
    h('h1', {}, 'Simulare de olimpiadă'),
    h('p', {}, 'Ca la etapa raională: 3 probleme, 4 ore. Rulezi pe exemple oricât vrei și trimiți oricând. Contează ultima trimitere la fiecare problemă. Punctajul îl afli abia la final, pe câte 100 de teste.'),
    h('p', {}, 'Fă-o într-o zi liberă, dintr-o bucată, pe calculator. Pregătește apă, o foaie și un pix pentru calcule de mână.'),
    lista);
  return { titlu: 'Simulare de olimpiadă', el };
}

export async function vedereSimulare(id) {
  const set = SETURI.find((s) => s.id === id);
  if (!set) return { titlu: 'Simulare', el: h('div', {}, h('h1', {}, 'Simularea nu există'), h('p', {}, h('a', { href: '#/simulare' }, 'Înapoi la simulări'))) };
  const probleme = await Promise.all(set.probleme.map((pid) => date.problema(pid)));
  const st = stocare.simulare(id);
  const radacina = h('div', { class: 'simulare' });
  const terminata = st.start && Date.now() - st.start >= DURATA_MS;

  if (!st.start || terminata) {
    if (terminata) await incheie(id, probleme, radacina, true);
    else radacina.append(...intro(set, id));
    return { titlu: set.titlu, el: radacina };
  }
  arataInCurs(set, id, probleme, radacina);
  return { titlu: set.titlu, el: radacina };
}

function intro(set, id) {
  const st = stocare.simulare(id);
  const istoric = st.rezultate.length
    ? h('div', {}, h('h2', {}, 'Încercările tale'), h('ul', {}, ...st.rezultate.map((r) => h('li', {}, `${formatData(r.cand)}: ${r.total} din 300 (${r.scoruri.join(' + ')})`))))
    : null;
  return [
    h('nav', { class: 'firimituri' }, h('a', { href: '#/' }, 'Acasă'), ' / ', h('a', { href: '#/simulare' }, 'Simulare')),
    h('h1', {}, set.titlu),
    h('p', {}, set.nota),
    h('ul', {},
      h('li', {}, 'Ai 4 ore. Ceasul merge și dacă închizi pagina.'),
      h('li', {}, 'Nu vezi punctajul până la final. Asta e partea grea: verifici singur, cu exemplele și cu teste făcute de tine.'),
      h('li', {}, 'La fiecare problemă contează ultimul program trimis.'),
      h('li', {}, 'Poți încheia mai devreme, cu butonul „Închei simularea”.')),
    h('button', {
      class: 'buton buton-principal buton-mare', type: 'button',
      onclick: () => { stocare.seteazaSimulare(id, { start: Date.now(), cod: {}, trimis: {} }); dispatchEvent(new HashChangeEvent('hashchange')); },
    }, 'Pornește ceasul'),
    istoric,
  ];
}

function arataInCurs(set, id, probleme, radacina) {
  let curent = 0;
  const ceas = h('div', { class: 'ceas', role: 'timer', 'aria-live': 'off' });
  const file = h('div', { class: 'file', role: 'tablist' });
  const zona = h('div');
  const actualizeazaCeas = () => {
    const st = stocare.simulare(id);
    const ramas = st.start + DURATA_MS - Date.now();
    ceas.textContent = `Timp rămas: ${fmtTimp(ramas)}`;
    document.title = `${fmtTimp(ramas)} · Simulare`;
    ceas.classList.toggle('ceas-putin', ramas < 15 * 60 * 1000);
    if (ramas <= 0) { clearInterval(int); incheie(id, probleme, radacina, true); }
  };
  const int = setInterval(() => { if (!document.body.contains(ceas)) { clearInterval(int); return; } actualizeazaCeas(); }, 1000);

  const deseneazaFile = () => {
    const st = stocare.simulare(id);
    file.replaceChildren(...probleme.map((P, i) => h('button', {
      type: 'button', role: 'tab', class: 'fila' + (i === curent ? ' fila-activa' : ''), 'aria-selected': String(i === curent),
      onclick: () => { curent = i; deseneazaFile(); deseneazaProblema(); },
    }, `${i + 1}. ${P.titlu}`, st.trimis[P.id] ? ' ✓' : '')));
  };

  const deseneazaProblema = () => {
    const P = probleme[curent];
    const f = P.fisiere;
    const st = stocare.simulare(id);
    const enunt = h('article', { class: 'enunt' }, h('h2', {}, P.titlu), h('div', { class: 'text', html: markdown(P.enunt) }));
    if (f) enunt.append(caseta('info', 'Programul citește din ', h('code', {}, f.in), ' și scrie în ', h('code', {}, f.out), '.'));
    enunt.append(h('h3', {}, 'Intrare'), h('div', { class: 'text', html: markdown(P.intrare) }),
      h('h3', {}, 'Ieșire'), h('div', { class: 'text', html: markdown(P.iesire) }));
    if (P.restrictii) enunt.append(h('h3', {}, 'Restricții'), h('div', { class: 'text', html: markdown(P.restrictii) }));
    P.exemple.forEach((ex, i) => enunt.append(h('div', { class: 'exemplu' },
      h('div', { class: 'exemplu-nr' }, `Exemplul ${i + 1}`),
      h('div', { class: 'exemplu-col' },
        h('div', {}, h('div', { class: 'eticheta' }, f ? f.in : 'Intrare'), pre(ex.in, 'intrare')),
        h('div', {}, h('div', { class: 'eticheta' }, f ? f.out : 'Ieșire'), pre(ex.out, 'intrare'))))));

    const gazda = h('div');
    const editor = creeazaEditor(gazda, {
      valoare: st.cod[P.id] || '',
      eticheta: `Programul pentru ${P.titlu}`,
      laSchimbare: (v) => { const s = stocare.simulare(id); stocare.seteazaSimulare(id, { cod: { ...s.cod, [P.id]: v } }, false); },
    });
    const rezultat = h('div', { class: 'rezultat', 'aria-live': 'polite' });
    const stare = h('p', { class: 'mic' }, st.trimis[P.id] ? `Ultima trimitere: ${formatData(st.trimis[P.id].cand)}.` : 'Nu ai trimis încă nimic la problema aceasta.');

    const ruleazaEx = async () => {
      rezultat.replaceChildren(h('p', { class: 'mic' }, 'Rulează pe exemple...'));
      const r = await ruleaza(editor.valoare, P.exemple.map((ex) => intrareTest(P, ex.in)));
      if (r.compileError) { rezultat.replaceChildren(caseta('eroare', textEroareCompilare(r.compileError, editor.valoare))); editor.marcheaza(r.compileError.line); return; }
      if (r.oprit) return;
      const blocuri = r.results.map((res, i) => {
        const err = textEroareRulare(res);
        const o = iesireDin(P, res);
        const bine = o != null && normalizeaza(o) === normalizeaza(P.exemple[i].out);
        return h('div', { class: 'exemplu' }, h('div', { class: 'exemplu-nr' }, `Exemplul ${i + 1}: ${bine ? 'la fel' : 'diferit'}`),
          err ? caseta('eroare', err) : pre(o ?? '(fișierul de ieșire lipsește)'));
      });
      rezultat.replaceChildren(...blocuri);
    };
    const trimite = () => {
      if (!editor.valoare.trim()) { rezultat.replaceChildren(caseta('atentie', 'Editorul e gol.')); return; }
      const s = stocare.simulare(id);
      stocare.seteazaSimulare(id, { trimis: { ...s.trimis, [P.id]: { cod: editor.valoare, cand: Date.now() } } });
      stare.textContent = `Ultima trimitere: ${formatData(Date.now())}. Punctajul îl afli la final.`;
      rezultat.replaceChildren(caseta('bine', 'Am păstrat programul. Poți trimite din nou oricând: contează ultima trimitere.'));
      deseneazaFile();
    };
    zona.replaceChildren(enunt, h('h3', {}, 'Programul tău'), gazda,
      h('div', { class: 'butoane' },
        h('button', { class: 'buton', type: 'button', onclick: ruleazaEx }, 'Rulează pe exemple'),
        h('button', { class: 'buton buton-principal', type: 'button', onclick: trimite }, 'Trimite')),
      stare, rezultat);
  };

  const incheiere = h('button', {
    class: 'buton buton-secundar', type: 'button',
    onclick: () => { if (confirm('Închei simularea acum? Se evaluează ultimele trimiteri.')) { clearInterval(int); incheie(id, probleme, radacina, false); } },
  }, 'Închei simularea');

  radacina.replaceChildren(
    h('nav', { class: 'firimituri' }, h('a', { href: '#/' }, 'Acasă'), ' / ', h('a', { href: '#/simulare' }, 'Simulare')),
    h('h1', {}, set.titlu), h('div', { class: 'bara-simulare' }, ceas, incheiere), file, zona);
  actualizeazaCeas();
  deseneazaFile();
  deseneazaProblema();
}

async function incheie(id, probleme, radacina, expirat) {
  const st = stocare.simulare(id);
  const progres = h('p', {}, 'Evaluez...');
  radacina.replaceChildren(h('h1', {}, 'Simularea s-a încheiat'), expirat ? h('p', {}, 'Au trecut cele 4 ore.') : null, progres);
  const scoruri = [];
  for (const [i, P] of probleme.entries()) {
    const t = st.trimis[P.id];
    if (!t) { scoruri.push(0); continue; }
    progres.textContent = `Evaluez problema ${i + 1} din ${probleme.length}...`;
    const r = await evalueaza(P, t.cod, (k, n) => { progres.textContent = `Evaluez problema ${i + 1} din ${probleme.length}: ${k} din ${n} teste`; });
    scoruri.push(r.compileError ? 0 : (r.scor || 0));
    // trimiterea contează și în arhivă, ca o încercare obișnuită
    if (!r.compileError && r.scor != null) {
      const sp = stocare.problema(P.id);
      stocare.seteazaProblema(P.id, { scor: Math.max(sp.scor ?? 0, r.scor), cheie: r.cheie || sp.cheie, trimiteri: [...(sp.trimiteri || []), { cand: Date.now(), scor: r.scor, simulare: id }].slice(-50) });
    }
  }
  const total = scoruri.reduce((a, b) => a + b, 0);
  const rezultate = [...st.rezultate, { cand: Date.now(), scoruri, total }];
  stocare.seteazaSimulare(id, { start: null, trimis: {}, rezultate });
  radacina.replaceChildren(
    h('nav', { class: 'firimituri' }, h('a', { href: '#/' }, 'Acasă'), ' / ', h('a', { href: '#/simulare' }, 'Simulare')),
    h('h1', {}, 'Rezultatul simulării'),
    h('div', { class: 'punctaj' }, h('span', { class: 'punctaj-nr' }, String(total)), h('span', {}, ' din 300')),
    h('ul', {}, ...probleme.map((P, i) => h('li', {}, `${P.titlu}: ${scoruri[i]} din 100 `, h('a', { href: `#/problema/${P.id}` }, '(lucrează mai departe în arhivă)')))),
    h('p', {}, 'Scrie pe o foaie, pentru fiecare problemă: ce ai înțeles greșit, ce test nu ai încercat, unde ai pierdut timp. Data viitoare începi cu foaia asta.'),
    h('p', {}, h('a', { href: '#/simulare' }, 'Înapoi la simulări')));
}
