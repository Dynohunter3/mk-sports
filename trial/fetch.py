"""Dev experiment: Commons metadata + 500/960 px thumbnails for a sample of players (robot policy pacing)."""
import gzip, json, random, re, sys, time, urllib.error, urllib.parse, urllib.request
S = sys.argv[1]
UA = "MKSportsPhotoBot/1.0 (https://github.com/Dynohunter3/mk-sports; football player photos for the MK Sports app) Python-urllib/3"
P = json.load(open(f"{S}/players.json")); cr = json.load(open(f"{S}/credits.json"))["c"]
random.seed(7)
failed = sorted(q for q, p in P.items() if p["img"] and q not in cr)
ok = sorted(q for q, p in P.items() if p["img"] and q in cr)
files = {}
for kind, qs in (("failed", random.sample(failed, 320)), ("ok", random.sample(ok, 100))):
    for q in qs:
        files[urllib.parse.unquote(P[q]["img"][0].rsplit("/", 1)[-1]).replace("_", " ")] = (kind, q)
def get(url, tries=2):
    for t in range(tries):
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Encoding": "gzip"}), timeout=60)
            b = r.read()
            return gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b
        except urllib.error.HTTPError as e:
            if e.code != 429 or t == tries - 1: raise
            wait = min(int(e.headers.get("Retry-After") or 60), 300)
            print("429, waiting", wait, flush=True); time.sleep(wait)
names = list(files); meta = {}
for i in range(0, len(names), 50):
    batch = names[i:i + 50]
    url = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode({"action": "query", "titles": "|".join("File:" + f for f in batch), "prop": "imageinfo",
        "iiprop": "extmetadata|size|url", "iiurlwidth": "500", "format": "json", "formatversion": "2", "iiextmetadatafilter": "LicenseShortName|DateTimeOriginal", "maxlag": "5"})
    d = json.loads(get(url)); time.sleep(5)
    norm = {n["to"]: n["from"] for n in d["query"].get("normalized", [])}
    for pg in d["query"]["pages"]:
        t = pg["title"]; f = norm.get(t, t).split(":", 1)[-1]
        ii = (pg.get("imageinfo") or [{}])[0]
        kind, q = files.get(f, ("?", "?"))
        t500 = ii.get("thumburl", "")
        meta[f] = {"kind": kind, "q": q, "w": ii.get("width"), "h": ii.get("height"), "lic": ii.get("extmetadata", {}).get("LicenseShortName", {}).get("value", ""),
                   "t500": t500, "t960": re.sub(r"/500px-", "/960px-", t500) if (ii.get("width") or 0) > 960 and "/500px-" in t500 else ""}
json.dump(meta, open(f"{S}/meta.json", "w"))
print("metadata", len(meta), flush=True)
n = 0
for f, m in meta.items():
    for w in (500, 960):
        u = m.get(f"t{w}")
        if not u: continue
        u = re.sub(r"^https://thumb\.wikimedia\.org/", "https://upload.wikimedia.org/", u.split("?", 1)[0])
        try:
            open(f"{S}/img/{m['q']}_{w}.bin", "wb").write(get(u)); n += 1
        except Exception as e:
            print("fail", f, w, e, flush=True)
        time.sleep(0.6)
print("downloaded", n, flush=True)
