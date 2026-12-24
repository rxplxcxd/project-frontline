"""
The camos of the weapons, drawn: one seamless picture each, 512 px for about 42 cm of weapon
(engine/paint.ts lays them on). Across the picture is along the barrel.

  /home/user/.venv-blender/bin/python -I tools/materials/camos.py [id ...]   (id without `camo_`)

Colours and pattern of each are the ones in packages/game-core/src/progression.ts (COSMETICS); this
file only knows how to draw a pattern. Afterwards: node tools/visual-manifest.mjs
"""
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'apps/game-client/public/assets/camos'
N = 1024
Y, X = (np.mgrid[0:N, 0:N] + 0.5) / N
Y = 1 - Y  # up
KX, KY = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N)


def band(seed, fx, fy=None, wide=0.55):
    """Seamless noise whose lumps come `fx` times across and `fy` times up the picture; mean 0, spread 1."""
    fy = fy or fx
    k = np.sqrt((KX / fx) ** 2 + (KY / fy) ** 2)
    k[0, 0] = 1e-9
    f = np.fft.fft2(np.random.default_rng(seed).standard_normal((N, N))) * np.exp(-((np.log(k) / wide) ** 2))
    f[0, 0] = 0
    n = np.fft.ifft2(f).real
    return n / n.std()


def rank(n):
    """The share of the picture that lies below: a threshold is then the area it covers."""
    r = np.empty(n.size)
    r[np.argsort(n, axis=None)] = np.linspace(0, 1, n.size)
    return r.reshape(n.shape)


