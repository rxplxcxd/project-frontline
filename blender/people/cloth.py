"""
Work on the pages of a figure before they are carried over: takes real flags, names and badges out of the cloth, colours the
clothing for the faction that wears it, and sews on the game's own patches.

Places on a page are given in 1/1024 of its width, from the top left, whatever its real size is.
"""
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_dilation, binary_erosion, distance_transform_edt, gaussian_filter
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import splu

from atlas import linear, raster, srgb

LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)


def rgb(h):
    """'#rrggbb' as linear light."""
    return linear(np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255)


def step(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Page:
    """
    One page: colour in linear light, alpha (or None), normal map -1..1, shine 0..1, and which piece each pixel belongs to
    (those between the pieces go with the nearest).
    """

    def __init__(self, name, colour, normal, shine, uv, piece):
        self.name = name
        h, w = colour.shape[:2]
        self.size = w
        self.colour = linear(colour[..., :3])
        self.alpha = colour[..., 3] if colour.shape[2] == 4 else None
        self.normal = np.zeros((h, w, 3), np.float32) if normal is None else fit(normal, w, h) * 2 - 1
        if normal is None:
            self.normal[..., 2] = 1
        self.shine = np.full((h, w), 0.08, np.float32) if shine is None else fit(shine, w, h)[..., 0]
        tid, _ = raster(uv % 1.00001, w, h)
        lab = np.where(tid >= 0, piece[tid], -1)
        self.inside = lab >= 0
        near = distance_transform_edt(~self.inside, return_distances=False, return_indices=True)
        self.lab = lab[near[0], near[1]]
        self.rough = None
        self.metal = np.zeros((h, w), np.float32)
        self.marks = np.zeros((h, w), bool)

    def on(self, pieces=None):
        """Mask of these pieces, or of the whole page."""
        return np.ones(self.lab.shape, bool) if pieces is None else np.isin(self.lab, list(pieces))

    def px(self, v):
        return v * self.size / 1024

    def polygon(self, pts):
        im = Image.new("L", self.lab.shape[::-1])
        ImageDraw.Draw(im).polygon([(self.px(x), self.px(y)) for x, y in pts], fill=255)
        return np.asarray(im) > 0


def fit(im, w, h):
    """A picture in another size, float."""
    if im.shape[1] == w and im.shape[0] == h:
        return im
    ch = [np.asarray(Image.fromarray(im[..., k].astype(np.float32), "F").resize((w, h), Image.LANCZOS if w < im.shape[1] else Image.BICUBIC)) for k in range(im.shape[2])]
    return np.clip(np.stack(ch, -1), 0, 1)


def box(x, y, w, h, turn=0.0):
    """Corners of a rectangle around (x, y), turned clockwise by degrees."""
    a = np.radians(turn)
    c, s = np.cos(a), np.sin(a)
    return [(x + u * c - v * s, y + u * s + v * c) for u, v in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2))]


def clean(pg, places, **k):
    """Takes several marks out of a page. None of them serves as cloth for another."""
    for pts in places:
        pg.marks |= binary_dilation(pg.polygon(pts), iterations=max(1, round(pg.px(2.5))))
    for pts in places:
        heal(pg, pts, **k)


