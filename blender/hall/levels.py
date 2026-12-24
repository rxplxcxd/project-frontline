"""
How bright the baked light really is, thing by thing: what lies at the top of the stored range glows in
the game instead of showing its surface. Lamps are set by these numbers, not by eye.

    python blender/hall/levels.py <work dir> [zone ...]

Values are as the game reads them (GAIN applied); RANGE is the brightest one it can store.
"""
import os
import sys

import bpy  # noqa: F401  (brings mathutils along)
import numpy as np

import geo
import pieces
import props
import structure

GAIN, RANGE = 5.5, 7.
work, zones = sys.argv[1], sys.argv[2:]
g = structure.build(geo.Geo())
props.dress()
S, M = pieces.structure(g.patches), pieces.models(props.PUT)
L = [np.load(os.path.join(work, f'light{k}.npz')) for k in (0, 1)]
day, lamps = [np.asarray(z['corners'], np.float32) @ (.2126, .7152, .0722) * GAIN for z in L]
if len(day) == sum(len(m['p']) for m in M):
    n, rows = 0, []
    for m, q in zip(M, props.PUT):
        a, b = day[n:n + len(m['p'])], lamps[n:n + len(m['p'])]
        n += len(a)
        rows.append((q[8], q[0], *[round(v, 1) for v in (q[1], q[2], q[3])], np.median(a), np.median(b), np.percentile(b, 95), (a + b > RANGE).mean() * 100))
    print(f'{"zone":10}{"model":13}{"place":>22}{"day":>7}{"lamps":>8}{"top 5%":>8}{"over":>7}')
    for r in sorted(rows, key=lambda r: (r[0], -r[7])):
        if (not zones or r[0] in zones) and (r[7] > RANGE * .6 or zones):
            print(f'{r[0]:10}{r[1]:13}{str(r[2:5]):>22}{r[5]:7.2f}{r[6]:8.2f}{r[7]:8.2f}{r[8]:6.0f}%')
else:
    print('models: placed differently than when the light was gathered')
# the structure: wide pieces by what they are made of
img = [np.asarray(z['light'], np.float32) @ (.2126, .7152, .0722) * GAIN for z in L]
out = []
for i in np.where(S['own'])[0]:
    a, b = S['size'][i][::-1] if S['turn'][i] else S['size'][i]
    x, y = S['at'][i]
    if a * b < 12:
        continue
    v = img[1][y:y + b, x:x + a]
    c = S['p'][i].mean(0)
    out.append((np.percentile(v, 95), np.median(v), np.median(img[0][y:y + b, x:x + a]), S['m'][i], c, (v > RANGE).mean() * 100))
out.sort(key=lambda r: -r[0])
print(f'\n{"surface":10}{"middle":>24}{"day":>7}{"lamps":>8}{"top 5%":>8}{"over":>7}')
for top, mid, d, m, c, over in out[:40]:
    print(f'{m:10}{str(tuple(round(float(v), 1) for v in c)):>24}{d:7.2f}{mid:8.2f}{top:8.2f}{over:6.0f}%')
