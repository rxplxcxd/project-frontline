"""
Bullet marks: an atlas of 8 x 4 cells of 128 px, colour with coverage and a normal map. Every mark is
a small landscape (crater, torn edge, splinters) from which colour, shading and slope are worked out,
so they look right under any light. White and grey parts take the colour of the wall in the game.

  python -I tools/fx/bullets.py <out folder>      writes bullets.webp, bullets_n.webp

Rows (engine/bulletMarks.ts, MARKS): 0 stone x8 · 1 metal x4, sheet x4 · 2 wood x4, plaster x2, ceramic x2 ·
3 earth x4, plastic x2, fabric x2
"""
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom

OUT = sys.argv[1]
S, PX = 512, 128
rng = np.random.default_rng(77)
yy, xx = (np.mgrid[0:S, 0:S] + 0.5) / S * 2 - 1
R, A = np.hypot(xx, yy), np.arctan2(yy, xx)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(cells, seed=None):
    """Smooth noise, about -1..1."""
    g = (np.random.default_rng(seed) if seed is not None else rng).standard_normal((cells + 3, cells + 3))
    n = zoom(g, S / cells, order=3)[: S + 8, : S + 8][4 : S + 4, 4 : S + 4]
    return n / max(1e-6, np.abs(n).max())


def fbm(cells, octaves=4):
    out, amp = np.zeros((S, S)), 1.0
    for _ in range(octaves):
        out += noise(cells) * amp
        cells, amp = cells * 2, amp * 0.5
    return out / 1.6


def ring(points, rough):
    """A closed uneven outline: radius factor per direction."""
    k = rng.standard_normal(points)
    a = (A / (2 * np.pi) % 1) * points
    i = np.floor(a).astype(int) % points
    f = a - np.floor(a)
    return 1 + rough * (k[i] * (1 - f) + k[(i + 1) % points] * f)


def facets(count, spread=0.75):
    """Broken faces: distance to the nearest and second nearest of some points, and a tilt per face."""
    p = rng.uniform(-spread, spread, (count, 2))
    d = np.stack([np.hypot(xx - x, yy - y) for x, y in p])
    o = np.sort(d, 0)
    who = d.argmin(0)
    t = rng.uniform(-1, 1, (count, 2))
    return o[1] - o[0], (xx * t[who, 0] + yy * t[who, 1]), rng.uniform(0, 1, count)[who]


def cracks(n, r0, r1, wide=0.012):
    out = np.zeros((S, S))
    for a in rng.uniform(0, 2 * np.pi, n):
        end = rng.uniform(r0 + (r1 - r0) * 0.4, r1)
        bend = noise(5) * 0.09
        d = np.abs(np.sin(A - a - bend * R * 2)) * R
        on = (np.cos(A - a) > 0) & (R > r0 * 0.8) & (R < end)
        out = np.maximum(out, on * step(wide * (1.2 - R / end), 0, d))
    return out


