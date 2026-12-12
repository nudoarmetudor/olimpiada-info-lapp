// Markdown mic și sigur (subsetul din contract) și colorarea sintaxei Pascal.
// Tot textul se escapează înainte de a primi etichete HTML.

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const CUVINTE_CHEIE = new Set(('and array begin case const div do downto else end file for function if in mod not of or ' +
  'procedure program record repeat set shl shr string then to type until uses var while with xor break continue exit halt').split(' '));
const TIPURI = new Set('integer longint int64 byte word shortint smallint cardinal real double extended boolean char text qword single'.split(' '));
const FUNCTII = new Set(('write writeln read readln assign reset rewrite append close eof eoln abs sqr sqrt sin cos arctan exp ln ' +
  'trunc round frac int odd ord chr succ pred inc dec length copy pos delete insert concat upcase str val random randomize pi ' +
  'power max min floor ceil log10 log2 lowercase uppercase inttostr strtoint trim true false clrscr').split(' '));

const RE_PASCAL = /(\{[^}]*\}?|\(\*[\s\S]*?(?:\*\)|$)|\/\/[^\n]*)|('(?:[^'\n]|'')*'?)|(\$[0-9A-Fa-f]+|\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)/g;

/** Întoarce HTML colorat pentru un text Pascal. */
export function coloreaza(cod) {
  let out = '';
  let i = 0;
  cod = String(cod ?? '');
  RE_PASCAL.lastIndex = 0;
  let m;
  while ((m = RE_PASCAL.exec(cod))) {
    out += esc(cod.slice(i, m.index));
    const t = m[0];
    let cls = '';
    if (m[1]) cls = 'c-com';
    else if (m[2]) cls = 'c-str';
    else if (m[3]) cls = 'c-num';
    else {
      const l = t.toLowerCase();
      if (CUVINTE_CHEIE.has(l)) cls = 'c-kw';
      else if (TIPURI.has(l)) cls = 'c-tip';
      else if (FUNCTII.has(l)) cls = 'c-fn';
    }
    out += cls ? `<span class="${cls}">${esc(t)}</span>` : esc(t);
    i = m.index + t.length;
    if (t.length === 0) RE_PASCAL.lastIndex++;
  }
  return out + esc(cod.slice(i));
}

function inline(text) {
  // `cod` întâi, apoi **gros**, *cursiv* și legături http(s) goale.
  const parti = String(text).split(/(`[^`]*`)/);
  return parti.map((p) => {
    if (p.length >= 2 && p.startsWith('`') && p.endsWith('`')) return `<code>${esc(p.slice(1, -1))}</code>`;
    let h = esc(p);
    h = h.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    h = h.replace(/(^|[^*\w])\*(?!\s)([^*]+?)\*(?!\w)/g, '$1<em>$2</em>');
    h = h.replace(/https?:\/\/[^\s<>()]+[^\s<>().,;:!?»”]/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
    return h;
  }).join('');
}

function celule(rand) {
  let r = rand.trim();
  if (r.startsWith('|')) r = r.slice(1);
  if (r.endsWith('|')) r = r.slice(0, -1);
  return r.split('|').map((c) => c.trim());
}

/** Markdown → HTML (paragrafe, **gros**, *cursiv*, `cod`, ```pascal, liste, tabele, ###). */
export function markdown(text) {
  const randuri = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  while (i < randuri.length) {
    const r = randuri[i];
    if (/^\s*$/.test(r)) { i++; continue; }
    const gard = /^\s*```\s*([\w-]*)\s*$/.exec(r);
    if (gard) {
      const cod = [];
      i++;
      while (i < randuri.length && !/^\s*```\s*$/.test(randuri[i])) cod.push(randuri[i++]);
      i++;
      const lang = gard[1].toLowerCase();
      const corp = (lang === '' || lang === 'pascal' || lang === 'pas') ? coloreaza(cod.join('\n')) : esc(cod.join('\n'));
      out.push(`<pre class="cod"><code>${corp}</code></pre>`);
      continue;
    }
    const titlu = /^(#{1,6})\s+(.*)$/.exec(r);
    if (titlu) {
      const n = Math.min(6, Math.max(3, titlu[1].length + 1));
      out.push(`<h${n}>${inline(titlu[2])}</h${n}>`);
      i++;
      continue;
    }
    if (/^\s*\|/.test(r)) {
      const tabel = [];
      while (i < randuri.length && /^\s*\|/.test(randuri[i])) tabel.push(randuri[i++]);
      const sep = tabel.length > 1 && /^\s*\|?\s*:?-{2,}/.test(tabel[1]);
      const cap = sep ? celule(tabel[0]) : null;
      const corp = tabel.slice(sep ? 2 : 0).map(celule);
      let h = '<div class="tabel"><table>';
      if (cap) h += '<thead><tr>' + cap.map((c) => `<th>${inline(c)}</th>`).join('') + '</tr></thead>';
      h += '<tbody>' + corp.map((rr) => '<tr>' + rr.map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table></div>';
      out.push(h);
      continue;
    }
    const lista = /^\s*([-*]|\d+[.)])\s+/.exec(r);
    if (lista) {
      const ordonata = /\d/.test(lista[1]);
      const elemente = [];
      while (i < randuri.length) {
        const m = /^\s*([-*]|\d+[.)])\s+(.*)$/.exec(randuri[i]);
        if (m && (/\d/.test(m[1]) === ordonata)) { elemente.push(m[2]); i++; continue; }
        // rând de continuare (indentat) al elementului anterior
        if (elemente.length && /^\s{2,}\S/.test(randuri[i]) && !/^\s*```/.test(randuri[i])) { elemente[elemente.length - 1] += ' ' + randuri[i].trim(); i++; continue; }
        break;
      }
      const tag = ordonata ? 'ol' : 'ul';
      out.push(`<${tag}>` + elemente.map((e) => `<li>${inline(e)}</li>`).join('') + `</${tag}>`);
      continue;
    }
    const para = [];
    while (i < randuri.length && !/^\s*$/.test(randuri[i]) && !/^\s*```/.test(randuri[i]) && !/^#{1,6}\s/.test(randuri[i]) &&
      !/^\s*\|/.test(randuri[i]) && !/^\s*([-*]|\d+[.)])\s+/.test(randuri[i])) para.push(randuri[i++].trim());
    out.push(`<p>${inline(para.join(' '))}</p>`);
  }
  return out.join('\n');
}
