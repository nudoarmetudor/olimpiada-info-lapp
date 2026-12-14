// #/despre : cum e olimpiada, cum instalezi Free Pascal, cum folosești site-ul, licența.
import { markdown } from '../markdown.js';
import { h } from '../ui.js';

const TEXT = `
## Cum e olimpiada raională

- Anul acesta, etapa raională e **sâmbătă, 19 decembrie 2026** (ordinul MEC nr. 2093/2026).
- E **o singură probă, la calculator**, de **240 de minute** (4 ore), cu 3 probleme.
- Primești de obicei **3 probleme**. Clasele 7, 8 și 9 au același set.
- Scrii fiecare program în Pascal, cu **Free Pascal**, și predai fișierul \`.pas\`.
- Predai pe serverul **https://ori.usm.md/**, cu numele și parola primite de la juriu. Fișierul are numele cerut în enunț, cu litere mici (de exemplu \`cifre.pas\`). După fiecare trimitere vezi punctajul, iar numărul de trimiteri e limitat. Detaliile sunt în dicționar, la [La olimpiadă](#/dictionar/olimpiada).
- Programul e **verificat automat pe teste**: pentru fiecare test la care afișează exact ce trebuie, primești puncte. Nu contează cât de frumos arată codul, contează ce afișează.
- În **2022 și 2023**, programele citeau din fișiere și scriau în fișiere, de forma \`NUME.IN\` și \`NUME.OUT\` (de exemplu \`cifre.in\` și \`cifre.out\`). În **2026**, citeau de la tastatură și scriau pe ecran. Cadrul de referință ANCE din 2026 spune: tastatură și ecran, fără fișiere, dacă enunțul nu cere altfel. Trebuie să le știi pe amândouă: etapa „Fișiere” de aici te pregătește pentru cazul în care enunțul le cere.
- Testele din 2022, 2023 și 2026 par să fie **aceleași în toată țara**: le-am găsit publicate fără numele vreunui raion, iar regulamentul spune că testele raionale se fac la nivel național. E o deducție, nu o confirmare oficială. Întreabă-ți profesorul.
- Limitele de timp sunt mici (adesea 0,1 secunde pe test), deci un program prea lent pierde puncte, chiar dacă e corect.

## Cum instalezi Free Pascal pe Windows

1. Intră pe https://www.freepascal.org/download.html și alege **Windows**. Descarcă programul de instalare pentru versiunea **3.2.2**, de pe una dintre oglinzile listate acolo.
2. Rulează-l și lasă setările implicite. Se instalează de obicei în \`C:\\FPC\\3.2.2\`.
3. Deschide mediul de lucru **\`fp\`**: din meniul Start („Free Pascal”) sau rulând \`fp.exe\` din folderul \`bin\` al instalării.
4. **File → New**, scrii programul, apoi **F2** ca să-l salvezi (de exemplu \`suma.pas\`).
5. **Alt+F9** compilează programul. Dacă are greșeli, vezi rândul și mesajul.
6. **Ctrl+F9** îl rulează. **Alt+F5** îți arată ecranul cu ce a afișat.
7. Pentru problemele cu fișiere, pune fișierul \`.IN\` în același folder cu programul și alege acel folder din **File → Change dir**. Fișierul \`.OUT\` apare tot acolo.

Și la olimpiadă lucrezi tot așa: fără internet și fără ajutor, doar tu și \`fp\`. Exersează măcar o dată și pe calculator, nu doar pe telefon.

## Cum folosești site-ul

1. Mergi pe drum, în ordine. Fiecare etapă începe cu o **lecție**: citești un pas, rulezi exemplul, faci mica încercare din **Ciornă**, apoi treci mai departe.
2. După lecție se deschid **exercițiile**. Editorul e gol: scrii tot programul singur, de la zero.
3. **Rulează pe exemple** îți arată ce afișează programul tău lângă ce trebuia. Aici vezi și greșelile, cu numărul rândului.
4. **Trimite** verifică programul pe 100 de teste ascunse și îți dă doar punctajul. Ca la concurs, nu afli care teste au picat: gândește-te singur ce caz ai uitat.
5. La 100 de puncte se deschide exercițiul următor și poți vedea **o altă soluție**, ca să o compari cu a ta.
6. **Arhiva** are probleme reale de la olimpiadă. Le poți deschide oricând.
7. **Drum pe pași.** Dacă te blochezi la o problemă, apar câteva probleme mai mici care duc la ea. La problemele de olimpiadă vezi și lecțiile și exercițiile din parcurs care exersează ideile de acolo.
8. **Saltul.** Dacă rezolvi trei exerciții la rând din prima sau a doua încercare, poți sări la problema de control a etapei. Cu ea rezolvată, treci la etapa următoare.
9. **Dicționarul** are toate noțiunile din lecții, pe scurt, cu căutare. E bun pentru recapitulare; exercițiile le rezolvi tot singur.
7. Tot ce faci se salvează **doar în acest browser**. Nimic nu se trimite pe internet. Ca să treci de pe telefon pe calculator, folosește **Progres → Salvează progresul în fișier**.

Interpretorul de Pascal din browser seamănă cu Free Pascal (de exemplu, \`integer\` are 16 biți), dar nu e identic. Dacă ceva merge aici și nu merge în \`fp\` (sau invers), are dreptate \`fp\`.

## Licență

- Codul site-ului: licența MIT.
- Lecțiile, exercițiile și celelalte texte: CC BY 4.0, © Tudor Lapp.
- Enunțurile din arhivă aparțin autorilor lor (Ministerul Educației și Cercetării, ANCE și Consiliile Olimpice). Fiecare problemă trimite la documentul original. Unde am micșorat limitele ca să ruleze în browser, scrie la „Ce am adaptat”.
`;

export async function vedereDespre() {
  const el = h('div', { class: 'despre' },
    h('nav', { class: 'firimituri', 'aria-label': 'Unde ești' }, h('a', { href: '#/' }, 'Acasă'), ' / Despre'),
    h('h1', {}, 'Despre'),
    h('div', { class: 'text', html: markdown(TEXT) }));
  return { titlu: 'Despre', el };
}
