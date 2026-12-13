// Interpretor Pascal pentru browser (subsetul folosit la olimpiadă), fără DOM și fără dependențe.
// Imită Free Pascal 3.2.2 în modul implicit: integer pe 16 biți, calcule întregi pe 64 de biți,
// string scurt (255), fișiere text cu assign/reset/rewrite/close, ieșirea pierdută dacă nu închizi fișierul.
// API: compile(source) -> {ok, program} | {ok:false, error:{line,col,message}}
//      run(program, {stdin, files, maxSteps}) -> {status, stdout, files, error, steps}

// ───────────────────────────── Erori ─────────────────────────────

class PErr extends Error {
  constructor(line, col, message) { super(message); this.line = line; this.col = col; }
}
class RunErr extends Error {
  constructor(message, code) { super(message); this.code = code; this.line = 0; }
}
class TimeErr extends Error {}
class HaltSig { constructor(code) { this.code = code; } }

// ───────────────────────────── Lexer ─────────────────────────────

const KEYWORDS = new Set(('and array begin case const div do downto else end file for function goto if in label mod nil not of or ' +
  'packed procedure program record repeat set then to type until uses var while with xor shl shr forward otherwise').split(' '));

function lex(src) {
  const toks = [];
  const dirs = [];
  let i = 0, line = 1, col = 1;
  const n = src.length;
  function adv(k) {
    for (let j = 0; j < k; j++) {
      if (src[i] === '\n') { line++; col = 1; } else col++;
      i++;
    }
  }
  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '\f') { adv(1); continue; }
    const L = line, C = col;
    if (c === '{') {
      const j = src.indexOf('}', i);
      if (j < 0) throw new PErr(L, C, 'Comentariu „{” neînchis: lipsește „}”.');
      const body = src.slice(i + 1, j);
      if (body[0] === '$') dirs.push(body.slice(1).trim().toLowerCase());
      adv(j - i + 1); continue;
    }
    if (c === '(' && src[i + 1] === '*') {
      const j = src.indexOf('*)', i + 2);
      if (j < 0) throw new PErr(L, C, 'Comentariu „(*” neînchis: lipsește „*)”.');
      adv(j - i + 2); continue;
    }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') adv(1); continue; }
    if (/[A-Za-z_]/.test(c)) {
      let j = i; while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
      const w = src.slice(i, j); const lw = w.toLowerCase();
      toks.push({ t: KEYWORDS.has(lw) ? lw : 'id', v: lw, raw: w, line: L, col: C });
      adv(j - i); continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i; while (j < n && /[0-9]/.test(src[j])) j++;
      let isReal = false;
      if (src[j] === '.' && /[0-9]/.test(src[j + 1] || '')) { isReal = true; j++; while (j < n && /[0-9]/.test(src[j])) j++; }
      if ((src[j] === 'e' || src[j] === 'E') && /[0-9+-]/.test(src[j + 1] || '')) {
        let k = j + 1; if (src[k] === '+' || src[k] === '-') k++;
        if (/[0-9]/.test(src[k] || '')) { isReal = true; j = k; while (j < n && /[0-9]/.test(src[j])) j++; }
      }
      const text = src.slice(i, j);
      if (isReal) toks.push({ t: 'real', v: parseFloat(text), line: L, col: C });
      else toks.push({ t: 'int', v: intLit(text, L, C), line: L, col: C });
      adv(j - i); continue;
    }
    if (c === '$') {
      let j = i + 1; while (j < n && /[0-9A-Fa-f]/.test(src[j])) j++;
      if (j === i + 1) throw new PErr(L, C, 'Număr hexazecimal greșit după „$”.');
      toks.push({ t: 'int', v: normBig(BigInt('0x' + src.slice(i + 1, j))), line: L, col: C });
      adv(j - i); continue;
    }
    if (c === "'" || c === '#') {
      // șir: 'abc' 'it''s' #65 #13#10 'a'#9'b'
      let s = '';
      let j = i;
      while (j < n && (src[j] === "'" || src[j] === '#')) {
        if (src[j] === "'") {
          j++;
          for (;;) {
            if (j >= n || src[j] === '\n') throw new PErr(L, C, 'Șir de caractere neînchis: lipsește apostroful de la final.');
            if (src[j] === "'") { if (src[j + 1] === "'") { s += "'"; j += 2; continue; } j++; break; }
            s += src[j++];
          }
        } else {
          j++;
          let k = j;
          if (src[k] === '$') { k++; while (k < n && /[0-9A-Fa-f]/.test(src[k])) k++; s += String.fromCharCode(parseInt(src.slice(j + 1, k), 16)); }
          else { while (k < n && /[0-9]/.test(src[k])) k++; if (k === j) throw new PErr(L, C, 'După „#” trebuie un cod numeric.'); s += String.fromCharCode(parseInt(src.slice(j, k), 10)); }
          j = k;
        }
      }
      toks.push({ t: 'str', v: s, line: L, col: C });
      adv(j - i); continue;
    }
    const two = src.substr(i, 2);
    if ([':=', '<>', '<=', '>=', '..', '+=', '-=', '*=', '/='].includes(two)) { toks.push({ t: two, line: L, col: C }); adv(2); continue; }
    if ('+-*/=<>()[],;:.^@'.includes(c)) { toks.push({ t: c, line: L, col: C }); adv(1); continue; }
    if (c === '"') throw new PErr(L, C, 'În Pascal șirurile se scriu între apostrofuri: \'text\', nu între ghilimele.');
    if ('‘’‚‛′'.includes(c)) throw new PErr(L, C, `Apostroful trebuie să fie cel drept ('). „${c}” e un apostrof „tipografic”, pus de obicei de tastatura telefonului: folosește butonul ' de sub editor.`);
    if ('“”„«»'.includes(c)) throw new PErr(L, C, `În Pascal textele se scriu între apostrofuri drepte: 'text'. „${c}” nu e voie.`);
    if (/\p{L}/u.test(c)) throw new PErr(L, C, `Litera „${c}” nu e voie în cod. Numele (program, variabile) se scriu doar cu litere fără diacritice, cifre și „_”. Diacriticele pot sta doar în texte, între apostrofuri.`);
    throw new PErr(L, C, `Caracter neașteptat: „${c}”.`);
  }
  toks.push({ t: 'eof', line, col });
  return { toks, dirs };
}

function intLit(text, L, C) {
  const b = BigInt(text);
  if (b > 9223372036854775807n) throw new PErr(L, C, 'Număr prea mare (peste int64).');
  return normBig(b);
}

// ───────────────────────────── Aritmetică întreagă (64 de biți) ─────────────────────────────

const SAFE = 9007199254740991;
function normBig(b) { // BigInt -> number dacă încape exact
  return (b <= 9007199254740991n && b >= -9007199254740991n) ? Number(b) : b;
}
function toBig(x) { return typeof x === 'bigint' ? x : BigInt(x); }
function wrap64(b) { return normBig(BigInt.asIntN(64, b)); }
function iadd(a, b) {
  if (typeof a === 'number' && typeof b === 'number') { const r = a + b; if (r <= SAFE && r >= -SAFE) return r; }
  return wrap64(toBig(a) + toBig(b));
}
function isub(a, b) {
  if (typeof a === 'number' && typeof b === 'number') { const r = a - b; if (r <= SAFE && r >= -SAFE) return r; }
  return wrap64(toBig(a) - toBig(b));
}
function imul(a, b) {
  if (typeof a === 'number' && typeof b === 'number') { const r = a * b; if (r <= SAFE && r >= -SAFE) return r; }
  return wrap64(toBig(a) * toBig(b));
}
function idiv(a, b) {
  if (b == 0) throw new RunErr('împărțire la zero (Runtime error 200)', 200);
  if (typeof a === 'number' && typeof b === 'number') {
    if (a <= 2147483647 && a >= -2147483648 && b <= 2147483647 && b >= -2147483648) return Math.trunc(a / b);
    return normBig(toBig(a) / toBig(b));
  }
  return wrap64(toBig(a) / toBig(b));
}
function imod(a, b) {
  if (b == 0) throw new RunErr('împărțire la zero (Runtime error 200)', 200);
  if (typeof a === 'number' && typeof b === 'number') {
    const r = a % b; return r === 0 ? 0 : r; // fără -0
  }
  return normBig(toBig(a) % toBig(b));
}
function ineg(a) { return typeof a === 'number' ? (a === 0 ? 0 : -a) : wrap64(-a); }
function ibit(op, a, b) {
  if (typeof a === 'number' && typeof b === 'number' && a >= -2147483648 && a <= 2147483647 && b >= -2147483648 && b <= 2147483647) {
    return op === 'and' ? (a & b) : op === 'or' ? (a | b) : (a ^ b);
  }
  const x = toBig(a), y = toBig(b);
  return wrap64(op === 'and' ? (x & y) : op === 'or' ? (x | y) : (x ^ y));
}
function ishl(a, b) { return wrap64(toBig(a) << (toBig(b) & 63n)); }
function ishr(a, b) { return normBig(BigInt.asUintN(64, toBig(a)) >> (toBig(b) & 63n)); }
function inot(a) { return typeof a === 'number' && a >= -2147483648 && a <= 2147483647 ? ~a : wrap64(~toBig(a)); }
function num(x) { return typeof x === 'bigint' ? Number(x) : x; }

// ───────────────────────────── Tipuri ─────────────────────────────

function intT(name, min, max, bits, signed) { return { k: 'int', name, min, max, bits, signed }; }
const T = {
  shortint: intT('ShortInt', -128, 127, 8, true),
  byte: intT('Byte', 0, 255, 8, false),
  smallint: intT('SmallInt', -32768, 32767, 16, true),
  word: intT('Word', 0, 65535, 16, false),
  longint: intT('LongInt', -2147483648, 2147483647, 32, true),
  cardinal: intT('Cardinal', 0, 4294967295, 32, false),
  int64: intT('Int64', -9223372036854775808n, 9223372036854775807n, 64, true),
  qword: intT('QWord', 0, 18446744073709551615n, 64, false),
  real: { k: 'real', name: 'Double' },
  boolean: { k: 'bool', name: 'Boolean' },
  char: { k: 'char', name: 'Char' },
  string: { k: 'str', name: 'ShortString', max: 255 },
  ansistring: { k: 'str', name: 'AnsiString', max: Infinity },
  text: { k: 'text', name: 'Text' },
  nilT: { k: 'nil', name: 'Nil' },
};
// tipul „întreg universal” al expresiilor (calculele se fac pe 64 de biți)
const INTX = intT('Int64', -9223372036854775808n, 9223372036854775807n, 64, true);
const isInt = (t) => t.k === 'int' || (t.k === 'sub' && t.base.k === 'int');
const isOrd = (t) => t.k === 'int' || t.k === 'char' || t.k === 'bool' || t.k === 'enum' || t.k === 'sub';
const isNum = (t) => isInt(t) || t.k === 'real';
const isStrLike = (t) => t.k === 'str' || t.k === 'char';
function baseOf(t) { return t.k === 'sub' ? t.base : t; }
function tname(t) {
  if (!t) return '?';
  if (t.k === 'arr') return 'Array';
  if (t.k === 'rec') return 'Record';
  if (t.k === 'set') return 'Set';
  if (t.k === 'sub') return tname(t.base);
  if (t.k === 'enum') return t.name || 'enumerare';
  return t.name;
}

function wrapperFor(t) {
  t = baseOf(t);
  if (t.k !== 'int') return null;
  switch (t.bits) {
    case 8: return t.signed ? (v) => (num(v) << 24) >> 24 : (v) => num(v) & 255;
    case 16: return t.signed ? (v) => (num(v) << 16) >> 16 : (v) => num(v) & 65535;
    case 32: return t.signed ? (v) => (typeof v === 'number' ? v | 0 : Number(BigInt.asIntN(32, v))) : (v) => (typeof v === 'number' ? v >>> 0 : Number(BigInt.asUintN(32, v)));
    default: return t.signed ? (v) => (typeof v === 'number' ? v : wrap64(v)) : (v) => (typeof v === 'number' && v >= 0 ? v : normBig(BigInt.asUintN(64, toBig(v))));
  }
}

function defaultVal(t) {
  switch (t.k) {
    case 'int': return 0;
    case 'sub': return defaultVal(t.base) === 0 && t.lo > 0 ? 0 : defaultVal(t.base);
    case 'enum': return 0;
    case 'real': return 0;
    case 'bool': return false;
    case 'char': return '\0';
    case 'str': return '';
    case 'set': return new Set();
    case 'text': return newTextFile();
    case 'arr': { const a = new Array(t.len); for (let i = 0; i < t.len; i++) a[i] = defaultVal(t.el); return a; }
    case 'rec': { const o = {}; for (const f of t.fields) o[f.name] = defaultVal(f.t); return o; }
    default: return 0;
  }
}
function copyVal(t, v) {
  switch (t.k) {
    case 'arr': { if (t.el.k === 'arr' || t.el.k === 'rec' || t.el.k === 'set') return v.map((x) => copyVal(t.el, x)); return v.slice(); }
    case 'rec': { const o = {}; for (const f of t.fields) o[f.name] = copyVal(f.t, v[f.name]); return o; }
    case 'set': return new Set(v);
    default: return v;
  }
}
const needsCopy = (t) => t.k === 'arr' || t.k === 'rec' || t.k === 'set';

function newTextFile() { return { name: null, mode: 0, buf: '', pos: 0, out: '' }; }

// ───────────────────────────── Parser (AST) ─────────────────────────────

class Parser {
  constructor(toks) { this.toks = toks; this.p = 0; }
  get cur() { return this.toks[this.p]; }
  peek(k = 1) { return this.toks[this.p + k]; }
  is(t) { return this.cur.t === t; }
  isId(v) { return this.cur.t === 'id' && this.cur.v === v; }
  next() { return this.toks[this.p++]; }
  accept(t) { if (this.cur.t === t) { return this.next(); } return null; }
  err(msg, tok = this.cur) { return new PErr(tok.line, tok.col, msg); }
  show(tok) { return tok.t === 'eof' ? 'sfârșitul programului' : tok.t === 'id' ? tok.raw : tok.t === 'int' || tok.t === 'real' ? String(tok.v) : tok.t === 'str' ? `'${tok.v}'` : tok.t; }
  expect(t, what) {
    if (this.cur.t === t) return this.next();
    if (t === ';') {
      const prev = this.toks[this.p - 1];
      if (this.cur.t === 'else') throw this.err('Nu se pune „;” înainte de „else”... sau aici lipsește un „;”. Verifică instrucțiunea if de dinainte.');
      throw new PErr(prev.line, prev.col + (prev.raw ? prev.raw.length : 1), `Lipsește „;” după „${this.show(prev)}” (s-a găsit „${this.show(this.cur)}”).`);
    }
    const virgula = (t === ')' || t === ']') && ['id', 'str', 'int', 'real'].includes(this.cur.t)
      ? ` Poate lipsește o virgulă înainte de „${this.show(this.cur)}”?` : '';
    throw this.err(`Se aștepta ${what || '„' + t + '”'}, dar s-a găsit „${this.show(this.cur)}”.${virgula}`);
  }
  ident() {
    if (this.cur.t !== 'id') throw this.err(`Se aștepta un nume (identificator), dar s-a găsit „${this.show(this.cur)}”.`);
    return this.next();
  }

