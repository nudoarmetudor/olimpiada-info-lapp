// Progresul elevului: doar în browserul lui (localStorage), o singură cheie cu versiune.
// Nimic nu pleacă din browser.

export const CHEIE = 'pascal-pas-cu-pas';
export const VERSIUNE = 1;

function gol() {
  return {
    versiune: VERSIUNE, lectii: {}, probleme: {}, simulari: {},
    ciorna: { cod: '', intrare: '', anterior: null, sarcina: '' },
    // Pentru pagina „Analiză”: evenimente, timp activ pe pagini și pe zile. Tot doar în browser.
    jurnal: [], timp: {}, zile: {},
    // Exerciții din sprint deschise ca recomandare de la o problemă de olimpiadă: {sNNN: idProblemă}
    recomandate: {},
  };
}

let stare = null;

function incarca() {
  if (stare) return stare;
  try {
    const t = localStorage.getItem(CHEIE);
    stare = t ? migreaza(JSON.parse(t)) : gol();
  } catch {
    stare = gol();
  }
  return stare;
}

function migreaza(d) {
  if (!d || typeof d !== 'object') return gol();
  const g = gol();
  // Versiunea 1 e prima. O versiune viitoare își adaugă aici migrarea.
  return {
    versiune: VERSIUNE,
    lectii: d.lectii && typeof d.lectii === 'object' ? d.lectii : g.lectii,
    probleme: d.probleme && typeof d.probleme === 'object' ? d.probleme : g.probleme,
    simulari: d.simulari && typeof d.simulari === 'object' ? d.simulari : g.simulari,
    ciorna: { ...g.ciorna, ...(d.ciorna || {}) },
    jurnal: Array.isArray(d.jurnal) ? d.jurnal : g.jurnal,
    timp: d.timp && typeof d.timp === 'object' ? d.timp : g.timp,
    zile: d.zile && typeof d.zile === 'object' ? d.zile : g.zile,
    recomandate: d.recomandate && typeof d.recomandate === 'object' ? d.recomandate : g.recomandate,
  };
}

const MAX_JURNAL = 6000;

function strange() {
  for (const p of Object.values(stare.probleme)) {
    for (const [i, t] of (p.trimiteri || []).entries()) if (i >= 3) { delete t.cod; }
  }
  stare.jurnal = stare.jurnal.slice(-Math.floor(MAX_JURNAL / 2));
}

let temporizator = null;
let murdar = false;
function salveaza(imediat = false) {
  clearTimeout(temporizator);
  murdar = true;
  const f = () => {
    murdar = false;
    try { localStorage.setItem(CHEIE, JSON.stringify(stare)); } catch {
      // Spațiu plin: renunțăm întâi la ce e doar pentru analiză (codurile vechi, jurnalul vechi).
      try { strange(); localStorage.setItem(CHEIE, JSON.stringify(stare)); } catch { /* nu avem ce face */ }
    }
  };
  if (imediat) f(); else temporizator = setTimeout(f, 300);
}
addEventListener('pagehide', () => { if (stare && murdar) salveaza(true); });
// Altă filă a schimbat progresul: îl recitim data viitoare.
addEventListener('storage', (e) => { if (e.key === CHEIE || e.key === null) { clearTimeout(temporizator); murdar = false; stare = null; } });

export function lectie(cheie) {
  const s = incarca();
  return s.lectii[cheie] || { pas: 0, gata: false, raspunsuri: {} };
}

export function seteazaLectie(cheie, date) {
  const s = incarca();
  s.lectii[cheie] = { ...lectie(cheie), ...date };
  salveaza(true);
}

export function problema(id) {
  const s = incarca();
  return s.probleme[id] || { cod: '', scor: null, trimiteri: [], cheie: null };
}

export function seteazaProblema(id, date, imediat = true) {
  const s = incarca();
  s.probleme[id] = { ...problema(id), ...date };
  salveaza(imediat);
}

export function simulare(id) {
  const s = incarca();
  return s.simulari[id] || { start: null, cod: {}, trimis: {}, rezultate: [] };
}

export function seteazaSimulare(id, date, imediat = true) {
  const s = incarca();
  s.simulari[id] = { ...simulare(id), ...date };
  salveaza(imediat);
}

export function ciorna() {
  return incarca().ciorna;
}

export function seteazaCiorna(date, imediat = false) {
  const s = incarca();
  s.ciorna = { ...s.ciorna, ...date };
  salveaza(imediat);
}

export function recomanda(ids, dela) {
  const s = incarca();
  let nou = false;
  for (const id of ids) if (!s.recomandate[id]) { s.recomandate[id] = dela; nou = true; }
  if (nou) salveaza(true);
}

/** Un eveniment pentru analiză: {t, e, ...}. */
export function noteaza(e, date = {}) {
  const s = incarca();
  s.jurnal.push({ t: Date.now(), e, ...date });
  if (s.jurnal.length > MAX_JURNAL) s.jurnal.splice(0, s.jurnal.length - MAX_JURNAL);
  salveaza();
}

/** Adaugă secunde de lucru activ la o pagină și la ziua de azi. */
export function adaugaTimp(cheie, secunde) {
  const s = incarca();
  s.timp[cheie] = (s.timp[cheie] || 0) + secunde;
  const d = new Date();
  const zi = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  s.zile[zi] = (s.zile[zi] || 0) + secunde;
  salveaza();
}

export function exporta() {
  return JSON.stringify({ aplicatie: CHEIE, exportat: new Date().toISOString(), ...incarca() }, null, 1);
}

export function importa(text) {
  const d = JSON.parse(text);
  if (!d || d.aplicatie !== CHEIE || typeof d.versiune !== 'number') throw new Error('Fișierul nu pare un progres salvat de pe acest site.');
  if (d.versiune > VERSIUNE) throw new Error('Fișierul e de la o versiune mai nouă a site-ului. Reîncarcă pagina și încearcă din nou.');
  stare = migreaza(d);
  salveaza(true);
}

export function reseteaza() {
  stare = gol();
  salveaza(true);
}

export function toate() {
  return incarca();
}