def cell(h, rgb, a, bump, shade=1.6):
    """Colour darkened in its hollows, normals from the heights."""
    low = gaussian_filter(h, 14)
    ao = np.clip(1 + (h - low) * shade - np.clip(-h, 0, 1) * 0.55, 0.12, 1.25)
    c = np.clip(rgb * ao[..., None], 0, 1)
    gy, gx = np.gradient(gaussian_filter(h, 1.2) * S * bump)
    n = np.stack([-gx, gy, np.ones_like(gx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    # slopes fade with the mark
    n = n * a[..., None] + np.array([0, 0, 1.0]) * (1 - a[..., None])
    return np.concatenate([c, a[..., None]], -1), n


def grey(v):
    return np.repeat(np.asarray(v)[..., None], 3, -1)


def stone(big):
    o, t, _ = facets(int(rng.integers(16, 26)))
    edge = 0.62 * big * ring(int(rng.integers(9, 15)), 0.16) * (1 + 0.1 * noise(22))
    k = R / edge
    bowl = -np.clip(1 - k, 0, 1) ** 0.75 * 0.5 + (t * 0.16 - np.clip(0.05 - o, 0, 1) * 0.8) * step(1.02, 0.75, k) + fbm(24) * 0.035 * (k < 1)
    hole = step(0.15, 0.08, R * (1 + 0.2 * noise(9)))
    h = bowl - hole * 0.5
    crack = cracks(int(rng.integers(2, 5)), edge.mean() * 0.8, 0.92)
    dust = step(0.98, 0.45, R / (0.9 + 0.14 * noise(6))) * (0.3 + 0.18 * noise(14))
    a = np.maximum(np.maximum(step(1.03, 0.94, k), crack * 0.8), np.clip(dust, 0, 1) * 0.45)
    v = 0.74 + fbm(30) * 0.13 + t * 0.05
    v = np.where(k < 1, v, 0.8)
    v = v * (1 - 0.82 * hole) * (1 - 0.75 * crack * (k > 1))
    return cell(h * (k < 1.05), grey(v), np.clip(a, 0, 1), 0.34)


def paint_chips(r, rough):
    """Edge where the paint has flaked off around a hit in metal."""
    o, _, w = facets(60, 0.8)
    k = R / (r * ring(17, rough)) + (w - 0.5) * 0.34
    return step(1.04, 0.98, k)


def metal():
    r = rng.uniform(0.3, 0.36)
    k = R / (r * ring(11, 0.07))
    dent = -np.clip(1 - k**2, 0, 1) ** 1.3 * 0.42
    lip = np.exp(-(((k - 1.02) / 0.16) ** 2)) * 0.13 * (0.7 + 0.5 * noise(8))
    chip = paint_chips(0.62, 0.17)
    h = dent + lip - chip * 0.012 + fbm(18) * 0.02 * (k < 1)
    lead = step(0.95, 0.3, k)
    v = 0.62 + 0.1 * noise(40) + lip * 1.4
    v = v * (1 - lead * 0.62) + lead * 0.05 * noise(20)
    rgb = grey(v) * np.array([1, 0.985, 0.96])
    burn = step(0.98, 0.4, R / (0.88 + 0.1 * noise(6))) * 0.3
    rgb = np.where(chip[..., None] > 0.5, rgb, 0.12)
    return cell(h, rgb, np.clip(np.maximum(chip, burn), 0, 1), 0.3, 1.2)


def sheet():
    edge = 0.3 * ring(int(rng.integers(7, 10)), 0.13) * (1 + 0.05 * noise(16))
    k = R / edge
    # the skin is pushed in towards the hole and torn at its rim
    tears = np.zeros((S, S))
    for a in rng.uniform(0, 6.283, int(rng.integers(3, 6))):
        tears = np.maximum(tears, (np.cos(A - a) > 0) * step(0.035, 0.0, np.abs(np.sin(A - a)) * R) * step(rng.uniform(1.35, 1.8), 1.0, k))
    slope = -np.clip(1.95 - k, 0, 1) ** 2 * 0.3
    hole = np.maximum(step(1.0, 0.93, k), tears)
    chip = paint_chips(0.56, 0.2)
    bright = np.exp(-(((k - 1.07) / 0.09) ** 2)) * (0.75 + 0.35 * noise(14))
    v = 0.5 + 0.09 * noise(36) + bright * 0.42
    v = v * (1 - hole) + 0.012 * hole
    rgb = grey(v) * np.array([1, 0.985, 0.955])
    ring_dark = step(0.95, 0.5, R / (0.84 + 0.12 * noise(6))) * 0.28
    rgb = np.where((np.maximum(chip, hole))[..., None] > 0.5, rgb, 0.1)
    a = np.maximum(np.maximum(chip, hole), ring_dark)
    q, n = cell(slope * (1 - hole), rgb, np.clip(a, 0, 1), 0.36, 1.0)
    q[..., :3] *= (1 - hole * 0.9)[..., None]
    return q, n


def wood():
    # grain runs from left to right
    g = zoom(rng.standard_normal((44, 7)), (S / 44, S / 7), order=1)[:S, :S]
    fine = zoom(rng.standard_normal((130, 10)), (S / 130, S / 10), order=1)[:S, :S]
    reach = 0.42 + 0.17 * g + 0.09 * fine
    width = 0.27 * (1 + 0.12 * noise(6))
    k = np.sqrt((xx / np.clip(reach + 0.18, 0.12, 0.97)) ** 2 + (yy / width) ** 2)
    torn = step(1.05, 0.93, k)
    hole = step(0.17, 0.1, np.hypot(xx * 0.8, yy * 1.15) * (1 + 0.22 * noise(9)))
    h = -np.clip(1 - k, 0, 1) ** 0.8 * 0.3 + (g * 0.09 + fine * 0.05) * torn - hole * 0.5
    v = 0.86 + 0.1 * g + 0.08 * fine
    rgb = grey(v) * np.array([1.0, 0.8, 0.56]) * (1 - 0.93 * hole[..., None])
    rgb *= (1 - 0.45 * step(0.36, 0.14, R) * (1 - hole))[..., None]
    shade = step(1.0, 0.5, R / (0.72 + 0.1 * noise(6))) * 0.16
    rgb = np.where(torn[..., None] > 0.4, rgb, 0.1)
    return cell(h, rgb, np.clip(np.maximum(torn, shade), 0, 1), 0.3)


def plaster():
    o, t, w = facets(70, 0.8)
    k = R / (0.46 * ring(13, 0.13)) + (w - 0.5) * 0.22
    crumb = step(1.03, 0.96, k)
    hole = step(1.0, 0.86, R / (0.24 * ring(9, 0.13)))
    h = -np.clip(1 - k, 0, 1) * 0.3 - hole * 0.6 + t * 0.05 * crumb + fbm(30) * 0.03 * crumb
    crack = cracks(3, 0.42, 0.85, 0.009)
    dust = np.clip(step(1.0, 0.4, R / (0.92 + 0.1 * noise(5))) * (0.35 + 0.2 * noise(12)), 0, 1) * 0.5
    v = (0.9 + 0.06 * fbm(30)) * (1 - 0.9 * hole) * (1 - 0.6 * crack * (1 - crumb))
    return cell(h, grey(v) * np.array([1, 0.985, 0.955]), np.clip(np.maximum(np.maximum(crumb, hole), np.maximum(crack * 0.8, dust)), 0, 1), 0.34)


def ceramic():
    n = int(rng.integers(8, 12))
    star = 0.46 * (1 + 0.3 * np.abs(((A / 6.283 * n + rng.random()) % 1) * 2 - 1) - 0.15) * ring(n, 0.14)
    k = R / star
    chip = step(1.02, 0.97, k)
    o, t, _ = facets(14)
    hole = step(0.15, 0.09, R)
    h = -np.clip(1 - k, 0, 1) * 0.36 + t * 0.12 * chip - hole * 0.4
    crack = cracks(int(rng.integers(5, 8)), 0.4, 0.97, 0.01)
    v = (0.68 + 0.08 * fbm(26)) * (1 - 0.8 * hole)
    rgb = np.where(chip[..., None] > 0.5, grey(v) * np.array([1, 0.95, 0.88]), 0.13)
    return cell(h, rgb, np.clip(np.maximum(chip, crack * 0.85), 0, 1), 0.34)


def earth():
    lumps = fbm(16)
    k = R / (0.6 * ring(9, 0.1)) + lumps * 0.24
    pit = step(1.05, 0.72, k)
    wall = np.exp(-(((k - 1.0) / 0.22) ** 2))
    h = -np.clip(1 - k, 0, 1) * 0.6 + wall * 0.16 + lumps * 0.1 * step(1.5, 1.0, k)
    crumbs = np.zeros((S, S))
    for _ in range(46):
        a, d, s = rng.uniform(0, 6.283), rng.uniform(0.5, 0.95), rng.uniform(0.012, 0.045)
        q = np.hypot(xx - np.cos(a) * d, yy - np.sin(a) * d) / s
        crumbs = np.maximum(crumbs, step(1.05, 0.8, q))
        h += np.clip(1 - q * q, 0, 1) * 0.12
    v = 0.62 + 0.24 * fbm(28) - pit * 0.22
    a = np.maximum(np.maximum(pit * 0.95, wall * 0.75), crumbs * 0.9)
    return cell(h, grey(v), np.clip(a, 0, 1), 0.3)


def plastic():
    hole = step(1.0, 0.9, R / (0.24 * ring(9, 0.08)))
    k = R / (0.44 * ring(9, 0.14))
    stress = step(1.05, 0.55, k)
    h = -np.clip(1 - k, 0, 1) * 0.14 - hole * 0.4
    crack = cracks(3, 0.24, 0.7, 0.012)
    v = 0.8 * (1 - hole * 0.97)
    a = np.maximum(np.maximum(hole, stress * (0.5 + 0.2 * noise(18))), crack * 0.8)
    rgb = grey(np.where(crack * (1 - hole) > 0.5, 0.1, v))
    return cell(h, rgb, np.clip(a, 0, 1), 0.26)


def fabric():
    threads = np.zeros((S, S))
    for a in rng.uniform(0, 6.283, 34):
        end = rng.uniform(0.28, 0.52)
        d = np.abs(np.sin(A - a - noise(5) * 0.22)) * R
        threads = np.maximum(threads, (np.cos(A - a) > 0) * (R < end) * step(0.017, 0.006, d))
    hole = step(1.0, 0.86, R / (0.26 * ring(11, 0.14)))
    h = -hole * 0.3 + threads * 0.08
    v = np.where(threads * (1 - hole * 0.7) > 0.4, 0.85, 0.05)
    return cell(h, grey(v), np.clip(np.maximum(hole, threads), 0, 1), 0.2)


rows = [
    [lambda b=b: stone(b) for b in (1.0, 0.85, 1.12, 0.7, 0.95, 1.05, 0.78, 0.9)],
    [metal] * 4 + [sheet] * 4,
    [wood] * 4 + [plaster] * 2 + [ceramic] * 2,
    [earth] * 4 + [plastic] * 2 + [fabric] * 2,
]
colour, normal = np.zeros((4 * PX, 8 * PX, 4)), np.zeros((4 * PX, 8 * PX, 3))
border = step(0.995, 0.93, np.maximum(np.abs(xx), np.abs(yy)))
for y, row in enumerate(rows):
    for x, make in enumerate(row):
        c, n = make()
        c[..., 3] *= border
        q = S // PX
        # colours count as much as they cover
        w = c[..., 3:] + 1e-4
        rgb = (c[..., :3] * w).reshape(PX, q, PX, q, 3).mean((1, 3)) / w.reshape(PX, q, PX, q, 1).mean((1, 3))
        k = np.s_[y * PX : (y + 1) * PX, x * PX : (x + 1) * PX]
        colour[k] = np.concatenate([rgb, c[..., 3].reshape(PX, q, PX, q).mean((1, 3))[..., None]], -1)
        m = n.reshape(PX, q, PX, q, 3).mean((1, 3))
        normal[k] = m / np.linalg.norm(m, axis=-1, keepdims=True)
srgb = np.clip(colour[..., :3], 0, 1) ** (1 / 2.2)
Image.fromarray((np.concatenate([srgb, colour[..., 3:]], -1) * 255 + 0.5).astype("uint8"), "RGBA").save(f"{OUT}/bullets.webp", quality=88, method=6, exact=True)
Image.fromarray(((normal * 0.5 + 0.5) * 255 + 0.5).astype("uint8")).save(f"{OUT}/bullets_n.webp", quality=90, method=6)
