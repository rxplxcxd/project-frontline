"""
What the staff of the hall made and hung up themselves: the big fir in its oil drum, wreaths, boughs along edges,
snowflakes cut from sheet metal and from paper, a garland of barrier tape, strings of lamps.

  python blender/hall/festive_own.py [season]

Needs boughs.py's pictures. Writes forms like slim.mjs does (<cache>/hall/x_*.bin, .json and pictures) and
<cache>/hall/x_lamps.json: every little lamp with its place, size, colour and what it hangs on.
Everything is written down in the game's metres (x to the right, y up, z into the hall) and saved the way models are.
"""
import json
import math
import os
import random
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.abspath(os.path.join(HERE, '..', '..', '.asset-cache', 'hall'))
BOUGH = os.path.abspath(os.path.join(HERE, '..', '..', '.asset-cache', 'own__hall', 'bough'))
UP = np.array((0., 1., 0.))


def unit(v):
    v = np.asarray(v, float)
    return v / max(1e-9, np.linalg.norm(v))


# ---------------------------------------------------------------- colours of small things
#        colour, roughness, metal
PALETTE = {
    'red': ('#8e1016', .30, 0), 'red_satin': ('#a3161a', .52, 0), 'orange': ('#e85e12', .34, 0), 'copper': ('#c8693a', .24, 1), 'steel': ('#c3c8cc', .26, 1), 'brass': ('#c79a45', .27, 1),
    'black': ('#17181a', .42, 0), 'olive': ('#4a4e33', .6, 0), 'bark': ('#4b3a2b', .92, 0), 'cable': ('#10130f', .55, 0), 'wax': ('#e9e0c9', .5, 0), 'white': ('#e6e7e6', .7, 0),
    'enamel': ('#dfe3e4', .24, 0), 'blue': ('#1f3a63', .3, 0), 'brushed': ('#a9adb0', .4, 1), 'primer': ('#6b2f22', .7, 0),
}
CELL = {k: i for i, k in enumerate(PALETTE)}
SIDE = 4                    # cells along the palette


