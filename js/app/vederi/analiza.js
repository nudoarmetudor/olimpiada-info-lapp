// #/analiza : raport pentru părinte sau profesor, din progresul din acest browser sau dintr-un
// fișier exportat (fișierul doar se citește, nu înlocuiește progresul de aici).
import * as date from '../date.js';
import * as stocare from '../stocare.js';
import { coloreaza } from '../markdown.js';
import { h, caseta, formatData } from '../ui.js';

const MIN = 60_000;

export async function vedereAnaliza() {
  const [etape, arhiva, arbori] = await Promise.all([date.etape(), date.arhiva(), date.arbori()]);
  const titluri = {};
  const etapaDe = {};
  for (const e of etape) for (const p of e.probleme) { titluri[p.id] = p.titlu; etapaDe[p.id] = e; }
  for (const g of arhiva) for (const p of g.probleme) titluri[p.id] = `${p.titlu} (${g.an}, ${g.etapa})`;
  for (const lista of Object.values(arbori)) for (const n of lista) titluri[n.id] = n.titlu;

  const raport = h('div', { class: 'raport' });
  const sursa = h('p', { class: 'mic' });

  function arata(d, eticheta) {
    sursa.textContent = eticheta;
    raport.replaceChildren(...construieste(d, { etape, titluri, etapaDe }));
  }

  const fisier = h('input', { type: 'file', accept: '.json,application/json', class: 'ascuns', id: 'analiza-fisier' });
  fisier.addEventListener('change', async () => {
    const f = fisier.files?.[0];
    fisier.value = '';
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d?.aplicatie !== stocare.CHEIE) throw new Error('Fișierul nu pare un progres salvat de pe acest site.');
      arata(d, `Din fișierul ${f.name}, exportat ${d.exportat ? formatData(Date.parse(d.exportat)) : ''}.`);
    } catch (e) {
      raport.replaceChildren(caseta('eroare', e instanceof SyntaxError ? 'Fișierul nu e un JSON valid.' : e.message));
    }
  });

  const el = h('div', { class: 'analiza' },
    h('nav', { class: 'firimituri', 'aria-label': 'Unde ești' }, h('a', { href: '#/' }, 'Acasă'), ' / ', h('a', { href: '#/progres' }, 'Progres'), ' / Analiză'),
    h('h1', {}, 'Analiza progresului'),
    h('p', {}, 'Pentru părinte sau profesor: unde merge repede, unde se blochează, ce greșeli se repetă. Datele nu pleacă din browser. Ca să vezi progresul de pe alt dispozitiv, salvează-l acolo în fișier (pagina Progres) și încarcă fișierul aici: doar se citește, nu schimbă nimic.'),
    h('div', { class: 'butoane' },
      h('button', { class: 'buton buton-secundar', type: 'button', onclick: () => arata(stocare.toate(), 'Din acest browser.') }, 'Progresul din acest browser'),
      h('label', { class: 'buton', for: 'analiza-fisier' }, 'Încarcă un fișier de progres'), fisier),
    sursa, raport);
  arata(stocare.toate(), 'Din acest browser.');
  return { titlu: 'Analiză', el };
}

// ---------------------------------------------------------------------------

