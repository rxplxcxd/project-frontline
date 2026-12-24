"""
The game's own badges: embroidered patches with the emblem of a faction, name strips, and lettering printed in reflecting
foil. Emblems are those of the game's screens (apps/game-client/src/ui/emblems.ts), the lettering is Barlow (OFL).
"""
import math
import os
import re
import sys

import numpy as np
from fontTools.pens.basePen import BasePen
from fontTools.svgLib.path import parse_path
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import distance_transform_edt, gaussian_filter

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.join(HERE, "..", "..")
sys.path.insert(0, os.path.join(REPO, "blender", "hall"))


def font(weight, size):
    from fonts import folder
    return ImageFont.truetype(os.path.join(folder(), f"b{weight}.ttf"), size)


class Flat(BasePen):
    """Outlines as polygons."""

    def __init__(self):
        super().__init__(None)
        self.out, self.cur = [], []

    def _moveTo(self, p):
        self.cur = [p]

    def _lineTo(self, p):
        self.cur.append(p)

    def _curveToOne(self, a, b, c):
        s = self.cur[-1]
        for i in range(1, 13):
            t = i / 12
            u = 1 - t
            self.cur.append(tuple(u ** 3 * s[k] + 3 * u * u * t * a[k] + 3 * u * t * t * b[k] + t ** 3 * c[k] for k in (0, 1)))

    def _closePath(self):
        if len(self.cur) > 2:
            self.out.append(self.cur)
        self.cur = []

    _endPath = _closePath


def emblems():
    """shape -> [(path data, knocked out?)], read from the game's own source."""
    src = open(os.path.join(REPO, "apps", "game-client", "src", "ui", "emblems.ts"), encoding="utf8").read()
    out = {}
    for name, body in re.findall(r"^  (\w+): '(.*)',$", src, re.M):
        out[name] = [(d, 'class="k"' in tag) for tag, d in re.findall(r"<path([^>]*?) d=\"([^\"]+)\"", body)] or \
                    [(re.search(r'd="([^"]+)"', p).group(1), 'class="k"' in p) for p in re.findall(r"<path[^>]*>", body)]
    return out


EMBLEM = emblems()


def shape(name, size):
    """Emblem as a mask 0..1, size x size."""
    S = size * 4
    im = np.zeros((S, S), bool)
    for d, knocked in EMBLEM[name]:
        pen = Flat()
        parse_path(d, pen)
        one = np.zeros((S, S), bool)
        for c in pen.out:
            p = Image.new("1", (S, S))
            ImageDraw.Draw(p).polygon([(x / 24 * S, y / 24 * S) for x, y in c], fill=1)
            one ^= np.asarray(p)
        im = im & ~one if knocked else im | one
    return np.asarray(Image.fromarray((im * 255).astype(np.uint8)).resize((size, size), Image.BOX), np.float32) / 255


def text(s, h, weight=700, track=0.04, squeeze=1.0):
    """Lettering as a mask, h pixels from the foot to the head of its capitals."""
    f = font(weight, int(h * 1.42 * 2))
    x = 0
    im = Image.new("L", (int(f.getlength(s) * (1.3 + track)) + h * 8, int(h * 4)))
    d = ImageDraw.Draw(im)
    for ch in s:
        d.text((x + 8, h * 3), ch, font=f, fill=255, anchor="ls")
        x += f.getlength(ch) + h * 2 * track
    im = im.crop(im.getbbox())
    w = max(1, round(im.width / 2 * squeeze))
    return np.asarray(im.resize((w, max(1, round(im.height / 2))), Image.LANCZOS), np.float32) / 255


