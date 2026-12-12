// #/problema/<id> : enunțul, editorul gol, rularea pe exemple, trimiterea pe 100 de teste.
import * as date from '../date.js';
import * as stocare from '../stocare.js';
import { markdown, coloreaza } from '../markdown.js';
import { creeazaEditor } from '../editor.js';
import { ruleaza, evalueaza, opresteTot, decripteaza, intrareTest, iesireDin, normalizeaza } from '../rulare.js';
import { h, pre, caseta, textEroareCompilare, textEroareRulare, formatData } from '../ui.js';

const MAX_ISTORIC = 50;
const MAX_COD = 4000; // codul fiecărei trimiteri, pentru pagina „Analiză”
const CODURI_PASTRATE = 15;

export async function vedereProblema(id) {
  const [etape, P, arbori, legaturi] = await Promise.all([date.etape(), date.problema(id), date.arbori(), date.legaturi()]);
  const nod = date.eNod(id);
  const tinta = nod ? await date.problema(P.arbore) : null; // pentru un nod din „Drum pe pași”
  const idBaza = nod ? P.arbore : id;
  const arhiva = date.eArhiva(idBaza);
  const etapa = etape.find((e) => e.key === (nod ? tinta.etapa : P.etapa));
  const ordine = date.ordine(etape);
  const poz = ordine.findIndex((p) => p.id === id);
  const arbore = arbori[id] || [];
  const deblocare = nod ? deblocareNod(P, etape) : date.stareDeblocare(id, etape);

  const firimituri = h('nav', { class: 'firimituri', 'aria-label': 'Unde ești' }, h('a', { href: '#/' }, 'Acasă'), ' / ',
    arhiva ? h('a', { href: '#/arhiva' }, 'Arhivă') : h('a', { href: `#/etapa/${etapa?.key ?? ''}` }, `Etapa ${etapa?.nr ?? ''}: ${etapa?.titlu ?? ''}`),
    nod ? [' / ', h('a', { href: `#/problema/${P.arbore}` }, tinta.titlu), ' / Drum pe pași'] : null);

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
    stocare.noteaza('fisier', { p: id, n: text.length });
    fisierPas.value = '';
    rezultat.replaceChildren(caseta('info', `Am încărcat ${fil.name}.`));
  });

  gazdaEditor.addEventListener('paste', (e) => {
    const n = e.clipboardData?.getData('text')?.length || 0;
    if (n >= 40) stocare.noteaza('lipire', { p: id, n });
  });

  const rezultat = h('div', { class: 'rezultat', 'aria-live': 'polite' });
  const btnRuleaza = h('button', { class: 'buton', type: 'button', onclick: () => ruleazaExemple() }, 'Rulează pe exemple');
  const btnTrimite = h('button', { class: 'buton buton-principal', type: 'button', onclick: () => trimite() }, 'Trimite');
  const istoric = h('section', { class: 'istoric', 'aria-labelledby': `ist-${id}` });
  const solutie = h('div', { class: 'solutie' });
  const drum = h('div', { class: 'drum-zona' });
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
        stocare.noteaza('exemple', { p: id, ce: eroareScurta(r.compileError) });
        rezultat.replaceChildren(caseta('eroare', textEroareCompilare(r.compileError, c)));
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
      stocare.noteaza('exemple', { p: id, ok: toateBune });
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
      const noua = { t: Date.now(), scor: r.compileError ? 0 : r.scor, cod: c.slice(0, MAX_COD) };
      if (r.compileError) { noua.compilare = true; noua.err = eroareScurta(r.compileError); }
      else { if (r.timp) noua.timp = r.timp; if (r.erori) noua.erori = r.erori; }
      const trimiteri = [noua, ...(st.trimiteri || [])].slice(0, MAX_ISTORIC);
      trimiteri.forEach((x, i) => { if (i >= CODURI_PASTRATE) delete x.cod; });
      if (r.compileError) {
        stocare.seteazaProblema(id, { trimiteri });
        rezultat.replaceChildren(caseta('eroare', textEroareCompilare(r.compileError, c)));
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
      randeazaDrum();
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
      stocare.noteaza('solutie', { p: id });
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

  /** „Drum pe pași”: apare când se blochează (sau dacă a început deja drumul). */
  function randeazaDrum() {
    drum.replaceChildren();
    if (nod) return;
    const leg = legaturi[id];
    const inceput = arbore.some((n) => (stocare.problema(n.id).trimiteri || []).length);
    if (!date.blocat(id) && !inceput) return;
    if (!arbore.length && !leg) return;
    const cutie = h('section', { class: 'drum', 'aria-labelledby': `drum-${id}` }, h('h2', { id: `drum-${id}` }, 'Drum pe pași'));
    if (arbore.length) {
      cutie.append(h('p', {}, date.rezolvata(id)
        ? 'Problemele mai mici care duc la aceasta. Le poți rezolva oricând.'
        : 'Problema asta se poate sparge în probleme mai mici. Rezolvă-le de sus în jos: fiecare se deschide după ce le rezolvi pe cele de care depinde. Apoi întoarce-te aici.'));
      const ul = h('ol', { class: 'lista-ex drum-lista' });
      for (const n of arbore) {
        const s = stocare.problema(n.id);
        const deschis = (n.depinde || []).every(date.rezolvata);
        ul.append(h('li', { class: `ex ${deschis ? '' : 'ex-inchis'} ${date.rezolvata(n.id) ? 'ex-gata' : ''}` },
          deschis
            ? h('a', { href: `#/problema/${n.id}` }, h('span', { class: 'ex-titlu' }, n.titlu), n.fisiere ? h('span', { class: 'insigna' }, 'fișiere') : null,
              h('span', { class: 'ex-scor' }, s.scor == null ? 'nou' : `${s.scor}/100`))
            : h('span', { class: 'ex-blocat' }, h('span', { class: 'ex-titlu' }, n.titlu), h('span', { class: 'ex-scor' }, 'după cele de mai sus'))));
      }
      cutie.append(ul);
    }
    if (leg && (leg.lectii.length || leg.exercitii.length)) {
      stocare.recomanda(leg.exercitii, id);
      const titluEtapa = (k) => etape.find((e) => e.key === k);
      const titluEx = (eid) => ordine.find((o) => o.id === eid);
      cutie.append(h('h3', {}, 'Din parcurs, pentru ideile de aici'),
        h('p', { class: 'mic' }, 'Lecțiile și exercițiile de mai jos exersează ce cere problema. Un exercițiu se deschide după ce termini lecția etapei lui.'),
        h('ul', { class: 'drum-parcurs' },
          ...leg.lectii.map((k) => { const e = titluEtapa(k); return e ? h('li', {}, h('a', { href: `#/etapa/${k}` }, `Lecția ${e.nr}: ${e.titlu}`), stocare.lectie(k).gata ? ' ✓' : '') : null; }),
          ...leg.exercitii.map((eid) => {
            const o = titluEx(eid);
            if (!o) return null;
            const d = date.stareDeblocare(eid, etape);
            return h('li', {}, d.deschis ? h('a', { href: `#/problema/${eid}` }, `Exercițiul „${o.titlu}”`) : `Exercițiul „${o.titlu}” (după lecția ${o.nrEtapa})`,
              date.rezolvata(eid) ? ' ✓' : '');
          })));
    }
    stocare.noteaza('drum', { p: id });
    drum.append(cutie);
  }

  function randeazaUrmator(acum) {
    urmator.replaceChildren();
    if (nod) {
      const lista = arbori[P.arbore] || [];
      const urm = lista.find((n) => n.id !== id && !date.rezolvata(n.id) && (n.depinde || []).every(date.rezolvata));
      if (date.rezolvata(id) || urm) {
        urmator.append(urm
          ? h('a', { class: `buton ${acum ? 'buton-principal' : 'buton-secundar'}`, href: `#/problema/${urm.id}` }, `Următorul pas: ${urm.titlu} →`)
          : h('a', { class: `buton ${acum ? 'buton-principal' : 'buton-secundar'}`, href: `#/problema/${P.arbore}` }, `Înapoi la „${tinta.titlu}” →`));
      }
      return;
    }
    if (!arhiva && etapa && etapa.control && etapa.control !== id && !date.rezolvata(etapa.control) && date.saltDisponibil(etapa)) {
      const ctrl = etapa.probleme.find((p) => p.id === etapa.control);
      urmator.append(caseta('bine', 'Ai rezolvat trei exerciții la rând din prima sau a doua încercare. Poți sări la problema de control a etapei: dacă o rezolvi cu 100, treci direct la etapa următoare. ',
        h('a', { href: `#/problema/${etapa.control}` }, `Sari la „${ctrl?.titlu ?? 'problema de control'}” →`)));
    }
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
    drum, solutie, urmator, istoric);

  randeazaDrum();
  randeazaIstoric();
  randeazaSolutie();
  randeazaUrmator(false);
  return { titlu: P.titlu, el };
}