function construieste(d, { etape, titluri, etapaDe }) {
  const probleme = d.probleme || {};
  const jurnal = Array.isArray(d.jurnal) ? d.jurnal : [];
  const timp = d.timp || {};
  const zile = d.zile || {};
  const lectii = d.lectii || {};
  const areTimp = Object.keys(timp).length > 0;

  // Pe problemă
  const rand = [];
  for (const [id, st] of Object.entries(probleme)) {
    const t = [...(st.trimiteri || [])].sort((a, b) => a.t - b.t);
    if (!t.length) continue;
    const i100 = t.findIndex((x) => x.scor >= 100);
    const compilare = t.filter((x) => x.compilare).length;
    const compilate = t.filter((x) => !x.compilare);
    const partiale = {};
    for (const x of compilate) if (x.scor > 0 && x.scor < 100) partiale[x.scor] = (partiale[x.scor] || 0) + 1;
    const [scorRepetat, deCate] = Object.entries(partiale).sort((a, b) => b[1] - a[1])[0] || [null, 0];
    const exemple = jurnal.filter((e) => e.e === 'exemple' && e.p === id);
    // trimiteri compilate fără o rulare pe exemple între ele și trimiterea dinainte
    let faraExemple = 0;
    let rapide = 0;
    t.forEach((x, k) => {
      const inainte = k ? t[k - 1].t : 0;
      if (!x.compilare && !exemple.some((e) => e.t > inainte && e.t <= x.t)) faraExemple++;
      if (k && x.t - t[k - 1].t < 20_000) rapide++;
    });
    const dupa100 = i100 >= 0 ? t.slice(i100 + 1).length : 0;
    const activ = timp[`p:${id}`] || 0;
    const durata = i100 >= 0 ? t[i100].t - t[0].t : t[t.length - 1].t - t[0].t;
    const blocaj = (activ >= 15 * 60 && i100 < 0) || activ >= 30 * 60 || compilate.slice(0, i100 < 0 ? undefined : i100).length >= 3 || deCate >= 3;
    rand.push({
      id, titlu: titluri[id] || id, t, i100, compilare, faraExemple, rapide, dupa100, activ, durata, blocaj,
      scorRepetat, deCate, exemple: exemple.length, scor: st.scor ?? 0,
      lipiri: jurnal.filter((e) => e.e === 'lipire' && e.p === id).length,
      solutie: jurnal.some((e) => e.e === 'solutie' && e.p === id),
      drum: jurnal.some((e) => e.e === 'drum' && e.p === id),
    });
  }
  rand.sort((a, b) => a.t[0].t - b.t[0].t);

  const toateT = rand.flatMap((r) => r.t);
  const nT = toateT.length;
  const nC = toateT.filter((x) => x.compilare).length;
  const compilateTot = toateT.filter((x) => !x.compilare).length;
  const faraEx = rand.reduce((n, r) => n + r.faraExemple, 0);
  const sprint = etape.flatMap((e) => e.probleme.map((p) => p.id));
  const rezolvateSprint = sprint.filter((id) => (probleme[id]?.scor ?? 0) >= 100).length;
  const rezolvateArhiva = Object.entries(probleme).filter(([id, p]) => id.startsWith('a-') && p.scor >= 100).length;
  const totalActiv = Object.values(zile).reduce((a, b) => a + b, 0);

  const parti = [];

  // Rezumat
  parti.push(h('div', { class: 'statistici' },
    stat(`${Object.values(lectii).filter((l) => l.gata).length}/${etape.length}`, 'lecții terminate'),
    stat(`${rezolvateSprint}/${sprint.length}`, 'exerciții cu 100'),
    stat(String(rezolvateArhiva), 'probleme de olimpiadă cu 100'),
    stat(String(nT), 'trimiteri'),
    stat(nT ? `${Math.round((nC * 100) / nT)}%` : '–', 'erori de compilare'),
    stat(compilateTot && areTimp ? `${Math.round((faraEx * 100) / compilateTot)}%` : '–', 'trimise fără rulare pe exemple'),
    totalActiv ? stat(ore(totalActiv), 'timp de lucru activ') : null));
  if (!areTimp) parti.push(caseta('info', 'Fișierul e de dinainte de 12 decembrie, seara: nu are încă timpul activ, rulările pe exemple și codul fiecărei trimiteri. Duratele de mai jos se socotesc de la prima trimitere la o problemă până la primul 100, deci nu includ cititul enunțului.'));

  // Observații
  const obs = [];
  for (const r of rand.filter((x) => x.blocaj)) {
    const parte = [`La „${r.titlu}”: ${r.t.length} trimiteri`];
    if (r.compilare) parte.push(`${r.compilare} cu erori de compilare`);
    if (r.deCate >= 3) parte.push(`același punctaj parțial (${r.scorRepetat}) de ${r.deCate} ori, deci aceeași greșeală de idee`);
    parte.push(r.i100 >= 0 ? `100 după ${min(r.activ ? r.activ * 1000 : r.durata)}` : 'încă fără 100');
    obs.push(parte.join(', ') + '.');
  }
  const dupa100 = rand.reduce((n, r) => n + r.dupa100, 0);
  if (dupa100) obs.push(`A retrimis de ${dupa100} ori după ce avea deja 100 (verifică dacă știe că poate merge mai departe sau dacă încearcă variante).`);
  const rapide = rand.reduce((n, r) => n + r.rapide, 0);
  if (rapide >= 3) obs.push(`${rapide} trimiteri la mai puțin de 20 de secunde după cea dinainte: semn de încercări la nimereală.`);
  if (compilateTot >= 5 && faraEx / compilateTot > 0.5 && areTimp) obs.push('Mai mult de jumătate din trimiteri pleacă fără o rulare pe exemple înainte.');
  const lipiri = rand.reduce((n, r) => n + r.lipiri, 0);
  if (lipiri) obs.push(`${lipiri} lipiri de cod mai lungi de 40 de caractere în editor (poate cod copiat).`);
  const solutii = rand.filter((r) => r.solutie).length;
  if (solutii) obs.push(`A deschis „Vezi o altă soluție” la ${solutii} probleme, după ce le rezolvase.`);
  if (obs.length) parti.push(h('h2', {}, 'Ce se vede'), h('ul', { class: 'observatii' }, ...obs.map((o) => h('li', {}, o))));

  // Pe zile
  const peZi = {};
  for (const x of toateT) {
    const z = ziua(x.t);
    peZi[z] ||= { trimiteri: 0, rezolvate: 0, prima: x.t, ultima: x.t };
    const o = peZi[z];
    o.trimiteri++; o.prima = Math.min(o.prima, x.t); o.ultima = Math.max(o.ultima, x.t);
  }
  for (const r of rand) if (r.i100 >= 0) { const z = ziua(r.t[r.i100].t); if (peZi[z]) peZi[z].rezolvate++; }
  for (const z of Object.keys(zile)) peZi[z] ||= { trimiteri: 0, rezolvate: 0, prima: null, ultima: null };
  const zileS = Object.keys(peZi).sort();
  if (zileS.length) {
    parti.push(h('h2', {}, 'Pe zile'), tabel(['Ziua', 'Lucru activ', 'Între', 'Trimiteri', 'Rezolvate'],
      zileS.map((z) => { const o = peZi[z]; return [z.split('-').reverse().join('.'), zile[z] ? ore(zile[z]) : '–', o.prima ? `${ora(o.prima)}–${ora(o.ultima)}` : '–', o.trimiteri, o.rezolvate]; })));
  }

  // Ritm
  const rezolvateCuTimp = rand.filter((r) => r.i100 >= 0 && !r.id.startsWith('a-'));
  if (rezolvateCuTimp.length >= 3) {
    const sumaMs = rezolvateCuTimp.reduce((s, r) => s + (r.activ ? r.activ * 1000 : r.durata), 0);
    const medie = sumaMs / rezolvateCuTimp.length;
    const ramase1_10 = etape.slice(0, 10).flatMap((e) => e.probleme).filter((p) => (probleme[p.id]?.scor ?? 0) < 100).length;
    parti.push(h('h2', {}, 'Ritm'), h('p', {}, `În medie, ${min(medie)} pe exercițiu rezolvat${areTimp ? ' (timp activ)' : ' (de la prima trimitere)'}. Din etapele 1–10 mai sunt ${ramase1_10} exerciții: în ritmul acesta, cam ${ore((medie * ramase1_10) / 1000)} de lucru, fără salturi. Saltul la problema de control scurtează drumul când o etapă merge ușor.`));
  }

  // Pe exerciții
  if (rand.length) {
    parti.push(h('h2', {}, 'Pe exerciții'), tabel(['Exercițiul', 'Scor', 'Încercări până la 100', 'Erori de compilare', 'Rulări pe exemple', areTimp ? 'Timp activ' : 'Durată', ''],
      rand.map((r) => [
        h('a', { href: `#/problema/${r.id}` }, r.titlu), r.scor, r.i100 >= 0 ? r.i100 + 1 : '–', r.compilare, areTimp ? r.exemple : '–',
        r.activ ? min(r.activ * 1000) : min(r.durata), [r.blocaj ? 'blocaj' : '', r.drum ? 'drum pe pași' : ''].filter(Boolean).join(', ')])));
  }

  // Greșeli de compilare
  const erori = {};
  const adauga = (m, exemplu) => { if (!m) return; const k = m.replace(/„[^”]*”/g, '„…”'); erori[k] ||= { n: 0, exemplu: m }; erori[k].n++; if (exemplu) erori[k].exemplu = exemplu; };
  for (const x of toateT) if (x.err?.m) adauga(x.err.m, x.err.m);
  for (const e of jurnal) if ((e.e === 'exemple' && e.ce?.m) || (e.e === 'ciorna' && e.ce)) adauga(e.ce?.m || e.ce);
  const top = Object.values(erori).sort((a, b) => b.n - a.n).slice(0, 8);
  if (top.length) parti.push(h('h2', {}, 'Erorile de compilare cele mai dese'), tabel(['De câte ori', 'Mesajul (un exemplu)'], top.map((x) => [x.n, x.exemplu])));

  // Lecțiile
  const lecRanduri = [];
  for (const e of etape) {
    const L = lectii[e.key];
    if (!L) continue;
    const ev = jurnal.filter((x) => x.l === e.key);
    const intrebari = {};
    for (const x of ev.filter((x) => x.e === 'raspuns')) if (!(x.pas in intrebari)) intrebari[x.pas] = x.ok;
    const nQ = Object.keys(intrebari).length;
    const bune = Object.values(intrebari).filter(Boolean).length;
    lecRanduri.push([h('a', { href: `#/etapa/${e.key}` }, `${e.nr}. ${e.titlu}`), L.gata ? 'gata' : `pasul ${(L.pas || 0) + 1}`,
      timp[`l:${e.key}`] ? min(timp[`l:${e.key}`] * 1000) : '–', nQ ? `${bune} din ${nQ}` : '–',
      ev.filter((x) => x.e === 'ciorna' && x.ok).length || (L.incercate ? Object.keys(L.incercate).length : '–')]);
  }
  if (lecRanduri.length) parti.push(h('h2', {}, 'Lecțiile'), tabel(['Lecția', 'Stare', 'Timp activ', 'Întrebări bune din prima', 'Programe rulate la „Încearcă tu”'], lecRanduri));

  // Codul la blocaje
  const cuCod = rand.filter((r) => r.blocaj && r.t.some((x) => x.cod && x.scor < 100));
  if (cuCod.length) {
    parti.push(h('h2', {}, 'Codul la blocaje'), h('p', { class: 'mic' }, 'Ultimele trimiteri greșite, cu punctajul lor. Uită-te la ce schimbă de la o încercare la alta.'));
    for (const r of cuCod) {
      const gresite = r.t.filter((x) => x.cod && x.scor < 100).slice(-4).reverse();
      parti.push(h('details', { class: 'cod-blocaj' }, h('summary', {}, `${r.titlu}: ${gresite.length} trimiteri greșite`),
        ...gresite.map((x) => h('div', {}, h('p', { class: 'mic' }, `${formatData(x.t)}: ${x.compilare ? `eroare de compilare (rândul ${x.err?.l}): ${x.err?.m}` : `${x.scor} p`}`),
          h('pre', { class: 'cod' }, h('code', { html: coloreaza(x.cod.replace(/\n$/, '')) }))))));
    }
  }

  if (!rand.length && !lecRanduri.length) parti.push(caseta('info', 'Încă nu e nimic de analizat.'));
  return parti;
}

function stat(nr, text) {
  return h('div', { class: 'stat' }, h('span', { class: 'stat-nr' }, nr), h('span', { class: 'stat-text' }, text));
}

function tabel(cap, randuri) {
  return h('div', { class: 'tabel' }, h('table', {},
    h('thead', {}, h('tr', {}, ...cap.map((c) => h('th', {}, c)))),
    h('tbody', {}, ...randuri.map((r) => h('tr', {}, ...r.map((c) => h('td', {}, c ?? '')))))));
}

const z2 = (n) => String(n).padStart(2, '0');
function ziua(t) { const d = new Date(t); return `${d.getFullYear()}-${z2(d.getMonth() + 1)}-${z2(d.getDate())}`; }
function ora(t) { const d = new Date(t); return `${z2(d.getHours())}:${z2(d.getMinutes())}`; }
function min(ms) {
  const m = Math.round(ms / MIN);
  if (m < 1) return 'sub un minut';
  if (m < 60) return m === 1 ? '1 minut' : `${m} ${m < 20 ? 'minute' : 'de minute'}`;
  return `${Math.floor(m / 60)} h ${z2(m % 60)} min`;
}
function ore(sec) {
  const m = Math.round(sec / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${z2(m % 60)} min`;
}
