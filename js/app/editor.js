// Editorul de cod: textarea cu numere de rând, Tab = două spații, Enter păstrează indentarea,
// fără corectare automată, plus un rând de butoane pentru simbolurile greu de găsit pe telefon.

const SIMBOLURI = [';', ':=', ':', '=', '(', ')', '[', ']', "'", '{', '}', '<', '>', '.', ','];

/**
 * @param {HTMLElement} gazda
 * @param {{valoare?: string, laSchimbare?: (v: string) => void, eticheta?: string}} opt
 */
export function creeazaEditor(gazda, opt = {}) {
  gazda.classList.add('editor');
  gazda.innerHTML = `
    <div class="editor-cadru">
      <div class="editor-gutter" aria-hidden="true"></div>
      <textarea class="editor-text" spellcheck="false" autocorrect="off" autocapitalize="off"
        autocomplete="off" wrap="off" aria-label="${opt.eticheta || 'Programul tău'}"></textarea>
    </div>
    <div class="editor-simboluri" role="toolbar" aria-label="Simboluri"></div>`;
  const ta = gazda.querySelector('textarea');
  const gutter = gazda.querySelector('.editor-gutter');
  const bara = gazda.querySelector('.editor-simboluri');
  ta.value = opt.valoare || '';
  let marcat = 0;

  for (const s of SIMBOLURI) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = s;
    b.className = 'simbol';
    b.setAttribute('aria-label', `Inserează ${s}`);
    // pointerdown + preventDefault: tastatura telefonului rămâne deschisă
    b.addEventListener('pointerdown', (e) => e.preventDefault());
    b.addEventListener('click', () => { insereaza(s); ta.focus(); });
    bara.appendChild(b);
  }

  function numere() {
    const n = ta.value.split('\n').length;
    let h = '';
    for (let i = 1; i <= n; i++) h += `<div${i === marcat ? ' class="marcat"' : ''}>${i}</div>`;
    gutter.innerHTML = h;
    gutter.scrollTop = ta.scrollTop;
  }

  function schimbat() {
    numere();
    opt.laSchimbare?.(ta.value);
  }

  function insereaza(text) {
    const a = ta.selectionStart, b = ta.selectionEnd;
    ta.setRangeText(text, a, b, 'end');
    schimbat();
  }

  ta.addEventListener('input', () => {
    // Tastatura telefonului pune apostrofuri „tipografice” (‘ ’); Pascal vrea apostroful drept.
    if (/[‘’]/.test(ta.value)) {
      const a = ta.selectionStart, b = ta.selectionEnd;
      ta.value = ta.value.replace(/[‘’]/g, "'");
      ta.setSelectionRange(a, b);
    }
    if (marcat) { marcat = 0; }
    schimbat();
  });
  ta.addEventListener('scroll', () => { gutter.scrollTop = ta.scrollTop; });
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      const a = ta.selectionStart, b = ta.selectionEnd;
      if (e.shiftKey) {
        const start = ta.value.lastIndexOf('\n', a - 1) + 1;
        if (ta.value.slice(start, start + 2) === '  ') {
          ta.setRangeText('', start, start + 2, 'preserve');
          ta.selectionStart = ta.selectionEnd = Math.max(start, a - 2);
          schimbat();
        }
        return;
      }
      if (a !== b && ta.value.slice(a, b).includes('\n')) {
        const start = ta.value.lastIndexOf('\n', a - 1) + 1;
        const bucata = ta.value.slice(start, b).replace(/^/gm, '  ');
        ta.setRangeText(bucata, start, b, 'select');
        schimbat();
        return;
      }
      insereaza('  ');
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.isComposing) {
      const a = ta.selectionStart;
      const start = ta.value.lastIndexOf('\n', a - 1) + 1;
      const indent = /^[ \t]*/.exec(ta.value.slice(start, a))[0];
      e.preventDefault();
      insereaza('\n' + indent);
    }
  });
  // Pe telefon, Enter vine adesea fără keydown util: îl prindem din beforeinput.
  ta.addEventListener('beforeinput', (e) => {
    if (e.inputType !== 'insertLineBreak') return;
    const a = ta.selectionStart;
    const start = ta.value.lastIndexOf('\n', a - 1) + 1;
    const indent = /^[ \t]*/.exec(ta.value.slice(start, a))[0];
    if (!indent) return;
    e.preventDefault();
    insereaza('\n' + indent);
  });
  numere();

  return {
    element: ta,
    get valoare() { return ta.value; },
    set valoare(v) { ta.value = v; marcat = 0; schimbat(); },
    /** Marchează un rând (de exemplu cel cu eroarea) și îl aduce în vedere. */
    marcheaza(rand) {
      marcat = rand || 0;
      numere();
      if (rand) {
        const inaltime = parseFloat(getComputedStyle(ta).lineHeight) || 20;
        ta.scrollTop = Math.max(0, (rand - 3) * inaltime);
        gutter.scrollTop = ta.scrollTop;
      }
    },
    focus() { ta.focus(); },
  };
}
