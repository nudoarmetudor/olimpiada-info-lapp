# Pascal pas cu pas

Antrenament pentru olimpiada de informatică (etapa raională, Republica Moldova), în Pascal.
Zece etape cu lecții pas cu pas și 100 de exerciții, plus probleme din arhiva olimpiadelor.
Programele rulează în browser, într-un interpretor Pascal, și sunt verificate pe 100 de teste ascunse.

Site: https://nudoarmetudor.github.io/olimpiada-info-lapp/

## Cum e făcut

- Site static, servit de GitHub Pages direct din rădăcina ramurii `main`. Fără pas de build,
  fără framework, fără dependențe, fără cereri externe.
- `index.html`, `css/stil.css`, `js/app/` (interfața), `js/pascal/` (interpretorul și lucrătorul web).
- `date/` e **generat** de `tools/construieste.py`. Nu se editează de mână.
- Progresul elevului stă doar în browserul lui (`localStorage`, cheia `pascal-pas-cu-pas`).
  Se poate muta pe alt dispozitiv din pagina Progres (export/import `.json`).

## Cum se refac datele

Ai nevoie de Python 3 cu pachetul `cryptography` și de Free Pascal 3.2.2 (`fpc`).

```
python3 tools/construieste.py /cale/olimp-privat [--extra /cale/alte/probleme]
```

Scriptul compilează fiecare soluție de referință cu `fpc`, o rulează pe cele 100 de intrări,
verifică exemplele și scrie în `date/` doar ce poate vedea elevul: enunțul, exemplele, intrările
testelor și amprenta SHA-256 a fiecărei ieșiri corecte. Soluția de referință e cifrată cu
AES-256-GCM, cu o cheie care se reface doar din toate cele 100 de ieșiri corecte, deci se deschide
în browser abia la 100 de puncte. Indiciile, soluțiile în clar și ieșirile testelor nu ajung în depozit.

Rulat de două ori pe aceleași surse, scriptul dă aceleași fișiere.

## Unde e conținutul privat

Problemele cu soluții, lecțiile-sursă și arhiva de lucru stau în fișierele de proiect ale lui
Tudor Lapp, **nu pe GitHub**. Formatul lor e descris acolo, în `CONTRACT.md`.

## Licență

Codul: MIT (vezi `LICENSE`). Lecțiile, exercițiile și celelalte texte: CC BY 4.0, © Tudor Lapp.
Enunțurile din arhivă aparțin autorilor lor (Ministerul Educației și Cercetării, ANCE), cu trimitere
la documentul original pe pagina fiecărei probleme.