def step(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def lin(hexa):
    c = np.array([int(hexa[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def over(img, colour, k):
    return img * (1 - k[..., None]) + np.asarray(colour) * k[..., None]


def flat(colour):
    return np.broadcast_to(colour, (N, N, 3)).copy()


def mist(seed, share, soft=0.012, parts=((2, 4.4, 1), (6, 11, 0.4), (17, 24, 0.13))):
    """Sprayed patches over `share` of the picture, drawn out along the barrel."""
    n = rank(sum(band(seed + i, fx, fy) * w for i, (fx, fy, w) in enumerate(parts)))
    return step(1 - share - soft, 1 - share + soft, n)


def blotch(a, b, c, seed):
    """Drifting banks of fog: broad, soft, in four tones."""
    img = flat(a)
    img = over(img, (a * 0.55 + c * 0.45), mist(seed, 0.42, 0.02))
    img = over(img, c, mist(seed + 10, 0.24))
    img = over(img, (a * 0.4 + b * 0.6), mist(seed + 20, 0.3, 0.02))
    return over(img, b, mist(seed + 30, 0.17))


def rust(a, b, c, seed):
    """Plates that have stood in the harbour: layers of scale with a dark rim, and pits."""
    rough = ((3, 3.4, 1), (9, 9, 0.55), (28, 28, 0.35), (80, 80, 0.2))
    img = flat(a) * (1 + 0.16 * band(seed + 90, 12)[..., None]).clip(0.6, 1.5)
    for s, colour, share in ((0, a * 0.5 + b * 0.5, 0.46), (10, b, 0.3), (20, b * np.array([1.35, 1.25, 1.0]), 0.09)):
        n = rank(sum(band(seed + s + i, fx, fy) * w for i, (fx, fy, w) in enumerate(rough)))
        rim = step(1 - share - 0.045, 1 - share, n) * (1 - step(1 - share, 1 - share + 0.02, n))
        img = over(img, c, rim * 0.75)
        img = over(img, colour, step(1 - share, 1 - share + 0.012, n))
    img = over(img, c, mist(seed + 40, 0.2, 0.006, rough))
    return over(img, c * 0.6, step(0.972, 0.985, rank(band(seed + 60, 46))))


def digital(a, b, c, seed, shares):
    """Squares of two sizes: large shapes that crumble at their edges."""
    def cells(n, seed, k):
        size, r = N // n, np.random.default_rng(seed)
        v = (band(seed, 2.4, 4.2) + band(seed + 1, 7, 12) * 0.45)[size // 2::size, size // 2::size]
        v = v + r.standard_normal(v.shape) * k
        return np.kron(rank(v), np.ones((size, size)))
    img = flat(a)
    mid, dark, light = shares
    img = over(img, a * 0.5 + c * 0.5, (cells(64, seed, 0.28) > 1 - mid) * 1.0)
    img = over(img, c, (cells(64, seed + 5, 0.3) > 1 - dark) * 1.0)
    return over(img, b, (cells(64, seed + 9, 0.34) > 1 - light) * 1.0)


def tiger(a, b, c, seed):
    """Brush strokes along the barrel that swell, taper and fray."""
    bend = band(seed, 1.7, 1.5) * 0.36 + band(seed + 1, 4, 4) * 0.07
    fray = band(seed + 2, 9, 70, 0.7) * 0.14
    img = flat(a)
    s = np.sin(2 * np.pi * (Y * 5 + bend)) + band(seed + 3, 3.4, 2) * 0.62 + fray
    img = over(img, b, step(0.68, 0.7, rank(s)))
    s = np.sin(2 * np.pi * (Y * 5 + bend + 0.42)) + band(seed + 4, 3, 1.8) * 0.6 + fray
    return over(img, c, step(0.655, 0.675, rank(s)))


def metal(a, b, c, seed):
    """Brushed metal, engraved like a banknote: two sets of waves that run through each other, and polished fields between them."""
    img = flat(a * 0.62 + b * 0.38) * (1 + (band(seed, 1.2, 150, 0.8) * 0.045 + band(seed + 1, 3, 2) * 0.05))[..., None]
    swing = np.sin(2 * np.pi * 3 * X)
    # lozenges, every other one polished
    field = step(-0.12, 0.12, np.sin(2 * np.pi * (3 * X + 2 * Y)) * np.sin(2 * np.pi * (3 * X - 2 * Y)))
    img = img * (0.86 + 0.2 * field)[..., None]
    for rows, sign in ((24, 1), (24, -1)):
        v = Y * rows + sign * 1.15 * swing
        slope = np.hypot(rows, 1.15 * 6 * np.pi * np.cos(2 * np.pi * 3 * X)) / N
        d = np.abs((v + 0.5) % 1 - 0.5) / slope
        img = over(img, a * 0.3 + c * 0.7, step(2.4, 0.8, d) * (0.95 - 0.35 * field))
        img = over(img, b * 1.2, step(1.4, 0, np.abs(d - 2.9)) * 0.4)
    return img


def two(a, b, c, seed):
    """Splinters along the slash of the mark, with a bright seam where dark meets orange."""
    r = np.random.default_rng(seed)
    n, slant = 34, np.tan(np.radians(-14))
    p = [r.random(2)]
    while len(p) < n:
        # each as far from the others as chance allows: two close together would share a blurred border
        q = r.random((24, 2))
        gap = np.abs(q[:, None] - np.array(p)[None])
        gap = np.minimum(gap, 1 - gap)
        p.append(q[np.hypot(gap[..., 0], gap[..., 1] * 0.5).min(1).argmax()])
    p = np.array(p)
    kind = r.permutation(np.r_[np.zeros(19, int), np.ones(11, int), np.full(4, 2)])
    d = np.full((n, N, N), 9.0)
    for i in range(n):
        for ox in (-1, 0, 1):
            for oy in (-1, 0, 1):
                dx, dy = X - p[i, 0] - ox, Y - p[i, 1] - oy
                d[i] = np.minimum(d[i], np.hypot((dx + dy * slant) * 1.0, dy * 0.42 + dx * 0.16))
    near = np.stack([np.where((kind == k)[:, None, None], d, 9).min(0) for k in (0, 1, 2)])
    img = flat(a)
    dark = np.minimum(near[0], near[2]) - near[1]
    img = over(img, b * 1.05, step(-0.011, -0.009, dark))
    img = over(img, c, step(-0.001, 0.001, dark))
    return over(img, a * 0.55 + b * 0.45, step(-0.001, 0.001, np.minimum(near[0], near[1]) - near[2]))


def weave(a, b, c, seed):
    """Twill: every tow goes over two and under two, and each row starts one further on."""
    n = 16
    u, v = X * n, Y * n
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    warp = (i + j) % 4 < 2
    across = np.where(warp, u % 1, v % 1)
    first = np.where(warp, (i + j) % 4, (i + j) % 4 - 2)
    along = (np.where(warp, v % 1, u % 1) + np.where(warp, first, first)) / 2
    round_ = np.sin(np.pi * across) ** 0.6 * (0.55 + 0.45 * np.sin(np.pi * np.clip(along, 0, 1)))
    r = np.random.default_rng(seed)
    each = np.where(warp, r.random(n)[i], r.random(n)[j])
    fibre = np.where(warp, band(seed, 220, 5, 0.5), band(seed + 1, 5, 220, 0.5))
    k = np.clip(round_ * np.where(warp, 1.0, 0.62) * (0.85 + 0.3 * each) * (1 + 0.13 * fibre), 0, 1.5)
    img = flat(c * 0.6)
    return img + (np.where(k[..., None] > 0.5, a + (b * 1.25 - a) * (k[..., None] * 2 - 1), c + (a - c) * k[..., None] * 2) - c * 0.6) * step(0.02, 0.3, across * (1 - across) * 4)[..., None]


def wave(a, b, c, seed):
    """One swell in front of the other, each lit along its crest."""
    r = np.random.default_rng(seed)
    colours, rows = [c, a, b, a * 0.62 + c * 0.38, b * 0.5 + a * 0.5], 10
    form = [(r.random(3), 0.6 + 0.5 * r.random()) for _ in range(rows)]
    img = flat(c)
    for i in range(rows + 3, -4, -1):
        ph, k = form[i % rows]
        line = (i + 0.5) / rows + k * (0.034 * np.sin(2 * np.pi * (X + ph[0])) + 0.026 * np.sin(2 * np.pi * (2 * X + ph[1])) + 0.012 * np.sin(2 * np.pi * (3 * X + ph[2])))
        depth = line - Y
        here, colour = step(-0.0012, 0.0012, depth), colours[i % len(colours)]
        img = over(img, colour * 1.12, here)
        img = over(img, colour * 0.72, here * step(0.0, 0.17, depth) * 0.9)
        img = over(img, b * 1.15, here * step(0.009, 0.006, depth) * 0.55)
    return img


def marble(a, b, c, seed):
    """Black stone: smoke in the depth, gold in the cracks."""
    img = flat(a) * (1 + 0.3 * band(seed, 5)[..., None]).clip(0.4, 2)
    n = band(seed + 1, 1.7, 1.7, 0.5) + band(seed + 2, 6) * 0.2 + band(seed + 3, 19) * 0.05
    fine = band(seed + 4, 3.4) + band(seed + 5, 12) * 0.22

    def crack(n):
        gy, gx = np.gradient(np.pad(n, 1, mode='wrap'))
        return np.abs(n) / (np.hypot(gx, gy)[1:-1, 1:-1] + 2e-4)
    d, e = crack(n), crack(fine)
    img = over(img, b, step(120, 0, d) * 0.55)
    gold = c * (0.8 + 0.35 * band(seed + 6, 30)[..., None]).clip(0.35, 1.5)
    img = img * (1 - (k := step(1.6, 0.5, e) * 0.5 * step(0.55, 0.75, rank(band(seed + 8, 2))))[..., None]) + gold * k[..., None]
    wide = 1.2 + 6.5 * rank(band(seed + 7, 3.5)) ** 2.2
    k = step(1.0, 0.0, (d - wide) / 1.4) * step(0.12, 0.2, rank(band(seed + 9, 4)))
    return img * (1 - k[..., None]) + gold * k[..., None]


def used(img, seed, k=1.0):
    """What makes it paint on a thing that is used: uneven, grained, here and there a hairline."""
    img = img * (1 + k * (0.05 * band(seed, 3) + 0.03 * band(seed + 1, 190, 190, 0.5)))[..., None]
    r, marks = np.random.default_rng(seed), np.zeros((N, N))
    for _ in range(int(70 * k)):
        x, y, a, n = r.random() * N, r.random() * N, r.normal(0, 0.5), int(r.integers(20, 170))
        t = np.arange(n)
        marks[(y + t * np.sin(a)).astype(int) % N, (x + t * np.cos(a)).astype(int) % N] = r.uniform(0.2, 1) * np.sin(np.pi * (t + 0.5) / n)
    marks = np.maximum(marks, np.roll(marks, 1, 0) * 0.6)
    return img * (1 + 0.35 * marks[..., None]) + 0.012 * marks[..., None]


DRAW = {
    'harbor': lambda a, b, c: used(blotch(a, b, c, 110), 1),
    'rust': lambda a, b, c: used(rust(a, b, c, 210), 2),
    'digital': lambda a, b, c: used(digital(a, b, c, 310, (0.3, 0.27, 0.22)), 3),
    'tiger': lambda a, b, c: used(tiger(a, b, c, 410), 4),
    'gold': lambda a, b, c: used(metal(a, b, c, 510), 5, 0.6),
    'signal': lambda a, b, c: used(two(a, b, c, 614), 6),
    'arctic': lambda a, b, c: used(digital(a, c, b, 710, (0.26, 0.24, 0.12)), 7),
    'carbon': lambda a, b, c: used(weave(a, b, c, 810), 8, 0.4),
    'coral': lambda a, b, c: used(wave(a, b, c, 910), 9),
    'ledger': lambda a, b, c: used(marble(a, b, c, 1010), 10, 0.5),
}


def main():
    text = (ROOT / 'packages/game-core/src/progression.ts').read_text()
    OUT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or DRAW:
        m = re.search(rf"id: 'camo_{name}'.*?a: '(#\w+)', b: '(#\w+)', c: '(#\w+)'", text)
        img = np.clip(DRAW[name](*(lin(h) for h in m.groups())), 0, 1)
        # halved by averaging, so that it stays seamless
        img = img.reshape(N // 2, 2, N // 2, 2, 3).mean((1, 3))
        img = np.where(img <= 0.0031308, img * 12.92, 1.055 * img ** (1 / 2.4) - 0.055)
        Image.fromarray((img * 255 + 0.5).astype(np.uint8)).save(OUT / f'{name}.webp', quality=86, method=6)
        print(name, (OUT / f'{name}.webp').stat().st_size // 1024, 'KB', 'mean', img.mean((0, 1)).round(2))


main()
