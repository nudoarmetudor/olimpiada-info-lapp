// Ajutoare mici pentru DOM și pentru afișarea rezultatelor unei rulări.
import { esc } from './markdown.js';

/** Creează un element: h('div', {class: 'x', onclick: f}, copii...). */
export function h(tag, atribute = {}, ...copii) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(atribute || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of copii.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function pre(text, cls = 'iesire') {
  const gol = !/[^\n]/.test(String(text ?? ''));
  return h('pre', { class: cls }, gol ? h('span', { class: 'gol' }, '(nimic)') : text);
}

/** Textul unei erori de compilare. */
export function textEroareCompilare(e, sursa) {
  const unde = e.line ? `rândul ${e.line}${e.col ? `, coloana ${e.col}` : ''}` : '';
  const text = `Programul nu se compilează${unde ? ` (${unde})` : ''}: ${e.message}`;
  const rand = sursa && e.line ? sursa.split('\n')[e.line - 1] : undefined;
  if (rand == null || !rand.trim()) return text;
  // Rândul greșit, cu „^” sub locul unde s-a oprit compilatorul.
  const col = Math.max(1, Math.min(e.col || 1, rand.length + 1));
  const sub = rand.slice(0, col - 1).replace(/[^\t]/g, ' ') + '^';
  return h('span', {}, text, h('pre', { class: 'eroare-loc', 'aria-label': `Rândul ${e.line}` }, `${e.line} | ${rand}\n${' '.repeat(String(e.line).length)} | ${sub}`));
}

/** Textul unei erori la rulare sau al unui timp depășit; null dacă rularea a mers. */
export function textEroareRulare(r) {
  if (!r || r.status === 'ok') return null;
  const unde = r.error?.line ? ` (rândul ${r.error.line})` : '';
  if (r.status === 'timp') return `Timp depășit${unde}. Programul a făcut prea mulți pași: poate un ciclu care nu se mai termină?`;
  const mesaj = (r.error?.message || 'programul s-a oprit.').replace(/^Eroare la rulare:\s*/, '');
  return `Eroare la rulare${unde}: ${mesaj}`;
}

export function caseta(tip, ...continut) {
  return h('div', { class: `caseta caseta-${tip}`, role: tip === 'eroare' ? 'alert' : 'status' }, ...continut);
}

/** Afișează rezultatul unei rulări simple (lecție, ciornă). */
export function afiseazaRulare(gazda, rez, editor) {
  gazda.innerHTML = '';
  if (rez.compileError) {
    gazda.append(caseta('eroare', textEroareCompilare(rez.compileError, editor?.valoare)));
    editor?.marcheaza(rez.compileError.line);
    return;
  }
  if (rez.oprit) return;
  const r = rez.result;
  const err = textEroareRulare(r);
  gazda.append(h('div', { class: 'eticheta' }, 'Pe ecran:'), pre(r.stdout || ''));
  const intrari = new Set((rez.fisiereIntrare || []).map((n) => n.toUpperCase()));
  for (const [nume, cont] of Object.entries(r.files || {})) {
    if (intrari.has(nume.toUpperCase())) continue;
    gazda.append(h('div', { class: 'eticheta' }, `În fișierul ${nume}:`), pre(cont));
  }
  if (err) {
    gazda.append(caseta('eroare', err));
    editor?.marcheaza(r.error?.line);
  }
}

export function formatData(t) {
  const d = new Date(t);
  const z = (n) => String(n).padStart(2, '0');
  return `${z(d.getDate())}.${z(d.getMonth() + 1)}.${d.getFullYear()}, ${z(d.getHours())}:${z(d.getMinutes())}`;
}

export function descarca(nume, text, tip = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type: tip }));
  const a = h('a', { href: url, download: nume });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export { esc };
