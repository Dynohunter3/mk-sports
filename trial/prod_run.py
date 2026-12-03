"""Photo trial, part 2: the production photo job (mkdata/photos.py run()) end to end on the same sample of players,
with Wikidata's answer replaced by the sample (so only Commons is contacted). Writes a contact sheet of the crops of
players the old detector failed on, and the run's report."""
import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "pipeline"))
import cv2  # noqa: E402
import numpy as np  # noqa: E402

from mkdata import photos  # noqa: E402
from mkdata.http import HttpClient  # noqa: E402


class SampleWdqs:
    def __init__(self, answers):
        self.answers, self.requests = answers, 0

    def query(self, sparql):
        self.requests += 1
        return self.answers.pop(0) if self.answers else []


meta = json.load(open(HERE / "meta.json"))
P = json.load(open(HERE / "players.json"))
sample = {m["q"]: m["kind"] for m in meta.values()}
rows = []
for q in sample:
    for img in P[q]["img"][:1]:
        rows.append({"p": {"value": f"http://www.wikidata.org/entity/{q}"}, "pen": {"value": f"Player {q}"},
                     "dob": {"value": P[q]["dob"] + "T00:00:00Z"}, "img": {"value": img}})
root = HERE / "prod"
wd = SampleWdqs([[{"c": {"value": "http://www.wikidata.org/entity/Q1"}}], rows])
rep = photos.run(HttpClient(cache_dir=HERE / "cache"), root, wdqs=wd, budget=3000, max_seconds=2100, only=set(sample))
idx = json.load(open(root / "index.json"))
out = {k: v for k, v in rep.items() if k != "status"}
from collections import Counter  # noqa: E402
for kind in ("failed", "ok"):
    out[f"status_{kind}"] = dict(Counter(idx["players"][q].get("status", "pending") for q in sample if sample[q] == kind and q in idx["players"]))
json.dump(out, open(HERE / "prod_report.json", "w"), indent=1)
print(json.dumps(out, indent=1))

qs = sorted(q for q in sample if sample[q] == "failed" and (root / "i" / f"{q}.jpg").exists())
tiles = []
for i, q in enumerate(qs):
    im = cv2.imread(str(root / "i" / f"{q}.jpg"))
    im = cv2.copyMakeBorder(im, 0, 20, 0, 0, cv2.BORDER_CONSTANT, value=(255, 255, 255))
    f = idx["players"][q]["crop"]["file"]
    cv2.putText(im, f"{i} w{idx['files'][f].get('w', 0)}", (3, 175), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (0, 0, 0), 1)
    tiles.append(im)
while len(tiles) % 10:
    tiles.append(np.full_like(tiles[0], 255))
for k in range(0, len(tiles), 60):
    part = tiles[k : k + 60]
    cv2.imwrite(str(HERE / f"prod_sheet_{k // 60}.png"), np.vstack([np.hstack(part[i : i + 10]) for i in range(0, len(part), 10)]))
json.dump(qs, open(HERE / "prod_order.json", "w"))