def heal(pg, pts, reach=260, step_=6, relief=True):
    """
    Takes what is inside a polygon out of the cloth: puts a neighbouring stretch of the same piece there, whichever fits the rim
    best, and lets its own differences run out to the colours around (Poisson).
    """
    m = pg.polygon(pts)
    m = binary_dilation(m, iterations=max(1, round(pg.px(1.5))))
    ys, xs = np.where(m)
    y0, y1, x0, x1 = ys.min() - 3, ys.max() + 4, xs.min() - 3, xs.max() + 4
    H, W = pg.lab.shape
    y0, x0, y1, x1 = max(1, y0), max(1, x0), min(H - 1, y1), min(W - 1, x1)
    piece = np.bincount(pg.lab[m]).argmax()
    ok = (pg.lab == piece) & pg.inside & ~pg.marks & ~m
    sub = m[y0:y1, x0:x1]
    rim = binary_dilation(sub, iterations=4) & ~sub
    look = np.concatenate([srgb(pg.colour), pg.normal * 0.5], -1)
    here = look[y0:y1, x0:x1][rim]
    known = ok[y0:y1, x0:x1][rim]
    best, off = None, None
    R = round(pg.px(reach))
    for dy in range(-R, R + 1, step_):
        for dx in range(-R, R + 1, step_):
            a, b, c, d = y0 + dy, y1 + dy, x0 + dx, x1 + dx
            if a < 1 or c < 1 or b >= H or d >= W:
                continue
            o = ok[a:b, c:d]
            miss = 1 - o[sub].mean()
            if miss > 0.02:
                continue
            q = look[a:b, c:d][rim]
            e = ((q - here)[known] ** 2).sum(-1).mean() + miss * 0.5 + 2e-6 * np.hypot(dx, dy)
            if best is None or e < best:
                best, off = e, (dy, dx)
    if off is None:  # nothing near fits: the pattern runs out from the rim alone
        off = (0, 0)
    h, w = sub.shape
    idx = -np.ones((h, w), int)
    yy, xx = np.where(sub)
    idx[yy, xx] = np.arange(len(yy))
    n = len(yy)
    rows, cols, vals = [np.arange(n)], [np.arange(n)], [np.full(n, 4.0)]
    around = [(-1, 0), (1, 0), (0, -1), (0, 1)]
    for a, b in around:
        j = idx[yy + a, xx + b]
        k = j >= 0
        rows.append(np.where(k)[0])
        cols.append(j[k])
        vals.append(np.full(k.sum(), -1.0))
    A = splu(coo_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(n, n)).tocsc())

    def fill(im):
        im = im.reshape(H, W, -1)
        t = im[y0:y1, x0:x1]
        s = im[y0 + off[0]:y1 + off[0], x0 + off[1]:x1 + off[1]] if off != (0, 0) else np.zeros_like(t)
        r = np.zeros((n, t.shape[2]))
        for a, b in around:
            r += s[yy, xx] - s[yy + a, xx + b]
            j = idx[yy + a, xx + b]
            r += np.where((j < 0)[:, None], t[yy + a, xx + b], 0)
        t[yy, xx] = np.stack([A.solve(r[:, k].astype(float)) for k in range(t.shape[2])], 1)

    c = srgb(pg.colour)
    fill(c)
    pg.colour = linear(np.clip(c, 0, 1))
    if relief:
        fill(pg.normal)
        pg.normal /= np.maximum(np.linalg.norm(pg.normal, axis=2, keepdims=True), 1e-6)
    s = pg.shine[..., None].copy()
    fill(s)
    pg.shine = np.clip(s[..., 0], 0, 1)
    return best, off


