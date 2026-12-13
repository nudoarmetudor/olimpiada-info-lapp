#!/usr/bin/env python3
"""Construiește datele publice ale site-ului (folderul date/) din conținutul privat.

Rulare:
    python3 tools/construieste.py /cale/olimp-privat [--extra /cale/alte/probleme] [--doar s001,s059]

Pentru fiecare problemă: compilează `solutie` cu fpc, o rulează pe toate intrările din
`teste_in`, verifică exemplele și păstrează doar amprenta SHA-256 a fiecărei ieșiri
normalizate. Soluția de referință se cifrează (AES-256-GCM) cu o cheie care se poate
reface doar din toate cele 100 de ieșiri corecte.

Nu intră în date/: indicii, soluția în clar, ieșirile testelor ascunse.
Dependențe: Python 3, pachetul `cryptography`, fpc (Free Pascal 3.2.2).
"""

import argparse
import base64
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

RADACINA = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
DATE = os.path.join(RADACINA, "date")
FPC = shutil.which("fpc") or "/usr/bin/fpc"

# Etapele: câte o lecție în lectii/<cheie>.json, ordonate după câmpul "nr".
ETAPE = []

CAMPURI_PUBLICE = ["id", "etapa", "titlu", "enunt", "intrare", "iesire", "restrictii",
                   "exemple", "fisiere"]
CAMPURI_ARHIVA = ["sursa", "stare", "nota"]


def eroare(mesaj):
    raise SystemExit("EROARE: " + mesaj)


def normalizeaza(text):
    """Rânduri fără spații/taburi la capăt, fără rânduri goale la final, fără \\n final."""
    randuri = [r.rstrip(" \t\r") for r in text.split("\n")]
    while randuri and randuri[-1] == "":
        randuri.pop()
    return "\n".join(randuri)