  program() {
    const node = { k: 'program', name: 'program', uses: [], block: null };
    if (this.accept('program')) {
      node.name = this.ident().v;
      if (this.accept('(')) { do { this.ident(); } while (this.accept(',')); this.expect(')'); }
      this.expect(';');
    }
    if (this.accept('uses')) {
      do { node.uses.push(this.ident().v); } while (this.accept(','));
      this.expect(';');
    }
    node.block = this.block();
    if (!this.is('.')) {
      if (this.is(';')) throw this.err('Programul se termină cu „end.” (cu punct), nu cu „end;”.');
      throw this.err(`Se aștepta „.” după ultimul „end”, dar s-a găsit „${this.show(this.cur)}”.`);
    }
    return node;
  }

  block() {
    const decls = [];
    for (;;) {
      if (this.is('const')) { this.next(); decls.push(...this.constSection()); }
      else if (this.is('type')) { this.next(); decls.push(...this.typeSection()); }
      else if (this.is('var')) { this.next(); decls.push(...this.varSection()); }
      else if (this.is('label')) { this.next(); do { this.next(); } while (this.accept(',')); this.expect(';'); }
      else if (this.is('procedure') || this.is('function')) decls.push(this.routine());
      else break;
    }
    if (!this.is('begin')) throw this.err(`Se aștepta „begin”, dar s-a găsit „${this.show(this.cur)}”.`);
    const body = this.compound();
    return { decls, body };
  }

  constSection() {
    const out = [];
    while (this.is('id')) {
      const name = this.next();
      let type = null;
      if (this.accept(':')) type = this.typeSpec();
      this.expect('=', '„=” (la constante se scrie „=”, nu „:=”)');
      const value = type ? this.constInit() : this.expr();
      this.expect(';');
      out.push({ k: type ? 'tconst' : 'const', name: name.v, tok: name, type, value });
    }
    return out;
  }
  constInit() {
    if (this.is('(')) {
      const tok = this.next();
      const items = [];
      if (this.cur.t === 'id' && this.peek().t === ':') { // record
        const fields = [];
        do { const f = this.ident().v; this.expect(':'); fields.push({ name: f, value: this.constInit() }); } while (this.accept(';') && !this.is(')'));
        this.expect(')');
        return { k: 'recinit', fields, tok };
      }
      do { items.push(this.constInit()); } while (this.accept(','));
      this.expect(')');
      return { k: 'arrinit', items, tok };
    }
    return this.expr();
  }
  typeSection() {
    const out = [];
    while (this.is('id')) {
      const name = this.next();
      this.expect('=');
      const type = this.typeSpec();
      this.expect(';');
      out.push({ k: 'type', name: name.v, tok: name, type });
    }
    return out;
  }
  varSection() {
    const out = [];
    while (this.is('id')) {
      const names = [];
      do { names.push(this.ident()); } while (this.accept(','));
      this.expect(':', '„:” și tipul variabilei');
      const type = this.typeSpec();
      let init = null;
      if (this.accept('=')) init = this.constInit();
      this.expect(';');
      out.push({ k: 'var', names, type, init });
    }
    return out;
  }
  typeSpec() {
    const tok = this.cur;
    if (this.accept('packed')) return this.typeSpec();
    if (this.is('array')) {
      this.next();
      const dims = [];
      if (this.accept('[')) {
        do { dims.push(this.ordinalRange()); } while (this.accept(','));
        this.expect(']');
      } else dims.push(null); // tablou dinamic
      this.expect('of');
      const el = this.typeSpec();
      return { k: 'arr', dims, el, tok };
    }
    if (this.is('record')) {
      this.next();
      const fields = [];
      while (this.is('id')) {
        const names = [];
        do { names.push(this.ident()); } while (this.accept(','));
        this.expect(':');
        const t = this.typeSpec();
        for (const n of names) fields.push({ name: n.v, t, tok: n });
        if (!this.accept(';')) break;
      }
      this.expect('end', '„end” la sfârșitul lui record');
      return { k: 'rec', fields, tok };
    }
    if (this.is('set')) { this.next(); this.expect('of'); return { k: 'set', el: this.typeSpec(), tok }; }
    if (this.is('file')) { this.next(); if (this.accept('of')) throw this.err('Fișierele cu tip (file of ...) nu sunt acceptate aici; folosește fișiere text.', tok); return { k: 'named', name: 'text', tok }; }
    if (this.is('^')) throw this.err('Pointerii nu sunt acceptați în acest interpretor.');
    if (this.is('(')) {
      this.next();
      const names = [];
      do { names.push(this.ident().v); } while (this.accept(','));
      this.expect(')');
      return { k: 'enum', names, tok };
    }
    if (this.is('id') && this.peek().t !== '..') {
      const name = this.next();
      if (name.v === 'string' && this.accept('[')) {
        const len = this.expr(); this.expect(']');
        return { k: 'strn', len, tok };
      }
      return { k: 'named', name: name.v, tok: name };
    }
    const r = this.ordinalRange();
    return r;
  }
  ordinalRange() {
    const tok = this.cur;
    const lo = this.expr();
    if (!this.accept('..')) return { k: 'rangeOf', type: lo, tok }; // array[char] / array[Boolean]
    const hi = this.expr();
    return { k: 'range', lo, hi, tok };
  }
  routine() {
    const tok = this.next();
    const isFunc = tok.t === 'function';
    const name = this.ident();
    const params = [];
    if (this.accept('(')) {
      if (!this.is(')')) {
        do {
          let mode = 'val';
          if (this.accept('var')) mode = 'var';
          else if (this.accept('const')) mode = 'const';
          else if (this.isId('out')) { this.next(); mode = 'var'; }
          const names = [];
          do { names.push(this.ident()); } while (this.accept(','));
          this.expect(':', '„:” și tipul parametrului');
          let type;
          if (this.is('array')) { this.next(); this.expect('of'); type = { k: 'openarr', el: this.typeSpec(), tok: this.cur }; }
          else type = this.typeSpec();
          for (const n of names) params.push({ name: n.v, tok: n, mode, type });
        } while (this.accept(';'));
      }
      this.expect(')');
    }
    let ret = null;
    if (isFunc) { this.expect(':', '„:” și tipul rezultatului funcției'); ret = this.typeSpec(); }
    this.expect(';');
    if (this.isId('forward') || this.is('forward')) { this.next(); this.expect(';'); return { k: 'routine', isFunc, name: name.v, tok: name, params, ret, forward: true }; }
    const block = this.block();
    this.expect(';');
    return { k: 'routine', isFunc, name: name.v, tok: name, params, ret, block };
  }

  compound() {
    const tok = this.expect('begin');
    const list = this.stmtList(['end']);
    this.expect('end', '„end” care închide „begin”');
    return { k: 'block', list, tok };
  }
  stmtList(enders) {
    const list = [];
    for (;;) {
      if (enders.includes(this.cur.t)) break;
      const s = this.statement();
      if (s) list.push(s);
      if (this.accept(';')) continue;
      if (enders.includes(this.cur.t)) break;
      if (this.is('eof')) throw this.err(`Lipsește „${enders[0]}”.`);
      const prev = this.toks[this.p - 1];
      throw new PErr(prev.line, prev.col + (prev.raw ? prev.raw.length : 1), `Lipsește „;” după „${this.show(prev)}” (s-a găsit „${this.show(this.cur)}”).`);
    }
    return list;
  }
  statement() {
    const tok = this.cur;
    switch (tok.t) {
      case 'begin': return this.compound();
      case 'if': {
        this.next();
        const cond = this.expr();
        this.expect('then', '„then” după condiția lui if');
        const then = this.is('else') ? null : this.statement();
        let els = null;
        if (this.accept('else')) els = this.statement();
        return { k: 'if', cond, then, els, tok };
      }
      case 'while': {
        this.next();
        const cond = this.expr();
        this.expect('do', '„do” după condiția lui while');
        return { k: 'while', cond, body: this.statement(), tok };
      }
      case 'repeat': {
        this.next();
        const list = this.stmtList(['until']);
        this.expect('until');
        return { k: 'repeat', list, cond: this.expr(), tok };
      }
      case 'for': {
        this.next();
        const v = this.ident();
        if (this.is('in')) throw this.err('Forma „for ... in” nu e acceptată; folosește for i := a to b.');
        this.expect(':=', '„:=” după contorul lui for');
        const from = this.expr();
        let down = false;
        if (this.accept('downto')) down = true; else this.expect('to', '„to” sau „downto”');
        const to = this.expr();
        this.expect('do', '„do” în for');
        return { k: 'for', v, from, to, down, body: this.statement(), tok };
      }
      case 'case': {
        this.next();
        const sel = this.expr();
        this.expect('of', '„of” după expresia lui case');
        const arms = [];
        let els = null;
        while (!this.is('end') && !this.is('else') && !this.is('otherwise')) {
          const labels = [];
          do {
            const a = this.expr();
            if (this.accept('..')) labels.push({ lo: a, hi: this.expr() }); else labels.push({ lo: a, hi: null });
          } while (this.accept(','));
          this.expect(':', '„:” după valorile din case');
          const st = this.statement();
          arms.push({ labels, st });
          if (!this.accept(';')) break;
        }
        if (this.accept('else') || this.accept('otherwise')) {
          els = { k: 'block', list: this.stmtList(['end']), tok };
        }
        this.expect('end', '„end” care închide „case”');
        return { k: 'case', sel, arms, els, tok };
      }
      case 'with': throw this.err('Instrucțiunea „with” nu e acceptată aici; scrie numele complet (r.camp).');
      case 'goto': throw this.err('„goto” nu e acceptat aici.');
      case 'else': throw this.err('Nu se pune „;” înainte de „else”. Șterge „;” de la sfârșitul rândului de dinainte.');
      case ';': case 'end': case 'until': return null;
      case 'id': {
        const target = this.designator();
        if (this.is(':=') || this.is('+=') || this.is('-=') || this.is('*=') || this.is('/=')) {
          const op = this.next();
          const value = this.expr();
          if (op.t === ':=') return { k: 'assign', target, value, tok: op };
          return { k: 'assign', target, value: { k: 'bin', op: op.t[0], a: target, b: value, tok: op }, tok: op };
        }
        if (this.is('=')) throw this.err('Atribuirea se scrie cu „:=”, nu cu „=”.');
        return { k: 'callstmt', call: target, tok };
      }
      default:
        if (['var', 'const', 'type'].includes(tok.t)) throw this.err(`Declarațiile cu „${tok.t}” se scriu înainte de „begin”, nu între „begin” și „end”.`);
        throw this.err(`Instrucțiune neașteptată: „${this.show(tok)}”.`);
    }
  }
  designator() {
    const tok = this.ident();
    let node = { k: 'name', name: tok.v, tok };
    for (;;) {
      if (this.is('[')) {
        const t = this.next();
        const idx = [];
        do { idx.push(this.expr()); } while (this.accept(','));
        this.expect(']');
        for (const e of idx) node = { k: 'index', obj: node, idx: e, tok: t };
      } else if (this.is('.') && this.peek().t === 'id') {
        this.next(); const f = this.ident();
        node = { k: 'field', obj: node, name: f.v, tok: f };
      } else if (this.is('(') && node.k === 'name' && !node.args) {
        this.next();
        const args = [];
        if (!this.is(')')) {
          do {
            const e = this.expr();
            if (this.accept(':')) {
              const w = this.expr();
              let d = null;
              if (this.accept(':')) d = this.expr();
              args.push({ k: 'fmt', e, w, d, tok: e.tok });
            } else args.push(e);
          } while (this.accept(','));
        }
        this.expect(')', '„)”');
        node = { k: 'name', name: tok.v, tok, args };
      } else if (this.is('(') && node.k !== 'name') {
        throw this.err('Paranteză neașteptată.');
      } else if (this.is('^')) {
        throw this.err('Pointerii nu sunt acceptați în acest interpretor.');
      } else break;
    }
    return node;
  }

  // precedență Pascal: relaționali < aditivi < multiplicativi < unari
  expr() {
    let a = this.simple();
    while (['=', '<>', '<', '>', '<=', '>=', 'in'].includes(this.cur.t)) {
      const op = this.next();
      const b = this.simple();
      a = { k: 'bin', op: op.t, a, b, tok: op };
    }
    return a;
  }
  simple() {
    let a;
    if (this.is('-') || this.is('+')) { const op = this.next(); a = { k: 'un', op: op.t, a: this.term(), tok: op }; }
    else a = this.term();
    while (['+', '-', 'or', 'xor'].includes(this.cur.t)) {
      const op = this.next();
      a = { k: 'bin', op: op.t, a, b: this.term(), tok: op };
    }
    return a;
  }
  term() {
    let a = this.factor();
    while (['*', '/', 'div', 'mod', 'and', 'shl', 'shr'].includes(this.cur.t)) {
      const op = this.next();
      a = { k: 'bin', op: op.t, a, b: this.factor(), tok: op };
    }
    return a;
  }
  factor() {
    const tok = this.cur;
    switch (tok.t) {
      case 'int': this.next(); return { k: 'lit', t: 'int', v: tok.v, tok };
      case 'real': this.next(); return { k: 'lit', t: 'real', v: tok.v, tok };
      case 'str': this.next(); return { k: 'lit', t: tok.v.length === 1 ? 'char' : 'str', v: tok.v, tok };
      case 'nil': this.next(); return { k: 'lit', t: 'nil', v: null, tok };
      case '(': { this.next(); const e = this.expr(); this.expect(')', '„)”'); return e; }
      case 'not': this.next(); return { k: 'un', op: 'not', a: this.factor(), tok };
      case '-': case '+': this.next(); return { k: 'un', op: tok.t, a: this.factor(), tok };
      case '[': {
        this.next();
        const items = [];
        if (!this.is(']')) {
          do {
            const a = this.expr();
            if (this.accept('..')) items.push({ lo: a, hi: this.expr() }); else items.push({ lo: a, hi: null });
          } while (this.accept(','));
        }
        this.expect(']');
        return { k: 'setlit', items, tok };
      }
      case 'id': return this.designator();
      case '@': throw this.err('Operatorul @ (adrese) nu e acceptat aici.');
      default: throw this.err(`Expresie neașteptată: „${this.show(tok)}”.`);
    }
  }
}

// ───────────────────────────── Formatare la afișare ─────────────────────────────

function pad(s, w) { w = num(w); return s.length >= w ? s : ' '.repeat(w - s.length) + s; }