function deblocareNod(P, etape) {
  const t = date.stareDeblocare(P.arbore, etape);
  if (!t.deschis) return t;
  const lipsa = (P.depinde || []).filter((d) => !date.rezolvata(d));
  if (lipsa.length) return { deschis: false, motiv: 'Se deschide după ce rezolvi pașii de dinainte din „Drum pe pași”.', link: `#/problema/${P.arbore}` };
  return { deschis: true };
}

function eroareScurta(e) {
  return { l: e.line || 0, c: e.col || 0, m: String(e.message || '') };
}

function confirmaInlocuire() {
  return window.confirm('Înlocuiești programul din editor cu cel din fișier?');
}

function sursaArhiva(P) {
  const s = P.sursa;
  if (s.loc === 'CSES') {
    return h('div', { class: 'sursa' }, h('strong', {}, `Antrenament: ${s.etapa}`), ' · după ideea problemei ',
      s.url ? h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, `«${s.nume_original || 'CSES'}»`) : `«${s.nume_original || ''}»`, ' din CSES Problem Set',
      P.nota ? h('details', {}, h('summary', {}, 'Ce am adaptat'), h('div', { class: 'text', html: markdown(P.nota) })) : null);
  }
  const parti = [h('strong', {}, `${s.an}, etapa ${s.etapa}, ${/^\d+$/.test(String(s.clasa)) ? `clasa a ${s.clasa}-a` : `clasele ${String(s.clasa || '').replace('-', '–')}`}`)];
  if (s.url) parti.push(' · ', h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, 'enunțul original'));
  const el = h('div', { class: 'sursa' }, ...parti);
  if (P.nota) el.append(h('details', {}, h('summary', {}, 'Ce am adaptat'), h('div', { class: 'text', html: markdown(P.nota) })));
  return el;
}

