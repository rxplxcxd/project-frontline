"""
Surfaces of fine rooms (High Stakes): marble, carpet, silk, panels, brass. The patterns are our own, drawn here; cloth, wood and
plaster under them are CC0 scans (Poly Haven). Same files as build.py writes: albedo.webp, normal.jpg, orm.jpg, and 512/.

  python -I tools/materials/fine.py <cache dir> <public/assets/textures> [names]
"""
import glob, json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

S = 1024
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - 0.055)
rgb = lambda h: lin(np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32))
Y, X = np.mgrid[0:S, 0:S].astype(np.float32) / S
HERE = os.path.dirname(os.path.abspath(__file__))


def smooth(a, lo, hi):
    t = np.clip((a - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def noise(seed, lo, hi, tilt=1.0, stretch=1.0):
    """Seamless noise between two spatial frequencies (waves per repeat), mean 0, deviation 1."""
    r = np.random.default_rng(seed)
    f = np.fft.fft2(r.standard_normal((S, S)))
    ky, kx = np.meshgrid(np.fft.fftfreq(S) * S, np.fft.fftfreq(S) * S, indexing='ij')
    k = np.hypot(kx * stretch, ky)
    a = np.real(np.fft.ifft2(f * np.where((k >= lo) & (k <= hi), 1 / np.maximum(k, 1) ** tilt, 0)))
    return ((a - a.mean()) / a.std()).astype(np.float32)


def warp(a, dx, dy):
    """Seamless shift by fields (in repeats)."""
    x, y = (X + dx) * S, (Y + dy) * S
    x0, y0 = np.floor(x), np.floor(y)
    fx, fy = x - x0, y - y0
    g = lambda i, j: a[(y0 + j).astype(int) % S, (x0 + i).astype(int) % S]
    return (g(0, 0) * (1 - fx) + g(1, 0) * fx) * (1 - fy) + (g(0, 1) * (1 - fx) + g(1, 1) * fx) * fy


def blur(a, px):
    """Seamless gaussian."""
    ky, kx = np.meshgrid(np.fft.fftfreq(S), np.fft.fftfreq(S), indexing='ij')
    return np.real(np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * px) ** 2 * (kx * kx + ky * ky)))).astype(np.float32)