// Zecimale ca Free Pascal: cifrele cu 15 cifre semnificative, apoi rotunjire „jumătate în sus” în zecimal.
function fixedStr(v, d) {
  d = Math.max(0, num(d));
  if (!isFinite(v)) return isNaN(v) ? 'Nan' : (v < 0 ? '-Inf' : '+Inf');
  const neg = v < 0 || Object.is(v, -0) && false;
  let a = Math.abs(v);
  if (a === 0) return (neg ? '-' : '') + (d > 0 ? '0.' + '0'.repeat(d) : '0');
  const p = a.toPrecision(15); // ex. 2.67500000000000 sau 1.00000000000000e+20
  let mant, exp;
  const m = /^(\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(p);
  mant = m[1] + (m[2] || '');
  exp = (m[3] ? parseInt(m[3], 10) : 0) + m[1].length; // poziția virgulei în mant
  // cifrele: mant, cu virgula după `exp` cifre
  let digits = mant.split('').map(Number);
  let point = exp;
  // păstrăm point + d cifre
  const keep = point + d;
  if (keep < 0) return (neg ? '-' : '') + (d > 0 ? '0.' + '0'.repeat(d) : '0');
  while (digits.length < keep + 1) digits.push(0);
  const roundUp = digits[keep] >= 5;
  digits = digits.slice(0, keep);
  if (roundUp) {
    let i = keep - 1;
    while (i >= 0) { if (digits[i] === 9) { digits[i] = 0; i--; } else { digits[i]++; break; } }
    if (i < 0) { digits.unshift(1); point++; }
  }
  let intPart, frac;
  if (point <= 0) { intPart = '0'; frac = '0'.repeat(-point) + digits.join(''); frac = frac.slice(0, d); while (frac.length < d) frac += '0'; }
  else { intPart = digits.slice(0, point).join('') || '0'; frac = digits.slice(point).join(''); }
  intPart = intPart.replace(/^0+(?=\d)/, '');
  return (neg ? '-' : '') + intPart + (d > 0 ? '.' + frac : '');
}
function sciStr(v, w) {
  // ca FPC pentru Double: " 3.3333333333333331E-001"; cu lățime: zecimale = w - 7 (minim 1)
  if (!isFinite(v)) return isNaN(v) ? 'Nan' : (v < 0 ? '-Inf' : '+Inf');
  let decs = 16, expDigits = 3;
  if (w != null) { decs = Math.max(1, Math.min(16, num(w) - 8)); expDigits = 2; }
  let s = Math.abs(v).toExponential(decs); // 3.3333333333333331e-1
  let [m, e] = s.split('e');
  let ev = parseInt(e, 10);
  const es = (ev < 0 ? '-' : '+') + String(Math.abs(ev)).padStart(expDigits, '0');
  const out = (v < 0 || Object.is(v, -0) ? '-' : ' ') + m + 'E' + es;
  return w != null ? pad(out, w) : out;
}
function valStr(t, v, w, d) {
  t = baseOf(t);
  let s;
  switch (t.k) {
    case 'int': s = String(v); break;
    case 'real': s = d != null ? fixedStr(v, d) : sciStr(v, w); break;
    case 'bool': s = v ? 'TRUE' : 'FALSE'; break;
    case 'char': s = v; break;
    case 'str': s = v; break;
    case 'enum': s = t.names[v] !== undefined ? t.names[v] : String(v); break;
    default: throw new RunErr('Nu se poate afișa o valoare de tipul ' + tname(t), 2);
  }
  return w != null ? pad(s, w) : s;
}

// ───────────────────────────── Compilator (AST -> funcții) ─────────────────────────────

const C_BREAK = 1, C_CONT = 2, C_EXIT = 3;

class Scope {
  constructor(parent, level) { this.parent = parent; this.level = level; this.syms = new Map(); this.nvars = 0; this.inits = []; }
  lookup(name) { for (let s = this; s; s = s.parent) { const v = s.syms.get(name); if (v) return v; } return null; }
  add(name, sym, tok) {
    // Numele din unitatea system (integer, comp, maxint...) pot fi redeclarate, ca în fpc.
    if (this.syms.has(name) && !this.syms.get(name).sys) throw new PErr(tok.line, tok.col, this.syms.get(name).kind === 'progname' ? `Numele „${name}” e deja numele programului (din linia program). Alege alt nume.` : `Numele „${name}” e declarat de două ori.`);
    this.syms.set(name, sym);
  }
}

function compileProgram(src) {
  const { toks, dirs } = lex(src);
  const ast = new Parser(toks).program();
  const opts = { intIs32: false, longStr: false };
  for (const d of dirs) {
    if (/^mode\s+(objfpc|delphi)/.test(d)) { opts.intIs32 = true; if (/delphi/.test(d)) opts.longStr = true; }
    if (/^h\+/.test(d) || /^longstrings\s+on/.test(d)) opts.longStr = true;
  }
  const comp = new Compiler(opts, ast.uses);
  return comp.program(ast);
}

class Compiler {
  constructor(opts, uses) {
    this.opts = opts;
    this.uses = new Set(uses);
    this.global = new Scope(null, 0);
    const g = this.global;
    const types = {
      integer: opts.intIs32 ? T.longint : T.smallint, shortint: T.shortint, smallint: T.smallint, longint: T.longint,
      byte: T.byte, word: T.word, cardinal: T.cardinal, longword: T.cardinal, dword: T.cardinal, int64: T.int64, qword: T.qword,
      uint64: T.qword, nativeint: T.int64, sizeint: T.int64, ptrint: T.int64,
      real: T.real, double: T.real, extended: T.real, single: T.real, comp: T.int64, currency: T.real,
      boolean: T.boolean, char: T.char, ansichar: T.char, string: opts.longStr ? T.ansistring : T.string,
      ansistring: T.ansistring, shortstring: T.string, text: T.text, textfile: T.text,
    };
    for (const [k, v] of Object.entries(types)) g.syms.set(k, { kind: 'type', t: v });
    g.syms.set('true', { kind: 'const', t: T.boolean, v: true });
    g.syms.set('false', { kind: 'const', t: T.boolean, v: false });
    g.syms.set('maxint', { kind: 'const', t: INTX, v: opts.intIs32 ? 2147483647 : 32767 });
    g.syms.set('maxlongint', { kind: 'const', t: INTX, v: 2147483647 });
    g.syms.set('maxsmallint', { kind: 'const', t: INTX, v: 32767 });
    g.syms.set('pi', { kind: 'const', t: T.real, v: Math.PI, fn: true });
    g.syms.set('input', { kind: 'var', t: T.text, level: 0, idx: g.nvars++, std: 'input' });
    g.syms.set('output', { kind: 'var', t: T.text, level: 0, idx: g.nvars++, std: 'output' });
    for (const v of g.syms.values()) v.sys = true;
    this.routines = [];
  }

  program(ast) {
    const g = this.global;
    if (ast.name !== 'program') g.syms.set(ast.name, { kind: 'progname' });
    this.decls(ast.block.decls, g);
    const body = this.stmt(ast.block.body, { scope: g, func: null, loop: 0 });
    for (const r of this.routines) if (r.forward && !r.body) throw new PErr(r.tok.line, r.tok.col, `Subprogramul „${r.name}” e declarat forward, dar nu e scris.`);
    const nvars = g.nvars;
    const inits = g.inits;
    return { nvars, inits, body };
  }

  // ── declarații ──
  decls(list, scope) {
    for (const d of list) {
      if (d.k === 'const') {
        const e = this.expr(d.value, { scope, func: null });
        if (!e.c) throw new PErr(d.tok.line, d.tok.col, 'Valoarea unei constante trebuie să fie cunoscută la compilare.');
        scope.add(d.name, { kind: 'const', t: e.t, v: e.f(null) }, d.tok);
      } else if (d.k === 'type') {
        const t = this.type(d.type, scope);
        if (t.k === 'enum' && !t.name) t.name = d.name;
        scope.add(d.name, { kind: 'type', t }, d.tok);
      } else if (d.k === 'var' || d.k === 'tconst') {
        const t = this.type(d.type, scope);
        const names = d.k === 'var' ? d.names : [d.tok];
        const init = d.k === 'var' ? d.init : d.value;
        for (const n of names) {
          const sym = { kind: 'var', t, level: scope.level, idx: scope.nvars++ };
          scope.add(n.v, sym, n);
          const iv = init ? this.constValue(init, t, scope) : null;
          scope.inits.push({ idx: sym.idx, t, iv });
        }
      } else if (d.k === 'routine') {
        this.routine(d, scope);
      }
    }
  }
  constValue(node, t, scope) {
    if (node.k === 'arrinit') {
      if (t.k !== 'arr') throw new PErr(node.tok.line, node.tok.col, 'Lista în paranteze se potrivește doar unui tablou.');
      if (node.items.length !== t.len) throw new PErr(node.tok.line, node.tok.col, `Tabloul are ${t.len} elemente, dar lista are ${node.items.length}.`);
      return node.items.map((it) => this.constValue(it, t.el, scope));
    }
    if (node.k === 'recinit') {
      const o = defaultVal(t);
      for (const f of node.fields) { const fd = t.fields.find((x) => x.name === f.name); o[f.name] = this.constValue(f.value, fd.t, scope); }
      return o;
    }
    const e = this.expr(node, { scope, func: null });
    if (!e.c) throw new PErr(node.tok.line, node.tok.col, 'Valoarea inițială trebuie să fie o constantă.');
    return this.coerce(e, t, node.tok).f(null);
  }

  type(n, scope) {
    switch (n.k) {
      case 'named': {
        const s = scope.lookup(n.name);
        if (!s) throw new PErr(n.tok.line, n.tok.col, `Tip necunoscut: „${n.tok.raw || n.name}”.`);
        if (s.kind !== 'type') throw new PErr(n.tok.line, n.tok.col, `„${n.name}” nu este un tip.`);
        return s.t;
      }
      case 'strn': { const e = this.expr(n.len, { scope }); return { k: 'str', name: 'ShortString', max: num(e.f(null)) }; }
      case 'range': {
        const lo = this.expr(n.lo, { scope }), hi = this.expr(n.hi, { scope });
        if (!lo.c || !hi.c) throw new PErr(n.tok.line, n.tok.col, 'Limitele trebuie să fie constante.');
        const lv = lo.f(null), hv = hi.f(null);
        const base = baseOf(lo.t);
        if (base.k === 'char') return { k: 'sub', base: T.char, lo: lv.charCodeAt(0), hi: hv.charCodeAt(0), chr: true };
        if (base.k === 'enum') return { k: 'sub', base, lo: lv, hi: hv };
        if (base.k !== 'int') throw new PErr(n.tok.line, n.tok.col, 'Intervalul trebuie să fie de numere întregi sau caractere.');
        const l = num(lv), h = num(hv);
        if (l > h) throw new PErr(n.tok.line, n.tok.col, 'Limita de jos e mai mare decât cea de sus.');
        // stocare ca la FPC: cel mai mic tip care încape
        let st = T.int64;
        if (l >= -128 && h <= 127) st = T.shortint; else if (l >= 0 && h <= 255) st = T.byte;
        else if (l >= -32768 && h <= 32767) st = T.smallint; else if (l >= 0 && h <= 65535) st = T.word;
        else if (l >= -2147483648 && h <= 2147483647) st = T.longint;
        return { k: 'sub', base: st, lo: l, hi: h };
      }
      case 'rangeOf': {
        const e = n.type;
        if (e.k === 'name' && !e.args) {
          const s = scope.lookup(e.name);
          if (s && s.kind === 'type') {
            const t = s.t;
            if (t.k === 'char') return { k: 'sub', base: T.char, lo: 0, hi: 255, chr: true };
            if (t.k === 'bool') return { k: 'sub', base: T.boolean, lo: 0, hi: 1 };
            if (t.k === 'enum') return { k: 'sub', base: t, lo: 0, hi: t.names.length - 1 };
            if (t.k === 'sub') return t;
            if (t.k === 'int' && t.bits <= 16) return { k: 'sub', base: t, lo: num(t.min), hi: num(t.max) };
          }
        }
        throw new PErr(n.tok.line, n.tok.col, 'Indicele tabloului trebuie să fie un interval, de exemplu [1..100].');
      }
      case 'arr': {
        let el = this.type(n.el, scope);
        for (let i = n.dims.length - 1; i >= 0; i--) {
          const d = n.dims[i];
          if (!d) throw new PErr(n.tok.line, n.tok.col, 'Tablourile dinamice (fără limite) nu sunt acceptate; scrie limitele, de exemplu array[1..1000] of integer.');
          const r = this.type(d, scope);
          const len = r.hi - r.lo + 1;
          if (len > 5e7) throw new PErr(n.tok.line, n.tok.col, 'Tablou prea mare.');
          el = { k: 'arr', idx: r, lo: r.lo, hi: r.hi, len, el };
        }
        return el;
      }
      case 'rec': return { k: 'rec', fields: n.fields.map((f) => ({ name: f.name, t: this.type(f.t, scope) })) };
      case 'set': {
        const el = this.type(n.el, scope);
        return { k: 'set', el };
      }
      case 'enum': {
        const t = { k: 'enum', names: n.names, name: null };
        n.names.forEach((nm, i) => scope.add(nm, { kind: 'const', t, v: i }, n.tok));
        return t;
      }
      case 'openarr': return { k: 'openarr', el: this.type(n.el, scope) };
      default: throw new PErr(n.tok.line, n.tok.col, 'Tip necunoscut.');
    }
  }

  routine(d, scope) {
    let sym = scope.syms.get(d.name);
    if (sym && sym.kind === 'routine' && sym.forward && !sym.body && !d.forward) {
      // implementarea unui forward
    } else {
      const level = scope.level + 1;
      const params = d.params.map((p) => ({ name: p.name, tok: p.tok, mode: p.mode, t: this.type(p.type, scope) }));
      sym = { kind: 'routine', name: d.name, tok: d.tok, isFunc: d.isFunc, params, ret: d.isFunc ? this.type(d.ret, scope) : null, level, body: null, forward: !!d.forward, nvars: 0 };
      scope.add(d.name, sym, d.tok);
      this.routines.push(sym);
    }
    if (d.forward) return;
    const inner = new Scope(scope, sym.level);
    inner.owner = sym;
    sym.params.forEach((p) => {
      const s = { kind: 'var', t: p.t, level: inner.level, idx: inner.nvars++, ref: p.mode === 'var' || (p.mode === 'const' && needsCopy(p.t)) };
      inner.add(p.name, s, p.tok);
      p.idx = s.idx; p.ref = s.ref;
    });
    if (sym.isFunc) { sym.resIdx = inner.nvars++; inner.syms.set('result', { kind: 'var', t: sym.ret, level: inner.level, idx: sym.resIdx, isResult: true }); }
    this.decls(d.block.decls, inner);
    const ctx = { scope: inner, func: sym, loop: 0 };
    sym.bodyFn = null;
    const body = this.stmt(d.block.body, ctx);
    sym.nvars = inner.nvars;
    sym.inits = inner.inits;
    sym.body = body;
  }

  // ── referințe la variabile ──
  // întoarce {t, get(fr), set(fr,v), ref(fr)->{get,set}}
  frameAt(level, ctxLevel) {
    const up = ctxLevel - level;
    if (up === 0) return (fr) => fr;
    if (up === 1) return (fr) => fr.up;
    if (up === 2) return (fr) => fr.up.up;
    return (fr) => { let f = fr; for (let i = 0; i < up; i++) f = f.up; return f; };
  }
  lvalue(node, ctx) {
    const tok = node.tok;
    if (node.k === 'name') {
      if (node.args) throw new PErr(tok.line, tok.col, `„${node.name}(...)” nu poate primi o valoare.`);
      let s = ctx.scope.lookup(node.name);
      if (s && s.kind === 'routine' && ctx.func) {
        // atribuire către numele funcției = rezultatul ei (și în funcții imbricate)
        for (let sc = ctx.scope; sc; sc = sc.parent) if (sc.owner === s && s.isFunc) { s = sc.syms.get('result'); break; }
      }
      if (!s) throw new PErr(tok.line, tok.col, `Identificator necunoscut: „${node.tok.raw}”. Verifică dacă e declarat în var.`);
      if (s.kind === 'const') throw new PErr(tok.line, tok.col, `„${node.tok.raw}” e o constantă și nu i se poate schimba valoarea.`);
      if (s.kind !== 'var') throw new PErr(tok.line, tok.col, `„${node.tok.raw}” nu e o variabilă.`);
      const fa = this.frameAt(s.level, ctx.scope.level);
      const idx = s.idx;
      const t = s.t;
      if (s.ref) {
        return { t, sym: s, get: (fr) => fa(fr).v[idx].get(), set: (fr, v) => fa(fr).v[idx].set(v), ref: (fr) => fa(fr).v[idx] };
      }
      return {
        t, sym: s,
        get: (fr) => fa(fr).v[idx],
        set: (fr, v) => { fa(fr).v[idx] = v; },
        ref: (fr) => { const f = fa(fr); return { get: () => f.v[idx], set: (v) => { f.v[idx] = v; } }; },
      };
    }
    if (node.k === 'index') {
      const o = this.lvalue(node.obj, ctx);
      const ot = o.t;
      const ie = this.expr(node.idx, ctx);
      if (ot.k === 'str') {
        if (!isInt(ie.t)) throw new PErr(tok.line, tok.col, 'Indicele unui șir trebuie să fie un număr întreg.');
        const ig = ie.f, og = o.get, os = o.set;
        const chk = (s, i) => { if (i < 1 || i > s.length) { if (i === 0) return; throw new RunErr(`indicele ${i} e în afara șirului (lungime ${s.length})`, 201); } };
        return {
          t: T.char,
          get: (fr) => { const s = og(fr); const i = num(ig(fr)); if (i === 0) return String.fromCharCode(s.length & 255); chk(s, i); return s[i - 1]; },
          set: (fr, v) => { const s = og(fr); const i = num(ig(fr)); chk(s, i); os(fr, s.slice(0, i - 1) + v + s.slice(i)); },
          ref: (fr) => { const i = num(ig(fr)); return { get: () => { const s = og(fr); chk(s, i); return s[i - 1]; }, set: (v) => { const s = og(fr); chk(s, i); os(fr, s.slice(0, i - 1) + v + s.slice(i)); } }; },
        };
      }
      if (ot.k !== 'arr' && ot.k !== 'openarr') throw new PErr(tok.line, tok.col, 'Se folosesc paranteze pătrate doar la tablouri și șiruri.');
      const ix = this.indexer(ot, ie, tok);
      const og = o.get;
      const elt = ot.el;
      const w = wrapperFor(elt);
      const conv = this.storeConv(elt);
      return {
        t: elt,
        get: (fr) => { const a = og(fr); return a[ix(fr, a)]; },
        set: (fr, v) => { const a = og(fr); a[ix(fr, a)] = v; },
        ref: (fr) => { const a = og(fr); const k = ix(fr, a); return { get: () => a[k], set: (v) => { a[k] = v; } }; },
        _w: w, _conv: conv,
      };
    }
    if (node.k === 'field') {
      const o = this.lvalue(node.obj, ctx);
      if (o.t.k !== 'rec') throw new PErr(tok.line, tok.col, `„.${node.name}” se poate folosi doar la un record.`);
      const f = o.t.fields.find((x) => x.name === node.name);
      if (!f) throw new PErr(tok.line, tok.col, `Recordul nu are câmpul „${node.name}”.`);
      const og = o.get, nm = node.name;
      return {
        t: f.t,
        get: (fr) => og(fr)[nm],
        set: (fr, v) => { og(fr)[nm] = v; },
        ref: (fr) => { const r = og(fr); return { get: () => r[nm], set: (v) => { r[nm] = v; } }; },
      };
    }
    throw new PErr(tok.line, tok.col, 'Aici trebuie o variabilă.');
  }
  indexer(at, ie, tok) {
    const it = at.k === 'openarr' ? INTX : at.idx;
    const ib = baseOf(it);
    let conv;
    const et = baseOf(ie.t);
    if (ib.k === 'char' || (it.k === 'sub' && it.chr)) {
      if (et.k !== 'char') throw new PErr(tok.line, tok.col, 'Tabloul are indici de tip char; indicele trebuie să fie un caracter.');
      conv = (v) => v.charCodeAt(0);
    } else if (ib.k === 'bool') {
      if (et.k !== 'bool') throw new PErr(tok.line, tok.col, 'Indicele trebuie să fie boolean.');
      conv = (v) => (v ? 1 : 0);
    } else if (ib.k === 'enum') {
      conv = (v) => v;
    } else {
      if (!isInt(ie.t)) throw new PErr(tok.line, tok.col, `Indicele tabloului trebuie să fie un număr întreg, nu ${tname(ie.t)}.`);
      conv = num;
    }
    const f = ie.f;
    if (at.k === 'openarr') {
      return (fr, a) => { const k = conv(f(fr)); if (k < 0 || k >= a.length) throw new RunErr(`indicele ${k} e în afara tabloului [0..${a.length - 1}] (Runtime error 201)`, 201); return k; };
    }
    const lo = at.lo, hi = at.hi;
    return (fr) => {
      const k = conv(f(fr));
      if (k < lo || k > hi) throw new RunErr(`indicele ${k} e în afara tabloului [${lo}..${hi}] (Runtime error 201). În Free Pascal fără verificări, programul ar citi sau ar strica memoria.`, 201);
      return k - lo;
    };
  }
  storeConv(t) { return null; }

  // conversia unei expresii la tipul țintă (cu verificarea compatibilității ca în FPC)
  coerce(e, t, tok, what = 'atribuire') {
    const et = baseOf(e.t), tt = baseOf(t);
    const bad = () => new PErr(tok.line, tok.col, `Tipuri incompatibile: ai ${tname(e.t)}, dar trebuie ${tname(t)}.` +
      (tt.k === 'int' && et.k === 'real' ? ' Împărțirea cu „/” dă mereu real; pentru întregi folosește div, sau trunc()/round().' : ''));
    if (tt.k === 'int') {
      if (et.k !== 'int') throw bad();
      const w = wrapperFor(tt);
      const f = e.f;
      if (e.c) { const v = w(f(null)); return { t, f: () => v, c: true }; }
      return { t, f: (fr) => w(f(fr)) };
    }
    if (tt.k === 'real') {
      if (et.k === 'real') return e;
      if (et.k === 'int') { const f = e.f; return { t: T.real, f: (fr) => num(f(fr)), c: e.c }; }
      throw bad();
    }
    if (tt.k === 'char') {
      if (et.k === 'char') return e;
      if (et.k === 'str' && e.c && e.f(null).length === 1) return e;
      throw bad();
    }
    if (tt.k === 'str') {
      if (et.k === 'str' || et.k === 'char') {
        const max = tt.max;
        if (max === Infinity) return e;
        const f = e.f;
        return { t, f: (fr) => { const s = f(fr); return s.length > max ? s.slice(0, max) : s; } };
      }
      throw bad();
    }
    if (tt.k === 'bool') { if (et.k === 'bool') return e; throw bad(); }
    if (tt.k === 'enum') { if (et === tt) return e; throw bad(); }
    if (tt.k === 'set') {
      if (et.k === 'set') return e;
      throw bad();
    }
    if (tt.k === 'arr' || tt.k === 'rec') {
      if (e.t === t || (et.k === tt.k && this.sameStruct(et, tt))) { const f = e.f; return { t, f: (fr) => copyVal(t, f(fr)) }; }
      throw bad();
    }
    if (tt.k === 'text') throw new PErr(tok.line, tok.col, 'Fișierele nu se atribuie; folosește assign.');
    throw bad();
  }
  sameStruct(a, b) {
    if (a.k !== b.k) return false;
    if (a.k === 'arr') return a.lo === b.lo && a.hi === b.hi && this.sameStruct(baseOf(a.el), baseOf(b.el));
    if (a.k === 'rec') return a === b;
    return a.k === b.k && (a.k !== 'int' || a.bits === b.bits);
  }

  // ── expresii: {t, f(fr), c (constantă)} ──
  expr(n, ctx) {
    const r = this.expr0(n, ctx);
    if (r.c && !r.cv) { const v = r.f(null); return { t: r.t, f: () => v, c: true, cv: true }; }
    return r;
  }
  expr0(n, ctx) {
    const tok = n.tok;
    switch (n.k) {
      case 'lit': {
        const t = n.t === 'int' ? INTX : n.t === 'real' ? T.real : n.t === 'char' ? T.char : n.t === 'nil' ? T.nilT : (this.opts.longStr ? T.ansistring : { k: 'str', name: 'ShortString', max: Infinity });
        const v = n.v;
        return { t, f: () => v, c: true };
      }
      case 'name': case 'index': case 'field':
        return this.designatorExpr(n, ctx);
      case 'fmt': throw new PErr(tok.line, tok.col, 'Formatul „:lățime” se poate folosi doar în write/writeln/str.');
      case 'un': {
        const a = this.expr(n.a, ctx);
        const at = baseOf(a.t);
        if (n.op === 'not') {
          if (at.k === 'bool') { const f = a.f; return { t: T.boolean, f: (fr) => !f(fr), c: a.c }; }
          if (at.k === 'int') { const f = a.f; return { t: INTX, f: (fr) => inot(f(fr)), c: a.c }; }
          throw new PErr(tok.line, tok.col, `„not” se aplică doar la boolean sau întregi, nu la ${tname(a.t)}.`);
        }
        if (!isNum(at)) throw new PErr(tok.line, tok.col, `Semnul „${n.op}” se aplică doar numerelor.`);
        if (n.op === '+') return a;
        const f = a.f;
        if (at.k === 'real') return { t: T.real, f: (fr) => -f(fr), c: a.c };
        return { t: INTX, f: (fr) => ineg(f(fr)), c: a.c };
      }
      case 'bin': return this.binary(n, ctx);
      case 'setlit': {
        const items = n.items.map((it) => ({ lo: this.expr(it.lo, ctx), hi: it.hi ? this.expr(it.hi, ctx) : null }));
        let elT = null;
        for (const it of items) {
          const t = baseOf(it.lo.t);
          if (!isOrd(t)) throw new PErr(tok.line, tok.col, 'Elementele unei mulțimi trebuie să fie ordinale (întregi, caractere).');
          elT = elT || t;
        }
        const ord = (t) => (baseOf(t).k === 'char' ? (v) => v.charCodeAt(0) : baseOf(t).k === 'bool' ? (v) => (v ? 1 : 0) : num);
        const fs = items.map((it) => ({ lo: it.lo.f, hi: it.hi ? it.hi.f : null, o: ord(it.lo.t) }));
        const allC = items.every((it) => it.lo.c && (!it.hi || it.hi.c));
        const t = { k: 'set', el: elT || INTX };
        const build = (fr) => {
          const s = new Set();
          for (const it of fs) {
            const a = it.o(it.lo(fr));
            if (it.hi) { const b = it.o(it.hi(fr)); for (let x = a; x <= b; x++) s.add(x); } else s.add(a);
          }
          return s;
        };
        if (allC) { const sv = build(null); return { t, f: () => new Set(sv), c: false, constSet: sv }; }
        return { t, f: build };
      }
      default: throw new PErr(tok.line, tok.col, 'Expresie necunoscută.');
    }
  }

  designatorExpr(n, ctx) {
    const tok = n.tok;
    if (n.k === 'name') {
      const s = ctx.scope.lookup(n.name);
      if (!s) {
        const b = this.builtinFunc(n, ctx);
        if (b) return b;
        throw new PErr(tok.line, tok.col, `Identificator necunoscut: „${tok.raw}”.` + this.hintUnit(n.name));
      }
      if (s.kind === 'routine') {
        if (!s.isFunc) throw new PErr(tok.line, tok.col, `„${tok.raw}” este o procedură și nu întoarce o valoare.`);
        // ca în fpc: în corpul ei, numele funcției fără paranteze e variabila rezultat
        if (!n.args) for (let sc = ctx.scope; sc; sc = sc.parent) if (sc.owner === s) { const lv = this.lvalue(n, ctx); return { t: lv.t, f: lv.get, lv }; }
        return this.call(s, n.args || [], ctx, tok);
      }
      if (s.kind === 'type') {
        if (n.args && n.args.length === 1) return this.typecast(s.t, this.expr(n.args[0], ctx), tok);
        throw new PErr(tok.line, tok.col, `„${tok.raw}” e un tip, nu o valoare.`);
      }
      if (n.args) throw new PErr(tok.line, tok.col, `„${tok.raw}” nu e o funcție.`);
      if (s.kind === 'const') {
        const v = s.v;
        if (needsCopy(s.t)) return { t: s.t, f: () => copyVal(s.t, v) };
        return { t: s.t, f: () => v, c: true };
      }
    }
    if (n.k === 'index' || n.k === 'field') {
      let root = n; while (root.k !== 'name') root = root.obj;
      const rs = ctx.scope.lookup(root.name);
      if (rs && (rs.kind === 'const' || rs.kind === 'routine') || root.args) return this.rvalueSel(n, ctx);
    }
    const lv = this.lvalue(n, ctx);
    return { t: lv.t, f: lv.get, lv };
  }
  // index/câmp aplicat unei valori care nu e variabilă (constantă, rezultat de funcție): doar citire
  rvalueSel(n, ctx) {
    const tok = n.tok;
    const o = this.expr(n.obj, ctx);
    const ot = baseOf(o.t);
    const of = o.f;
    if (n.k === 'field') {
      if (ot.k !== 'rec') throw new PErr(tok.line, tok.col, `„.${n.name}” se poate folosi doar la un record.`);
      const fd = ot.fields.find((x) => x.name === n.name);
      if (!fd) throw new PErr(tok.line, tok.col, `Recordul nu are câmpul „${n.name}”.`);
      const nm = n.name;
      return { t: fd.t, f: (fr) => of(fr)[nm] };
    }
    const ie = this.expr(n.idx, ctx);
    if (ot.k === 'str' || ot.k === 'char') {
      if (!isInt(ie.t)) throw new PErr(tok.line, tok.col, 'Indicele unui șir trebuie să fie un număr întreg.');
      const ig = ie.f;
      return { t: T.char, f: (fr) => { const str = of(fr); const i = num(ig(fr)); if (i < 1 || i > str.length) throw new RunErr(`indicele ${i} e în afara șirului (lungime ${str.length})`, 201); return str[i - 1]; }, c: o.c && ie.c };
    }
    if (ot.k !== 'arr' && ot.k !== 'openarr') throw new PErr(tok.line, tok.col, 'Se folosesc paranteze pătrate doar la tablouri și șiruri.');
    const ix = this.indexer(ot, ie, tok);
    return { t: ot.el, f: (fr) => { const a = of(fr); return a[ix(fr, a)]; } };
  }
  hintUnit(name) {
    const mathF = ['power', 'max', 'min', 'floor', 'ceil', 'log10', 'log2', 'logn', 'tan', 'arcsin', 'arccos', 'sign', 'intpower'];
    const sysF = ['inttostr', 'strtoint', 'floattostr', 'trim', 'uppercase', 'format', 'strtofloat'];
    if (mathF.includes(name)) return ' Funcția aceasta e în unit-ul math: adaugă „uses math;” după linia program.';
    if (sysF.includes(name)) return ' Funcția aceasta e în unit-ul sysutils: adaugă „uses sysutils;” după linia program.';
    return '';
  }

  typecast(t, e, tok) {
    const tt = baseOf(t), et = baseOf(e.t);
    const f = e.f;
    if (tt.k === 'int') {
      const w = wrapperFor(tt);
      if (et.k === 'int') return { t, f: (fr) => w(f(fr)), c: e.c };
      if (et.k === 'char') return { t, f: (fr) => f(fr).charCodeAt(0), c: e.c };
      if (et.k === 'bool') return { t, f: (fr) => (f(fr) ? 1 : 0), c: e.c };
      if (et.k === 'enum') return { t, f, c: e.c };
    }
    if (tt.k === 'char' && (et.k === 'int' || et.k === 'char')) return { t: T.char, f: et.k === 'char' ? f : (fr) => String.fromCharCode(num(f(fr)) & 255), c: e.c };
    if (tt.k === 'bool' && (et.k === 'int' || et.k === 'bool')) return { t: T.boolean, f: (fr) => !!num(f(fr)), c: e.c };
    if (tt.k === 'real' && isNum(et)) return { t: T.real, f: (fr) => num(f(fr)), c: e.c };
    if (tt.k === 'str' && isStrLike(et)) return { t, f, c: e.c };
    if (tt.k === 'enum' && et.k === 'int') return { t, f: (fr) => num(f(fr)), c: e.c };
    throw new PErr(tok.line, tok.col, `Conversie imposibilă: din ${tname(e.t)} în ${tname(t)}.`);
  }

  binary(n, ctx) {
    const tok = n.tok;
    const op = n.op;
    const a = this.expr(n.a, ctx), b = this.expr(n.b, ctx);
    const at = baseOf(a.t), bt = baseOf(b.t);
    const fa = a.f, fb = b.f;
    const c = a.c && b.c;
    const incompat = () => new PErr(tok.line, tok.col, `Operatorul „${op}” nu merge între ${tname(a.t)} și ${tname(b.t)}.` +
      ((op === '>' || op === '<' || op === '=' || op === '<=' || op === '>=' || op === '<>') && (at.k === 'bool' || bt.k === 'bool') ? ' Pune parantezele: (a > 0) and (b > 0). „and”/„or” se calculează înaintea comparațiilor.' : '') +
      ((op === 'and' || op === 'or') && (at.k !== bt.k) ? ' Pune comparațiile între paranteze: (a > 0) and (b > 0).' : ''));
    if (op === 'in') {
      if (bt.k !== 'set') throw new PErr(tok.line, tok.col, '„in” cere o mulțime în dreapta, de exemplu x in [1..10].');
      if (!isOrd(at)) throw incompat();
      const o = at.k === 'char' ? (v) => v.charCodeAt(0) : at.k === 'bool' ? (v) => (v ? 1 : 0) : num;
      if (b.constSet) { const s = b.constSet; return { t: T.boolean, f: (fr) => s.has(o(fa(fr))) }; }
      return { t: T.boolean, f: (fr) => fb(fr).has(o(fa(fr))) };
    }
    if (at.k === 'set' && bt.k === 'set') {
      switch (op) {
        case '+': return { t: a.t, f: (fr) => { const s = new Set(fa(fr)); for (const x of fb(fr)) s.add(x); return s; } };
        case '-': return { t: a.t, f: (fr) => { const s = new Set(fa(fr)); for (const x of fb(fr)) s.delete(x); return s; } };
        case '*': return { t: a.t, f: (fr) => { const y = fb(fr); const s = new Set(); for (const x of fa(fr)) if (y.has(x)) s.add(x); return s; } };
        case '=': return { t: T.boolean, f: (fr) => { const x = fa(fr), y = fb(fr); if (x.size !== y.size) return false; for (const v of x) if (!y.has(v)) return false; return true; } };
        case '<>': return { t: T.boolean, f: (fr) => { const x = fa(fr), y = fb(fr); if (x.size !== y.size) return true; for (const v of x) if (!y.has(v)) return true; return false; } };
        case '<=': return { t: T.boolean, f: (fr) => { const y = fb(fr); for (const v of fa(fr)) if (!y.has(v)) return false; return true; } };
        case '>=': return { t: T.boolean, f: (fr) => { const x = fa(fr); for (const v of fb(fr)) if (!x.has(v)) return false; return true; } };
        default: throw incompat();
      }
    }
    switch (op) {
      case '+':
        if (at.k === 'int' && bt.k === 'int') return { t: INTX, f: (fr) => iadd(fa(fr), fb(fr)), c };
        if (isNum(at) && isNum(bt)) return { t: T.real, f: (fr) => num(fa(fr)) + num(fb(fr)), c };
        if (isStrLike(at) && isStrLike(bt)) {
          const t = (at.k === 'str' && at.max === Infinity) || (bt.k === 'str' && bt.max === Infinity) ? (this.opts.longStr ? T.ansistring : { k: 'str', name: 'ShortString', max: Infinity }) : { k: 'str', name: 'ShortString', max: Infinity };
          return { t, f: (fr) => fa(fr) + fb(fr), c };
        }
        throw incompat();
      case '-':
        if (at.k === 'int' && bt.k === 'int') return { t: INTX, f: (fr) => isub(fa(fr), fb(fr)), c };
        if (isNum(at) && isNum(bt)) return { t: T.real, f: (fr) => num(fa(fr)) - num(fb(fr)), c };
        throw incompat();
      case '*':
        if (at.k === 'int' && bt.k === 'int') return { t: INTX, f: (fr) => imul(fa(fr), fb(fr)), c };
        if (isNum(at) && isNum(bt)) return { t: T.real, f: (fr) => num(fa(fr)) * num(fb(fr)), c };
        throw incompat();
      case '/':
        if (isNum(at) && isNum(bt)) return { t: T.real, f: (fr) => { const y = num(fb(fr)); if (y === 0) throw new RunErr('împărțire la zero (Runtime error 200)', 200); return num(fa(fr)) / y; }, c };
        throw incompat();
      case 'div': case 'mod':
        if (at.k === 'int' && bt.k === 'int') return { t: INTX, f: op === 'div' ? (fr) => idiv(fa(fr), fb(fr)) : (fr) => imod(fa(fr), fb(fr)), c };
        if (isNum(at) && isNum(bt)) throw new PErr(tok.line, tok.col, `„${op}” lucrează doar cu numere întregi; aici ai ${tname(at.k === 'real' ? a.t : b.t)}.`);
        throw incompat();
      case 'and': case 'or': case 'xor':
        if (at.k === 'bool' && bt.k === 'bool') {
          if (op === 'and') return { t: T.boolean, f: (fr) => fa(fr) && fb(fr), c };
          if (op === 'or') return { t: T.boolean, f: (fr) => fa(fr) || fb(fr), c };
          return { t: T.boolean, f: (fr) => fa(fr) !== fb(fr), c };
        }
        if (at.k === 'int' && bt.k === 'int') return { t: INTX, f: (fr) => ibit(op, fa(fr), fb(fr)), c };
        throw incompat();
      case 'shl': case 'shr':
        if (at.k === 'int' && bt.k === 'int') return { t: INTX, f: op === 'shl' ? (fr) => ishl(fa(fr), fb(fr)) : (fr) => ishr(fa(fr), fb(fr)), c };
        throw incompat();
      case '=': case '<>': case '<': case '>': case '<=': case '>=': {
        let cmpA = fa, cmpB = fb;
        if (at.k === 'int' && bt.k === 'int') { /* number sau bigint, comparabile direct */ }
        else if (isNum(at) && isNum(bt)) { cmpA = (fr) => num(fa(fr)); cmpB = (fr) => num(fb(fr)); }
        else if (isStrLike(at) && isStrLike(bt)) { /* șiruri: comparare lexicografică */ }
        else if (at.k === 'bool' && bt.k === 'bool') { cmpA = (fr) => (fa(fr) ? 1 : 0); cmpB = (fr) => (fb(fr) ? 1 : 0); }
        else if (at.k === 'enum' && bt.k === 'enum' && at === bt) { /* ordinale */ }
        else throw incompat();
        const A = cmpA, B = cmpB;
        switch (op) {
          case '=': return { t: T.boolean, f: (fr) => A(fr) == B(fr), c };
          case '<>': return { t: T.boolean, f: (fr) => A(fr) != B(fr), c };
          case '<': return { t: T.boolean, f: (fr) => A(fr) < B(fr), c };
          case '>': return { t: T.boolean, f: (fr) => A(fr) > B(fr), c };
          case '<=': return { t: T.boolean, f: (fr) => A(fr) <= B(fr), c };
          default: return { t: T.boolean, f: (fr) => A(fr) >= B(fr), c };
        }
      }
      default: throw incompat();
    }
  }

  // ── apeluri de subprograme ──
  call(s, args, ctx, tok) {
    if (args.length !== s.params.length) throw new PErr(tok.line, tok.col, `„${s.name}” are ${s.params.length} parametri, dar l-ai apelat cu ${args.length}.`);
    const prep = s.params.map((p, i) => {
      const a = args[i];
      if (a.k === 'fmt') throw new PErr(a.tok.line, a.tok.col, 'Formatul „:” se folosește doar în write/writeln.');
      if (p.ref) {
        if (p.mode === 'var') {
          let lv;
          try { lv = this.lvalue(a, ctx); } catch (e) { throw new PErr(a.tok.line, a.tok.col, `Parametrul „${p.name}” al lui „${s.name}” e var: trebuie dat o variabilă, nu o expresie.`); }
          if (!this.refCompatible(lv.t, p.t)) throw new PErr(a.tok.line, a.tok.col, `Parametrul var „${p.name}” cere exact tipul ${tname(p.t)}, dar ai dat ${tname(lv.t)}.`);
          return { ref: lv.ref };
        }
        // const de tip structurat: transmis prin referință, fără copiere
        const e = this.expr(a, ctx);
        if (e.lv) return { ref: e.lv.ref };
        const ce = this.coerce(e, p.t, a.tok);
        return { ref: (fr) => { const v = ce.f(fr); return { get: () => v, set: () => {} }; } };
      }
      if (p.t.k === 'openarr') {
        const e = this.expr(a, ctx);
        if (e.t.k !== 'arr' && e.t.k !== 'openarr') throw new PErr(a.tok.line, a.tok.col, 'Aici trebuie un tablou.');
        const f = e.f; const el = p.t.el;
        return { val: (fr) => copyVal({ k: 'arr', el }, f(fr)) };
      }
      const e = this.coerce(this.expr(a, ctx), p.t, a.tok, 'parametru');
      const f = e.f;
      if (needsCopy(p.t)) return { val: (fr) => copyVal(p.t, f(fr)) };
      return { val: f };
    });
    const levelFa = this.frameAt(s.level - 1, ctx.scope.level);
    const np = prep.length;
    const fns = prep.map((x) => (x.ref ? x.ref : x.val));
    const isRef = prep.map((x) => !!x.ref);
    const self = this;
    const invoke = (fr) => {
      const S = fr.S;
      if (++S.depth > S.maxDepth) throw new RunErr('prea multe apeluri unul în altul: depășirea stivei (Runtime error 202). Verifică dacă recursivitatea se oprește.', 202);
      const nf = { v: new Array(s.nvars), up: levelFa(fr), S };
      for (let i = 0; i < np; i++) nf.v[s.params[i].idx] = fns[i](fr);
      for (const it of s.inits) nf.v[it.idx] = it.iv != null ? copyVal(it.t, it.iv) : defaultVal(it.t);
      if (s.isFunc) nf.v[s.resIdx] = defaultVal(s.ret);
      const r = s.body(nf);
      S.depth--;
      if (r && r.halt) throw r.halt;
      return s.isFunc ? nf.v[s.resIdx] : undefined;
    };
    void self;
    return { t: s.isFunc ? s.ret : null, f: invoke };
  }
  refCompatible(a, b) {
    a = baseOf(a); b = baseOf(b);
    if (b.k === 'openarr') return a.k === 'arr' || a.k === 'openarr';
    if (a === b) return true;
    if (a.k === 'int' && b.k === 'int') return a.bits === b.bits && a.signed === b.signed;
    if (a.k === 'str' && b.k === 'str') return true;
    if (a.k === b.k && (a.k === 'real' || a.k === 'bool' || a.k === 'char' || a.k === 'text')) return true;
    if (a.k === 'arr' && b.k === 'arr') return this.sameStruct(a, b);
    return false;
  }

  // ── funcții predefinite (în expresii) ──
  builtinFunc(n, ctx) {
    const tok = n.tok;
    const name = n.name;
    const args = n.args || [];
    const E = (i) => this.expr(args[i], ctx);
    const need = (k) => { if (args.length !== k) throw new PErr(tok.line, tok.col, `„${name}” cere ${k} argument${k === 1 ? '' : 'e'}.`); };
    const needUnit = (u) => { if (!this.uses.has(u)) throw new PErr(tok.line, tok.col, `Identificator necunoscut: „${tok.raw}”. Funcția e în unit-ul ${u}: adaugă „uses ${u};” după linia program.`); };
    const realFn = (fn) => { need(1); const a = E(0); if (!isNum(a.t)) throw new PErr(tok.line, tok.col, `„${name}” cere un număr.`); const f = a.f; return { t: T.real, f: (fr) => fn(num(f(fr))), c: a.c }; };
    switch (name) {
      case 'abs': {
        need(1); const a = E(0); const f = a.f;
        if (baseOf(a.t).k === 'int') return { t: INTX, f: (fr) => { const v = f(fr); return v < 0 ? ineg(v) : v; }, c: a.c };
        if (baseOf(a.t).k === 'real') return { t: T.real, f: (fr) => Math.abs(f(fr)), c: a.c };
        throw new PErr(tok.line, tok.col, '„abs” cere un număr.');
      }
      case 'sqr': {
        need(1); const a = E(0); const f = a.f; const at = baseOf(a.t);
        if (at.k === 'int') {
          if (at.bits === 64 && a.t !== INTX || at === INTX && !a.c && false) return { t: INTX, f: (fr) => { const v = f(fr); return imul(v, v); } };
          if (at.bits >= 64 && a.t !== INTX) return { t: INTX, f: (fr) => { const v = f(fr); return imul(v, v); } };
          // FPC: sqr pe un longint (sau mai mic) dă longint, deci se poate depăși
          const w = wrapperFor(T.longint);
          if (at === INTX) return { t: INTX, f: (fr) => { const v = f(fr); const r = imul(v, v); return (v <= 2147483647 && v >= -2147483648) ? w(r) : r; }, c: a.c };
          return { t: INTX, f: (fr) => { const v = f(fr); return w(imul(v, v)); }, c: a.c };
        }
        if (at.k === 'real') return { t: T.real, f: (fr) => { const v = f(fr); return v * v; }, c: a.c };
        throw new PErr(tok.line, tok.col, '„sqr” cere un număr.');
      }
      case 'sqrt': return realFn((x) => { if (x < 0) throw new RunErr('radical dintr-un număr negativ (Runtime error 207)', 207); return Math.sqrt(x); });
      case 'sin': return realFn(Math.sin);
      case 'cos': return realFn(Math.cos);
      case 'arctan': return realFn(Math.atan);
      case 'exp': return realFn(Math.exp);
      case 'ln': return realFn((x) => { if (x <= 0) throw new RunErr('logaritm dintr-un număr ≤ 0 (Runtime error 207)', 207); return Math.log(x); });
      case 'tan': needUnit('math'); return realFn(Math.tan);
      case 'arcsin': needUnit('math'); return realFn(Math.asin);
      case 'arccos': needUnit('math'); return realFn(Math.acos);
      case 'log10': needUnit('math'); return realFn(Math.log10);
      case 'log2': needUnit('math'); return realFn(Math.log2);
      case 'logn': { needUnit('math'); need(2); const a = E(0), b = E(1); const fa = a.f, fb = b.f; return { t: T.real, f: (fr) => Math.log(num(fb(fr))) / Math.log(num(fa(fr))) }; }
      case 'pi': return { t: T.real, f: () => Math.PI, c: true };
      case 'frac': return realFn((x) => x - Math.trunc(x));
      case 'int': return realFn((x) => Math.trunc(x));
      case 'trunc': case 'round': case 'floor': case 'ceil': {
        if (name === 'floor' || name === 'ceil') needUnit('math');
        need(1); const a = E(0); const f = a.f;
        if (baseOf(a.t).k === 'int') return { t: INTX, f, c: a.c };
        if (baseOf(a.t).k !== 'real') throw new PErr(tok.line, tok.col, `„${name}” cere un număr.`);
        const fn = name === 'trunc' ? Math.trunc : name === 'floor' ? Math.floor : name === 'ceil' ? Math.ceil : roundEven;
        return { t: INTX, f: (fr) => { const x = f(fr); if (!isFinite(x)) throw new RunErr('valoare reală invalidă (Runtime error 207)', 207); const r = fn(x); return Math.abs(r) <= SAFE ? (r === 0 ? 0 : r) : wrap64(BigInt(r)); }, c: a.c };
      }
      case 'power': case 'intpower': {
        needUnit('math'); need(2); const a = E(0), b = E(1); const fa = a.f, fb = b.f;
        return { t: T.real, f: (fr) => Math.pow(num(fa(fr)), num(fb(fr))), c: a.c && b.c };
      }
      case 'max': case 'min': {
        needUnit('math'); need(2); const a = E(0), b = E(1); const fa = a.f, fb = b.f;
        const bothInt = baseOf(a.t).k === 'int' && baseOf(b.t).k === 'int';
        if (!isNum(a.t) || !isNum(b.t)) throw new PErr(tok.line, tok.col, `„${name}” cere numere.`);
        const mx = name === 'max';
        if (bothInt) return { t: INTX, f: (fr) => { const x = fa(fr), y = fb(fr); return mx ? (x > y ? x : y) : (x < y ? x : y); }, c: a.c && b.c };
        return { t: T.real, f: (fr) => { const x = num(fa(fr)), y = num(fb(fr)); return mx ? Math.max(x, y) : Math.min(x, y); }, c: a.c && b.c };
      }
      case 'sign': { needUnit('math'); need(1); const a = E(0); const f = a.f; return { t: INTX, f: (fr) => { const v = num(f(fr)); return v > 0 ? 1 : v < 0 ? -1 : 0; } }; }
      case 'odd': {
        need(1); const a = E(0); if (baseOf(a.t).k !== 'int') throw new PErr(tok.line, tok.col, '„odd” cere un număr întreg.');
        const f = a.f; return { t: T.boolean, f: (fr) => { const v = f(fr); return typeof v === 'number' ? (v % 2 !== 0) : (v % 2n !== 0n); }, c: a.c };
      }
      case 'ord': {
        need(1); const a = E(0); const at = baseOf(a.t); const f = a.f;
        if (at.k === 'char') return { t: INTX, f: (fr) => f(fr).charCodeAt(0), c: a.c };
        if (at.k === 'bool') return { t: INTX, f: (fr) => (f(fr) ? 1 : 0), c: a.c };
        if (at.k === 'int' || at.k === 'enum') return { t: INTX, f, c: a.c };
        throw new PErr(tok.line, tok.col, '„ord” cere un caracter sau o valoare ordinală.');
      }
      case 'chr': {
        need(1); const a = E(0); if (baseOf(a.t).k !== 'int') throw new PErr(tok.line, tok.col, '„chr” cere un număr întreg.');
        const f = a.f; return { t: T.char, f: (fr) => String.fromCharCode(num(f(fr)) & 255), c: a.c };
      }
      case 'succ': case 'pred': {
        need(1); const a = E(0); const at = baseOf(a.t); const f = a.f; const d = name === 'succ' ? 1 : -1;
        if (at.k === 'char') return { t: T.char, f: (fr) => String.fromCharCode((f(fr).charCodeAt(0) + d) & 255), c: a.c };
        if (at.k === 'int') return { t: INTX, f: (fr) => iadd(f(fr), d), c: a.c };
        if (at.k === 'bool') return { t: T.boolean, f: (fr) => !f(fr), c: a.c };
        if (at.k === 'enum') return { t: a.t, f: (fr) => f(fr) + d, c: a.c };
        throw new PErr(tok.line, tok.col, `„${name}” cere o valoare ordinală.`);
      }
      case 'upcase': case 'lowercase': case 'uppercase': case 'lowcase': {
        if (name === 'uppercase') needUnit('sysutils');
        need(1); const a = E(0); const f = a.f; const up = name === 'upcase' || name === 'uppercase';
        const conv = up ? (s) => s.replace(/[a-z]/g, (ch) => ch.toUpperCase()) : (s) => s.replace(/[A-Z]/g, (ch) => ch.toLowerCase());
        if (baseOf(a.t).k === 'char') return { t: T.char, f: (fr) => conv(f(fr)), c: a.c };
        if (baseOf(a.t).k === 'str') return { t: a.t, f: (fr) => conv(f(fr)), c: a.c };
        throw new PErr(tok.line, tok.col, `„${name}” cere un caracter sau un șir.`);
      }
      case 'length': {
        need(1); const a = E(0); const at = baseOf(a.t); const f = a.f;
        if (at.k === 'str' || at.k === 'char') return { t: INTX, f: (fr) => f(fr).length, c: a.c };
        if (at.k === 'arr' || at.k === 'openarr') return { t: INTX, f: (fr) => f(fr).length };
        throw new PErr(tok.line, tok.col, '„length” cere un șir sau un tablou.');
      }
      case 'high': case 'low': {
        need(1);
        const arg = args[0];
        let t = null;
        if (arg.k === 'name' && !arg.args) { const s = ctx.scope.lookup(arg.name); if (s && s.kind === 'type') t = s.t; }
        let e = null;
        if (!t) { e = this.expr(arg, ctx); t = e.t; }
        const hi = name === 'high';
        if (t.k === 'arr') { const v = hi ? t.hi : t.lo; return { t: INTX, f: () => v, c: true }; }
        if (t.k === 'openarr') { const f = e.f; return { t: INTX, f: hi ? (fr) => f(fr).length - 1 : () => 0 }; }
        if (t.k === 'str') { if (hi) { const f = e ? e.f : null; return { t: INTX, f: () => (t.max === Infinity ? 2147483647 : t.max) }; } return { t: INTX, f: () => 1, c: true }; }
        const bt = baseOf(t);
        if (t.k === 'sub') { const v = hi ? t.hi : t.lo; if (bt.k === 'char') return { t: T.char, f: () => String.fromCharCode(v), c: true }; return { t: bt.k === 'int' ? INTX : t, f: () => v, c: true }; }
        if (bt.k === 'int') { const v = normBig(BigInt(hi ? bt.max : bt.min)); return { t: INTX, f: () => v, c: true }; }
        if (bt.k === 'char') { const v = hi ? '\xff' : '\0'; return { t: T.char, f: () => v, c: true }; }
        if (bt.k === 'bool') { return { t: T.boolean, f: () => hi, c: true }; }
        if (bt.k === 'enum') { const v = hi ? bt.names.length - 1 : 0; return { t: bt, f: () => v, c: true }; }
        throw new PErr(tok.line, tok.col, `„${name}” nu se poate aplica aici.`);
      }
      case 'copy': {
        if (args.length !== 3 && args.length !== 2) throw new PErr(tok.line, tok.col, '„copy” cere (șir, poziție, câte).');
        const s = E(0), p = E(1), k = args.length === 3 ? E(2) : null;
        if (!isStrLike(s.t)) throw new PErr(tok.line, tok.col, '„copy” cere un șir ca prim argument.');
        const fs = s.f, fp = p.f, fk = k ? k.f : () => 2147483647;
        return { t: { k: 'str', name: 'ShortString', max: Infinity }, f: (fr) => { const str = fs(fr); let i = num(fp(fr)); let c = num(fk(fr)); if (i < 1) { c += i - 1; i = 1; } if (c <= 0 || i > str.length) return ''; return str.substr(i - 1, c); } };
      }
      case 'pos': {
        need(2); const a = E(0), b = E(1); const fa = a.f, fb = b.f;
        return { t: INTX, f: (fr) => fb(fr).indexOf(fa(fr)) + 1 };
      }
      case 'concat': {
        const es = args.map((x, i) => E(i)); const fs = es.map((e) => e.f);
        return { t: { k: 'str', name: 'ShortString', max: Infinity }, f: (fr) => fs.map((f) => f(fr)).join('') };
      }
      case 'inttostr': {
        needUnit('sysutils'); need(1); const a = E(0); const f = a.f;
        return { t: T.ansistring, f: (fr) => String(f(fr)) };
      }
      case 'strtoint': {
        needUnit('sysutils'); need(1); const a = E(0); const f = a.f;
        return { t: INTX, f: (fr) => { const s = f(fr).trim(); if (!/^[+-]?\d+$/.test(s)) throw new RunErr(`„${s}” nu este un număr întreg valid (EConvertError)`, 217); return normBig(BigInt(s)); } };
      }
      case 'floattostr': {
        needUnit('sysutils'); need(1); const a = E(0); const f = a.f;
        return { t: T.ansistring, f: (fr) => { const v = num(f(fr)); return String(Number(v.toPrecision(15))); } };
      }
      case 'trim': case 'trimleft': case 'trimright': {
        needUnit('sysutils'); need(1); const a = E(0); const f = a.f;
        const fn = name === 'trim' ? (s) => s.replace(/^[\0- ]+|[\0- ]+$/g, '') : name === 'trimleft' ? (s) => s.replace(/^[\0- ]+/, '') : (s) => s.replace(/[\0- ]+$/, '');
        return { t: T.ansistring, f: (fr) => fn(f(fr)) };
      }
      case 'random': {
        if (args.length === 0) return { t: T.real, f: (fr) => fr.S.rand() };
        need(1); const a = E(0); const f = a.f;
        return { t: INTX, f: (fr) => { const nn = num(f(fr)); return nn <= 0 ? 0 : Math.floor(fr.S.rand() * nn); } };
      }
      case 'eof': case 'eoln': case 'seekeof': case 'seekeoln': {
        const fe = args.length ? this.fileArg(args[0], ctx) : null;
        const kind = name;
        return { t: T.boolean, f: (fr) => { const file = fe ? fe(fr) : fr.S.input(); return fr.S.fileTest(file, kind); } };
      }
      case 'sizeof': {
        need(1);
        const arg = args[0];
        let t = null;
        if (arg.k === 'name' && !arg.args) { const s = ctx.scope.lookup(arg.name); if (s && s.kind === 'type') t = s.t; }
        if (!t) t = this.expr(arg, ctx).t;
        const v = sizeOfT(t);
        return { t: INTX, f: () => v, c: true };
      }
      case 'ioresult': return { t: INTX, f: () => 0 };
      case 'readkey': return { t: T.char, f: () => '\r' };
      case 'keypressed': return { t: T.boolean, f: () => false };
      default: return null;
    }
  }
  fileArg(node, ctx) {
    const e = this.expr(node, ctx);
    if (baseOf(e.t).k !== 'text') throw new PErr(node.tok.line, node.tok.col, 'Aici trebuie o variabilă de tip text (fișier).');
    return e.f;
  }

  // ── instrucțiuni: f(fr) -> undefined | cod de control ──
  stmt(n, ctx) {
    if (!n) return () => undefined;
    const tok = n.tok;
    switch (n.k) {
      case 'block': {
        const fs = n.list.map((s) => this.stmt(s, ctx));
        const len = fs.length;
        if (len === 0) return () => undefined;
        if (len === 1) return fs[0];
        return (fr) => { for (let i = 0; i < len; i++) { const r = fs[i](fr); if (r) return r; } return undefined; };
      }
      case 'assign': {
        const lv = this.lvalue(n.target, ctx);
        if (lv.sym && lv.sym.kind === 'var' && lv.sym.isFor) throw new PErr(tok.line, tok.col, 'Nu poți schimba contorul lui for în interiorul ciclului.');
        const e = this.coerce(this.expr(n.value, ctx), lv.t, n.value.tok || tok);
        const set = lv.set, f = e.f;
        return (fr) => { const S = fr.S; S.tk = tok; if (++S.steps > S.max) S.timeout(tok); set(fr, f(fr)); return undefined; };
      }
      case 'if': {
        const c = this.expr(n.cond, ctx);
        if (baseOf(c.t).k !== 'bool') throw new PErr(n.cond.tok.line, n.cond.tok.col, `Condiția lui if trebuie să fie adevărat/fals (boolean), nu ${tname(c.t)}.` + (baseOf(c.t).k === 'int' ? ' Poate ai uitat parantezele: if (a > 0) and (b > 0) then ...' : ''));
        const cf = c.f, th = this.stmt(n.then, ctx), el = n.els ? this.stmt(n.els, ctx) : null;
        if (el) return (fr) => { const S = fr.S; S.tk = tok; if (++S.steps > S.max) S.timeout(tok); return cf(fr) ? th(fr) : el(fr); };
        return (fr) => { const S = fr.S; S.tk = tok; if (++S.steps > S.max) S.timeout(tok); return cf(fr) ? th(fr) : undefined; };
      }
      case 'while': {
        const c = this.expr(n.cond, ctx);
        if (baseOf(c.t).k !== 'bool') throw new PErr(n.cond.tok.line, n.cond.tok.col, `Condiția lui while trebuie să fie boolean, nu ${tname(c.t)}.`);
        const cf = c.f;
        const body = this.stmt(n.body, { ...ctx, loop: ctx.loop + 1 });
        return (fr) => {
          const S = fr.S;
          while (cf(fr)) {
            S.tk = tok; if (++S.steps > S.max) S.timeout(tok);
            const r = body(fr);
            if (r) { if (r === C_BREAK) break; if (r === C_CONT) continue; return r; }
          }
          return undefined;
        };
      }
      case 'repeat': {
        const c = this.expr(n.cond, ctx);
        if (baseOf(c.t).k !== 'bool') throw new PErr(n.cond.tok.line, n.cond.tok.col, `Condiția lui until trebuie să fie boolean, nu ${tname(c.t)}.`);
        const cf = c.f;
        const body = this.stmt({ k: 'block', list: n.list, tok }, { ...ctx, loop: ctx.loop + 1 });
        return (fr) => {
          const S = fr.S;
          do {
            S.tk = tok; if (++S.steps > S.max) S.timeout(tok);
            const r = body(fr);
            if (r) { if (r === C_BREAK) break; if (r === C_CONT) continue; return r; }
          } while (!cf(fr));
          return undefined;
        };
      }
      case 'for': {
        const lv = this.lvalue({ k: 'name', name: n.v.v, tok: n.v }, ctx);
        const vt = baseOf(lv.t);
        if (!isOrd(vt)) throw new PErr(n.v.line, n.v.col, 'Contorul lui for trebuie să fie întreg sau caracter (nu real).');
        if (lv.sym.ref) { /* parametru var: permis */ }
        const from = this.coerce(this.expr(n.from, ctx), lv.t, n.from.tok);
        const to = this.coerce(this.expr(n.to, ctx), lv.t, n.to.tok);
        const sym = lv.sym; const was = sym.isFor; sym.isFor = true;
        const body = this.stmt(n.body, { ...ctx, loop: ctx.loop + 1 });
        sym.isFor = was;
        const set = lv.set, ff = from.f, tf = to.f;
        const down = n.down;
        const isChar = vt.k === 'char', isBool = vt.k === 'bool';
        const toN = isChar ? (v) => v.charCodeAt(0) : isBool ? (v) => (v ? 1 : 0) : num;
        const fromN = isChar ? (k) => String.fromCharCode(k) : isBool ? (k) => k === 1 : (k) => k;
        return (fr) => {
          const S = fr.S;
          const a = toN(ff(fr)), b = toN(tf(fr));
          if (!down) {
            for (let k = a; k <= b; k++) {
              S.tk = tok; if (++S.steps > S.max) S.timeout(tok);
              set(fr, fromN(k));
              const r = body(fr);
              if (r) { if (r === C_BREAK) break; if (r === C_CONT) continue; return r; }
            }
          } else {
            for (let k = a; k >= b; k--) {
              S.tk = tok; if (++S.steps > S.max) S.timeout(tok);
              set(fr, fromN(k));
              const r = body(fr);
              if (r) { if (r === C_BREAK) break; if (r === C_CONT) continue; return r; }
            }
          }
          return undefined;
        };
      }
      case 'case': {
        const sel = this.expr(n.sel, ctx);
        const st = baseOf(sel.t);
        if (!isOrd(st)) throw new PErr(n.sel.tok.line, n.sel.tok.col, `Expresia lui case trebuie să fie întreagă sau caracter, nu ${tname(sel.t)}.`);
        const o = st.k === 'char' ? (v) => v.charCodeAt(0) : st.k === 'bool' ? (v) => (v ? 1 : 0) : num;
        const map = new Map();
        const ranges = [];
        const arms = n.arms.map((arm, ai) => {
          for (const lb of arm.labels) {
            const lo = this.expr(lb.lo, ctx);
            if (!lo.c) throw new PErr(lb.lo.tok.line, lb.lo.tok.col, 'Valorile din case trebuie să fie constante.');
            const lt = baseOf(lo.t);
            if ((st.k === 'char') !== (lt.k === 'char')) throw new PErr(lb.lo.tok.line, lb.lo.tok.col, `Valoarea din case are tipul ${tname(lo.t)}, dar expresia are tipul ${tname(sel.t)}.`);
            const lov = o(lo.f(null));
            if (lb.hi) { const hi = this.expr(lb.hi, ctx); ranges.push({ lo: lov, hi: o(hi.f(null)), ai }); }
            else { if (map.has(lov)) throw new PErr(lb.lo.tok.line, lb.lo.tok.col, 'Aceeași valoare apare de două ori în case.'); map.set(lov, ai); }
          }
          return this.stmt(arm.st, ctx);
        });
        const els = n.els ? this.stmt(n.els, ctx) : null;
        const sf = sel.f;
        return (fr) => {
          const S = fr.S; S.tk = tok; if (++S.steps > S.max) S.timeout(tok);
          const v = o(sf(fr));
          let ai = map.get(v);
          if (ai === undefined) for (const r of ranges) if (v >= r.lo && v <= r.hi) { ai = r.ai; break; }
          if (ai !== undefined) return arms[ai](fr);
          return els ? els(fr) : undefined;
        };
      }
      case 'callstmt': return this.callStmt(n.call, ctx);
      default: throw new PErr(tok.line, tok.col, 'Instrucțiune necunoscută.');
    }
  }

  callStmt(node, ctx) {
    const tok = node.tok;
    if (node.k !== 'name') {
      throw new PErr(tok.line, tok.col, 'Instrucțiune incompletă: o expresie singură nu face nimic. Poate ai uitat „:=”?');
    }
    const s = ctx.scope.lookup(node.name);
    const args = node.args || [];
    const step = (f) => (fr) => { const S = fr.S; S.tk = tok; if (++S.steps > S.max) S.timeout(tok); return f(fr); };
    if (s && s.kind === 'routine') {
      const c = this.call(s, args, ctx, tok);
      const f = c.f;
      return step((fr) => { f(fr); return undefined; });
    }
    if (s) {
      if (s.kind === 'var' && args.length === 0) throw new PErr(tok.line, tok.col, `„${tok.raw}” singur nu face nimic. Poate ai uitat „:=”?`);
      throw new PErr(tok.line, tok.col, `„${tok.raw}” nu este o procedură.`);
    }
    const name = node.name;
    const E = (i) => this.expr(args[i], ctx);
    const L = (i) => this.lvalue(args[i], ctx);
    const need = (k) => { if (args.length !== k) throw new PErr(tok.line, tok.col, `„${name}” cere ${k} argument${k === 1 ? '' : 'e'}.`); };
    switch (name) {
      case 'write': case 'writeln': return step(this.writeStmt(args, ctx, name === 'writeln', tok));
      case 'read': case 'readln': return step(this.readStmt(args, ctx, name === 'readln', tok));
      case 'inc': case 'dec': {
        if (args.length < 1 || args.length > 2) throw new PErr(tok.line, tok.col, `„${name}” cere (variabilă) sau (variabilă, pas).`);
        const lv = L(0); const t = baseOf(lv.t);
        const d = args.length === 2 ? this.expr(args[1], ctx) : { f: () => 1, t: INTX };
        if (!isInt(d.t)) throw new PErr(tok.line, tok.col, `Pasul lui ${name} trebuie să fie întreg.`);
        const df = d.f; const g = lv.get, st = lv.set; const sg = name === 'inc' ? 1 : -1;
        if (t.k === 'int') { const w = wrapperFor(t); return step((fr) => { st(fr, w(sg > 0 ? iadd(g(fr), df(fr)) : isub(g(fr), df(fr)))); return undefined; }); }
        if (t.k === 'char') return step((fr) => { st(fr, String.fromCharCode((g(fr).charCodeAt(0) + sg * num(df(fr))) & 255)); return undefined; });
        if (t.k === 'enum') return step((fr) => { st(fr, g(fr) + sg * num(df(fr))); return undefined; });
        throw new PErr(tok.line, tok.col, `„${name}” merge doar cu variabile întregi sau caractere.`);
      }
      case 'break': if (!ctx.loop) throw new PErr(tok.line, tok.col, '„break” se poate folosi doar într-un ciclu.'); return () => C_BREAK;
      case 'continue': if (!ctx.loop) throw new PErr(tok.line, tok.col, '„continue” se poate folosi doar într-un ciclu.'); return () => C_CONT;
      case 'exit': {
        if (args.length === 1) {
          if (!ctx.func || !ctx.func.isFunc) throw new PErr(tok.line, tok.col, '„exit(valoare)” se poate folosi doar într-o funcție.');
          const e = this.coerce(this.expr(args[0], ctx), ctx.func.ret, tok); const idx = ctx.func.resIdx; const f = e.f;
          return (fr) => { fr.v[idx] = f(fr); return C_EXIT; };
        }
        if (!ctx.func) return () => { throw new HaltSig(0); };
        return () => C_EXIT;
      }
      case 'halt': {
        const e = args.length ? this.expr(args[0], ctx) : null; const f = e ? e.f : () => 0;
        return (fr) => { throw new HaltSig(num(f(fr))); };
      }
      case 'assign': {
        need(2); const fe = this.fileArg(args[0], ctx); const ne = E(1); const nf = ne.f;
        if (!isStrLike(ne.t)) throw new PErr(tok.line, tok.col, 'Numele fișierului trebuie să fie un șir, de exemplu assign(f, \'DATE.IN\').');
        return step((fr) => { const file = fe(fr); file.name = nf(fr); file.mode = 0; return undefined; });
      }
      case 'reset': case 'rewrite': case 'append': {
        need(1); const fe = this.fileArg(args[0], ctx);
        return step((fr) => { fr.S.openFile(fe(fr), name); return undefined; });
      }
      case 'close': case 'closefile': {
        need(1); const fe = this.fileArg(args[0], ctx);
        return step((fr) => { fr.S.closeFile(fe(fr)); return undefined; });
      }
      case 'flush': return () => undefined;
      case 'str': {
        if (args.length !== 2) throw new PErr(tok.line, tok.col, '„str” cere (număr, șir).');
        const a = args[0];
        let e, w = null, d = null;
        if (a.k === 'fmt') { e = this.expr(a.e, ctx); w = this.expr(a.w, ctx).f; d = a.d ? this.expr(a.d, ctx).f : null; } else e = this.expr(a, ctx);
        const lv = L(1); if (baseOf(lv.t).k !== 'str') throw new PErr(tok.line, tok.col, 'Al doilea argument al lui str trebuie să fie o variabilă string.');
        const t = e.t, f = e.f, st = lv.set;
        return step((fr) => { st(fr, valStr(t, f(fr), w ? w(fr) : null, d ? d(fr) : null)); return undefined; });
      }
      case 'val': {
        need(3); const s = E(0); const lv = L(1); const code = L(2);
        const t = baseOf(lv.t); const fs = s.f, st = lv.set, cs = code.set; const w = wrapperFor(t);
        return step((fr) => {
          const str = fs(fr);
          const trimmed = str.replace(/^\s+/, '');
          let m;
          if (t.k === 'int') m = /^[+-]?\d+/.exec(trimmed); else m = /^[+-]?(\d+\.?\d*([eE][+-]?\d+)?|\.\d+)/.exec(trimmed);
          if (!m || m[0].length !== trimmed.length) { cs(fr, (str.length - trimmed.length) + (m ? m[0].length : 0) + 1); return undefined; }
          st(fr, t.k === 'int' ? w(normBig(BigInt(m[0]))) : parseFloat(m[0])); cs(fr, 0); return undefined;
        });
      }
      case 'delete': {
        need(3); const lv = L(0); const p = E(1), k = E(2); const g = lv.get, st = lv.set, fp = p.f, fk = k.f;
        return step((fr) => { const s = g(fr); const i = num(fp(fr)), c = num(fk(fr)); if (i >= 1 && i <= s.length && c > 0) st(fr, s.slice(0, i - 1) + s.slice(i - 1 + c)); return undefined; });
      }
      case 'insert': {
        need(3); const src = E(0); const lv = L(1); const p = E(2); const fs = src.f, g = lv.get, fp = p.f; const max = baseOf(lv.t).max;
        const st = lv.set;
        return step((fr) => { const s = g(fr); let i = num(fp(fr)); if (i < 1) i = 1; if (i > s.length + 1) i = s.length + 1; let r = s.slice(0, i - 1) + fs(fr) + s.slice(i - 1); if (r.length > max) r = r.slice(0, max); st(fr, r); return undefined; });
      }
      case 'setlength': {
        need(2); const lv = L(0); const k = E(1); const g = lv.get, st = lv.set, fk = k.f;
        if (baseOf(lv.t).k !== 'str') throw new PErr(tok.line, tok.col, '„setlength” merge aici doar pentru șiruri (tablourile dinamice nu sunt acceptate).');
        return step((fr) => { const s = g(fr); const nn = num(fk(fr)); st(fr, s.length >= nn ? s.slice(0, nn) : s + '\0'.repeat(nn - s.length)); return undefined; });
      }
      case 'fillchar': {
        need(3); const lv = L(0); const v = E(2); const fv = v.f; const st = lv.set; const t = lv.t;
        const fill = (tt, x) => {
          tt = baseOf(tt);
          if (tt.k === 'arr') { const a = new Array(tt.len); for (let i = 0; i < tt.len; i++) a[i] = fill(tt.el, x); return a; }
          if (tt.k === 'int') { if (x === 0) return 0; let r = 0; const nb = tt.bits / 8; for (let i = 0; i < nb; i++) r = r * 256 + (x & 255); return wrapperFor(tt)(r); }
          if (tt.k === 'bool') return x !== 0;
          if (tt.k === 'char') return String.fromCharCode(x & 255);
          if (tt.k === 'real') return 0;
          if (tt.k === 'rec') { const o = {}; for (const f of tt.fields) o[f.name] = fill(f.t, x); return o; }
          return defaultVal(tt);
        };
        return step((fr) => { let x = fv(fr); x = typeof x === 'boolean' ? (x ? 1 : 0) : typeof x === 'string' ? x.charCodeAt(0) : num(x); st(fr, fill(t, x)); return undefined; });
      }
      case 'include': case 'exclude': {
        need(2); const lv = L(0); const e = E(1); const g = lv.get; const f = e.f; const o = baseOf(e.t).k === 'char' ? (v) => v.charCodeAt(0) : num;
        return step((fr) => { const s = g(fr); if (name === 'include') s.add(o(f(fr))); else s.delete(o(f(fr))); return undefined; });
      }
      case 'randomize': return step((fr) => { fr.S.seed(Date.now()); return undefined; });
      case 'clrscr': case 'delay': case 'gotoxy': case 'textcolor': case 'textbackground': case 'cursoroff': case 'cursoron': case 'sound': case 'nosound': case 'clreol':
        return () => undefined;
      default: {
        const b = this.builtinFunc(node, ctx);
        if (b) { const f = b.f; return step((fr) => { f(fr); return undefined; }); }
        throw new PErr(tok.line, tok.col, `Identificator necunoscut: „${tok.raw}”.` + this.hintUnit(name));
      }
    }
  }

  writeStmt(args, ctx, ln, tok) {
    let fileF = null;
    let start = 0;
    if (args.length && args[0].k !== 'fmt') {
      const first = args[0];
      // primul argument e fișier?
      let isFile = false;
      if (first.k === 'name' && !first.args) { const s = ctx.scope.lookup(first.name); if (s && s.kind === 'var' && baseOf(s.t).k === 'text') isFile = true; }
      if (isFile) { fileF = this.fileArg(first, ctx); start = 1; }
    }
    const items = args.slice(start).map((a) => {
      let e, w = null, d = null;
      if (a.k === 'fmt') {
        e = this.expr(a.e, ctx); const we = this.expr(a.w, ctx); if (!isInt(we.t)) throw new PErr(a.tok.line, a.tok.col, 'Lățimea din „:” trebuie să fie un număr întreg.'); w = we.f;
        if (a.d) { const de = this.expr(a.d, ctx); if (!isInt(de.t)) throw new PErr(a.tok.line, a.tok.col, 'Numărul de zecimale trebuie să fie întreg.'); if (baseOf(e.t).k !== 'real' && baseOf(e.t).k !== 'int') throw new PErr(a.tok.line, a.tok.col, 'Formatul „:lățime:zecimale” se folosește doar la numere reale.'); d = de.f; }
      } else e = this.expr(a, ctx);
      const t = baseOf(e.t);
      if (!['int', 'real', 'bool', 'char', 'str', 'enum'].includes(t.k)) throw new PErr(a.tok.line, a.tok.col, `Nu se poate afișa direct o valoare de tipul ${tname(e.t)}.` + (t.k === 'arr' ? ' Afișează elementele unul câte unul, cu un for.' : ''));
      let tt = e.t;
      if (d && t.k === 'int') tt = T.real;
      const f = e.f;
      return (fr) => valStr(tt, f(fr), w ? w(fr) : null, d ? d(fr) : null);
    });
    const n = items.length;
    return (fr) => {
      let s = '';
      for (let i = 0; i < n; i++) s += items[i](fr);
      if (ln) s += '\n';
      fr.S.write(fileF ? fileF(fr) : null, s);
      return undefined;
    };
  }

  readStmt(args, ctx, ln, tok) {
    let fileF = null;
    let start = 0;
    if (args.length) {
      const first = args[0];
      if (first.k === 'name' && !first.args) { const s = ctx.scope.lookup(first.name); if (s && s.kind === 'var' && baseOf(s.t).k === 'text') { fileF = this.fileArg(first, ctx); start = 1; } }
    }
    const items = args.slice(start).map((a) => {
      if (a.k === 'fmt') throw new PErr(a.tok.line, a.tok.col, 'La citire nu se folosește formatul „:”.');
      let lv;
      try { lv = this.lvalue(a, ctx); } catch (e) { if (e instanceof PErr && !/necunoscut|nedeclarat|nu e declarat/i.test(e.message)) throw new PErr(a.tok.line, a.tok.col, 'read/readln cer variabile, nu expresii.'); throw e; }
      const t = baseOf(lv.t);
      const st = lv.set;
      if (t.k === 'int') { const w = wrapperFor(t); return (fr, file) => st(fr, w(fr.S.readInt(file))); }
      if (t.k === 'real') return (fr, file) => st(fr, fr.S.readReal(file));
      if (t.k === 'char') return (fr, file) => st(fr, fr.S.readChar(file));
      if (t.k === 'str') { const max = t.max; return (fr, file) => { let s = fr.S.readStr(file); if (s.length > max) s = s.slice(0, max); st(fr, s); }; }
      throw new PErr(a.tok.line, a.tok.col, `Nu se poate citi direct o valoare de tipul ${tname(lv.t)}.` + (t.k === 'bool' ? ' Citește un număr și transformă-l.' : t.k === 'arr' ? ' Citește elementele unul câte unul.' : ''));
    });
    const n = items.length;
    return (fr) => {
      const S = fr.S;
      const file = fileF ? fileF(fr) : S.input();
      S.checkReadable(file);
      for (let i = 0; i < n; i++) items[i](fr, file);
      if (ln) S.readLine(file);
      return undefined;
    };
  }
}

function roundEven(x) {
  const r = Math.round(x);
  if (Math.abs(x % 1) === 0.5) return 2 * Math.round(x / 2);
  return r;
}
function sizeOfT(t) {
  t = baseOf(t);
  switch (t.k) {
    case 'int': return t.bits / 8;
    case 'real': return 8;
    case 'bool': case 'char': return 1;
    case 'str': return t.max === Infinity ? 8 : t.max + 1;
    case 'arr': return t.len * sizeOfT(t.el);
    case 'rec': return t.fields.reduce((s, f) => s + sizeOfT(f.t), 0);
    case 'set': return 32;
    default: return 8;
  }
}

// ───────────────────────────── Execuție ─────────────────────────────

const TEXT_BUF = 256; // FPC: fără close, rămâne în fișier doar ce s-a golit din tamponul de 256 de octeți

class Machine {
  constructor(opts) {
    this.max = opts.maxSteps || 5_000_000;
    this.steps = 0;
    this.depth = 0;
    this.maxDepth = opts.maxDepth || 4000;
    this.stdout = '';
    this.files = new Map(); // nume (litere mici) -> {name, content}
    for (const [k, v] of Object.entries(opts.files || {})) this.files.set(k.toLowerCase(), { name: k, content: String(v).replace(/\r/g, '') });
    this.stdinFile = { name: '', mode: 1, buf: String(opts.stdin || '').replace(/\r/g, ''), pos: 0, out: '', std: true };
    this.stdoutFile = { name: '', mode: 2, buf: '', pos: 0, out: '', std: true };
    this.inputVar = null; this.outputVar = null;
    this.open = new Set();
    this._seed = 12345;
  }
  seed(s) { this._seed = (s >>> 0) || 1; }
  rand() { // xorshift32
    let x = this._seed; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; this._seed = x; return x / 4294967296;
  }
  timeout(tok) { const e = new TimeErr('timp'); e.line = tok ? tok.line : 0; throw e; }
  input() { const v = this.inputVar; return v && v.mode ? v : this.stdinFile; }
  write(file, s) {
    if (file === null) { const o = this.outputVar; file = o && o.mode ? o : this.stdoutFile; }
    if (file === this.stdoutFile || (file.std && file.mode === 2)) { this.stdout += s; if (this.stdout.length > 4_000_000) throw new RunErr('programul a afișat prea mult text (peste 4 MB)', 101); return; }
    if (file.mode !== 2) {
      if (file.mode === 1) throw new RunErr(`fișierul „${file.name}” e deschis pentru citire, nu poți scrie în el (Runtime error 105)`, 105);
      throw new RunErr(`fișierul nu e deschis pentru scriere: lipsește rewrite (Runtime error 103)`, 103);
    }
    file.out += s;
    if (file.out.length > 4_000_000) throw new RunErr('programul a scris prea mult în fișier (peste 4 MB)', 101);
  }
  checkReadable(file) {
    if (file.mode !== 1) {
      if (file.mode === 2) throw new RunErr(`fișierul „${file.name}” e deschis pentru scriere, nu poți citi din el (Runtime error 104)`, 104);
      throw new RunErr('fișierul nu e deschis pentru citire: lipsește reset (Runtime error 103)', 103);
    }
  }
  openFile(file, how) {
    if (file.name === null) throw new RunErr('fișierul nu are nume: lipsește assign (Runtime error 102)', 102);
    if (file.mode) this.closeFile(file);
    const key = file.name.toLowerCase();
    if (file.name === '') { // assign(f, '') = tastatura / ecranul
      if (how === 'reset') { file.mode = 1; file.buf = this.stdinFile.buf; file.pos = this.stdinFile.pos; file.std = true; file.stdin = true; }
      else { file.mode = 2; file.std = true; }
      return;
    }
    if (how === 'reset') {
      const f = this.files.get(key);
      if (!f) throw new RunErr(`fișierul „${file.name}” nu există (Runtime error 2). Verifică numele din assign.`, 2);
      file.mode = 1; file.buf = f.content; file.pos = 0;
    } else {
      file.mode = 2; file.out = '';
      if (how === 'append') { const f = this.files.get(key); file.out = f ? f.content : ''; }
      this.files.set(key, { name: file.name, content: '' }); // rewrite golește fișierul imediat
      file.flushed = 0;
      this.open.add(file);
    }
    if (file.std) file.std = false;
    if (this === null) return;
  }
  closeFile(file) {
    if (!file.mode) throw new RunErr('fișierul nu e deschis (Runtime error 103)', 103);
    if (file.mode === 2 && !file.std) {
      this.files.set(file.name.toLowerCase(), { name: file.name, content: file.out });
      this.open.delete(file);
    }
    if (file.stdin) { this.stdinFile.pos = file.pos; }
    file.mode = 0;
  }
  finish() {
    // fișierele neînchise: rămâne doar ce a încăput în tampoane pline (ca la Free Pascal)
    for (const file of this.open) {
      const keep = Math.floor(file.out.length / TEXT_BUF) * TEXT_BUF;
      this.files.set(file.name.toLowerCase(), { name: file.name, content: file.out.slice(0, keep) });
    }
    this.open.clear();
  }
  // ── citire ──
  skipWs(f) { const b = f.buf; let p = f.pos; while (p < b.length) { const c = b.charCodeAt(p); if (c === 32 || c === 10 || c === 9 || c === 13 || c === 12) p++; else break; } f.pos = p; }
  token(f) {
    this.skipWs(f);
    const b = f.buf; let p = f.pos; const s = p;
    while (p < b.length) { const c = b.charCodeAt(p); if (c === 32 || c === 10 || c === 9 || c === 13 || c === 12) break; p++; }
    f.pos = p;
    return b.slice(s, p);
  }
  readInt(f) {
    const t = this.token(f);
    if (t === '') return 0;
    if (!/^[+-]?(\d+|\$[0-9a-fA-F]+)$/.test(t)) throw new RunErr(`la citire s-a găsit „${t.slice(0, 20)}”, care nu e un număr întreg (Runtime error 106)`, 106);
    let b;
    if (t.includes('$')) { const neg = t[0] === '-'; b = BigInt('0x' + t.replace(/^[+-]?\$/, '')); if (neg) b = -b; } else b = BigInt(t);
    return wrap64(b);
  }
  readReal(f) {
    const t = this.token(f);
    if (t === '') return 0;
    if (!/^[+-]?(\d+\.?\d*([eE][+-]?\d+)?|\.\d+([eE][+-]?\d+)?)$/.test(t)) throw new RunErr(`la citire s-a găsit „${t.slice(0, 20)}”, care nu e un număr (Runtime error 106)`, 106);
    return parseFloat(t);
  }
  readChar(f) {
    if (f.pos >= f.buf.length) return '\x1a';
    return f.buf[f.pos++];
  }
  readStr(f) {
    const b = f.buf; let p = f.pos;
    let e = b.indexOf('\n', p); if (e < 0) e = b.length;
    f.pos = e;
    return b.slice(p, e);
  }
  readLine(f) {
    const b = f.buf;
    const e = b.indexOf('\n', f.pos);
    f.pos = e < 0 ? b.length : e + 1;
  }
  fileTest(f, kind) {
    if (kind === 'eof' || kind === 'seekeof') {
      if (f.mode === 2) return true;
      if (f.mode !== 1) throw new RunErr('fișierul nu e deschis pentru citire (Runtime error 103)', 103);
      if (kind === 'seekeof') this.skipWs(f);
      return f.pos >= f.buf.length;
    }
    if (f.mode !== 1) throw new RunErr('fișierul nu e deschis pentru citire (Runtime error 103)', 103);
    if (kind === 'seekeoln') { const b = f.buf; while (f.pos < b.length && (b[f.pos] === ' ' || b[f.pos] === '\t')) f.pos++; }
    return f.pos >= f.buf.length || f.buf[f.pos] === '\n';
  }
}

// ───────────────────────────── API ─────────────────────────────

export function compile(source) {
  try {
    const program = compileProgram(String(source).replace(/\r\n?/g, '\n'));
    return { ok: true, program };
  } catch (e) {
    if (e instanceof PErr) return { ok: false, error: { line: e.line, col: e.col, message: e.message } };
    if (e instanceof RangeError) return { ok: false, error: { line: 0, col: 0, message: 'Programul e prea complicat pentru compilator (prea multe niveluri).' } };
    return { ok: false, error: { line: 0, col: 0, message: 'Eroare internă a compilatorului: ' + (e && e.message) } };
  }
}

export function run(program, opts = {}) {
  const S = new Machine(opts);
  const fr = { v: new Array(program.nvars), up: null, S };
  // input/output standard
  const inputVar = newTextFile(); inputVar.mode = 0;
  const outputVar = newTextFile(); outputVar.mode = 0;
  fr.v[0] = inputVar; fr.v[1] = outputVar;
  S.inputVar = inputVar; S.outputVar = outputVar;
  for (const it of program.inits) fr.v[it.idx] = it.iv != null ? copyVal(it.t, it.iv) : defaultVal(it.t);
  let status = 'ok', error = null, exitCode = 0;
  try {
    program.body(fr);
  } catch (e) {
    if (e instanceof HaltSig) { exitCode = e.code; }
    else if (e instanceof TimeErr) { status = 'timp'; error = { line: e.line, message: 'Timp depășit: programul a făcut prea mulți pași (poate un ciclu care nu se oprește).' }; }
    else if (e instanceof RunErr) { status = 'eroare'; exitCode = e.code; error = { line: S.tk ? S.tk.line : 0, message: 'Eroare la rulare: ' + e.message }; }
    else if (e instanceof RangeError) { status = 'eroare'; exitCode = 202; error = { line: 0, message: 'Eroare la rulare: depășirea stivei (Runtime error 202). Verifică dacă recursivitatea se oprește.' }; }
    else { status = 'eroare'; error = { line: 0, message: 'Eroare internă a interpretorului: ' + (e && e.message) }; }
  }
  S.finish();
  const files = {};
  for (const f of S.files.values()) files[f.name] = f.content;
  return { status, stdout: S.stdout, files, error, steps: S.steps, exitCode };
}

export const _intern = { fixedStr, sciStr, roundEven };
