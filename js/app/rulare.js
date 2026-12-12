// Rularea programelor în lucrătorul web, evaluarea pe teste și decriptarea soluției.

/** Limita de pași pe test („timp depășit” peste ea). */
export const MAX_PASI = 10_000_000;
/** Dacă lucrătorul tace mai mult de atât, testul curent primește „timp” și lucrătorul e oprit. */
export const PAUZA_MAXIMA_MS = 15000;

const CALE_LUCRATOR = new URL('../pascal/worker.js', import.meta.url);
async function caleLucrator() { return CALE_LUCRATOR; }

const active = new Set();
/** Oprește orice rulare în curs (de exemplu, când elevul pleacă de pe pagină). */
export function opresteTot() {
  for (const a of active) a.opreste();
  active.clear();
}

function rezultatOprit(status, message) {
  return { status, stdout: '', files: {}, error: { line: 0, message }, steps: 0 };
}

let urmatorId = 1;
function runda(url, source, tests, maxSteps, laRezultat) {
  return new Promise((resolve) => {
    const id = urmatorId++;
    const w = new Worker(url, { type: 'module' });
    let primite = 0;
    let gata = false;
    let ceas = null;
    const termina = (r) => {
      if (gata) return;
      gata = true;
      clearTimeout(ceas);
      w.terminate();
      active.delete(control);
      resolve(r);
    };
    const control = { opreste: () => termina({ oprit: true, primite }) };
    active.add(control);
    const arma = () => {
      clearTimeout(ceas);
      ceas = setTimeout(() => termina({ blocat: true, primite }), PAUZA_MAXIMA_MS);
    };
    w.onmessage = (ev) => {
      const m = ev.data;
      if (!m || m.id !== id) return;
      arma();
      if (m.compileError) termina({ compileError: m.compileError });
      else if (m.done) termina({ primite });
      else if (typeof m.index === 'number') {
        primite = Math.max(primite, m.index + 1);
        laRezultat(m.index, m.result);
      }
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      termina({ cazut: true, primite, mesaj: e.message });
    };
    arma();
    w.postMessage({ id, source, tests, maxSteps });
  });
}

/**
 * Rulează `source` pe teste. tests: [{stdin, files}].
 * @returns {Promise<{compileError?: {line:number,col:number,message:string}, results: any[], oprit?: boolean}>}
 */
export async function ruleaza(source, tests, { laProgres, maxSteps = MAX_PASI } = {}) {
  const url = await caleLucrator();
  const results = new Array(tests.length).fill(null);
  let start = 0;
  let facute = 0;
  while (start < tests.length) {
    const offset = start;
    const r = await runda(url, source, tests.slice(start), maxSteps, (i, res) => {
      results[offset + i] = res;
      facute++;
      laProgres?.(facute, tests.length);
    });
    if (r.compileError) return { compileError: r.compileError, results: [] };
    if (r.oprit) return { oprit: true, results };
    const urmator = offset + r.primite;
    if (urmator >= tests.length) break;
    if (r.blocat || r.cazut) {
      results[urmator] = r.blocat
        ? rezultatOprit('timp', 'Timp depășit: programul a rulat prea mult.')
        : rezultatOprit('eroare', 'Interpretorul s-a oprit neașteptat.');
      facute++;
      laProgres?.(facute, tests.length);
      start = urmator + 1;
    } else {
      // lucrătorul a terminat fără să trimită toate rezultatele
      for (let i = urmator; i < tests.length; i++) results[i] = results[i] || rezultatOprit('eroare', 'Fără rezultat.');
      break;
    }
  }
  return { results };
}

/** Rânduri fără spații/taburi la capăt, fără rânduri goale la final, fără \n final (ca tools/construieste.py). */
export function normalizeaza(text) {
  const r = String(text ?? '').split('\n').map((l) => l.replace(/[ \t\r]+$/, ''));
  while (r.length && r[r.length - 1] === '') r.pop();
  return r.join('\n');
}

