"""Photo trial: the current Haar crop against YuNet on a sample of players. Writes contact sheets to check by eye.

usage: python evaluate.py <dir>
"""
import json
import os
import sys
from collections import Counter

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "pipeline"))
import cv2  # noqa: E402
import numpy as np  # noqa: E402

from mkdata import photos as ph  # noqa: E402

S = sys.argv[1]
MODEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "pipeline", "mkdata", "models", "face_detection_yunet_2023mar.onnx")
meta = {m["q"]: m for m in json.load(open(f"{S}/meta.json")).values()}
det = cv2.FaceDetectorYN.create(MODEL, "", (320, 320), 0.5, 0.3, 50)


def yunet(img):
    h, w = img.shape[:2]
    det.setInputSize((w, h))
    _, f = det.detect(img)
    return [] if f is None else [tuple(map(float, r)) for r in f]


def new_crop(body):
    """(jpeg, why, info): the largest face at any score >= 0.5; the score is kept so thresholds can be chosen afterwards."""
    img = cv2.imdecode(np.frombuffer(body, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return None, "bad-image", {}
    h, w = img.shape[:2]
    fs = sorted(yunet(img), key=lambda f: -f[2] * f[3])
    if not fs:
        return None, "no-face", {}
    big = fs[0]
    info = {"score": round(big[14], 3), "fw": round(big[2] / w, 3), "fpx": int(big[2]), "n": len(fs)}
    if len(fs) > 1 and fs[1][2] >= 0.75 * big[2]:
        return None, "two-faces", info
    box = ph.crop_box(w, h, tuple(int(round(v)) for v in big[:4]))
    if not box:
        return None, "too-small", info
    x0, y0, side = box
    out = cv2.resize(img[y0 : y0 + side, x0 : x0 + side], (160, 160), interpolation=cv2.INTER_AREA if side >= 160 else cv2.INTER_CUBIC)
    ok, buf = cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, 82])
    jpeg = buf.tobytes()
    g = [f for f in yunet(out) if abs(f[0] + f[2] / 2 - 80) < 35 and abs(f[1] + f[3] / 2 - 80) < 40]
    info["recheck"] = round(max((f[14] for f in g), default=0), 3)
    info["haar_check"] = ph.verify_crop(jpeg)
    info["side"] = side
    return jpeg, "ok", info


res = {}
os.makedirs(f"{S}/out", exist_ok=True)
for q, m in meta.items():
    r = {"kind": m["kind"], "lic": m["lic"]}
    for w in (500, 960):
        p = f"{S}/img/{q}_{w}.bin"
        if not os.path.exists(p):
            continue
        body = open(p, "rb").read()
        if w == 500:
            _, r["old"] = ph.face_crop_jpeg(body)
        jn, why, info = new_crop(body)
        r[f"new{w}"] = why
        r[f"info{w}"] = info
        if jn and "crop" not in r:
            r["crop"] = w
            open(f"{S}/out/{q}.jpg", "wb").write(jn)
    res[q] = r
json.dump(res, open(f"{S}/eval.json", "w"), indent=0)

for kind in ("failed", "ok"):
    rs = [r for r in res.values() if r["kind"] == kind and "old" in r]
    print(kind, len(rs))
    print("  old:", dict(Counter(r["old"] for r in rs)))
    print("  new500:", dict(Counter(r.get("new500") for r in rs)))
    print("  new960:", dict(Counter(r.get("new960") for r in rs if "new960" in r)))
    print("  any crop:", sum("crop" in r for r in rs))


def sheet(items, name):
    tiles = []
    for i, (q, label) in enumerate(items):
        im = cv2.imread(f"{S}/out/{q}.jpg")
        im = cv2.copyMakeBorder(im, 0, 20, 0, 0, cv2.BORDER_CONSTANT, value=(255, 255, 255))
        cv2.putText(im, label, (3, 175), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (0, 0, 0), 1)
        tiles.append(im)
    while len(tiles) % 8:
        tiles.append(np.full_like(tiles[0], 255))
    cv2.imwrite(f"{S}/{name}", np.vstack([np.hstack(tiles[i : i + 8]) for i in range(0, len(tiles), 8)]))


# previously failed players that YuNet crops, lowest score first (where mistakes would be)
def score(r):
    return r[f"info{r['crop']}"]["score"]


fq = sorted((q for q, r in res.items() if r["kind"] == "failed" and "crop" in r), key=lambda q: score(res[q]))
items = [(q, f"{i} {score(res[q]):.2f} {res[q]['crop']}") for i, q in enumerate(fq)]
for k in range(0, len(items), 48):
    sheet(items[k : k + 48], f"sheet_failed_{k // 48}.png")
json.dump(fq, open(f"{S}/sheet_order.json", "w"))
oq = sorted((q for q, r in res.items() if r["kind"] == "ok" and "crop" in r), key=lambda q: score(res[q]))
sheet([(q, f"{i} {score(res[q]):.2f}") for i, q in enumerate(oq)][:48], "sheet_ok.png")
print("sheets:", (len(items) + 47) // 48)
