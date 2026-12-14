// #/simulare și #/simulare/<an> : o olimpiadă raională simulată, ca pe serverul ORI (ori.usm.md):
// 3 probleme, 4 ore, fișierul numit ca în enunț, punctajul după fiecare trimitere, trimiteri numărate.
import * as date from '../date.js';
import * as stocare from '../stocare.js';
import { markdown } from '../markdown.js';
import { creeazaEditor } from '../editor.js';
import { ruleaza, evalueaza, intrareTest, iesireDin, normalizeaza } from '../rulare.js';
import { h, pre, caseta, textEroareCompilare, textEroareRulare, formatData } from '../ui.js';

const DURATA_MS = 4 * 60 * 60 * 1000;
// Pe server numerele le anunță juriul; aici alegem unele apropiate de exemplul din instrucțiunea ORI.
const MAX_TRIMITERI = 30;        // pentru toată simularea
const PE_MINUT = 2;              // cel mult atâtea trimiteri într-un minut
const MAX_OCTETI = 100 * 1024;   // 100 KB, ca pe server

// Seturile raionale pentru clasele 7-9 (teste naționale comune). 2026 e cel mai apropiat de regulile de acum.
const SETURI = [
  { id: '2026', titlu: 'Etapa raională 2026, clasele 7–9', nota: 'Tastatură și ecran, ca în regulile din 2026.', probleme: ['a-2026-raionala-7_9-1', 'a-2026-raionala-7_9-2', 'a-2026-raionala-7_9-3'], nume: ['produsminim', 'secventa', 'bilete'] },
  { id: '2023', titlu: 'Etapa raională 2023, clasele 7–9', nota: 'Cu fișiere de intrare și ieșire, ca în 2023.', probleme: ['a-2023-raionala-7_9-1', 'a-2023-raionala-7_9-2', 'a-2023-raionala-7_9-3'] },
  { id: '2022', titlu: 'Etapa raională 2022, clasele 7–9', nota: 'Cu fișiere de intrare și ieșire, ca în 2022.', probleme: ['a-2022-raionala-7_9-1', 'a-2022-raionala-7_9-2', 'a-2022-raionala-7_9-3'] },
];

