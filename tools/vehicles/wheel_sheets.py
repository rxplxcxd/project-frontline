"""Joins the seven wheel-validation renders of each vehicle into one labelled contact sheet.

Run after blender/tools/validate_wheels.py (npm run validate:wheels does both). Needs Pillow.
Reads documentation/quality/vehicles/wheels-report.json and <vehicle>-<view>.png, writes
<vehicle>-sheet.jpg and removes the single PNGs.
"""
import json
import os

from PIL import Image, ImageDraw

DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "documentation", "quality", "vehicles")
VIEWS = ["front34", "rear34", "wheel", "left", "right", "front", "rear"]

path = os.path.join(DIR, "wheels-report.json")
rep = json.load(open(path))
for name, res in rep["vehicles"].items():
    files = [os.path.join(DIR, f"{name}-{v}.png") for v in VIEWS]
    if not all(os.path.exists(f) for f in files):
        continue
    ims = [Image.open(f).convert("RGB") for f in files]
    w, h = ims[0].size
    sheet = Image.new("RGB", (w * 4, h * 2), (20, 24, 28))
    d = ImageDraw.Draw(sheet)
    for i, (im, v) in enumerate(zip(ims, VIEWS)):
        x, y = (i % 4) * w, (i // 4) * h
        sheet.paste(im, (x, y))
        d.rectangle([x + 6, y + 6, x + 16 + 8 * len(v), y + 26], fill=(10, 14, 18))
        d.text((x + 11, y + 10), v, fill=(235, 235, 235))
    lines = [name, ""]
    lines += [f"{r['wheel']}: R {r['radius']} m, rim {r['rim_ratio']}, w/d {r['width_ratio']}, ground {r['ground']}" for r in res["wheels"]]
    lines += ["", "checks: " + ("OK" if not res["problems"] else "; ".join(res["problems"]))]
    for k, line in enumerate(lines):
        d.text((3 * w + 12, h + 14 + k * 16), line, fill=(220, 225, 230))
    sheet.save(os.path.join(DIR, f"{name}-sheet.jpg"), quality=82)
    res["views"] = [f"documentation/quality/vehicles/{name}-sheet.jpg"]
    for f in files:
        os.remove(f)
json.dump(rep, open(path, "w"), indent=1)
print("sheets:", ", ".join(rep["vehicles"]))