def bumps(h, depth):
    """Normals (OpenGL) of a height field; `depth` in repeats."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * S / 2 * depth
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * S / 2 * depth
    n = np.stack([-dx, dy, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def both(a, b):
    """One relief over another."""
    n = np.stack([a[..., 0] + b[..., 0], a[..., 1] + b[..., 1], a[..., 2]], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def scan(cache, src, turn=False):
    d = os.path.join(cache, 'polyhaven__' + src)
    out = []
    for k in ('_diff_', '_nor_gl_', '_arm_'):
        p = next((q for q in glob.glob(os.path.join(d, '**', '*.jpg'), recursive=True) if k in os.path.basename(q)), None)
        if not p:  # some scans bring their roughness alone
            p = next(q for q in glob.glob(os.path.join(d, '**', '*.jpg'), recursive=True) if '_rough_' in q)
        im = Image.open(p).convert('RGB').resize((S, S), Image.LANCZOS)
        out.append(np.asarray(im, np.float32) / 255)
    a, n, o = lin(out[0]), out[1] * 2 - 1, out[2]
    if turn:
        a, o = np.rot90(a), np.rot90(o)
        n = np.rot90(n)
        n = np.stack([-n[..., 1], n[..., 0], n[..., 2]], -1)
    return a, n, o


def pack(ao, rough, metal=0.0):
    f = lambda v: np.broadcast_to(np.asarray(v, np.float32), (S, S))
    return np.stack([f(ao), f(rough), f(metal)], -1)


def slabs(seed, base, vein, second, n=2, stone=None):
    """Polished slabs, n to the repeat, every one cut from another place of the block."""
    big = warp(noise(seed, 1, 5, 1.6), noise(seed + 1, 1, 9, 1.4) * 0.05, noise(seed + 2, 1, 9, 1.4) * 0.05)
    mid = warp(noise(seed + 3, 2, 12, 1.5), noise(seed + 4, 2, 20, 1.3) * 0.03, noise(seed + 5, 2, 20, 1.3) * 0.03)
    cloud = noise(seed + 6, 1, 40, 1.4)
    # veins run one way through the block and wander: bands of a wave bent by noise, no closed rings
    big = np.sin(2 * np.pi * (2 * X + Y) + 1.7 * big) * 1.6
    mid = np.sin(2 * np.pi * (X - 3 * Y) + 2.1 * mid) * 1.8
    v1 = np.exp(-np.abs(big) * 26) * smooth(cloud, -1.2, 1.2) + 0.55 * np.exp(-np.abs(mid) * 34) * smooth(-cloud, -0.6, 1.4)
    v2 = np.exp(-np.abs(mid + 0.7) * 40) * smooth(cloud, 0.2, 1.6)
    u, w = (X * n) % 1, (Y * n) % 1
    ci, cj = np.floor(X * n).astype(int), np.floor(Y * n).astype(int)
    # another piece of the block for every slab
    r = np.random.default_rng(seed + 9)
    a = np.zeros((S, S, 3), np.float32)
    for i in range(n):
        for j in range(n):
            m = (ci == i) & (cj == j)
            sx, sy = r.integers(0, S, 2)
            k = lambda f: np.roll(np.roll(f if (i + j) % 2 else np.rot90(f), sx, 1), sy, 0)[m][:, None]
            c = base * (1 + 0.07 * k(cloud) + r.uniform(-0.05, 0.05))
            c = c * (1 - np.clip(k(v1), 0, 1)) + vein * np.clip(k(v1), 0, 1)
            t = np.clip(k(v2), 0, 1) * 0.6
            a[m] = c * (1 - t) + second * t
    e = np.minimum(np.minimum(u, 1 - u), np.minimum(w, 1 - w)) / n  # distance to the seam, in repeats
    rough = 0.16 + 0.05 * smooth(noise(seed + 7, 2, 60, 1.0), 0, 2)
    if stone is not None:
        # a small dark stone set in at every corner
        d = (np.minimum(u, 1 - u) + np.minimum(w, 1 - w)) / n
        t = smooth(0.062 - d, 0, 0.0016)[..., None]
        a = a * (1 - t) + stone * (1 + 0.25 * cloud[..., None] * 0.3) * t
        e = np.minimum(e + 1 * (d < 0.062), np.abs(d - 0.062))
    seam = 1 - smooth(e, 0.0005, 0.0014)
    a *= (1 - 0.55 * seam)[..., None]
    return a, bumps(-seam, 0.0006), pack(1 - 0.3 * seam, rough + 0.4 * seam)


def pattern():
    """The carpet of the Crown: ogees of gold tendrils round medallions on crimson, dark blue between. Returns masks at S."""
    K = 4
    N = S * K
    P = {k: Image.new('L', (N, N), 0) for k in ('gold', 'pale', 'dark')}
    D = {k: ImageDraw.Draw(v) for k, v in P.items()}

    def line(k, pts, w):
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                q = [(x * N + ox, y * N + oy) for x, y in pts]
                D[k].line(q, fill=255, width=int(w * N), joint='curve')
                for x, y in (q[0], q[-1]):
                    r = w * N / 2
                    D[k].ellipse((x - r, y - r, x + r, y + r), fill=255)

    def blob(k, x, y, rx, ry, turn=0.0, fill=255, n=40):
        c, s = np.cos(turn), np.sin(turn)
        pts = [(rx * np.cos(t) * c - ry * np.sin(t) * s, rx * np.cos(t) * s + ry * np.sin(t) * c) for t in np.linspace(0, 2 * np.pi, n, False)]
        for ox in (-1, 0, 1):
            for oy in (-1, 0, 1):
                D[k].polygon([((x + p + ox) * N, (y + q + oy) * N) for p, q in pts], fill=fill)

    def leaf(k, x, y, a, l, w, fill=255):
        t = np.linspace(0, 1, 18)
        r = w * np.sin(np.pi * t ** 0.75)
        c, s = np.cos(a), np.sin(a)
        up = [(x + l * u * c - v * s, y + l * u * s + v * c) for u, v in zip(t, r)]
        dn = [(x + l * u * c + v * s, y + l * u * s - v * c) for u, v in zip(t[::-1], r[::-1])]
        for ox in (-1, 0, 1):
            for oy in (-1, 0, 1):
                D[k].polygon([((p + ox) * N, (q + oy) * N) for p, q in up + dn], fill=fill)

    t = np.linspace(0, 1, 400)
    for ph in (0.0, 0.5):
        for sgn in (-1, 1):
            f = lambda off: [(ph + sgn * (0.25 - 0.235 * np.cos(2 * np.pi * u)) * 1.0 + off, u) for u in t]
            line('dark', f(0), 0.034)
            line('gold', f(0), 0.0075)
            line('gold', f(0.0125), 0.0028)
            line('gold', f(-0.0125), 0.0028)
            # leaves that grow off the band
            for u in np.arange(0.035, 1, 0.07):
                x = ph + sgn * (0.25 - 0.235 * np.cos(2 * np.pi * u))
                dx = sgn * 0.235 * 2 * np.pi * np.sin(2 * np.pi * u)
                a = np.arctan2(1, dx)
                for q in (-1, 1):
                    leaf('gold', x, u, a + q * 0.85, 0.042, 0.0075)
    for cx, cy, big in ((0.0, 0.5, 1), (0.5, 0.0, 1), (0.0, 0.0, 0), (0.5, 0.5, 0)):
        m = 1.0 if big else 0.52
        for i in range(16):
            a = i * np.pi / 8
            leaf('gold', cx + 0.045 * m * np.cos(a), cy + 0.045 * m * np.sin(a), a, 0.1 * m * (1 if i % 2 == 0 else 0.72), 0.013 * m)
        for i in range(8):
            a = i * np.pi / 4
            leaf('dark', cx + 0.062 * m * np.cos(a), cy + 0.062 * m * np.sin(a), a, 0.06 * m, 0.006 * m)
            blob('pale', cx + 0.168 * m * np.cos(a + np.pi / 8), cy + 0.168 * m * np.sin(a + np.pi / 8), 0.0075 * m, 0.0075 * m)
        blob('dark', cx, cy, 0.05 * m, 0.05 * m)
        for i in range(12):
            a = i * np.pi / 6
            leaf('pale', cx + 0.012 * m * np.cos(a), cy + 0.012 * m * np.sin(a), a, 0.032 * m, 0.0055 * m)
        blob('gold', cx, cy, 0.011 * m, 0.011 * m)
    return {k: np.asarray(v.resize((S, S), Image.LANCZOS), np.float32) / 255 for k, v in P.items()}


def make(name, cache, src):
    if name in ('marble', 'marble_floor'):
        return slabs(11, rgb('#dcd6cb'), rgb('#8e8b88'), rgb('#b08a55'), 2, rgb('#2a2628') if name == 'marble_floor' else None)
    if name == 'marble_dark':
        return slabs(41, rgb('#2b282a'), rgb('#b9b2a8'), rgb('#8c6a3c'), 2)
    if name == 'casino_carpet':
        c, n, o = scan(cache, src)
        l = c @ LUM
        g = np.asarray(Image.fromarray((np.clip(l / l.max(), 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(14)), np.float32) / 255 * l.max()
        pile = np.clip(l / np.maximum(g, 1e-4), 0.45, 1.7)
        p = pattern()
        a = np.broadcast_to(rgb('#7a1420'), (S, S, 3)).copy()
        a *= (1 + 0.1 * noise(3, 1, 6, 1.2))[..., None]
        for k, h in (('dark', '#1c1a33'), ('gold', '#b98a3e'), ('pale', '#dcc7a0')):
            a = a * (1 - p[k][..., None]) + rgb(h) * p[k][..., None]
        # single tufts stand out a little: no line of the pattern is quite sharp
        return a * pile[..., None], n * np.array([0.8, 0.8, 1]), pack(0.9, 0.95)
    if name == 'damask':
        c, n, o = scan(cache, src)
        l = c @ LUM
        m = smooth(np.asarray(Image.fromarray((np.clip(l / l.max(), 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.6)), np.float32) / 255 * l.max(), np.percentile(l, 25), np.percentile(l, 80))[..., None]
        a = (rgb('#5e1a1d') * (1 - m) + rgb('#8f3a2e') * m) * np.clip(l / l.mean(), 0.6, 1.5)[..., None] ** 0.5
        return a, n, pack(o[..., 0], 0.72 - 0.24 * m[..., 0])
    if name == 'wood_panel':
        c, n, o = scan(cache, src, turn=True)
        l = (c @ LUM)[..., None]
        a = (l + (c - l) * 0.8) * (0.085 / l.mean()) * np.array([1.0, 0.97, 0.95])
        return a, n, pack(o[..., 0], np.clip(o[..., 1] * 0.75, 0.25, 0.8))
    if name == 'veneer':
        c, n, o = scan(cache, src)
        l = c @ LUM
        q = np.clip(l / l.mean(), 0.3, 2) ** 2.4
        return rgb('#5a3521') * q[..., None], n, pack(1, 0.3 + 0.1 * smooth(noise(5, 2, 40), 0, 2))
    if name == 'velvet':
        c, n, o = scan(cache, src)
        l = c @ LUM
        w = X + 0.012 * np.sin(2 * np.pi * Y) + 0.006 * noise(8, 1, 3, 1.5)
        h = 0.5 + 0.32 * np.sin(2 * np.pi * 7 * w) + 0.18 * np.sin(2 * np.pi * 17 * w + 1.3 + 0.6 * np.sin(2 * np.pi * Y))
        a = rgb('#741522') * np.clip(l / l.mean(), 0.7, 1.4)[..., None] * (0.42 + 0.75 * h)[..., None]
        return a, both(bumps(h, 0.022), n * 0.6), pack(0.45 + 0.55 * h, 0.85)
    if name == 'coffer':
        c, n, o = scan(cache, src)
        l = 1 + 0.3 * (np.clip((c @ LUM) / (c @ LUM).mean(), 0.85, 1.15) - 1)
        u, v = np.abs(((X * 2) % 1) - 0.5) * 2, np.abs(((Y * 2) % 1) - 0.5) * 2  # 0 in the middle of a coffer, 1 on the beam
        d = np.maximum(u, v)
        r, th = np.hypot(u, v), np.arctan2((Y * 2) % 1 - 0.5, (X * 2) % 1 - 0.5)
        step = lambda at, w: smooth(d, at - w, at + w)
        h = 0.5 * step(0.64, 0.02) + 0.35 * step(0.76, 0.02) + 0.4 * step(0.9, 0.015) - 0.12 * smooth(d, 0.965, 0.975)
        egg = np.exp(-((d - 0.70) / 0.022) ** 2) * (0.6 + 0.4 * np.cos(np.where(u > v, v, u) * 2 * np.pi * 13))
        # a rosette of two rings of leaves round a button: each leaf arched, dark where it meets the next
        leaf = lambda n, turn, r0, r1: np.clip(np.cos((((th + turn) * n / (2 * np.pi)) % 1 - 0.5) * np.pi), 0, 1) ** 0.55 * np.clip(np.sin(np.pi * np.clip((r - r0) / (r1 - r0), 0, 1)), 0, 1) ** 0.5
        big, small, knob = leaf(8, 0, 0.05, 0.36), leaf(8, np.pi / 8, 0.03, 0.2), np.sqrt(np.clip(1 - (r / 0.065) ** 2, 0, 1))
        rose = np.maximum(np.maximum(0.7 * big, 0.95 * small), 1.15 * knob)
        h = h + 0.3 * egg + 0.42 * rose
        gold = np.clip(np.exp(-((d - 0.70) / 0.03) ** 2) * 1.4 + smooth(rose, 0.12, 0.3) + np.exp(-((d - 0.835) / 0.012) ** 2) * 1.2, 0, 1)
        a = rgb('#cdbb98')[None, None] * l[..., None] * (1 - 0.32 * (d < 0.64))[..., None]
        a = a * (1 - gold[..., None]) + rgb('#d3a24e') * gold[..., None] * np.where(r < 0.36, 0.4 + 0.62 * np.clip(rose, 0, 1), 1)[..., None]
        a = a * (1 - 0.6 * smooth(-rose, -0.3, -0.05) * (r < 0.36) * smooth(-r, -0.4, -0.3))[..., None]
        ao = 1 - 0.45 * smooth(-np.abs(d - 0.6), -0.09, 0) - 0.2 * smooth(-np.abs(d - 0.88), -0.03, 0)
        return a, both(bumps(h, 0.016), n * 0.1), pack(ao, 0.75 - 0.4 * gold, gold * 0.85)
    if name == 'brass':
        t = noise(21, 1, 30, 1.2)
        a = rgb('#d9ac5c') * (1 + 0.06 * t)[..., None]
        return a, bumps(noise(22, 40, 300, 0.4, 0.15), 0.00002), pack(1, 0.26 + 0.14 * smooth(t, 0, 2), 1)
    if name == 'steel_fine':
        t, f = noise(31, 1, 20, 1.2), noise(32, 60, 500, 0.2, 0.04)
        a = rgb('#b9bcbf') * (1 + 0.04 * t + 0.03 * f)[..., None]
        return a, bumps(f, 0.00003), pack(1, 0.34 + 0.05 * f + 0.1 * smooth(t, 0.4, 2), 1)
    if name == 'terrazzo':
        r = np.random.default_rng(71)
        a = np.broadcast_to(rgb('#d9d2c2'), (S, S, 3)).copy() * (1 + 0.03 * noise(72, 1, 30, 1.2))[..., None]
        big = Image.new('RGB', (S * 2, S * 2)); mask = Image.new('L', (S * 2, S * 2)); d, dm = ImageDraw.Draw(big), ImageDraw.Draw(mask)
        tones = ['#b98a78', '#8f9c93', '#f3eee2', '#6f7d78', '#c7b08c', '#a3a59f', '#54605c']
        for size, count in ((21, 420), (11, 1700), (5, 5200)):
            for _ in range(count):
                x, y = r.integers(0, 2 * S, 2); k = r.integers(5, 8); t = np.sort(r.uniform(0, 2 * np.pi, k)); q = size * 2 * r.uniform(0.35, 1, k) * 0.5
                tone, lit = tones[r.integers(len(tones))], r.uniform(0.9, 1.05); c = tuple(min(255, int(int(tone[i:i + 2], 16) * lit)) for i in (1, 3, 5))
                for ox in (-2 * S, 0, 2 * S):
                    for oy in (-2 * S, 0, 2 * S):
                        if -60 < x + ox < 2 * S + 60 and -60 < y + oy < 2 * S + 60:
                            p = [(x + ox + np.cos(b) * w, y + oy + np.sin(b) * w) for b, w in zip(t, q)]; d.polygon(p, c); dm.polygon(p, 255)
        g = lin(np.asarray(big.resize((S, S), Image.LANCZOS), np.float32) / 255); m = np.asarray(mask.resize((S, S), Image.LANCZOS), np.float32)[..., None] / 255
        a = a * (1 - m) + g * m
        # brass strips divide it into fields, two to the repeat
        u, w = (X * 2) % 1, (Y * 2) % 1; e = np.minimum(np.minimum(u, 1 - u), np.minimum(w, 1 - w)) / 2; s = 1 - smooth(e, 0.0009, 0.0016)
        a = a * (1 - s[..., None]) + rgb('#a98a4c') * s[..., None]
        return a, bumps(-s, 0.0002), pack(1 - 0.15 * s, 0.26 + 0.06 * smooth(noise(73, 2, 50, 1.0), 0, 2) + 0.05 * s, 0.8 * s)
    if name == 'ice':
        # clear old ice: blue where it is deep, white where it broke and where the air stayed in it
        deep = smooth(noise(81, 1, 14, 1.3), -2.4, 2.4)[..., None]
        a = rgb('#8fb0c0') * (1 - deep) + rgb('#b4ccd5') * deep
        w = noise(82, 2, 40, 1.5) * 0.006, noise(83, 2, 40, 1.5) * 0.006
        x, y = (X + w[0]) % 1, (Y + w[1]) % 1
        crack = np.zeros((S, S), np.float32); plate = 0
        for i, (count, wide, k) in enumerate(((5, 0.0016, 1.0), (16, 0.0011, 0.6), (60, 0.0008, 0.4))):
            # plates that broke apart: the way to the line halfway between the two nearest middles
            p = np.random.default_rng(840 + i).uniform(0, 1, (count, 2)).astype(np.float32)
            d = np.stack([np.hypot((x - u + 0.5) % 1 - 0.5, (y - v + 0.5) % 1 - 0.5) for u, v in p])
            d.partition(1, 0); e = d[1] - d[0]
            some = smooth(noise(90 + i, 1, 7, 1.2), -0.5 + 0.3 * i, 0.6 + 0.3 * i)
            crack = np.maximum(crack, k * some * (np.exp(-e / wide) + 0.3 * np.exp(-e / (wide * 9))))
        veil = smooth(noise(94, 3, 90, 1.2), 0.3, 3.0) * 0.4
        air = smooth(noise(95, 60, 200, 0.0), 2.6, 3.6) * smooth(noise(96, 1, 6, 1.4), 0, 1.2)
        t = np.clip(crack * 0.75 + veil + air * 0.6, 0, 0.9)[..., None]
        a = a * (1 - t) + rgb('#eaf2f5') * t
        return a, bumps(noise(97, 1, 24, 1.8) * 0.5 - crack * 0.3, 0.0012), pack(1, 0.13 + 0.3 * veil + 0.28 * crack + 0.07 * smooth(noise(98, 4, 90, 0.8), 0, 2))
    if name == 'rime':
        # hoarfrost grown on a cold wall: feathers of ice in patches, thin where the wall still shows
        a = np.zeros((S, S), np.float32)
        for i, q in enumerate((0.5, 1.1, 2.0)):
            f = warp(noise(101 + i, 18, 150, 0.9, 3.2), noise(105 + i, 1, 7, 1.4) * 0.06 * q, noise(108 + i, 1, 7, 1.4) * 0.06 * q)
            a = np.maximum(a, np.rot90(f, i))
        t = smooth(noise(111, 1, 9, 1.4) + 0.35 * a, -0.5, 1.5)
        c = rgb('#c6d0d3')[None, None] * (1 - t[..., None]) + rgb('#f3f7f8') * t[..., None]
        return c * (1 + 0.05 * a[..., None]), bumps(a * t + noise(112, 60, 300, 0.3) * 0.25 * t, 0.0007), pack(1 - 0.12 * t * (a < 0.3), 0.5 + 0.4 * t)
    if name == 'snow':
        # what the wind laid down last: ripples across its way over the grain of the scan
        b, n, o = scan(cache, src)
        l = b @ LUM; l = l / blur(l, 9); l = np.clip(l, 0.94, 1.05)
        w = noise(121, 2, 9, 1.4, 0.45); r = noise(122, 10, 34, 1.2, 0.25); h = w * 0.8 + r * 0.35
        a = rgb('#eef2f6') * (l * (1 + 0.035 * h))[..., None]
        return a, both(bumps(h, 0.0022), n * np.array([0.6, 0.6, 1])), pack(1, 0.88 - 0.05 * smooth(h, 0.4, 2))
    if name == 'dune':
        # sand the wind has combed: long crests that fork and run out, over the grain of the scan
        b, n, o = scan(cache, src)
        l = b @ LUM; l = l / blur(l, 9); l = np.clip(l, 0.88, 1.1)
        f = warp(np.sin(2 * np.pi * 9 * Y), noise(131, 1, 6, 1.3) * 0.05, noise(132, 1, 6, 1.3) * 0.028)
        w = np.sign(f) * np.abs(f) ** 0.8 * smooth(noise(133, 1, 5, 1.2), -1.6, 0.4)
        a = rgb('#dccdac') * (l * (1 + 0.05 * w))[..., None]
        return a, both(bumps(blur(w, 2), 0.0035), n * np.array([0.7, 0.7, 1])), pack(1 - 0.12 * smooth(-w, 0, 1), 0.93)
    raise KeyError(name)


def main():
    cache, out = sys.argv[1:3]
    only = sys.argv[3].split(',') if len(sys.argv) > 3 else None
    mf = os.path.join(HERE, 'means.json')
    means = json.load(open(mf))
    for name, m in json.load(open(os.path.join(HERE, 'fine.json'))).items():
        if only and name not in only: continue
        a, n, o = make(name, cache, m['src'])
        a = np.asarray(a, np.float32)
        means[name] = {'albedo': [round(float(v), 4) for v in a.mean((0, 1))]}
        to = lambda v: Image.fromarray(np.round(np.clip(v, 0, 1) * 255).astype(np.uint8))
        alb, nrm, orm = to(srgb(a)), to(np.asarray(n) * 0.5 + 0.5), to(o)
        for s, sub in ((S, ''), (S // 2, '512')):
            t = os.path.join(out, name, sub)
            os.makedirs(t, exist_ok=True)
            f = (lambda i: i) if s == S else (lambda i: i.resize((s, s), Image.LANCZOS))
            f(alb).save(os.path.join(t, 'albedo.webp'), quality=84, method=6)
            f(nrm).save(os.path.join(t, 'normal.jpg'), quality=88, optimize=True)
            f(orm).save(os.path.join(t, 'orm.jpg'), quality=84, optimize=True)
        print(name, means[name], sum(os.path.getsize(os.path.join(out, name, x)) for x in ('albedo.webp', 'normal.jpg', 'orm.jpg')) // 1024, 'KB', flush=True)
    json.dump(means, open(mf, 'w'), indent=1)


main()