def col(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255


class Art:
    """A badge lying flat: colour 0..1, cover 0..1, height in pixels, roughness."""

    def __init__(self, w, h, ground, rough=0.86):
        self.w, self.h = w, h
        self.colour = np.ones((h, w, 3), np.float32) * col(ground)
        self.cover = np.ones((h, w), np.float32)
        self.height = np.zeros((h, w), np.float32)
        self.rough = np.full((h, w), rough, np.float32)

    def outline(self, kind="rect", r=0.08):
        """Cuts the badge to its shape and returns how far each pixel is from the rim."""
        h, w = self.h, self.w
        y, x = np.mgrid[0:h, 0:w] + 0.5
        if kind == "rect":
            q = r * min(w, h)
            dx, dy = np.maximum(np.abs(x - w / 2) - w / 2 + q + 1, 0), np.maximum(np.abs(y - h / 2) - h / 2 + q + 1, 0)
            m = np.hypot(dx, dy) <= q
        elif kind == "disc":
            m = np.hypot((x - w / 2) / (w / 2 - 1), (y - h / 2) / (h / 2 - 1)) <= 1
        else:  # shield
            u, v = (x - w / 2) / (w / 2 - 1), y / h
            m = np.abs(u) <= 0.98 * np.sqrt(np.maximum(0, 1 - (np.maximum(v - 0.55, 0) / 0.44) ** 1.7))
            m &= (v > 0.02) & (v < 0.99)
        self.cover *= m
        return distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1]

    def put(self, mask, colour, cx, cy, raise_=0.0, rough=None):
        """Lays a mask with its middle at (cx, cy) in the given colour on it."""
        mh, mw = mask.shape
        x, y = round(cx - mw / 2), round(cy - mh / 2)
        x0, y0, x1, y1 = max(0, x), max(0, y), min(self.w, x + mw), min(self.h, y + mh)
        if x1 <= x0 or y1 <= y0:
            return
        m = mask[y0 - y:y1 - y, x0 - x:x1 - x]
        self.colour[y0:y1, x0:x1] += (col(colour) - self.colour[y0:y1, x0:x1]) * m[..., None]
        self.height[y0:y1, x0:x1] += m * raise_
        if rough is not None:
            self.rough[y0:y1, x0:x1] += (rough - self.rough[y0:y1, x0:x1]) * m

    def stitch(self, rim, border, width, seed=3):
        """Rolled edge and threads."""
        m = (rim > 0) & (rim <= width)
        self.colour = np.where(m[..., None], col(border), self.colour)
        t = np.clip(rim / width, 0, 1)
        self.height += np.where(rim > 0, np.where(rim <= width, np.sin(t * math.pi) * width * 0.34 + 1.2, 1.2), 0)
        y, x = np.mgrid[0:self.h, 0:self.w]
        thread = np.sin((x * 0.75 + y * 1.0) * math.pi / 1.7)
        self.height += thread * 0.22
        n = gaussian_filter(np.random.default_rng(seed).normal(size=(self.h, self.w)), 0.8)
        self.colour *= (1 + thread * 0.05 + n / n.std() * 0.035)[..., None]


def flag(f, w, h, ground=None, ink=None, border=None):
    """The badge that takes the place of a flag: the faction's emblem on its colour."""
    a = Art(w, h, ground or f["ground"])
    rim = a.outline("rect", 0.1)
    wide = w >= h * 1.25
    a.put(shape(f["shape"], round(h * (0.58 if wide else 0.7))), ink or f["ink"], w * (0.27 if wide else 0.5), h * 0.5, 1.2)
    if wide:
        t = text(f["short"], round(h * 0.30), 700)
        room = w * 0.40
        if t.shape[1] > room:
            t = np.asarray(Image.fromarray(t).resize((round(room), max(1, round(t.shape[0] * room / t.shape[1])))))
        a.put(t, ink or f["ink"], w * 0.71, h * 0.5, 1.0)
    a.stitch(rim, border or f["rim"], max(2.0, h * 0.05))
    return a


def crest(f, w, h, kind="shield", ground=None, ink=None, border=None, word=None):
    """The badge of a unit: emblem over a short word, on a shield or a disc."""
    a = Art(w, h, ground or f["ground"])
    rim = a.outline(kind)
    word = f["short"] if word is None else word
    s = 0.52 if word else 0.66
    a.put(shape(f["shape"], round(min(w, h) * s)), ink or f["ink"], w / 2, h * ((0.62 if kind == "shield" else 0.56) if word else 0.5), 1.2)
    if word:
        t = text(word, round(h * 0.13), 700, 0.08)
        room = w * (0.78 if kind == "shield" else 0.62)
        if t.shape[1] > room:
            t = np.asarray(Image.fromarray(t).resize((round(room), max(1, round(t.shape[0] * room / t.shape[1])))))
        a.put(t, ink or f["ink"], w / 2, h * (0.17 if kind == "shield" else 0.2), 1.0)
    a.stitch(rim, border or f["rim"], max(2.0, h * 0.04))
    return a


