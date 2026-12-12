// Progresul elevului: doar în browserul lui (localStorage), o singură cheie cu versiune.
// Nimic nu pleacă din browser.

export const CHEIE = 'pascal-pas-cu-pas';
export const VERSIUNE = 1;

function gol() {
  return { versiune: VERSIUNE, lectii: {}, probleme: {}, simulari: {}, ciorna: { cod: '', intrare: '', anterior: null, sarcina: '' } };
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
  };
}

let temporizator = null;
let murdar = false;
function salveaza(imediat = false) {
  clearTimeout(temporizator);
  murdar = true;
  const f = () => {
    murdar = false;
    try { localStorage.setItem(CHEIE, JSON.stringify(stare)); } catch { /* spațiu plin: nu avem ce face */ }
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