# ------------------------------------------------------------------------------------------------------------- colours
def hsv(c):
    """Hue 0..360, saturation and value of sRGB colours."""
    mx, mn = c.max(-1), c.min(-1)
    d = np.maximum(mx - mn, 1e-6)
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    h = np.where(mx == r, (g - b) / d % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return h, d / np.maximum(mx, 1e-6), mx


def key(pg, hue=None, sat=None, val=None, soft=0.06, blur=0.7):
    """Soft choice by colour: hue=(from, to) in degrees, sat and val as (from, to) in 0..1."""
    c = srgb(pg.colour)
    if blur:
        c = gaussian_filter(c, (blur, blur, 0))
    h, s, v = hsv(c)
    m = np.ones(h.shape, np.float32)
    if hue:
        a, b = hue
        mid, half = (a + b) / 2, (b - a) / 2
        d = np.abs((h - mid + 180) % 360 - 180)
        m *= 1 - step(d, half, half + 12)
    for x, lim in ((s, sat), (v, val)):
        if lim:
            m *= step(x, lim[0] - soft, lim[0] + 1e-4) if lim[0] > 0 else 1
            m *= 1 - step(x, lim[1], lim[1] + soft) if lim[1] < 1 else 1
    return m.astype(np.float32)


def middle(v, w):
    """Weighted median."""
    v, w = v.ravel(), w.ravel()
    k = np.where(w > 0.5)[0]
    if len(k) > 400000:
        k = k[:: len(k) // 400000]
    return float(np.median(v[k])) if len(k) else float(v.mean())


def tint(pg, mask, target, contrast=1.0, chroma=0.15, lift=0.0):
    """
    Dyes cloth: the middle of what is chosen takes the colour, everything keeps its light and shade. chroma: how much of the
    differences in colour the photograph had stays. lift: brings deep shades up, for black cloth that becomes a light one.
    """
    t = rgb(target) if isinstance(target, str) else np.asarray(target, np.float32)
    mask = np.asarray(mask, np.float32) * np.ones(pg.lab.shape, np.float32)
    known = mask * pg.inside
    if known.max() <= 0.5:
        return
    Y = pg.colour @ LUM
    ref = max(middle(Y, known), 1e-4)
    if ref < 0.02:  # what is black in the photograph has few steps: they would show as specks in a lighter cloth
        s = 0.9 if contrast >= 0.9 else 1.2
        Y = Y + (gaussian_filter(Y, pg.px(s / 2)) - Y) * 0.7
    k = np.maximum(Y / ref, 1e-3) ** contrast
    if lift:
        k = k * (1 - lift) + lift
    k = np.where(k > 1.6, 1.6 + (k - 1.6) * 0.55, k)  # threads that shine do not burn out
    mean = np.array([middle(pg.colour[..., i], known) for i in range(3)], np.float32)
    own = pg.colour / np.maximum(mean, 1e-4) / np.maximum((Y / ref)[..., None], 1e-3)
    new = t * k[..., None] * (1 + (np.clip(own, 0.4, 2.2) - 1) * chroma)
    pg.colour = pg.colour + (np.clip(new, 0, 1) - pg.colour) * mask[..., None]


def camo(pg, mask, tones, soft=0.10, shade=1.0, spread=1.0):
    """
    Another set of colours for a printed pattern of three tones (dark, middle, light): the print is told from the folds by
    comparing each spot with its wider surroundings.
    """
    mask = np.asarray(mask, np.float32) * np.ones(pg.lab.shape, np.float32)
    Y = pg.colour @ LUM
    L = np.log(np.maximum(Y, 2e-3))
    q = (mask > 0.5) & pg.inside
    w = gaussian_filter(q.astype(np.float32), pg.px(22)) + 1e-4
    wide = gaussian_filter(np.where(q, L, 0), pg.px(22)) / w
    fine = gaussian_filter(L, 0.6) - wide
    a, b, c, d = np.percentile(fine[q], [12, 36, 64, 90])
    T = [rgb(t) for t in tones]
    lo, hi = (a + b) / 2, (c + d) / 2
    s = max(soft * (d - a), 1e-3)
    m1, m2 = step(fine, lo - s, lo + s)[..., None], step(fine, hi - s, hi + s)[..., None]
    base = T[0] * (1 - m1) + T[1] * m1
    base = base * (1 - m2) + T[2] * m2
    # what is left of light and shade inside a tone, and the folds
    level = (a * (1 - m1) + (b + c) / 2 * m1)
    level = level * (1 - m2) + d * m2
    rest = np.clip(fine[..., None] - level, -0.9, 0.35)
    fold = wide - np.median(wide[q])
    new = base * np.exp((rest * 0.75 + np.clip(fold, -1.2, 0.5)[..., None] * 0.8) * shade * spread)
    pg.colour = pg.colour + (np.clip(new, 0, 1) - pg.colour) * mask[..., None]


def plain(pg, mask, target, folds=0.55, weave=0.05, seed=1):
    """Plain cloth in place of a print: light and shade come from the relief, a little from the photograph's wide shades."""
    mask = np.asarray(mask, np.float32) * np.ones(pg.lab.shape, np.float32)
    Y = np.log(np.maximum(pg.colour @ LUM, 2e-3))
    q = (mask > 0.5) & pg.inside
    w = gaussian_filter(q.astype(np.float32), pg.px(14)) + 1e-4
    wide = gaussian_filter(np.where(q, Y, 0), pg.px(14)) / w
    wide -= np.median(wide[q])
    rel = hollows(pg.normal, pg.px(1))
    rng = np.random.default_rng(seed)
    noise = gaussian_filter(rng.normal(size=Y.shape), 0.7)
    noise /= noise.std()
    blot = gaussian_filter(rng.normal(size=Y.shape), pg.px(9))
    blot /= blot.std()
    k = np.exp(np.clip(wide, -0.8, 0.4) * folds + rel * 0.9 + noise * weave + blot * 0.035)
    new = rgb(target) * k[..., None]
    pg.colour = pg.colour + (np.clip(new, 0, 1) - pg.colour) * mask[..., None]


def hollows(n, unit):
    """Ridges light, hollows dark, from the bend of a normal map (y upwards), in steps of a logarithm."""
    z = np.maximum(n[..., 2], 0.25)
    sx, sy = -n[..., 0] / z, n[..., 1] / z  # slope to the right and downwards
    out = np.zeros(z.shape, np.float32)
    for s, g in ((1.2, 0.9), (3.0, 1.6), (8.0, 2.4)):
        d = np.gradient(gaussian_filter(sx, s * unit), axis=1) + np.gradient(gaussian_filter(sy, s * unit), axis=0)
        out -= np.clip(d * s * unit * g * 0.55, -0.7, 0.7) * 0.5
    return out
