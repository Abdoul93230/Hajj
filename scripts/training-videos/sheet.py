"""Planche contact d'un tutoriel : une ligne par étape (avant | après)."""
import json, sys, os
from PIL import Image, ImageDraw

d = sys.argv[1]
shots = json.load(open(os.path.join(d, "shots.json"), encoding="utf-8"))
W = 760
rows = []
for i, s in enumerate(shots):
    cells = []
    for key, rk, col in (("before", "target", "red"), ("after", "afterTarget", "blue")):
        if not s.get(key):
            continue
        im = Image.open(s[key]).convert("RGB")
        k = W / im.width if s["device"] == "desktop" else 600 / im.height
        r = s.get(rk) if key == "after" else s.get("target")
        dr = ImageDraw.Draw(im)
        if r:
            dr.rectangle([r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"]], outline=col, width=6)
        im = im.resize((int(im.width * k), int(im.height * k)))
        cells.append(im)
    h = max(c.height for c in cells)
    row = Image.new("RGB", (sum(c.width for c in cells) + 10 * len(cells), h + 10), "white")
    x = 0
    for c in cells:
        row.paste(c, (x, 0)); x += c.width + 10
    rows.append(row)
sheet = Image.new("RGB", (max(r.width for r in rows), sum(r.height for r in rows)), "white")
y = 0
for r in rows:
    sheet.paste(r, (0, y)); y += r.height
sheet.save(os.path.join(d, "planche.jpg"), quality=80)