def strip(s, w, h, ground, ink, border=None, weight=700, fill=0.62):
    """A strip with a word on it."""
    a = Art(w, h, ground)
    rim = a.outline("rect", 0.12)
    t = text(s, round(h * fill * 0.86), weight, 0.05)
    if t.shape[1] > w * 0.86:
        t = np.asarray(Image.fromarray(t).resize((round(w * 0.86), max(1, round(t.shape[0] * w * 0.86 / t.shape[1])))))
    a.put(t, ink, w / 2, h / 2, 1.0)
    a.stitch(rim, border or ground, max(1.5, h * 0.06))
    return a


def bars(n, w, h, ground, ink):
    """A rank of n bars, slanted like the marks on the game's screens."""
    a = Art(w, h, ground)
    rim = a.outline("rect", 0.1)
    y, x = np.mgrid[0:h, 0:w]
    u = x / w + (y / h - 0.5) * 0.25 * h / w
    for k in range(n):
        c = 0.5 + (k - (n - 1) / 2) * 0.17
        a.put(((np.abs(u - c) < 0.045) & (np.abs(y / h - 0.5) < 0.27)).astype(np.float32), ink, w / 2, h / 2, 1.0)
    a.stitch(rim, ground, max(1.5, h * 0.05))
    return a


def foil(s, w, ink="#e9ecee", weight=700, under=None, frame=False, track=0.03):
    """Lettering printed on the cloth: no badge around it unless `under` gives one its colour."""
    h0 = 200
    t = text(s, h0, weight, track)
    pad = 0.16 if under or frame else 0.02
    h = max(8, round(w * (t.shape[0] / t.shape[1] * (1 - pad) + pad * 0.5)))
    a = Art(w, h, under or ink, 0.45 if not under else 0.7)
    m = np.asarray(Image.fromarray(t).resize((round(w * (1 - pad)), max(1, round(w * (1 - pad) * t.shape[0] / t.shape[1]))), Image.LANCZOS))
    m = np.clip(m, 0, 1)
    if under:
        a.outline("rect", 0.06)
        a.put(m, ink, w / 2, h / 2, 0.3, 0.42)
    else:
        a.cover[:] = 0
        y, x = round(h / 2 - m.shape[0] / 2), round(w / 2 - m.shape[1] / 2)
        a.cover[max(0, y):y + m.shape[0], max(0, x):x + m.shape[1]] = m[:h, :w]
        a.height = a.cover * 0.25
        if frame:
            q = max(2, round(w * 0.012))
            a.cover[:q] = a.cover[-q:] = 1
            a.cover[:, :q] = a.cover[:, -q:] = 1
    return a


def print_(f, w, ink, word=None, under=None):
    """Emblem over a word, printed on cloth: the back of a jacket."""
    e = shape(f["shape"], round(w * 0.62))
    t = text(word or f["short"], round(w * 0.2), 700, 0.05)
    t = np.asarray(Image.fromarray(t).resize((w - 8, max(1, round(t.shape[0] * (w - 8) / t.shape[1]))), Image.LANCZOS))
    h = e.shape[0] + t.shape[0] + round(w * 0.06)
    a = Art(w, h, ink, 0.6)
    a.cover[:] = 0
    x = (w - e.shape[1]) // 2
    a.cover[:e.shape[0], x:x + e.shape[1]] = e
    a.cover[h - t.shape[0]:, 4:4 + t.shape[1]] = np.clip(t, 0, 1)
    # washed and worn: the print is thin in places
    n = gaussian_filter(np.random.default_rng(7).normal(size=(h, w)), 2.2)
    a.cover *= np.clip(0.93 + n / n.std() * 0.1, 0.55, 1)
    a.height = a.cover * 0.2
    return a


