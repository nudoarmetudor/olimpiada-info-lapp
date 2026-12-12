// #/problema/<id> : enunțul, editorul gol, rularea pe exemple, trimiterea pe 100 de teste.
import * as date from '../date.js';
import * as stocare from '../stocare.js';
import { markdown, coloreaza } from '../markdown.js';
import { creeazaEditor } from '../editor.js';
import { ruleaza, evalueaza, opresteTot, decripteaza, intrareTest, iesireDin, normalizeaza } from '../rulare.js';
import { h, pre, caseta, textEroareCompilare, textEroareRulare, formatData } from '../ui.js';

const MAX_ISTORIC = 50;

export async function vedereProblema(id) {
  const [etape, P] = await Promise.all([date.etape(), date.problema(id)]);
  const arhiva = date.eArhiva(id);
  const etapa = etape.find((e) => e.key === P.etapa);
  const ordine = date.ordine(etape);
  const poz = ordine.findIndex((p) => p.id === id);
  const deblocare = date.stareDeblocare(id, etape);

  const firimituri = h('nav', { class: 'firimituri', 'aria-label': 'Unde ești' }, h('a', { href: '#/' }, 'Acasă'), ' / ',
    arhiva ? h('a', { href: '#/arhiva' }, 'Arhivă') : h('a', { href: `#/etapa/${P.etapa}` }, `Etapa ${etapa?.nr ?? ''}: ${etapa?.titlu ?? ''}`));

  if (!deblocare.deschis) {
    return {
      titlu: P.titlu,
      el: h('div', { class: 'problema' }, firimituri, h('h1', {}, P.titlu),
        caseta('atentie', deblocare.motiv, ' ', h('a', { href: deblocare.link }, 'Mergi acolo'))),
    };
  }

  const f = P.fisiere;
  const enunt = h('article', { class: 'enunt' });
  if (arhiva && P.sursa) enunt.append(sursaArhiva(P));
  enunt.append(h('div', { class: 'text', html: markdown(P.enunt) }));
  if (f) {
    enunt.append(caseta('info', 'Programul citește din fișierul ', h('code', {}, f.in), ' și scrie în fișierul ', h('code', {}, f.out),
      '. Nu citește de la tastatură și nu scrie pe ecran.'));
  }
  enunt.append(h('h2', {}, 'Intrare'), h('div', { class: 'text', html: markdown(P.intrare) }));
  enunt.append(h('h2', {}, 'Ieșire'), h('div', { class: 'text', html: markdown(P.iesire) }));
  if (P.restrictii) enunt.append(h('h2', {}, 'Restricții'), h('div', { class: 'text', html: markdown(P.restrictii) }));
  enunt.append(h('h2', {}, P.exemple.length > 1 ? 'Exemple' : 'Exemplu'));
  P.exemple.forEach((ex, i) => {
    enunt.append(h('div', { class: 'exemplu' },
      P.exemple.length > 1 ? h('div', { class: 'exemplu-nr' }, `Exemplul ${i + 1}`) : null,
      h('div', { class: 'exemplu-col' },
        h('div', {}, h('div', { class: 'eticheta' }, f ? f.in : 'Intrare'), pre(ex.in, 'intrare')),
        h('div', {}, h('div', { class: 'eticheta' }, f ? f.out : 'Ieșire'), pre(ex.out, 'intrare')))));
  });

  // Editorul: mereu gol la început; codul salvat e doar al elevului.
  const s0 = stocare.problema(id);
  const gazdaEditor = h('div');
  const editor = creeazaEditor(gazdaEditor, {
    valoare: s0.cod || '',
    eticheta: 'Programul tău',
    laSchimbare: (v) => stocare.seteazaProblema(id, { cod: v }, false),
  });

  const fisierPas = h('input', { type: 'file', accept: '.pas,.pp,.txt,text/plain', class: 'ascuns', id: `fis-${id}` });
  fisierPas.addEventListener('change', async () => {
    const fil = fisierPas.files?.[0];
    if (!fil) return;
    if (fil.size > 200_000) { rezultat.replaceChildren(caseta('eroare', 'Fișierul e prea mare pentru un program Pascal.')); return; }
    const text = await fil.text();
    if (editor.valoare.trim() && !confirmaInlocuire()) { fisierPas.value = ''; return; }
    editor.valoare = text.replace(/\r\n?/g, '\n');
    fisierPas.value = '';
    rezultat.replaceChildren(caseta('info', `Am încărcat ${fil.name}.`));
  });

  const rezultat = h('div', { class: 'rezultat', 'aria-live': 'polite' });
  const btnRuleaza = h('button', { class: 'buton', type: 'button', onclick: () => ruleazaExemple() }, 'Rulează pe exemple');
  const btnTrimite = h('button', { class: 'buton buton-principal', type: 'button', onclick: () => trimite() }, 'Trimite');
  const istoric = h('section', { class: 'istoric', 'aria-labelledby': `ist-${id}` });
  const solutie = h('div', { class: 'solutie' });
  const urmator = h('div', { class: 'urmator' });

  function ocupat(da) {
    btnRuleaza.disabled = da;
    btnTrimite.disabled = da;
  }

  function cod() {
    const c = editor.valoare;
    if (!c.trim()) {
      rezultat.replaceChildren(caseta('atentie', 'Editorul e gol. Scrie programul tău, de la program (sau begin) până la end.'));
      editor.focus();
      return null;
    }
    editor.marcheaza(0);
    return c;
  }

  async function ruleazaExemple() {
    const c = cod();
    if (c == null) return;
    ocupat(true);
    rezultat.replaceChildren(h('p', { class: 'mic' }, 'Rulează pe exemple...'));
    try {
      const r = await ruleaza(c, P.exemple.map((ex) => intrareTest(P, ex.in)));
      if (r.oprit) return;
      if (r.compileError) {
        rezultat.replaceChildren(caseta('eroare', textEroareCompilare(r.compileError)));
        editor.marcheaza(r.compileError.line);
        return;
      }
      const parti = [];
      let toateBune = true;
      r.results.forEach((res, i) => {
        const ex = P.exemple[i];
        const obt = iesireDin(P, res);
        const bun = obt != null && normalizeaza(obt) === normalizeaza(ex.out);
        if (!bun) toateBune = false;
        const bloc = h('div', { class: `comparatie ${bun ? 'bun' : 'rau'}` },
          h('div', { class: 'comparatie-cap' }, `${P.exemple.length > 1 ? `Exemplul ${i + 1}: ` : ''}${bun ? 'la fel ca rezultatul așteptat' : 'diferit de rezultatul așteptat'}`),
          h('div', { class: 'exemplu-col' },
            h('div', {}, h('div', { class: 'eticheta' }, 'Trebuia'), pre(ex.out)),
            h('div', {}, h('div', { class: 'eticheta' }, 'Programul tău'),
              obt != null ? pre(obt) : f && res?.status === 'ok' ? caseta('eroare', `Programul nu a creat fișierul ${f.out}.`) : pre(res?.stdout || ''))));
        const err = textEroareRulare(res);
        if (err) { bloc.append(caseta('eroare', err)); editor.marcheaza(res.error?.line); }
        if (f && res?.stdout) bloc.append(h('div', { class: 'eticheta' }, 'Pe ecran (nu se punctează):'), pre(res.stdout));
        if (f && res?.status === 'ok' && obt == null) {
          const alte = Object.keys(res.files || {}).filter((n) => n.toUpperCase() !== f.in.toUpperCase());
          if (alte.length) bloc.append(h('p', { class: 'mic' }, `Fișiere create: ${alte.join(', ')}. Numele trebuie să fie exact ${f.out}.`));
        }
        parti.push(bloc);
      });
      rezultat.replaceChildren(
        toateBune ? caseta('bine', 'Toate exemplele ies bine. Acum apasă „Trimite”, ca programul să fie verificat pe toate cele 100 de teste.') : caseta('atentie', 'Unele exemple nu ies. Compară rândurile de mai jos.'),
        ...parti);
    } catch (e) {
      rezultat.replaceChildren(caseta('eroare', String(e.message || e)));
    } finally {
      ocupat(false);
    }
  }

  async function trimite() {
    const c = cod();
    if (c == null) return;
    ocupat(true);
    const bara = h('progress', { max: String(P.teste.length), value: '0', 'aria-label': 'Teste verificate' });
    const eticheta = h('p', { class: 'mic' }, `Se verifică pe ${P.teste.length} de teste...`);
    const opreste = h('button', { class: 'buton buton-secundar', type: 'button', onclick: () => opresteTot() }, 'Oprește');
    rezultat.replaceChildren(h('div', { class: 'evaluare' }, eticheta, bara, h('div', { class: 'butoane' }, opreste)));
    try {
      const r = await evalueaza(P, c, (n, tot) => { bara.value = n; eticheta.textContent = `Testul ${n} din ${tot}`; });
      if (r.oprit) { rezultat.replaceChildren(caseta('info', 'Ai oprit verificarea. Nu s-a punctat nimic.')); return; }
      const st = stocare.problema(id);
      const trimiteri = [{ t: Date.now(), scor: r.compileError ? 0 : r.scor, ...(r.compileError ? { compilare: true } : {}) }, ...(st.trimiteri || [])].slice(0, MAX_ISTORIC);
      if (r.compileError) {
        stocare.seteazaProblema(id, { trimiteri });
        rezultat.replaceChildren(caseta('eroare', textEroareCompilare(r.compileError)));
        editor.marcheaza(r.compileError.line);
        randeazaIstoric();
        return;
      }
      const eraRezolvata = date.rezolvata(id);
      const scor = Math.max(st.scor ?? 0, r.scor);
      stocare.seteazaProblema(id, { trimiteri, scor, ...(r.cheie ? { cheie: r.cheie } : {}) });
      const mesaj = r.scor === 100
        ? h('div', { class: 'punctaj punctaj-maxim sarbatoare' }, h('span', { class: 'punctaj-nr' }, '100'), h('span', {}, ' din 100. Bravo, toate testele trec!'))
        : h('div', { class: 'punctaj' }, h('span', { class: 'punctaj-nr' }, String(r.scor)), h('span', {}, ' din 100'),
          h('p', { class: 'mic' }, r.scor === 0
            ? 'Niciun test nu trece. Rulează pe exemple și compară ce afișează programul cu ce trebuia.'
            : 'Unele teste nu trec. Gândește-te la cazurile de margine din restricții: valori mici, valori mari, numere negative, egalități.'));
      rezultat.replaceChildren(mesaj);
      randeazaIstoric();
      if (r.cheie) randeazaSolutie();
      randeazaUrmator(!eraRezolvata && date.rezolvata(id));
    } catch (e) {
      rezultat.replaceChildren(caseta('eroare', String(e.message || e)));
    } finally {
      ocupat(false);
    }
  }

  function randeazaIstoric() {
    const st = stocare.problema(id);
    const t = st.trimiteri || [];
    if (!t.length) { istoric.replaceChildren(); return; }
    istoric.replaceChildren(
      h('h2', { id: `ist-${id}` }, 'Trimiterile tale'),
      h('p', { class: 'mic' }, `Cel mai bun punctaj: ${st.scor ?? 0} din 100.`),
      h('ol', { class: 'lista-trimiteri', reversed: true },
        ...t.map((x) => h('li', {}, h('span', {}, formatData(x.t)), h('strong', {}, x.compilare ? 'eroare de compilare' : `${x.scor} p`)))));
  }

  function randeazaSolutie() {
    const st = stocare.problema(id);
    if (!st.cheie || !P.solutie_cifrata) { solutie.replaceChildren(); return; }
    const corp = h('div', {}, h('p', { class: 'mic' }, 'Se deschide...'));
    const det = h('details', { class: 'alta-solutie' }, h('summary', {}, 'Vezi o altă soluție'), corp);
    let deschisa = false;
    det.addEventListener('toggle', async () => {
      if (!det.open || deschisa) return;
      deschisa = true;
      try {
        const text = await decripteaza(P.solutie_cifrata, st.cheie);
        corp.replaceChildren(h('p', { class: 'mic' }, 'Așa a rezolvat-o autorul. Compară cu programul tău: nu există o singură soluție bună.'),
          h('pre', { class: 'cod', tabindex: '0' }, h('code', { html: coloreaza(text.replace(/\n$/, '')) })));
      } catch {
        deschisa = false;
        corp.replaceChildren(caseta('eroare', 'Nu am putut deschide soluția. Trimite programul încă o dată.'));
      }
    });
    solutie.replaceChildren(det);
  }

  function randeazaUrmator(acum) {
    urmator.replaceChildren();
    if (arhiva) {
      urmator.append(h('p', {}, h('a', { href: '#/arhiva' }, '← Înapoi la arhivă')));
      return;
    }
    const nxt = ordine[poz + 1];
    if (!nxt) {
      if (date.rezolvata(id)) urmator.append(caseta('bine', 'Ai terminat toate exercițiile. Te așteaptă ', h('a', { href: '#/arhiva' }, 'arhiva olimpiadelor'), '.'));
      return;
    }
    const d = date.stareDeblocare(nxt.id, etape);
    if (d.deschis) {
      urmator.append(h('a', { class: `buton ${acum ? 'buton-principal' : 'buton-secundar'}`, href: `#/problema/${nxt.id}` },
        acum ? `Ai deblocat: ${nxt.titlu} →` : `Următorul: ${nxt.titlu} →`));
    } else if (date.rezolvata(id) && nxt.etapa !== P.etapa) {
      urmator.append(h('a', { class: `buton ${acum ? 'buton-principal' : 'buton-secundar'}`, href: `#/etapa/${nxt.etapa}` },
        `Ai terminat etapa. Urmează lecția „${nxt.titluEtapa}” →`));
    }
  }

  const el = h('div', { class: 'problema' },
    firimituri,
    h('h1', {}, P.titlu),
    enunt,
    h('section', { class: 'lucru', 'aria-label': 'Programul tău' },
      h('h2', {}, 'Programul tău'),
      h('p', { class: 'mic' }, 'Scrii tot programul, de la zero. Se salvează singur în browserul tău.'),
      gazdaEditor,
      h('div', { class: 'butoane' }, btnRuleaza, btnTrimite,
        h('label', { class: 'buton buton-secundar', for: `fis-${id}` }, 'Încarcă fișier .pas'), fisierPas),
      rezultat),
    solutie, urmator, istoric);

  randeazaIstoric();
  randeazaSolutie();
  randeazaUrmator(false);
  return { titlu: P.titlu, el };
}

function confirmaInlocuire() {
  return window.confirm('Înlocuiești programul din editor cu cel din fișier?');
}

function sursaArhiva(P) {
  const s = P.sursa;
  const parti = [h('strong', {}, `${s.an}, etapa ${s.etapa}, ${/^\d+$/.test(String(s.clasa)) ? `clasa a ${s.clasa}-a` : `clasele ${String(s.clasa || '').replace('-', '–')}`}`)];
  if (s.url) parti.push(' · ', h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, 'enunțul original'));
  const el = h('div', { class: 'sursa' }, ...parti);
  if (P.nota) el.append(h('details', {}, h('summary', {}, 'Ce am adaptat'), h('div', { class: 'text', html: markdown(P.nota) })));
  return el;
}