const utf8 = new TextEncoder();
function hex(buf) {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}
export async function sha256hex(text) {
  return hex(await crypto.subtle.digest('SHA-256', utf8.encode(text)));
}
function b64(buf) {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s);
}
function dinB64(t) {
  const s = atob(t);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}

/** Caută un fișier în rezultat, fără să conteze literele mari/mici. */
export function fisier(files, nume) {
  if (!files) return null;
  const n = nume.toUpperCase();
  for (const [k, v] of Object.entries(files)) if (k.toUpperCase() === n) return v;
  return null;
}

/** Testele în forma cerută de lucrător, pentru o problemă cu sau fără fișiere. */
export function intrareTest(problema, text) {
  const f = problema.fisiere;
  return f ? { stdin: '', files: { [f.in]: text } } : { stdin: text, files: {} };
}

/** Ieșirea de comparat: stdout sau fișierul de ieșire; null dacă testul a eșuat. */
export function iesireDin(problema, res) {
  if (!res || res.status !== 'ok') return null;
  if (problema.fisiere) {
    const v = fisier(res.files, problema.fisiere.out);
    return v == null ? null : v;
  }
  return res.stdout ?? '';
}

/**
 * Evaluează pe toate testele ascunse. Întoarce doar scorul (și cheia, la punctaj maxim).
 * @returns {Promise<{compileError?: any, scor?: number, cheie?: string|null, oprit?: boolean}>}
 */
export async function evalueaza(problema, source, laProgres) {
  const tests = problema.teste.map((t) => intrareTest(problema, t.in));
  const r = await ruleaza(source, tests, { laProgres });
  if (r.compileError) return { compileError: r.compileError };
  if (r.oprit) return { oprit: true };
  const iesiri = r.results.map((res) => {
    const o = iesireDin(problema, res);
    return o == null ? null : normalizeaza(o);
  });
  let bune = 0;
  for (let i = 0; i < iesiri.length; i++) {
    if (iesiri[i] != null && (await sha256hex(iesiri[i])) === problema.teste[i].h) bune++;
  }
  const scor = problema.teste.length ? Math.round((bune * 100) / problema.teste.length) : 0;
  let cheie = null;
  if (bune === problema.teste.length) {
    const tot = iesiri.map((o) => o + '\u0000').join('');
    cheie = b64(await crypto.subtle.digest('SHA-256', utf8.encode(tot)));
  }
  // Pentru analiză (nu se arată elevului): câte teste au depășit timpul, câte s-au oprit cu eroare.
  const timp = r.results.filter((x) => x?.status === 'timp').length;
  const erori = r.results.filter((x) => x?.status === 'eroare').length;
  return { scor, cheie, timp, erori };
}

/** Decriptează soluția de referință (AES-256-GCM) cu cheia refăcută din ieșiri. */
export async function decripteaza(cifrat, cheieB64) {
  const k = await crypto.subtle.importKey('raw', dinB64(cheieB64), 'AES-GCM', false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: dinB64(cifrat.iv) }, k, dinB64(cifrat.ct));
  return new TextDecoder().decode(pt);
}

/** Numele fișierelor de intrare dintr-un program (assign(f, 'NUME.IN')), pentru exemple și ciornă. */
export function fisiereDeIntrare(source) {
  const nume = [];
  const re = /assign\s*\(\s*[A-Za-z_]\w*\s*,\s*'([^']+)'\s*\)/gi;
  let m;
  while ((m = re.exec(source))) if (/\.in$/i.test(m[1]) && !nume.includes(m[1])) nume.push(m[1]);
  return nume;
}

/** Rulează un singur program cu o intrare (exemplele din lecții și ciorna). */
export async function ruleazaSimplu(source, intrare) {
  const files = {};
  for (const n of fisiereDeIntrare(source)) files[n] = intrare || '';
  const r = await ruleaza(source, [{ stdin: intrare || '', files }]);
  if (r.compileError) return { compileError: r.compileError };
  if (r.oprit) return { oprit: true };
  return { result: r.results[0], fisiereIntrare: Object.keys(files) };
}
