"""
Finds the mortar joints in the brick scan, so that holes in brickwork follow the bricks one sees.
Joints are pale and lie deeper than the stones: rows first, then the upright joints of each course.

  python -I tools/materials/joints.py <textures/brick folder> <out.json> [check picture.jpg]

Writes engine/wreck/bricks.json: courses as [from, to, [upright joints]] in thousandths of one repeat.
"""
import json
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter1d
from scipy.signal import find_peaks

SRC, OUT = sys.argv[1:3]
colour = np.asarray(Image.open(f"{SRC}/albedo.webp").convert("RGB")).astype(float)
open_ = np.asarray(Image.open(f"{SRC}/orm.jpg").convert("RGB")).astype(float)[..., 0] / 255
N = len(colour)
strength = colour.max(-1)
joint = 1 - (strength - colour.min(-1)) / np.maximum(strength, 1) + (1 - open_) * 0.8


def peaks(line, fine, broad, **k):
    """Peaks of a line that repeats: smoothed a little, its slow changes taken out."""
    r = np.concatenate([line] * 3)
    at, _ = find_peaks(gaussian_filter1d(r, fine) - gaussian_filter1d(r, broad), **k)
    return [int(p) - N for p in at if N <= p < 2 * N]


rows = peaks(joint.mean(1), 1.2, 14, distance=16, prominence=0.012)
courses = []
for i, a in enumerate(rows):
    b = rows[(i + 1) % len(rows)] + (N if i + 1 == len(rows) else 0)
    band = np.stack([joint[y % N] for y in range(a + 5, b - 5)]).mean(0)
    courses.append((a, b, peaks(band, 1.6, 26, distance=26, prominence=0.07)))

if len(sys.argv) > 3:
    im = Image.fromarray(colour.astype(np.uint8)).resize((2 * N, 2 * N))
    d = ImageDraw.Draw(im)
    for a, b, k in courses:
        d.line([(0, a * 2), (2 * N, a * 2)], fill=(0, 255, 255), width=2)
        for x in k:
            d.line([(x * 2, a * 2), (x * 2, min(b, N) * 2)], fill=(255, 255, 0), width=3)
    im.save(sys.argv[3], quality=85)

t = lambda v: round(v * 1000 / N)
courses = [(N - b, N - a, k) for a, b, k in reversed(courses)]  # counted upwards, as on the wall
note = "Mortar joints of the brick scan (textures/brick, tools/materials/joints.py), in thousandths of one repeat: course from, to, upright joints. Holes in brickwork follow them."
body = ",\n".join(f"  [{t(a)},{t(b)},[{','.join(str(t(x)) for x in k)}]]" for a, b, k in courses)
open(OUT, "w").write('{\n "note": ' + json.dumps(note) + ',\n "courses": [\n' + body + "\n ]\n}\n")
print(len(courses), "courses,", sum(len(k) for *_, k in courses), "upright joints")