def cell(name):
    i = CELL[name]
    return ((i % SIDE + .5) / SIDE, (i // SIDE + .5) / SIDE)


def lin(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def pictures():
    os.makedirs(CACHE, exist_ok=True)
    n = 32
    col, orm = Image.new('RGB', (SIDE * n, SIDE * n)), Image.new('RGB', (SIDE * n, SIDE * n))
    for k, (c, r, m) in PALETTE.items():
        i = CELL[k]
        box = (i % SIDE * n, i // SIDE * n, i % SIDE * n + n, i // SIDE * n + n)
        col.paste(c, box)
        orm.paste((255, int(r * 255), int(m * 255)), box)
    col.save(os.path.join(CACHE, 'x_palette_col.png'))
    orm.save(os.path.join(CACHE, 'x_palette_orm.png'))
    # barrier tape: one turn of its stripes
    W, H = 256, 64
    t = Image.new('RGB', (W * 4, H * 4), '#e4570c')
    d = ImageDraw.Draw(t)
    for i in range(-1, 3):
        x = i * W * 2 + 60
        d.polygon([(x, H * 4), (x + W, H * 4), (x + W + H * 4, 0), (x + H * 4, 0)], fill='#141414')
    t = t.resize((W, H), Image.LANCZOS)
    a = np.asarray(t).astype(float) * (1 + np.random.default_rng(3).normal(0, .02, (H, W, 1)))
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(os.path.join(CACHE, 'x_tape_col.png'))
    paper()
    snow()
    for k in ('col', 'nor', 'orm'):
        Image.open(os.path.join(BOUGH, f'bough_{k}.png')).save(os.path.join(CACHE, f'x_bough_{k}.png'))


def paper():
    """Four snowflakes cut from folded copy paper."""
    S = 256
    rnd = random.Random(12)
    out = np.zeros((S * 2, S * 2, 4), np.uint8)
    yy, xx = np.mgrid[0:S * 2, 0:S * 2]
    x, y = (xx + .5) / S - 1, (yy + .5) / S - 1
    r = np.hypot(x, y)
    a = np.abs((np.arctan2(y, x) / math.tau * 6 + .5) % 1 - .5) * math.tau / 6          # folded: 0 .. 30 degrees
    u, v = r * np.cos(a), r * np.sin(a)
    for k in range(4):
        rim = [.93 - .16 * np.abs(np.sin(a * (6 + 6 * (k % 2)))), .96 - .5 * a, .9 + .07 * np.cos(a * 18), .97 - .28 * np.abs(np.sin(a * 9))][k]
        keep = r < rim
        for i in range(7 + k % 3):
            c = .2 + i * .105 + rnd.uniform(-.02, .02)
            size = rnd.uniform(.03, .062)
            kind = rnd.randrange(3)
            on = rnd.random() < .5                                    # cut from the fold or from the open edge
            dv = v if on else np.abs(np.tan(math.radians(30)) * u - v) * .87
            if kind == 0:
                keep &= ~(np.abs(u - c) / size + dv / (size * 1.5) < 1)
            elif kind == 1:
                keep &= ~(np.hypot(u - c, dv) < size * .85)
            else:
                keep &= ~((np.abs(u - c) < size * .55) & (dv < size * 1.7 * (1 - (u - c + size) / size / 2.4)))
        keep |= r < .1
        m = Image.fromarray((keep * 255).astype(np.uint8)).resize((S, S), Image.LANCZOS)
        fold = 232 + 12 * np.cos(np.arctan2(y, x) * 6)[::2, ::2] - 5 * (r[::2, ::2] > .6)
        box = (k % 2 * S, k // 2 * S)
        out[box[1]:box[1] + S, box[0]:box[0] + S, :3] = fold[..., None]
        out[box[1]:box[1] + S, box[0]:box[0] + S, 3] = np.asarray(m)
    Image.fromarray(out, 'RGBA').save(os.path.join(CACHE, 'x_paper_col.png'))


def noise(rng, S, cells):
    q = Image.fromarray((rng.random((cells, cells)) * 255).astype(np.uint8))
    return np.asarray(q.resize((S, S), Image.BICUBIC)).astype(float) / 255


def snow():
    """The ground outside and what the wind has carried in at the gate: tracks of lorries, thin at the edge."""
    S = 512
    rng = np.random.default_rng(5)
    v, u = np.mgrid[0:S, 0:S] / S                      # v: 0 far outside, 1 inside
    n = noise(rng, S, 7) * .55 + noise(rng, S, 24) * .3 + noise(rng, S, 90) * .15
    white = .80 + .10 * n
    for c in (.40, .455, .545, .60):                   # wheels
        d = np.abs(u - c - .012 * np.sin(v * 5 + c * 9)) / .017
        track = np.clip(1.25 - d, 0, 1) * (.75 + .25 * np.sin(v * 520))
        white -= track * .42
    white -= np.clip(noise(rng, S, 40) - .72, 0, 1) * .5
    col = np.stack([white * .955, white * .985, white * 1.03], -1)
    # inside it melts: only drifts remain
    edge = np.clip((v - .885) / .11, 0, 1)
    alpha = np.where(edge <= 0, 1, np.clip((n - .28 - edge * .42) * 9 + .5, 0, 1))
    alpha *= np.clip(np.minimum(u, 1 - u) * 40, 0, 1) * np.clip(v * 40, 0, 1)
    Image.fromarray(np.dstack([np.clip(col, 0, 1) * 255, alpha * 255]).astype(np.uint8), 'RGBA').save(os.path.join(CACHE, 'x_snow_col.png'))


SKIN = {
    'palette': dict(col='x_palette_col.png', orm='x_palette_orm.png', rough=1., metal=1.), 'tape': dict(col='x_tape_col.png', rough=.38), 'amber': dict(factor=[1., .32, .03, 1.], rough=.3, emissive=[1., .4, .05]),
    'bough': dict(col='x_bough_col.png', nor='x_bough_nor.png', orm='x_bough_orm.png', rough=1., metal=0., alpha='MASK'), 'paper': dict(col='x_paper_col.png', rough=.85, alpha='MASK'),
    'snow': dict(col='x_snow_col.png', rough=.7, alpha='MASK'),
}


class Form:
    """Corners and triangles of one thing, one list per surface."""

    def __init__(self, *skins):
        self.skins = skins
        self.v = {k: [] for k in skins}
        self.f = {k: [] for k in skins}

    def add(self, skin, p, n, t, faces):
        p, n, t = np.asarray(p, float), np.asarray(n, float), np.asarray(t, float)
        if t.ndim == 1:
            t = np.tile(t, (len(p), 1))
        base = sum(len(q) for q in self.v[skin])
        self.v[skin].append(np.hstack([p, n, t]))
        # corners run the way the normals look
        for a, b, c in np.asarray(faces, int):
            g = np.cross(p[b] - p[a], p[c] - p[a])
            # (seen from outside; the game's space is mirrored, a cross product points the other way round there)
            self.f[skin].append((base + a, base + b, base + c) if g @ (n[a] + n[b] + n[c]) > 0 else (base + a, base + c, base + b))

    def grid(self, skin, P, N, T):
        """Rows of points -> quads."""
        P = np.asarray(P, float)
        r, c = P.shape[:2]
        i = np.arange(r * c).reshape(r, c)
        q = np.concatenate([np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:]], -1).reshape(-1, 3), np.stack([i[:-1, :-1], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 3)])
        self.add(skin, P.reshape(-1, 3), np.asarray(N, float).reshape(-1, 3), np.asarray(T, float).reshape(-1, 2), q)

    def lathe(self, prof, colour, at=(0, 0, 0), axis=UP, segs=12, skin='palette'):
        """Turned round an axis: (radius, height) from bottom to top."""
        w = unit(axis)
        a = unit(np.cross(w, (1, 0, 0) if abs(w[0]) < .9 else (0, 0, 1)))
        b = np.cross(w, a)
        prof = np.asarray(prof, float)
        d = np.gradient(prof, axis=0)
        P, N = [], []
        for (r, h), (dr, dh) in zip(prof, d):
            row, nor = [], []
            for k in range(segs + 1):
                t = math.tau * k / segs
                out = a * math.cos(t) + b * math.sin(t)
                row.append(np.asarray(at) + out * r + w * h)
                nor.append(unit(out * dh - w * dr) if abs(dh) + abs(dr) > 1e-9 else out)
            P.append(row)
            N.append(nor)
        self.grid(skin, P, N, np.tile(cell(colour) if isinstance(colour, str) else colour, (len(prof), segs + 1, 1)))

    def tube(self, pts, r, colour, sides=4):
        pts = [np.asarray(p, float) for p in pts]
        P, N = [], []
        for i, p in enumerate(pts):
            w = unit(pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)])
            a = unit(np.cross(w, UP) if abs(w[1]) < .95 else np.cross(w, (1, 0, 0)))
            b = np.cross(w, a)
            ring = [a * math.cos(math.tau * k / sides) + b * math.sin(math.tau * k / sides) for k in range(sides + 1)]
            P.append([p + q * r for q in ring])
            N.append(ring)
        self.grid('palette', P, N, np.tile(cell(colour), (len(pts), sides + 1, 1)))

    def flat(self, skin, corners, normal, t, both=False):
        """A convex sheet."""
        c = np.asarray(corners, float)
        n = len(c)
        f = [(0, i, i + 1) for i in range(1, n - 1)]
        for s in (1, -1) if both else (1,):
            self.add(skin, c, np.tile(np.asarray(normal, float) * s, (n, 1)), t, f)

    def save(self, name, shift=True):
        """`shift`: brought to the middle with its foot on the ground, as slim.mjs does with models."""
        V, I, prims, at = [], [], [], 0
        used = [k for k in self.skins if self.f[k]]
        for m, k in enumerate(used):
            v, f = np.concatenate(self.v[k]), np.array(self.f[k]) + at
            I.append(f)
            prims.append({'mat': m, 'from': sum(q['count'] for q in prims), 'count': int(f.size)})
            V.append(v)
            at += len(v)
        V, I = np.concatenate(V), np.concatenate(I)
        lo, hi = V[:, :3].min(0), V[:, :3].max(0)
        if shift:
            V[:, 0] -= (lo[0] + hi[0]) / 2
            V[:, 1] -= lo[1]
            V[:, 2] -= (lo[2] + hi[2]) / 2
        V[:, 3:6] /= np.maximum(np.linalg.norm(V[:, 3:6], axis=1, keepdims=True), 1e-9)
        # models are mirrored in x against the game; so are the corners' orders then, which the cross product above has allowed for
        V[:, 0] *= -1
        V[:, 3] *= -1
        I = I[:, ::-1]
        with open(os.path.join(CACHE, name + '.bin'), 'wb') as f:
            f.write(V.astype(np.float32).tobytes() + I.astype(np.uint32).tobytes())
        mats = [dict(dict(col=None, nor=None, orm=None, glow=None, factor=[1, 1, 1, 1], rough=1, metal=0, alpha='OPAQUE', emissive=None), **SKIN[k]) for k in used]
        size = [round(float(v), 3) for v in hi - lo]
        json.dump({'size': size, 'corners': len(V), 'tris': len(I), 'was': len(I), 'error': 0, 'prims': prims, 'mats': mats}, open(os.path.join(CACHE, name + '.json'), 'w'))
        print(f'{name:14}', len(I), 'triangles', len(V), 'corners', size)


# ---------------------------------------------------------------- green
FIELD = {'long_a': (0, 0), 'long_b': (1, 0), 'crown': (0, 1), 'short': (1, 1)}


def uv(field, s, t):
    """In a bough's picture: s across (-1..1 its half), t along it from its foot."""
    fx, fy = FIELD[field]
    half, foot, long = {'short': (.42, .03, .95), 'crown': (.5, 0, 1)}.get(field, (.32, .015, .97))
    return ((fx + .5 + s * half) / 2, 1 - (fy + foot + t * long) / 2)


def soft(p, n, middle, share):
    """Needles catch light from everywhere: corners look away from the middle of the whole, a little the way their sheet looks."""
    return unit(unit(p - middle) * share + np.asarray(n) * (1 - share))


def bough(F, field, foot, yaw, e0, e1, L, w, middle, segs=4, roof=.35, side=0., share=.7, upright=True):
    """A bough: a sheet folded along its stem, bending from elevation e0 to e1 (degrees), and a slimmer one standing on it."""
    h = np.array((math.sin(yaw), 0, math.cos(yaw)))
    r = np.array((math.cos(yaw), 0, -math.sin(yaw)))
    c, s = math.cos(side), math.sin(side)
    p, stem, ups = np.asarray(foot, float), [], []
    for i in range(segs + 1):
        e = math.radians(e0 + (e1 - e0) * i / segs)
        d = h * math.cos(e) + UP * math.sin(e)
        u = np.cross(d, r) * (1 if np.cross(d, r)[1] >= 0 else -1)
        stem.append(p)
        ups.append((u * c + r * s, r * c - u * s))
        p = p + d * L / segs
    P, N, T = [], [], []
    for i, (q, (u, a)) in enumerate(zip(stem, ups)):
        row = [q - a * w - u * roof * w, q, q + a * w - u * roof * w]
        P.append(row)
        N.append([soft(x, u, middle, share) for x in row])
        T.append([uv(field, k, i / segs) for k in (-1, 0, 1)])
    F.grid('bough', P, N, T)
    if upright:
        n = max(2, segs // 2)
        P, N, T = [], [], []
        for i in range(n + 1):
            j = i * segs // n
            q, (u, a) = stem[j], ups[j]
            row = [q - u * w * .62, q + u * w * .62]
            P.append(row)
            N.append([soft(x, a * (1 if a @ (q - middle) > 0 else -1), middle, .9) for x in row])
            T.append([uv(field, k * .9, i / n) for k in (-1, 1)])
        F.grid('bough', P, N, T)
    return stem


def rosette(F, p, out, size, spin, middle):
    """Tips that point at whoever looks: the crown's picture across the end of a bough."""
    a = unit(np.cross(out, UP) if abs(out[1]) < .95 else (1, 0, 0))
    b = np.cross(a, out)
    c, s = math.cos(spin), math.sin(spin)
    a, b = a * c + b * s, b * c - a * s
    q = [p + (a * x + b * y) * size for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    F.add('bough', q, [soft(x, out, middle, .75) for x in q], [uv('crown', x, (y + 1) / 2) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 1, 2), (0, 2, 3)])


def fir(F, rnd, H, R, foot, first, rows, fields=('long_a', 'long_b'), per=(10, 5), segs=4):
    """A dense tree on its axis. Gives back how wide it is at a height."""
    wide = lambda y: R * max(0, 1 - (y - foot) / (H - foot)) ** .86 + .035 * H
    for i in range(rows):
        t = i / (rows - 1)
        y = foot + first + (H - foot - first) * (1 - (1 - t) ** 1.12) * .95
        r = wide(y)
        n = round(per[0] + (per[1] - per[0]) * t)
        turn = rnd.uniform(0, math.tau)
        mid = np.array((0, y - r * .55, 0))
        for k in range(n):
            a = turn + math.tau * k / n + rnd.uniform(-.13, .13)
            L = r * rnd.uniform(.9, 1.07)
            e0 = -10 + 52 * t ** 1.6 + rnd.uniform(-5, 5)
            f = rnd.choice(fields)
            stem = bough(F, f, (math.sin(a) * .02, y, math.cos(a) * .02), a, e0, e0 - 22 + 14 * t, L, L * .36 + .02 * H, mid, segs=segs, roof=rnd.uniform(.25, .5), side=rnd.uniform(-.3, .3))
            tip = stem[-1] * .3 + stem[-2] * .7
            rosette(F, tip, unit(stem[-1] - stem[-2] + UP * .12), L * .2 + .012 * H, rnd.uniform(0, 6.3), mid)
            if t < .92:
                # shorter ones between the layers fill the gaps near the trunk
                b = a + math.pi / n
                bough(F, rnd.choice(fields), (math.sin(b) * .02, y + (H - foot) / rows * .5, math.cos(b) * .02), b, e0 + 6, e0 - 10, L * .72, L * .3 + .02 * H, mid, segs=2, roof=.4, side=rnd.uniform(-.4, .4), upright=False)
    # the leader
    for k in range(3):
        bough(F, 'short', (0, H - .09 * H, 0), k * math.tau / 3, 78, 88, .11 * H, .035 * H, np.array((0, H * .8, 0)), segs=2, roof=.1)
    return wide


# ---------------------------------------------------------------- lamps
LAMPS = []
WARM, AMBER = (1., .62, .27), (1., .36, .06)


def lamp(p, size, colour=WARM, on='hall', watt=.05):
    LAMPS.append(dict(at=[round(float(v), 4) for v in p], size=size, colour=list(colour), on=on, watt=watt))


def string(F, a, b, loops, sag, every, on='hall', size=.021, watt=.30, wire=.0045):
    """A cable with lamps that hang from it, from a to b in loops."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    L = np.linalg.norm(b - a)
    n = max(2, int(round(L / loops / every)))
    pts = []
    for l in range(loops):
        for i in range(n):
            t = i / n
            pts.append(a + (b - a) * (l + t) / loops - UP * sag * 4 * t * (1 - t))
    pts.append(b)
    F.tube(pts, wire, 'cable', 3)
    # one lamp in the middle of every piece of cable
    for p, q in zip(pts, pts[1:]):
        m = (p + q) / 2
        F.lathe([(.0, .006), (.0115, 0), (.0135, -.034), (.0, -.036)], 'black', m, UP, 5)
        lamp(m - UP * (.036 + size * .8), size, WARM, on, watt)


# ---------------------------------------------------------------- what gets made
def tree(rnd):
    """Six metres, from the market by the river, in an oil drum full of gravel."""
    H, R = 6.15, 1.5
    F = Form('bough')
    wide = fir(F, rnd, H, R, .75, .12, 23, per=(10, 5))
    F.save('x_fir', False)
    T = Form('palette', 'tape', 'amber')
    T.lathe([(.085, .3), (.075, 1.2), (.05, 3.6), (.015, 5.9)], 'bark', segs=7)
    # gravel in the drum, and straps from the trunk to the floor
    T.lathe([(.30, .87), (.18, .93), (.0, .95)], 'olive', segs=12)
    for k in range(3):
        a = .5 + k * math.tau / 3
        d = np.array((math.sin(a), 0, math.cos(a)))
        s = np.array((d[2], 0, -d[0])) * .022
        p, q = d * .07 + UP * 1.28, d * .98 + UP * .02
        T.flat('palette', [p - s, p + s, q + s, q - s], unit(np.cross(q - p, s)) * (1 if np.cross(q - p, s)[1] > 0 else -1), cell('orange'), both=True)
        T.lathe([(.0, 0), (.045, 0), (.045, .012), (.02, .02), (.02, .05), (0, .055)], 'brushed', q - UP * .02, segs=8)
    out = lambda y, a, k=1.: np.array((math.sin(a) * wide(y) * k, y, math.cos(a) * wide(y) * k))
    # barrier tape, wound round from the foot to the top, hanging a little between the boughs
    n, turns = 150, 6.2
    for lane in (0,):
        P = []
        for i in range(n + 1):
            t = i / n
            y = 1.15 + (H - 1.65) * (1 - (1 - t) ** 1.25)
            P.append(out(y, t * turns * math.tau, .97) - UP * (.06 * (1 - math.cos(t * turns * math.tau * 7)) * (1 - t * .6)))
        for i in range(n):
            p, q = P[i], P[i + 1]
            o = unit(np.array((p[0] + q[0], 0, p[2] + q[2])))
            w = [unit(UP + o * math.sin(j * .9) * .55) * .042 for j in (i, i + 1)]
            c = [p - w[0], q - w[1], q + w[1], p + w[0]]
            T.flat('tape', c, unit(o + UP * .1), [(0, 1), (1, 1), (1, 0), (0, 0)], both=True)
    # balls: turned, sprayed and polished in the workshop
    ball = [(0, -1), (.5, -.866), (.866, -.5), (1, 0), (.866, .5), (.5, .866), (.12, .99), (.12, 1.16), (0, 1.17)]
    kinds = ['red'] * 6 + ['red_satin'] * 5 + ['copper'] * 5 + ['steel'] * 4 + ['orange'] * 3 + ['black'] * 2
    for i in range(88):
        t = (i + .5) / 88
        y = .95 + (H - 1.5) * (1 - (1 - t) ** .62 * 1.0) if False else .98 + (H - 1.45) * (1 - math.sqrt(1 - t))
        a = i * 2.39996 + rnd.uniform(-.2, .2)
        r = rnd.choice((.042, .05, .058, .066)) * (1.05 - .35 * (y / H))
        T.lathe([(q * r, h * r) for q, h in ball], rnd.choice(kinds), out(y, a, rnd.uniform(.93, 1.03)) - UP * .05, segs=9)
    # snowflakes from the plasma cutter
    for i in range(15):
        t = (i + .5) / 15
        y = 1.15 + (H - 2.0) * (1 - math.sqrt(1 - t))
        a = i * 2.39996 * 1.7 + .8
        flake(T, out(y, a, 1.05), np.array((math.sin(a), .12, math.cos(a))), rnd.uniform(.105, .15), rnd.uniform(0, 1), 'steel' if i % 3 else 'copper')
    star(T, np.array((0, H + .16, 0)), .33)
    T.save('x_trim', False)
    # small lamps in a spiral
    turns, n = 15, 330
    for i in range(n):
        t = i / (n - 1)
        y = .82 + (H - .95) * (1 - (1 - t) ** .56 if False else 1 - math.sqrt(1 - t * .985))
        a = turns * math.tau * (y - .8) / (H - .8) * 1.0 + rnd.uniform(-.03, .03)
        lamp(out(y, a, rnd.uniform(.86, 1.02)) + np.array((0, rnd.uniform(-.05, .05), 0)), .0125, WARM, 'tree', .11)
    lamp((0, H + .16, .075), .05, AMBER, 'tree', 2.2)
    lamp((0, H + .16, -.075), .05, AMBER, 'tree', 2.2)


def flake(F, p, out, r, spin, colour):
    """Sheet metal, three millimetres, cut to a six-armed star."""
    out = unit(out)
    a = unit(np.cross(UP, out))
    b = np.cross(out, a)

    def bar(p0, p1, w):
        d = unit(np.subtract(p1, p0))
        s = np.array((-d[1], d[0])) * w
        c = [np.add(p0, s), np.subtract(p0, s), np.subtract(p1, s), np.add(p1, s)]
        q = [p + (a * x + b * y) * r for x, y in c]
        F.flat('palette', [v + out * .002 for v in q], out, cell(colour))
        F.flat('palette', [v - out * .002 for v in q], -out, cell(colour))
    for k in range(6):
        t = spin + math.tau * k / 6
        u = np.array((math.cos(t), math.sin(t)))
        bar(u * .02, u, .055)
        for at, long in ((.42, .3), (.7, .24)):
            for s in (-1, 1):
                w = np.array((math.cos(t + s * 1.05), math.sin(t + s * 1.05)))
                bar(u * at, u * at + w * long, .045)


def star(F, p, r):
    """Two sheets of steel beaten over an edge, with the rotating beacon of the forklift in the middle."""
    for s in (1, -1):
        rim = [p + np.array((math.sin(math.tau * k / 10), math.cos(math.tau * k / 10), 0)) * (r if k % 2 == 0 else r * .42) for k in range(10)]
        top = p + np.array((0, 0, s * r * .2))
        for k in range(10):
            q, w = rim[k], rim[(k + 1) % 10]
            n = np.cross(q - top, w - top)
            n = unit(n if n[2] * s > 0 else -n)
            F.flat('palette', [top, q, w], n, cell('brushed' if k % 2 else 'steel'))
        F.lathe([(.075, 0), (.075, .012), (.06, .016)], 'black', p + np.array((0, 0, s * r * .16)), (0, 0, s), 12)
        F.lathe([(.058, .014), (.056, .05), (.04, .082), (.0, .095)], (.5, .5), p + np.array((0, 0, s * r * .16)), (0, 0, s), 12, 'amber')
    F.lathe([(.03, -.62), (.03, -.2)], 'brushed', p, UP, 8)


def small_tree(rnd, name, pot):
    """Half a metre on a desk: the top of a fir in a shell case or an ammunition tin."""
    F, T = Form('bough'), Form('palette', 'amber')
    foot = .15 if pot == 'case' else .16
    wide = fir(F, rnd, .62 + foot, .2, foot, .02, 8, ('short',), per=(8, 5), segs=2)
    if pot == 'case':
        T.lathe([(0, 0), (.084, 0), (.084, .008), (.076, .012), (.078, .02), (.076, .2), (.0755, .2), (.07, .185)], 'brass', segs=16)
    else:
        for (x, z, w, d) in ((0, 0, .075, .12),):
            for n, c in (((1, 0, 0), [(w, 0, -d), (w, 0, d), (w, .2, d), (w, .2, -d)]), ((-1, 0, 0), [(-w, 0, -d), (-w, 0, d), (-w, .2, d), (-w, .2, -d)]),
                         ((0, 0, 1), [(-w, 0, d), (w, 0, d), (w, .2, d), (-w, .2, d)]), ((0, 0, -1), [(-w, 0, -d), (w, 0, -d), (w, .2, -d), (-w, .2, -d)]), ((0, 1, 0), [(-w, .19, -d), (w, .19, -d), (w, .19, d), (-w, .19, d)])):
                T.flat('palette', c, n, cell('olive'))
    T.lathe([(.011, .05), (.008, .3)], 'bark', segs=5)
    H = .62 + foot
    out = lambda y, a, k=1.: np.array((math.sin(a) * wide(y) * k, y, math.cos(a) * wide(y) * k))
    # spent shotgun shells and cartridges hang between the boughs, a few small balls with them
    for i in range(26):
        t = (i + .5) / 26
        y = foot + .05 + (H - foot - .09) * (1 - math.sqrt(1 - t))
        p = out(y, i * 2.39996, rnd.uniform(.9, 1.02))
        k = i % 3
        if k == 0:
            T.lathe([(0, 0), (.0105, 0), (.0105, .004), (.0098, .005), (.0098, .018)], 'brass', p - UP * .066, segs=8)
            T.lathe([(.0095, .018), (.0095, .062), (.007, .066), (0, .064)], 'red' if i % 2 else 'black', p - UP * .066, segs=8)
        elif k == 1:
            T.lathe([(0, 0), (.0056, 0), (.0056, .034), (.0036, .039), (.0036, .046)], 'brass', p - UP * .05, segs=7)
            T.lathe([(.0036, .046), (.0026, .055), (0, .061)], 'copper', p - UP * .05, segs=7)
        else:
            r = .014
            T.lathe([(q * r, h * r) for q, h in ((0, -1), (.7, -.7), (1, 0), (.7, .7), (.2, 1.1), (0, 1.12))], rnd.choice(('red', 'copper', 'steel')), p - UP * .016, segs=8)
    star_small(T, np.array((0, H + .035, 0)), .045)
    F.save(name + '_fir', False)
    T.save(name, False)
    return [dict(p=(out(foot + .02 + (H - foot - .03) * (1 - math.sqrt(1 - (i + .5) / 46 * .97)), i * 2.39996 * 1.13, .97)).tolist()) for i in range(46)]


def star_small(F, p, r):
    for s in (1, -1):
        rim = [p + np.array((math.sin(math.tau * k / 10), math.cos(math.tau * k / 10), 0)) * (r if k % 2 == 0 else r * .42) for k in range(10)]
        top = p + np.array((0, 0, s * r * .25))
        for k in range(10):
            q, w = rim[k], rim[(k + 1) % 10]
            n = np.cross(q - top, w - top)
            F.flat('palette', [top, q, w], unit(n if n[2] * s > 0 else -n), cell('brass'))


def wreath(rnd, name, R, lying=False, candles=False):
    """A ring of short boughs. It faces +z, or lies on a table with four candles in it."""
    F, T = Form('bough'), Form('palette', 'amber')
    a3 = lambda t: np.array((math.sin(t), math.cos(t), 0)) if not lying else np.array((math.sin(t), 0, math.cos(t)))
    face = np.array((0, 0, 1.)) if not lying else UP
    n = max(14, int(R * 95))
    for layer, (lean, w, lift) in enumerate(((38, .95, .0), (-30, .9, .012), (4, .85, .03))):
        for i in range(n):
            t = math.tau * (i + layer / 3) / n + rnd.uniform(-.05, .05)
            o, d = a3(t), a3(t + math.pi / 2)
            q = math.radians(lean + rnd.uniform(-14, 14))
            d = d * math.cos(q) + o * math.sin(q)
            s = unit(np.cross(face, d))
            L, W = R * .78, R * .27
            foot = o * R * .9 + face * (lift + rnd.uniform(0, .012)) - d * L * .4
            P, N, T3 = [], [], []
            for j in range(3):
                c = foot + d * L * j / 2 + face * (.10 * R * (1 - (j - 1) ** 2) - .03 * R * j)
                row = [c - s * W - face * .12 * R, c, c + s * W - face * .12 * R]
                P.append(row)
                N.append([unit(face * .75 + (x - o * R) / (R * .4) * .6) for x in row])
                T3.append([uv('short', k, j / 2) for k in (-1, 0, 1)])
            F.grid('bough', P, N, T3)
    for i in range(11):
        t = math.tau * (i + .3) / 11 + rnd.uniform(-.1, .1)
        r = R * rnd.choice((.07, .085, .1))
        T.lathe([(q * r, h * r) for q, h in ((0, -1), (.7, -.7), (1, 0), (.7, .7), (0, 1))], ('red', 'copper', 'red_satin', 'steel')[i % 4], a3(t) * R * rnd.uniform(.82, 1.02) + face * (R * .19), segs=8)
    if candles:
        for i in range(4):
            c = a3(math.tau * (i + .5) / 4) * R * .92 + UP * R * .12
            T.lathe([(.0, 0), (.026, 0), (.026, .075), (.022, .079), (0, .074)], 'wax', c, UP, 14)
            T.lathe([(.0035, .073), (.006, .083), (.0045, .094), (0, .104)], (.5, .5), c, UP, 6, 'amber')
    F.save(name + '_fir', False)
    T.save(name, False)


def edge(F, rnd, a, b, sag=0., loops=1, size=.27, every=.075, face=(0, 0, -1)):
    """Boughs tied along an edge."""
    a, b, face = np.asarray(a, float), np.asarray(b, float), unit(face)
    L = np.linalg.norm(b - a)
    n = int(L / every)
    along = unit(b - a)
    for i in range(n):
        t = (i + .5) / n
        l = t * loops % 1
        p = a + (b - a) * t - UP * sag * 4 * l * (1 - l)
        d = along * (1 if i % 2 else -1)
        out = unit(face * rnd.uniform(.35, 1) + UP * rnd.uniform(-.8, .6))
        d = unit(d + out * rnd.uniform(.1, .55))
        s = unit(np.cross(d, out))
        u = np.cross(s, d) * (1 if np.cross(s, d) @ out > 0 else -1)
        w = size * .34
        P, N, T = [], [], []
        for j in range(3):
            c = p + d * size * (j / 2 - .25) + u * size * .08 * (1 - (j - 1) ** 2)
            row = [c - s * w - u * w * .4, c, c + s * w - u * w * .4]
            P.append(row)
            N.append([unit(u * .4 + unit(x - p + out * .05) * .6) for x in row])
            T.append([uv('short', k, j / 2) for k in (-1, 0, 1)])
        F.grid('bough', P, N, T)


def paper_flakes(F, places):
    """(place, which way it looks, size, which one, turned)"""
    for p, out, r, k, spin in places:
        out = unit(out)
        a = unit(np.cross(UP, out)) if abs(out[1]) < .95 else np.array((1., 0, 0))
        b = np.cross(out, a)
        c, s = math.cos(spin), math.sin(spin)
        a, b = a * c + b * s, b * c - a * s
        q = [np.asarray(p, float) + (a * x + b * y) * r for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        t = [((k % 2 + (x + 1) / 2) / 2, (k // 2 + (1 - y) / 2) / 2) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        F.add('paper', q, np.tile(out, (4, 1)), t, [(0, 1, 2), (0, 2, 3)])


def drift(F):
    """Snow: a field of it outside, thin tongues inside the gate."""
    z0, z1, w = 40.6, 66., 15.
    n, m = 14, 16
    rnd = random.Random(2)
    P, N, T = [], [], []
    for i in range(n + 1):
        t = (i / n) ** 1.7
        z = z0 + (z1 - z0) * t
        P.append([(-w + 2 * w * j / m, .006 + (0 if z < 42.4 else rnd.uniform(0, .05) * min(1, (z - 42.4) / 3)), z) for j in range(m + 1)])
        N.append([UP] * (m + 1))
        T.append([(j / m, 1 - t) for j in range(m + 1)])
    F.grid('snow', P, N, T)


def plate():
    """An enamel plate for the biscuits."""
    F = Form('palette')
    F.lathe([(0, .004), (.085, .004), (.095, .008), (.13, .022), (.134, .021), (.134, .018), (.1, .003), (0, .0)][::-1], 'enamel', segs=28)
    F.lathe([(.1335, .0205), (.1355, .0205), (.1335, .0235)], 'blue', segs=28)
    F.save('x_plate', False)


def christmas():
    rnd = random.Random(24)
    pictures()
    tree(rnd)
    small = {'x_case': small_tree(rnd, 'x_case', 'case'), 'x_tin': small_tree(rnd, 'x_tin', 'tin')}
    wreath(rnd, 'x_wreath', .3)
    wreath(rnd, 'x_advent', .17, True, True)
    plate()
    # ---- what follows edges of the hall stands where it stands
    import festive
    W, G, L = Form('palette'), Form('bough', 'paper', 'snow'), Form('palette')
    festive.strings(lambda *a, **k: string(L if k.get('on') == 'load' else W, *a, **k))
    festive.edges(lambda *a, **k: edge(G, rnd, *a, **k))
    paper_flakes(G, festive.FLAKES)
    drift(G)
    W.save('x_wire', False)
    L.save('x_wire_load', False)
    G.save('x_green', False)
    json.dump({'lamps': LAMPS, 'small': small}, open(os.path.join(CACHE, 'x_lamps.json'), 'w'))
    print(len(LAMPS), 'lamps')


if __name__ == '__main__':
    christmas()
