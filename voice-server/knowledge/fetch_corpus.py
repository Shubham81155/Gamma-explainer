"""Download the knowledge corpus: Wikipedia articles (CC BY-SA 4.0) + NASA pages (US government work, generally public
domain; check nasa.gov/nasa-brand-center/images-and-media for usage rules) and split it into passages.

Output: data/passages.json  (list of {id, body, source, title, url, license, text})
The corpus is NOT committed to git (regenerate with this script). Requests use a generic user agent with no personal data.
"""
import json, re, sys, time, urllib.parse, urllib.request
from html.parser import HTMLParser
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "data" / "passages.json"
UA = "AetherExplainerBot/0.1 (educational project)"
LESSON = json.loads((HERE.parent.parent / "solar-system" / "src" / "data" / "solar-system.json").read_text(encoding="utf-8"))

WIKI = {"sun": "Sun", "mercury": "Mercury (planet)", "venus": "Venus", "earth": "Earth", "mars": "Mars", "jupiter": "Jupiter",
        "saturn": "Saturn", "uranus": "Uranus", "neptune": "Neptune", "moon": "Moon", "solar-system": "Solar System"}
NASA_PAGES = {b["id"]: f"https://science.nasa.gov/{b['id']}/facts/" for b in LESSON["bodies"]}
NASA_PAGES["moon"] = "https://science.nasa.gov/moon/facts/"
NASA_SHEET = {b["id"]: f"https://nssdc.gsfc.nasa.gov/planetary/factsheet/{b['id']}fact.html" for b in LESSON["bodies"]}
NASA_SHEET["moon"] = "https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html"
NASA_SHEET["sun"] = "https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html"
BODY_NAME = {b["id"]: b["name"] for b in LESSON["bodies"]} | {"moon": "Moon", "solar-system": "Solar System"}


def get(url, retries=3):
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:
            print(f"  retry {i+1} {url}: {e}", file=sys.stderr); time.sleep(2)
    return None


class TextGrab(HTMLParser):
    """Collect paragraph / list text from an HTML page, skipping navigation, scripts and footers."""
    SKIP = {"script", "style", "nav", "footer", "header", "aside", "noscript", "form", "svg", "button"}
    KEEP = {"p", "li", "h2", "h3"}
    def __init__(self):
        super().__init__(); self.skip = 0; self.cur = None; self.buf = []; self.out = []
    def handle_starttag(self, tag, attrs):
        if tag in self.SKIP: self.skip += 1
        elif tag in self.KEEP and not self.skip: self.cur = tag; self.buf = []
    def handle_endtag(self, tag):
        if tag in self.SKIP and self.skip: self.skip -= 1
        elif tag == self.cur:
            t = re.sub(r"\s+", " ", "".join(self.buf)).strip()
            if t: self.out.append((tag, t))
            self.cur = None
    def handle_data(self, d):
        if self.cur and not self.skip: self.buf.append(d)


class SheetGrab(HTMLParser):
    """NASA fact sheet tables -> 'Label: value' lines."""
    def __init__(self):
        super().__init__(); self.row = []; self.cell = None; self.rows = []
    def handle_starttag(self, tag, attrs):
        if tag == "tr": self.row = []
        elif tag in ("td", "th"): self.cell = []
    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.cell is not None:
            self.row.append(re.sub(r"\s+", " ", "".join(self.cell)).strip()); self.cell = None
        elif tag == "tr" and self.row: self.rows.append(self.row)
    def handle_data(self, d):
        if self.cell is not None: self.cell.append(d)


def nasa_facts(body):
    html = get(NASA_PAGES[body])
    if not html: return []
    g = TextGrab(); g.feed(html)
    seen, paras = set(), []
    for tag, t in g.out:
        if len(t.split()) < 8 or t[-1] not in ".!?" or t in seen: continue          # headlines / menu items have no full stop
        if re.search(r"\b(NASA['\u2019]s|Artemis|Expedition \d+|Sign up|Subscribe|Privacy|Follow|Share)\b.*\b(Mission|Crew|Newsletter|Release)", t) and body not in t: continue
        seen.add(t); paras.append(t)
    return paras


def nasa_sheet(body):
    html = get(NASA_SHEET[body])
    if not html: return []
    g = SheetGrab(); g.feed(html)
    name, lines = BODY_NAME[body], []
    for r in g.rows:
        r = [c for c in r if c]
        if len(r) < 2 or r[0].rstrip(":") == name or r[0].lower().startswith(("bulk parameters", "orbital parameters", "observational parameters")):
            continue
        label, vals = r[0], r[1:]
        if len(vals) >= 2 and name != "Sun":
            lines.append(f"{name} fact sheet, {label}: {vals[0]} (Earth: {vals[1]}).")
        else:
            lines.append(f"{name} fact sheet, {label}: {vals[0]}.")
    return lines


CITATION = re.compile(r"ISBN|doi:|arXiv|Retrieved|et al\.|\(\d{4}\)\.|\bpp?\.\s?\d|Bibcode|\bvol\.|Outline of|List of|Index of")


def looks_like_prose(p):
    """Wikipedia extracts end with 'See also' / references / external-link lines; keep only real sentences."""
    words = p.split()
    if len(words) < 12 or p[-1] not in '.!?")' or CITATION.search(p):
        return False
    digits = sum(c.isdigit() for c in p) / len(p)
    return digits < 0.12 and p.count(" – ") < 2


def wiki_text(title):
    url = ("https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&exsectionformat=plain&redirects=1"
           f"&format=json&titles={urllib.parse.quote(title)}")
    raw = get(url)
    if not raw: return []
    page = list(json.loads(raw)["query"]["pages"].values())[0]
    paras = [p.strip() for p in page.get("extract", "").split("\n") if len(p.strip()) > 50]
    return [p for p in paras if looks_like_prose(p)]


def chunk(paras, target=90, hard=140):
    """Group paragraphs into ~target-word passages; split oversized paragraphs at sentence boundaries."""
    out, cur, n = [], [], 0
    def flush():
        nonlocal cur, n
        if cur: out.append(" ".join(cur)); cur, n = [], 0
    for p in paras:
        sents = re.split(r"(?<=[.!?])\s+", p)
        for s in sents:
            w = len(s.split())
            if n + w > hard: flush()
            cur.append(s); n += w
            if n >= target: flush()
    flush()
    return out


def main():
    passages = []
    def add(body, source, title, url, lic, texts):
        for t in texts:
            passages.append({"id": len(passages), "body": body, "source": source, "title": title, "url": url, "license": lic, "text": t})
    for body, title in WIKI.items():
        print("wikipedia:", title)
        url = "https://en.wikipedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_"))
        add(body, "Wikipedia", title, url, "CC BY-SA 4.0", chunk(wiki_text(title)))
    for body in NASA_PAGES:
        print("nasa facts:", body)
        add(body, "NASA", f"NASA Science: {BODY_NAME[body]} facts", NASA_PAGES[body], "NASA (public domain, check usage guidelines)", chunk(nasa_facts(body)))
    for body in NASA_SHEET:
        print("nasa fact sheet:", body)
        lines = nasa_sheet(body)
        add(body, "NASA", f"NASA Planetary Fact Sheet: {BODY_NAME[body]}", NASA_SHEET[body], "NASA (public domain, check usage guidelines)", chunk(lines, target=60, hard=90))
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(passages, ensure_ascii=False), encoding="utf-8")
    from collections import Counter
    print("passages:", len(passages), dict(Counter(p["source"] for p in passages)), "->", OUT)

if __name__ == "__main__":
    main()
