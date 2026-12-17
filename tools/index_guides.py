"""Reconstruit le catalogue à partir des noms FR de DofusDB et des URL de DPLN."""
from pathlib import Path
import json
import time
import subprocess
import re
import unicodedata
from lxml import html, etree

BASE = "https://www.dofuspourlesnoobs.com/"
ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache"
CACHE.mkdir(exist_ok=True)

def fetch(url, key):
    file = CACHE / key
    if not file.exists():
        print("Téléchargement", key, flush=True)
        data = subprocess.check_output(["curl", "-gfLsS", "--retry", "3", "--max-time", "40", url])
        file.write_bytes(data)
        time.sleep(.4)
    return file.read_bytes()

def names(endpoint):
    skip = 0
    while True:
        url = (f"https://api.dofusdb.fr/{endpoint}?$limit=50&$skip={skip}"
               "&$select[]=name&$select[]=id&lang=fr")
        result = json.loads(fetch(url, f"{endpoint}-{skip}.json"))
        assert result["skip"] == skip and result["data"]
        for item in result["data"]:
            if item["name"].get("fr"):
                yield item["name"]["fr"].strip()
        skip += len(result["data"])
        if skip >= result["total"]:
            return

def norm(title):
    text = title.lower().replace("œ", "oe").replace("æ", "ae")
    return re.sub("[^a-z0-9]", "", unicodedata.normalize("NFKD", text))

def decode(slug):
    return re.sub(r"(?:([aeiouy])(?:acute|grave|uml|circ)|ccedil|oelig|aelig|nbsp)",
                  lambda m: m[1] or {"ccedil":"c", "oelig":"oe", "aelig":"ae","nbsp":""}[m[0]],
                  slug[:-5].lower().replace("rsquo",""))

def read_page(path, cache):
    return html.fromstring(fetch(BASE + path,cache).decode("utf8"))

def paths():
    root = etree.fromstring(fetch(BASE+"sitemap.xml","sitemap.xml"))
    return {e.text[len(BASE):] for e in root.findall('.//{*}loc') if e.text.startswith(BASE) and
            re.fullmatch(r"[a-z0-9_-]+\.html",e.text[len(BASE):])}

def links():
    page = read_page("donjons.html","donjons.html")
    for tr in page.xpath("//tbody")[0].xpath('.//tr'):
        cells = tr.xpath("td")
        if "existe plus" in cells[1].text_content() or "Anomalies" in cells[3].text_content():
            continue
        for a in cells[1].xpath(".//a"):
            yield [a.text_content().strip(),a.get("href").split("/")[-1], *[s.strip() for s in cells[2].itertext() if s.strip()]]

# Keep explicit differences separate from automatic exact matches.
SPECIAL = {
    "Premières armes":"premieres-armes.html",
    "Gros œuvre au château d'Allister": "gros-oeliguvres-au-chacircteau-dallister.html",
    "Bienvenue au Krazybwork saloon": "bienvenue-au-krazybwok-saloon.html",
    "Crocs en jambe": "crocs-en-jambes.html",
    "Faire le tas de pins": "faire-le-tas-de-pin.html",
    "L'essentiel est dans Lac Gelé": "lessentiel-est-dans-le-lac-geleacute.html",
    "Reconnaissance de dette": "reconnaissance-de-dettes.html",
    "Squelettes et amulette": "squelettes-et-amulettes.html",
    "Sanctuaires de famille": "sanctuaire-de-famille.html",
    "Le dragon des forêts": "le-dragon-des-foret.html",
    "L'invasion des profanateurs de sépultures": "l-invasion-des-profanateurs-de-sepulture.html",
}
GROUPS = {
    "Le Safari des âmes ": "le-safari-des-acircmes.html",
    "Gare aux krokilles ": "gare-aux-krokilles-juveacutenilesnovicesmaturesveacuteneacuterables.html",
    **{key+" pour ": slug+"-pour-touristeamateurspeacutecialisteexpert.html" for key,slug in
       [("Éklate vulkaine","eklate-vulkaine"),("Cueillette de coquillages","cueillette-de-coquillages"),
        ("Chasse aux Krokilles","chasse-aux-krokilles"), ("Kilukru","kilukru")]}
}

def build():
    all_paths = paths()
    quests = {norm(n):n for n in names("quests")}
    targets = {norm(decode(p)):p for p in sorted(all_paths)}
    for n,p in SPECIAL.items():
        targets[norm(n)] = p
    q = []
    for k,n in sorted(quests.items()):
        page = targets.get(k) or next((v for g,v in GROUPS.items() if n.startswith(g)),None)
        if page and page in all_paths:
            q.append([n,page])
    full = {norm(n):n for n in names("dungeons") if not n.startswith("Expédition")}
    d = []
    for label,path,*bosses in links():
        assert path in all_paths, path
        official = full.get(norm(label)) or full.get(norm(decode(path))) or label
        if label == "Minotot":
            official = "Salle du Minotot"
        if "aventure" in label.lower():
            bosses = []
        if label == "Zuhul, gardien de la Source":
            bosses.append("Pinacle du Temple")
        if label == "Cour du Bouftou Royal":
            bosses.append("Donjon des Bouftous")
        d.append([official,path,*dict.fromkeys(n for n in [label,*bosses] if norm(n)!=norm(official))])
    assert len(d)>120 and len(q)>1400
    return {"d": d, "q":q}

if __name__ == "__main__":
    data = build()
    print(len(data['d']), 'entrées donjon et boss,', len(data['q']), 'quêtes')
    # One entry per line keeps Git diffs readable.
    def rows(values):
        return ',\n'.join(json.dumps(row,ensure_ascii=False) for row in values)
    (ROOT/'app'/'guides.json').write_text('{"d":[\n'+rows(data["d"])+'],\n"q":[\n'+rows(data['q'])+']}\n', encoding='utf8')