def card(f, w=300, h=210):
    """An identity card: head, emblem, lines of print."""
    a = Art(w, h, "#e9edf0", 0.3)
    rim = a.outline("rect", 0.08)
    q = lambda x0, y0, x1, y1, c: a.colour.__setitem__((slice(round(y0 * h), round(y1 * h)), slice(round(x0 * w), round(x1 * w))), col(c))
    q(0, 0, 1, 0.24, f["ground"])
    a.put(shape(f["shape"], round(h * 0.18)), f["ink"], w * 0.1, h * 0.12)
    t = text(f["short"], round(h * 0.11), 700)
    a.put(t, f["ink"], w * 0.2 + t.shape[1] / 2, h * 0.12)
    q(0.06, 0.32, 0.36, 0.9, "#9fb0bb")
    y, x = np.mgrid[0:h, 0:w]
    face = np.hypot((x / w - 0.21) / 0.06, (y / h - 0.52) / 0.12) < 1
    body = (np.hypot((x / w - 0.21) / 0.12, (y / h - 0.92) / 0.22) < 1) & (y / h < 0.9)
    a.colour[body] = col("#3b444c")
    a.colour[face] = col("#c79a7c")
    for k, l in enumerate((0.5, 0.42, 0.46, 0.3)):
        q(0.42, 0.36 + k * 0.13, 0.42 + l, 0.40 + k * 0.13, "#59646d")
    a.height[:] = 0.5 * (rim > 2)
    return a


def sew(pg, art, x, y, turn=0.0, scale=None, relief=1.0, shade=0.6):
    """
    Puts a badge on a page with its middle at (x, y), turned clockwise by degrees. It keeps the light and shade of the cloth
    below, so that it lies in the folds. scale: page units (1/1024) per pixel of the artwork; by default pixel for pixel.
    """
    from cloth import LUM
    from atlas import linear
    H, W = pg.lab.shape
    k = pg.px(scale) if scale else 1.0
    a = math.radians(turn)
    c, s = math.cos(a), math.sin(a)
    R = math.hypot(art.w, art.h) / 2 * k + 3
    cx, cy = pg.px(x), pg.px(y)
    x0, x1 = max(0, int(cx - R)), min(W, int(cx + R) + 1)
    y0, y1 = max(0, int(cy - R)), min(H, int(cy + R) + 1)
    n = 2  # samples per pixel and direction
    ys, xs = np.mgrid[0:(y1 - y0) * n, 0:(x1 - x0) * n]
    dx, dy = (xs + 0.5) / n + x0 - cx, (ys + 0.5) / n + y0 - cy
    u, v = (dx * c + dy * s) / k + art.w / 2, (-dx * s + dy * c) / k + art.h / 2
    # smaller on the page than drawn: take the mean of what falls on a pixel
    f = 1 / k
    pic = np.concatenate([art.colour * art.cover[..., None], art.cover[..., None], art.height[..., None] * art.cover[..., None], art.rough[..., None] * art.cover[..., None]], -1)
    if f > 1.3:
        pic = gaussian_filter(pic, (f * 0.42, f * 0.42, 0))
    iu, iv = np.clip(np.floor(u).astype(int), 0, art.w - 1), np.clip(np.floor(v).astype(int), 0, art.h - 1)
    inside = (u >= 0) & (u < art.w) & (v >= 0) & (v < art.h)
    q = np.where(inside[..., None], pic[iv, iu], 0)
    q = q.reshape(y1 - y0, n, x1 - x0, n, 6).mean((1, 3))
    al = np.clip(q[..., 3], 0, 1)
    d = np.maximum(q[..., 3:4], 1e-4)
    colour = linear(q[..., :3] / d)
    win = (slice(y0, y1), slice(x0, x1))
    Y = pg.colour[win] @ LUM
    soft = gaussian_filter(Y, 2.5)
    m = al > 0.4
    if m.any():
        light = np.clip((soft / max(np.median(soft[m]), 1e-4)), 0.35, 1.7) ** shade
        colour = colour * light[..., None]
    pg.colour[win] += (np.clip(colour, 0, 1) - pg.colour[win]) * al[..., None]
    hgt = q[..., 4] * k
    gx, gy = np.gradient(hgt, axis=1), np.gradient(hgt, axis=0)
    base = pg.normal[win].copy()
    base += (gaussian_filter(base, (1.2, 1.2, 0)) - base) * al[..., None]
    base[..., 0] -= gx * 0.5 * relief
    base[..., 1] += gy * 0.5 * relief
    pg.normal[win] = base / np.maximum(np.linalg.norm(base, axis=2, keepdims=True), 1e-6)
    if pg.rough is None:
        raise RuntimeError("roughness first, badges after")
    pg.rough[win] += (q[..., 5] / d[..., 0] - pg.rough[win]) * al
    pg.metal[win] *= 1 - al