def sha_hex(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def cheie_din(iesiri_normalizate):
    return hashlib.sha256("".join(o + "\u0000" for o in iesiri_normalizate).encode("utf-8")).digest()


def scrie_json(cale, obiect):
    os.makedirs(os.path.dirname(cale), exist_ok=True)
    text = json.dumps(obiect, ensure_ascii=False, separators=(",", ":"))
    with open(cale, "w", encoding="utf-8", newline="\n") as f:
        f.write(text + "\n")


def citeste_probleme(fisier):
    with open(fisier, encoding="utf-8") as f:
        d = json.load(f)
    if isinstance(d, dict):
        d = [d]
    if not isinstance(d, list):
        eroare(f"{fisier}: nu e un obiect sau un tablou JSON")
    return d


def compileaza(p, director):
    sursa = os.path.join(director, "sol.pas")
    with open(sursa, "w", encoding="utf-8", newline="\n") as f:
        f.write(p["solutie"])
    r = subprocess.run([FPC, "-v0", "-osol", "sol.pas"], cwd=director,
                       capture_output=True, text=True)
    exe = os.path.join(director, "sol")
    if r.returncode != 0 or not os.path.exists(exe):
        eroare(f"{p['id']}: soluția nu compilează cu fpc\n{r.stdout}\n{r.stderr}")
    return exe


def ruleaza(p, exe, director, intrare):
    fis = p.get("fisiere")
    if fis:
        fin = os.path.join(director, fis["in"])
        fout = os.path.join(director, fis["out"])
        with open(fin, "w", encoding="utf-8", newline="\n") as f:
            f.write(intrare)
        if os.path.exists(fout):
            os.remove(fout)
        stdin = b""
    else:
        stdin = intrare.encode("utf-8")
    try:
        r = subprocess.run([exe], cwd=director, input=stdin, capture_output=True, timeout=20)
    except subprocess.TimeoutExpired:
        eroare(f"{p['id']}: soluția depășește 20 s pe o intrare")
    if r.returncode != 0:
        eroare(f"{p['id']}: eroare la rulare (cod {r.returncode}) pe intrarea:\n{intrare[:300]}\n"
               f"{r.stderr.decode('utf-8', 'replace')[:500]}")
    if fis:
        if not os.path.exists(fout):
            eroare(f"{p['id']}: soluția nu a creat {fis['out']}")
        with open(fout, "rb") as f:
            date = f.read()
    else:
        date = r.stdout
    try:
        return date.decode("utf-8")
    except UnicodeDecodeError:
        eroare(f"{p['id']}: ieșirea nu e UTF-8 valid")


def cifreaza(p, cheie, vechi):
    """AES-256-GCM. Păstrează iv/ct din build-ul anterior dacă se decifrează la aceeași soluție."""
    aes = AESGCM(cheie)
    if vechi:
        try:
            iv = base64.b64decode(vechi["iv"])
            ct = base64.b64decode(vechi["ct"])
            if aes.decrypt(iv, ct, None).decode("utf-8") == p["solutie"]:
                return {"iv": vechi["iv"], "ct": vechi["ct"]}
        except Exception:
            pass
    iv = os.urandom(12)
    ct = aes.encrypt(iv, p["solutie"].encode("utf-8"), None)
    return {"iv": base64.b64encode(iv).decode("ascii"), "ct": base64.b64encode(ct).decode("ascii")}


def construieste_problema(p):
    pid = p["id"]
    for camp in ("id", "etapa", "titlu", "enunt", "intrare", "iesire", "exemple", "teste_in", "solutie"):
        if camp not in p:
            eroare(f"{pid}: lipsește câmpul {camp}")
    teste = p["teste_in"]
    if len(teste) != 100:
        eroare(f"{pid}: are {len(teste)} teste, nu 100")
    if p.get("verificare", "exact") != "exact":
        eroare(f"{pid}: verificarea „{p.get('verificare')}” nu e suportată (doar „exact”)")
    with tempfile.TemporaryDirectory(prefix="olimp-") as d:
        exe = compileaza(p, d)
        for i, ex in enumerate(p["exemple"]):
            obtinut = normalizeaza(ruleaza(p, exe, d, ex["in"]))
            if obtinut != normalizeaza(ex["out"]):
                eroare(f"{pid}: exemplul {i + 1} nu se potrivește.\nașteptat:\n{ex['out']}\nobținut:\n{obtinut}")
        iesiri = [normalizeaza(ruleaza(p, exe, d, t)) for t in teste]
    vechi = None
    cale = os.path.join(DATE, "probleme", pid + ".json")
    if os.path.exists(cale):
        try:
            with open(cale, encoding="utf-8") as f:
                vechi = json.load(f).get("solutie_cifrata")
        except Exception:
            vechi = None
    public = {}
    for camp in CAMPURI_PUBLICE:
        public[camp] = p.get(camp)
    if public["restrictii"] is None:
        public["restrictii"] = ""
    public["teste"] = [{"in": t, "h": sha_hex(o)} for t, o in zip(teste, iesiri)]
    public["solutie_cifrata"] = cifreaza(p, cheie_din(iesiri), vechi)
    if p.get("arbore"):
        public["arbore"] = p["arbore"]
        public["depinde"] = p.get("depinde") or []
    if p["etapa"] == "arhiva" or pid.startswith("a-"):
        for camp in CAMPURI_ARHIVA:
            if p.get(camp) is not None:
                public[camp] = p[camp]
    scrie_json(cale, public)
    return pid


def grupa_arhiva(p):
    s = p.get("sursa") or {}
    etapa = s.get("etapa", "")
    republicana = etapa.startswith("republican")
    romania = s.get("loc") == "România"
    if s.get("loc") == "CSES":
        return (3, CATEGORII_CSES.index(etapa) if etapa in CATEGORII_CSES else 99, "", 0)
    m = re.match(r"\d+", clasa_scurta(s.get("clasa", "")))
    return (2 if romania else 1 if republicana else 0, -int(s.get("an", 0)), etapa, int(m.group(0)) if m else 99)


CATEGORII_CSES = ["Probleme introductive", "Sortare și căutare", "Programare dinamică", "Grafuri", "Matematică"]


def clasa_scurta(clasa):
    """„7-9 (antetul spune …)” → „7-9”."""
    m = re.match(r"\s*(\d+(?:\s*[-–]\s*\d+)?)", str(clasa))
    return m.group(1).replace(" ", "") if m else str(clasa)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("privat", help="folderul cu conținutul privat (sprint/, lectii/, arhiva/)")
    ap.add_argument("--extra", action="append", default=[],
                    help="alt folder cu probleme de arhivă (*.json, același format); se poate repeta")
    ap.add_argument("--doar", default="", help="construiește doar aceste id-uri (separate prin virgulă)")
    ap.add_argument("-j", type=int, default=os.cpu_count() or 2, help="câte probleme deodată")
    a = ap.parse_args()

    if not os.path.exists(FPC):
        eroare("nu găsesc fpc")

    # Lecțiile
    lectii = {}
    for cale in sorted(glob.glob(os.path.join(a.privat, "lectii", "*.json"))):
        cheie = os.path.splitext(os.path.basename(cale))[0]
        with open(cale, encoding="utf-8") as f:
            lectii[cheie] = json.load(f)
        if lectii[cheie].get("etapa", cheie) != cheie:
            eroare(f"{cale}: câmpul etapa nu se potrivește cu numele fișierului")
    if not lectii:
        eroare("nu am găsit lecții în lectii/")
    ETAPE[:] = sorted(lectii, key=lambda k: lectii[k]["nr"])

    # Sprintul
    sprint = []
    for f in sorted(glob.glob(os.path.join(a.privat, "sprint", "*.json"))):
        sprint.extend(citeste_probleme(f))
    if not sprint:
        eroare("nu am găsit probleme în sprint/")
    for p in sprint:
        if p["etapa"] not in ETAPE:
            eroare(f"{p['id']}: etapă necunoscută {p['etapa']}")

    # Arhiva (folderul privat, apoi --extra; același id: câștigă ultimul)
    arhiva = {}
    for folder in [os.path.join(a.privat, "arhiva", "probleme")] + a.extra:
        for f in sorted(glob.glob(os.path.join(folder, "*.json"))):
            for p in citeste_probleme(f):
                arhiva[p["id"]] = p
    arhiva = sorted(arhiva.values(), key=lambda p: p["id"])

    # Arborii „Drum pe pași”: probleme mai mici care duc la o țintă (din sprint sau din arhivă)
    baza = {p["id"]: p for p in sprint + arhiva}
    arbori, noduri = {}, []
    for f in sorted(glob.glob(os.path.join(a.privat, "arbori", "*.json"))):
        with open(f, encoding="utf-8") as fh:
            A = json.load(fh)
        t = A.get("tinta")
        if t not in baza:
            print(f"  atenție: arborele {os.path.basename(f)} are ținta necunoscută {t}; îl sar")
            continue
        din_arbore = [n["id"] for n in A["noduri"]]
        lista = []
        for n in A["noduri"]:
            if not n["id"].startswith(f"t-{t}-"):
                eroare(f"{f}: id de nod nepotrivit {n['id']}")
            for d in n.get("depinde") or []:
                if d not in din_arbore or din_arbore.index(d) >= din_arbore.index(n["id"]):
                    eroare(f"{f}: {n['id']} depinde de {d}, care nu e un nod de dinaintea lui")
            n = {**n, "etapa": "arbore", "arbore": t}
            noduri.append(n)
            lista.append({"id": n["id"], "titlu": n["titlu"], "depinde": n.get("depinde") or [],
                          "fisiere": bool(n.get("fisiere"))})
        arbori[t] = lista

    # Legăturile arhivă → lecții și exerciții din sprint (câmpul de_ce rămâne privat)
    legaturi = {}
    cale_leg = os.path.join(a.privat, "legaturi.json")
    surse_leg = {pid: p["legaturi"] for pid, p in baza.items() if isinstance(p.get("legaturi"), dict)}
    if os.path.exists(cale_leg):
        with open(cale_leg, encoding="utf-8") as fh:
            surse_leg.update(json.load(fh))
    for pid, L in surse_leg.items():
        if pid not in baza:
            continue
        lec = [k for k in L.get("lectii", []) if k in lectii]
        ex = [e for e in L.get("exercitii", []) if e in baza and not e.startswith("a-")]
        legaturi[pid] = {"lectii": lec, "exercitii": ex}

    ids = [p["id"] for p in sprint] + [p["id"] for p in arhiva] + [n["id"] for n in noduri]
    if len(ids) != len(set(ids)):
        eroare("id-uri duplicate")

    toate = sprint + arhiva + noduri
    if a.doar:
        dorite = set(a.doar.split(","))
        toate = [p for p in toate if p["id"] in dorite]

    with ThreadPoolExecutor(max_workers=max(1, a.j)) as ex:
        for pid in ex.map(construieste_problema, toate):
            print("  gata", pid, flush=True)

    # Etapele, în ordinea din lecții
    etape = []
    for cheie in sorted(ETAPE, key=lambda k: lectii[k]["nr"]):
        L = lectii[cheie]
        probleme = sorted((p for p in sprint if p["etapa"] == cheie), key=lambda p: p["id"])
        etape.append({"key": cheie, "nr": L["nr"], "titlu": L["titlu"], "scop": L.get("scop", ""),
                      # problema de control (pentru salt): ultima, cea mai grea din etapă
                      "control": probleme[-1]["id"] if len(probleme) >= 4 else None,
                      "probleme": [{"id": p["id"], "titlu": p["titlu"],
                                    "fisiere": bool(p.get("fisiere"))} for p in probleme]})
        scrie_json(os.path.join(DATE, "lectii", cheie + ".json"), L)
    scrie_json(os.path.join(DATE, "etape.json"), etape)

    # Arhiva: grupe pe an și etapă
    grupe = []
    for p in sorted(arhiva, key=lambda p: (grupa_arhiva(p), p["id"])):
        s = p.get("sursa") or {}
        g = (s.get("an"), s.get("etapa"), clasa_scurta(s.get("clasa", "")))
        if not grupe or grupe[-1]["_k"] != g:
            grupe.append({"_k": g, "an": s.get("an"), "etapa": s.get("etapa", ""),
                          "clasa": clasa_scurta(s.get("clasa", "")), "loc": s.get("loc", ""), "probleme": []})
        grupe[-1]["probleme"].append({"id": p["id"], "titlu": p["titlu"], "url": s.get("url", ""),
                                      "stare": p.get("stare", ""), "fisiere": bool(p.get("fisiere"))})
    for g in grupe:
        del g["_k"]
    scrie_json(os.path.join(DATE, "arhiva.json"), grupe)
    scrie_json(os.path.join(DATE, "arbori.json"), arbori)

    # Dicționarul: câte o temă pe fișier în dictionar/, ordonate după nr
    teme = []
    for f in sorted(glob.glob(os.path.join(a.privat, "dictionar", "*.json"))):
        with open(f, encoding="utf-8") as fh:
            T = json.load(fh)
        if T.get("cheie") != os.path.splitext(os.path.basename(f))[0]:
            eroare(f"{f}: cheia nu se potrivește cu numele fișierului")
        T["lectie"] = T["cheie"] in lectii
        teme.append(T)
    teme.sort(key=lambda T: T["nr"])
    vazute = set()
    for T in teme:
        for n in T["notiuni"]:
            if n["id"] in vazute:
                eroare(f"dicționar: id dublat {n['id']}")
            vazute.add(n["id"])
    scrie_json(os.path.join(DATE, "dictionar.json"), teme)
    scrie_json(os.path.join(DATE, "legaturi.json"), legaturi)

    # Fișierele de probleme care nu mai există în surse
    cunoscute = set(ids)
    for f in glob.glob(os.path.join(DATE, "probleme", "*.json")):
        if os.path.basename(f)[:-5] not in cunoscute and not a.doar:
            os.remove(f)
            print("  șters", f)

    print(f"Gata: {len(sprint)} probleme în sprint, {len(arhiva)} în arhivă, {len(etape)} etape, "
          f"{len(arbori)} arbori cu {len(noduri)} noduri, {len(legaturi)} legături.")


if __name__ == "__main__":
    main()