// Numele fișierului cerut: din fișierele problemei (cifre.in -> cifre), altfel din lista setului.
const numeFisier = (set, P, i) => (P.fisiere?.in ? P.fisiere.in.replace(/\.[^.]*$/, '') : set.nume?.[i] || 'problema').toLowerCase();
const ora = (t) => new Date(t).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Verificările serverului ORI, în ordinea lor. Întoarce textul refuzului sau null. */
function refuzNume(nume, cerut) {
  if (!nume) return 'Scrie numele fișierului.';
  if (nume.length > 25) return `Numele „${nume}” are ${nume.length} caractere; serverul primește cel mult 25.`;
  if ((nume.match(/\./g) || []).length > 1) return `Numele „${nume}” are mai multe puncte; serverul primește cel mult unul.`;
  if (nume.startsWith('.') || nume.endsWith('.')) return `În „${nume}” punctul nu poate fi primul sau ultimul caracter.`;
  if (/[^A-Za-z0-9._-]/.test(nume)) return `Numele „${nume}” are caractere pe care serverul nu le primește (spații, diacritice sau unul din / \\ $ : % & * ?).`;
  const ext = nume.includes('.') ? nume.slice(nume.lastIndexOf('.') + 1) : '';
  if (!ext) return `„${nume}” nu are extensie. Serverul află limbajul din extensie: pentru Pascal, .pas.`;
  if (ext.toLowerCase() !== 'pas') return `Extensia .${ext} nu e de Pascal. Folosește .pas.`;
  if (nume !== nume.toLowerCase()) return `„${nume}” are majuscule. Numele și extensia se scriu cu litere mici: ${nume.toLowerCase()}.`;
  if (nume !== `${cerut}.pas`) return `Serverul nu primește „${nume}” la această problemă. Numele cerut e ${cerut}.pas.`;
  return null;
}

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
    h('p', {}, 'Ca pe serverul olimpiadei (ori.usm.md): 3 probleme, 4 ore. Rulezi pe exemple și pe intrările tale oricât vrei, ca în fp. Trimiți fișierul cu numele cerut și vezi imediat punctajul, dar trimiterile sunt numărate.'),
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
      h('li', {}, 'Scrii programul în editor, apoi îl trimiți ca fișier, cu numele cerut și cu litere mici (de exemplu ', h('code', {}, 'cifre.pas'), '). Poți trimite și un fișier .pas de pe calculator.'),
      h('li', {}, `După fiecare trimitere vezi punctajul, de exemplu 80/100. Ai ${MAX_TRIMITERI} de trimiteri pentru toată simularea și cel mult ${PE_MINUT} pe minut. Și o trimitere care nu se compilează se numără.`),
      h('li', {}, 'La fiecare problemă contează cel mai bun punctaj. Pe server, ce trimitere contează spune juriul.'),
      h('li', {}, 'Poți încheia mai devreme, cu butonul „Închei simularea”.')),
    h('button', {
      class: 'buton buton-principal buton-mare', type: 'button',
      onclick: () => { stocare.seteazaSimulare(id, { start: Date.now(), cod: {}, trimis: {}, expedieri: [] }); dispatchEvent(new HashChangeEvent('hashchange')); },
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
    }, `${i + 1}. ${P.titlu}`, st.trimis[P.id]?.scor != null ? ` · ${st.trimis[P.id].scor}` : '')));
  };

  const deseneazaProblema = () => {
    const P = probleme[curent];
    const f = P.fisiere;
    const st = stocare.simulare(id);
    const enunt = h('article', { class: 'enunt' }, h('h2', {}, P.titlu),
      h('p', { class: 'mic' }, 'Fișierul pe care îl trimiți: ', h('code', {}, `${numeFisier(set, P, curent)}.pas`)),
      h('div', { class: 'text', html: markdown(P.enunt) }));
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
    const cerut = numeFisier(set, P, curent);

    const ruleazaPe = async (intrari, asteptate) => {
      rezultat.replaceChildren(h('p', { class: 'mic' }, 'Rulează...'));
      const r = await ruleaza(editor.valoare, intrari.map((x) => intrareTest(P, x)));
      if (r.compileError) { rezultat.replaceChildren(caseta('eroare', textEroareCompilare(r.compileError, editor.valoare))); editor.marcheaza(r.compileError.line); return; }
      if (r.oprit) return;
      rezultat.replaceChildren(...r.results.map((res, i) => {
        const err = textEroareRulare(res);
        const o = iesireDin(P, res);
        const titlu = asteptate ? `Exemplul ${i + 1}: ${o != null && normalizeaza(o) === normalizeaza(asteptate[i]) ? 'la fel' : 'diferit'}` : 'Pe intrarea ta';
        return h('div', { class: 'exemplu' }, h('div', { class: 'exemplu-nr' }, titlu), err ? caseta('eroare', err) : pre(o ?? '(fișierul de ieșire lipsește)'));
      }));
    };
    const intrareMea = h('textarea', { class: 'intrare-proprie', rows: '3', spellcheck: 'false', 'aria-label': 'Intrarea ta', placeholder: f ? `Conținutul fișierului ${f.in}` : 'Datele de intrare, ca la tastatură' });

    // Expedierea, ca pe server
    const ramase = () => MAX_TRIMITERI - (stocare.simulare(id).expedieri || []).filter((e) => e.numarata).length;
    const infoRamase = h('p', { class: 'mic' });
    const raspuns = h('div', { 'aria-live': 'polite' });
    const tabel = h('div');
    const deseneazaExpedieri = () => {
      const n = ramase();
      infoRamase.textContent = `Mai poți trimite ${n === 1 ? 'o soluție' : `${n}${n % 100 >= 20 || (n > 0 && n % 100 === 0) ? ' de' : ''} soluții`} (cel mult ${PE_MINUT} pe minut).`;
      const ale = (stocare.simulare(id).expedieri || []).filter((e) => e.p === P.id).reverse();
      tabel.replaceChildren(ale.length
        ? h('div', { class: 'tabel' }, h('table', { class: 'expedieri' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Timp'), h('th', {}, 'Fișier'), h('th', {}, 'Statut'), h('th', {}, 'Scorul'))),
          h('tbody', {}, ...ale.map((e) => h('tr', {}, h('td', {}, ora(e.cand)), h('td', {}, h('code', {}, e.nume)),
            h('td', {}, e.compilare ? 'Compilarea a eșuat' : e.scor != null ? 'Evaluat' : Date.now() - e.cand > 120000 ? 'Întreruptă' : 'Se evaluează'), h('td', {}, e.compilare ? 'N/A' : e.scor != null ? `${e.scor}/100` : '–'))))))
        : h('p', { class: 'mic' }, 'Nicio expediere la problema aceasta.'));
    };
    const numeIn = h('input', { type: 'text', class: 'nume-fisier', placeholder: 'nume.pas', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Numele fișierului' });
    const fisierIn = h('input', { type: 'file', accept: '.pas,text/plain', 'aria-label': 'Alege fișierul' });
    let ocupat = false;
    const expediaza = async (nume, cod) => {
      if (ocupat) return;
      const refuz = refuzNume(nume, cerut);
      if (refuz) { raspuns.replaceChildren(caseta('eroare', 'Fișierul a fost respins. ', refuz)); return; }
      const octeti = new TextEncoder().encode(cod).length;
      if (!cod.trim()) { raspuns.replaceChildren(caseta('eroare', 'Fișierul a fost respins: e gol.')); return; }
      if (octeti > MAX_OCTETI) { raspuns.replaceChildren(caseta('eroare', `Fișierul a fost respins: are ${Math.ceil(octeti / 1024)} KB, peste limita de 100 KB.`)); return; }
      if (ramase() <= 0) { raspuns.replaceChildren(caseta('eroare', 'Nu mai ai trimiteri în această simulare.')); return; }
      const acum = Date.now();
      const recente = (stocare.simulare(id).expedieri || []).filter((e) => e.numarata && acum - e.cand < 60000).map((e) => e.cand);
      if (recente.length >= PE_MINUT) {
        const astepti = Math.ceil((Math.min(...recente) + 60000 - acum) / 1000);
        raspuns.replaceChildren(caseta('atentie', `Ai trimis de ${PE_MINUT} ori în ultimul minut. Mai așteaptă ${astepti} s.`)); return;
      }
      ocupat = true;
      const e = { p: P.id, nume, cand: acum, numarata: true };
      const s0 = stocare.simulare(id);
      stocare.seteazaSimulare(id, { expedieri: [...(s0.expedieri || []), e] });
      deseneazaExpedieri();
      raspuns.replaceChildren(caseta('info', `Fișierul ${nume} a fost primit. Se evaluează...`));
      const r = await evalueaza(P, cod, (k, n) => { raspuns.replaceChildren(caseta('info', `Fișierul ${nume} a fost primit. Se evaluează: ${k} din ${n} teste.`)); });
      ocupat = false;
      if (r.oprit) return;
      const s1 = stocare.simulare(id);
      const lista = (s1.expedieri || []).slice();
      const k = lista.findIndex((x) => x.cand === e.cand && x.p === e.p);
      if (r.compileError) {
        if (k >= 0) lista[k] = { ...e, compilare: true };
        stocare.seteazaSimulare(id, { expedieri: lista });
        raspuns.replaceChildren(caseta('eroare', h('strong', {}, 'Compilarea a eșuat. '), h('details', {}, h('summary', {}, 'detalii'), h('pre', { class: 'iesire' }, textEroareCompilare(r.compileError, cod)))));
      } else {
        if (k >= 0) lista[k] = { ...e, scor: r.scor };
        const vechi = s1.trimis[P.id];
        const trimis = { ...s1.trimis };
        if (!vechi || vechi.scor == null || r.scor > vechi.scor) trimis[P.id] = { cod, cand: e.cand, scor: r.scor, cheie: r.cheie || null };
        stocare.seteazaSimulare(id, { expedieri: lista, trimis });
        raspuns.replaceChildren(caseta(r.scor === 100 ? 'bine' : 'info', h('strong', {}, `${r.scor}/100`), r.scor === 100 ? ' Ai acumulat punctajul maxim.' : ' Atât ai acumulat pe testele problemei.'));
      }
      deseneazaExpedieri();
      deseneazaFile();
    };
    numeIn.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') expediaza(numeIn.value.trim(), editor.valoare); });
    fisierIn.addEventListener('change', async () => {
      const fl = fisierIn.files?.[0];
      if (!fl) return;
      if (fl.size > MAX_OCTETI) { raspuns.replaceChildren(caseta('eroare', `Fișierul a fost respins: are ${Math.ceil(fl.size / 1024)} KB, peste limita de 100 KB.`)); fisierIn.value = ''; return; }
      const cod = await fl.text();
      fisierIn.value = '';
      expediaza(fl.name, cod);
    });

    zona.replaceChildren(enunt, h('h3', {}, 'Programul tău'), gazda,
      h('div', { class: 'butoane' },
        h('button', { class: 'buton', type: 'button', onclick: () => ruleazaPe(P.exemple.map((x) => x.in), P.exemple.map((x) => x.out)) }, 'Rulează pe exemple')),
      h('details', { class: 'intrarea-mea' }, h('summary', {}, 'Rulează pe intrarea ta'), intrareMea,
        h('div', { class: 'butoane' }, h('button', { class: 'buton', type: 'button', onclick: () => ruleazaPe([intrareMea.value], null) }, 'Rulează'))),
      rezultat,
      h('section', { class: 'expediere' },
        h('h3', {}, 'Expedierea soluției'),
        infoRamase,
        h('label', { class: 'eticheta' }, 'Trimite programul din editor ca fișierul:'),
        h('div', { class: 'butoane' }, numeIn, h('button', { class: 'buton buton-principal', type: 'button', onclick: () => expediaza(numeIn.value.trim(), editor.valoare) }, 'Expediază')),
        h('label', { class: 'eticheta' }, 'sau alege un fișier .pas de pe calculator: ', fisierIn),
        raspuns,
        h('h4', {}, 'Expedierile anterioare'),
        tabel));
    deseneazaExpedieri();
  };

  const incheiere = h('button', {
    class: 'buton buton-secundar', type: 'button',
    onclick: () => { if (confirm('Închei simularea acum? Rămâne cel mai bun punctaj la fiecare problemă.')) { clearInterval(int); incheie(id, probleme, radacina, false); } },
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
    let { scor, cheie } = t;
    if (scor == null) {
      // trimitere dintr-o simulare pornită înainte de punctajul imediat
      progres.textContent = `Evaluez problema ${i + 1} din ${probleme.length}...`;
      const r = await evalueaza(P, t.cod, (k, n) => { progres.textContent = `Evaluez problema ${i + 1} din ${probleme.length}: ${k} din ${n} teste`; });
      scor = r.compileError ? 0 : (r.scor || 0);
      cheie = r.cheie || null;
    }
    scoruri.push(scor);
    // trimiterea contează și în arhivă, ca o încercare obișnuită (abia acum, ca soluția să nu se deschidă în timpul probei)
    if (scor != null) {
      const sp = stocare.problema(P.id);
      stocare.seteazaProblema(P.id, { scor: Math.max(sp.scor ?? 0, scor), cheie: cheie || sp.cheie, trimiteri: [...(sp.trimiteri || []), { cand: Date.now(), scor, simulare: id }].slice(-50) });
    }
  }
  const total = scoruri.reduce((a, b) => a + b, 0);
  const nTrimiteri = (st.expedieri || []).filter((e) => e.numarata).length;
  const rezultate = [...st.rezultate, { cand: Date.now(), scoruri, total, trimiteri: nTrimiteri }];
  stocare.seteazaSimulare(id, { start: null, trimis: {}, expedieri: [], rezultate });
  radacina.replaceChildren(
    h('nav', { class: 'firimituri' }, h('a', { href: '#/' }, 'Acasă'), ' / ', h('a', { href: '#/simulare' }, 'Simulare')),
    h('h1', {}, 'Rezultatul simulării'),
    h('div', { class: 'punctaj' }, h('span', { class: 'punctaj-nr' }, String(total)), h('span', {}, ' din 300')),
    h('ul', {}, ...probleme.map((P, i) => h('li', {}, `${P.titlu}: ${scoruri[i]} din 100 `, h('a', { href: `#/problema/${P.id}` }, '(lucrează mai departe în arhivă)')))),
    h('p', {}, 'Scrie pe o foaie, pentru fiecare problemă: ce ai înțeles greșit, ce test nu ai încercat, unde ai pierdut timp. Data viitoare începi cu foaia asta.'),
    h('p', {}, h('a', { href: '#/simulare' }, 'Înapoi la simulări')));
}
