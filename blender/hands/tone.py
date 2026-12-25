"""
Skin for the hands: the photographed skin without the light it was photographed in, on every person's own tone.

    python blender/hands/tone.py <photographed: fine.npz rigged.npz bake folder> <shape: fine.npz rigged.npz bake folder> <out folder> <size> <name>=<back>,<palm>[,<arm>] ...

Without a colour for the arm only the hand is painted. Colour comes from one scan and shape from another; both are the same mesh on the same sheet, so they lie on each other.

The photograph is taken apart on the surface, not on the sheet, so that the two sides of a seam agree: what changes slowly over the hand
is mostly light and goes, what changes quickly are lines, pores, veins, hairs and nails and stays. In place of the slow part come the
tones a hand has: a palm lighter than the back (much lighter on dark skin), knuckles and finger tips with more blood in them. The lines
of the other scan are darkened by its own relief.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import distance_transform_edt, gaussian_filter, zoom

sys.path.insert(0, os.path.dirname(__file__))
from fit import edges, normals  # noqa: E402
from rig import RIG  # noqa: E402

FINGERS = ("thumb", "index", "middle", "ring", "pinky")
# the photographed nails: how far the middle lies before the tip, half their length, half their width (metres)
NAIL = {"thumb": (0.0045, 0.0090, 0.0088), "index": (0.0043, 0.0068, 0.0064), "middle": (0.0034, 0.0064, 0.0066), "ring": (0.0035, 0.0063, 0.0065), "pinky": (0.0033, 0.0055, 0.0054)}
# beside the thumb the photograph has a grey smear instead of skin (corners on the sheet, 0..1 from its top left)
SMEAR = [(0.117, 0.566), (0.161, 0.576), (0.195, 0.635), (0.229, 0.762), (0.195, 0.791), (0.132, 0.781), (0.112, 0.674)]

to_lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((np.maximum(c, 0) + 0.055) / 1.055) ** 2.4)
to_srgb = lambda x: np.where(x <= 0.0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - 0.055)
ramp = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
hexa = lambda s: to_lin(np.array([int(s.strip("#")[i : i + 2], 16) for i in (0, 2, 4)]) / 255.0)


def paint(uv, val, size):
    """Values at the corners of the faces, spread over the sheet."""
    out, there = np.zeros((size, size, val.shape[-1]), np.float32), np.zeros((size, size), bool)
    P = np.stack([uv[..., 0] * size - 0.5, (1 - uv[..., 1]) * size - 0.5], -1)
    for tri in ((0, 1, 2), (0, 2, 3)):
        p, v = P[:, tri], val[:, tri]
        lo, hi = np.floor(p.min(1)).astype(int).clip(0, size - 1), np.ceil(p.max(1)).astype(int).clip(0, size - 1)
        a, b, c = p[:, 0], p[:, 1], p[:, 2]
        d = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1])
        for i in np.where(np.abs(d) > 1e-9)[0]:
            x, y = np.arange(lo[i, 0], hi[i, 0] + 1), np.arange(lo[i, 1], hi[i, 1] + 1)[:, None]
            u = ((b[i, 1] - c[i, 1]) * (x - c[i, 0]) + (c[i, 0] - b[i, 0]) * (y - c[i, 1])) / d[i]
            w = ((c[i, 1] - a[i, 1]) * (x - c[i, 0]) + (a[i, 0] - c[i, 0]) * (y - c[i, 1])) / d[i]
            k = 1 - u - w
            m = (u >= -0.02) & (w >= -0.02) & (k >= -0.02)
            r = np.s_[lo[i, 1] : hi[i, 1] + 1, lo[i, 0] : hi[i, 0] + 1]
            out[r][m] = (u[..., None] * v[i, 0] + w[..., None] * v[i, 1] + k[..., None] * v[i, 2])[m]
            there[r] |= m
    return out, there


def take(im, uv):
    """The picture at places of the sheet, in a straight line between its points."""
    h, w = im.shape[:2]
    x, y = np.clip(uv[..., 0] * w - 0.5, 0, w - 1.001), np.clip((1 - uv[..., 1]) * h - 0.5, 0, h - 1.001)
    i, j = x.astype(int), y.astype(int)
    a, b = (x - i)[..., None], (y - j)[..., None]
    return im[j, i] * (1 - a) * (1 - b) + im[j, i + 1] * a * (1 - b) + im[j + 1, i] * (1 - a) * b + im[j + 1, i + 1] * a * b


def filled(x, there):
    """What is not there runs in softly from all sides."""
    x = x if x.ndim == 3 else x[..., None]
    levels = [(x * there[..., None], there.astype(np.float32))]
    while levels[-1][0].shape[0] > 4:
        c, a = levels[-1]
        h = c.shape[0] // 2
        levels.append((c.reshape(h, 2, h, 2, -1).mean((1, 3)), a.reshape(h, 2, h, 2).mean((1, 3))))
    c, a = levels[-1]
    out = c / np.maximum(a, 1e-6)[..., None]
    out[a < 1e-6] = c.sum((0, 1)) / max(a.sum(), 1e-6)
    for c, a in reversed(levels[:-1]):
        up = np.stack([zoom(out[..., k], 2, order=1, grid_mode=True, mode="nearest") for k in range(out.shape[2])], -1)
        out = c + up * (1 - np.clip(a, 0, 1)[..., None])
    return out


def surely(there, mine, points=16):
    """1 where the scan had something, running out softly towards the holes and ends it has inside a piece."""
    return np.clip(distance_transform_edt(there | ~mine) / points - 0.15, 0, 1).astype(np.float32)


def shrink(im, there, k):
    h = im.shape[0] // k
    a = there.reshape(h, k, h, k).mean((1, 3))
    c = (im * there[..., None]).reshape(h, k, h, k, -1).mean((1, 3))
    return c / np.maximum(a, 1e-6)[..., None], a


class Skin:
    def __init__(self, fine, rigged):
        d, r = np.load(fine), np.load(rigged)
        self.f, self.uv, self.kind = d["f"].astype(int), d["uv"], d["kind"]
        self.v, self.w, self.J, self.R, self.tips = r["v"], r["w"], r["J"], r["R"], r["tips"]
        self.E = edges(self.f)
        self.n = normals(self.v, self.f)
        up = np.einsum("ni,iab->nab", self.w, self.R)[:, :, 1]
        up /= np.linalg.norm(up, axis=1, keepdims=True)
        self.back = (self.n * up).sum(1)
        self.kind_of = np.zeros(len(self.v), int)
        self.kind_of[self.f[self.kind == 2].ravel()] = 2
        self.kind_of[self.f[self.kind == 1].ravel()] = 1
        if np.corrcoef(self.back, np.einsum("ij,ij->i", self.v - np.einsum("ni,ia->na", self.w, self.J), up))[0, 1] < 0:
            self.n, self.back = -self.n, -self.back

    def corners(self, per_face, weight):
        """What the faces say about their corners, averaged."""
        n = len(self.v)
        s, c = np.zeros((n, per_face.shape[-1])), np.zeros(n)
        np.add.at(s, self.f.ravel(), (per_face * weight[..., None]).reshape(-1, per_face.shape[-1]))
        np.add.at(c, self.f.ravel(), weight.ravel())
        return s, c

    def slow(self, s, c, radius):
        """Runs values out over the surface till only what changes over more than `radius` is left; empty corners are filled on the way."""
        E, L = self.E, np.linalg.norm(self.v[self.E[:, 0]] - self.v[self.E[:, 1]], axis=1)
        rounds = int((radius / np.median(L)) ** 2 * 1.6) + 1
        deg = np.bincount(E.ravel(), minlength=len(s)).astype(float)
        for _ in range(rounds):
            s2, c2 = np.zeros_like(s), np.zeros_like(c)
            for a, b in ((0, 1), (1, 0)):
                np.add.at(s2, E[:, a], s[E[:, b]])
                np.add.at(c2, E[:, a], c[E[:, b]])
            s, c = s * 0.5 + s2 / deg[:, None] * 0.5, c * 0.5 + c2 / deg * 0.5
        return s / np.maximum(c, 1e-9)[:, None]

    def near(self, q, k):
        """Distance of every corner from a joint (or the tip, 4), for corners of that finger."""
        i = RIG.index(f"{q}_0{min(k, 3)}")
        p = self.J[i] if k < 4 else self.tips[FINGERS.index(q)]
        mine = self.w[:, [RIG.index(f"{q}_0{j}") for j in (1, 2, 3)]].sum(1)
        return np.linalg.norm(self.v - p, axis=1), mine

    def nails(self):
        """1 on the nails; only for the photographed hand."""
        out = np.zeros(len(self.v))
        for a, q in enumerate(FINGERS):
            i = RIG.index(f"{q}_03")
            mid, half, wide = NAIL[q]
            p = (self.v - self.tips[a]) @ self.R[i]
            e = np.sqrt(((p[:, 2] + mid) / half) ** 2 + (p[:, 0] / wide) ** 2)
            out = np.maximum(out, (1 - ramp(0.86, 1.1, e)) * ramp(0.0, 0.35, (self.n @ self.R[i])[:, 1]) * (self.w[:, i] > 0.4))
        return out


def tones(S, back, palm, arm):
    """The slow part, as logarithms, for one person, and how dark the skin is."""
    dark = 1 - ramp(0.05, 0.4, back[0])
    side = 1 - ramp(-0.45, 0.3, S.back)  # 0 on the back, 1 on the palm
    hand = ramp(-0.045, 0.0, S.v[:, 2])  # the arm's own tone begins behind the wrist
    out = np.log(back)[None] + (np.log(palm) - np.log(back))[None] * (side * hand)[:, None]
    out += (np.log(arm) - np.log(back))[None] * (1 - hand)[:, None]
    # the underside of a forearm sees little sun
    out += ((1 - ramp(-0.7, 0.4, S.back)) * (1 - hand))[:, None] * np.array([0.10, 0.12, 0.13]) * (1 + dark)
    red = np.array([0.02, -0.11, -0.09]) * (1 - dark) + np.array([-0.16, -0.18, -0.17]) * dark
    for q in FINGERS:
        for k, size, much in ((1, 0.011, 0.8), (2, 0.009, 1.0), (3, 0.006, 0.7)):
            if q == "thumb" and k == 1:
                continue
            d, mine = S.near(q, k)
            out += (np.exp(-((d / size) ** 2) * 0.7) * ramp(0.0, 0.7, S.back) * np.maximum(mine, 0.4 * (k == 1)) * much)[:, None] * red
        d, mine = S.near(q, 4)
        out += (np.exp(-((d / 0.013) ** 2)) * mine)[:, None] * (np.array([0.05, -0.06, -0.03]) * (1 - dark) + np.array([0.18, 0.2, 0.2]) * dark)
    return out, dark


def lines(folder, piece, there):
    """How deep in a line or crease every point lies, 0..1, from the relief."""
    N = np.asarray(Image.open(os.path.join(folder, f"{piece}_normal.png")).convert("RGB")).astype(np.float32) / 127.5 - 1
    x, y = N[..., 0] * there, N[..., 1] * there
    out = np.zeros_like(x)
    for k, much in ((1.0, 1.6), (3.0, 3.2)):  # fine lines, folds
        d = np.gradient(gaussian_filter(x, k), axis=1) - np.gradient(gaussian_filter(y, k), axis=0)
        out += np.clip(-d * much * 2.2, 0, 1)
    return np.clip(out, 0, 1)


def photo(folder, piece):
    """The photograph of a piece as logarithms, and where there is one."""
    c = to_lin(np.asarray(Image.open(os.path.join(folder, f"{piece}_colour.png")).convert("RGB")).astype(np.float32) / 255)
    t = np.asarray(Image.open(os.path.join(folder, f"{piece}_there.png"))) > 0
    return np.log(np.maximum(c, 0.004)), t


def photograph(S, folder, radius=0.013):
    """Quick parts of both pieces; the slow part is worked out over hand and arm together."""
    P = {p: photo(folder, p) for p in ("hand", "arm")}
    s, c = np.zeros((len(S.v), 3)), np.zeros(len(S.v))
    for p, (im, t) in P.items():
        mine = (S.kind == 2) if p == "arm" else (S.kind < 2)
        small, a = shrink(im, t, 16)
        uv = S.uv[mine]
        uv = uv * 0.75 + uv.mean(1, keepdims=True) * 0.25
        val, wt = take(small, uv), take(a[..., None], uv)[..., 0]
        n = len(S.v)
        f = S.f[mine]
        np.add.at(s, f.ravel(), (val * wt[..., None]).reshape(-1, 3))
        np.add.at(c, f.ravel(), wt.ravel())
    low = S.slow(s, c, radius)
    out = {}
    for p, (im, t) in P.items():
        mine = (S.kind == 2) if p == "arm" else (S.kind < 2)
        l, m = paint(S.uv[mine], low[S.f[mine]], im.shape[0])
        out[p] = ((im - l) * (surely(t, m) * m)[..., None], t & m, l)
    return out, low


def soft_shape(points, size, blur):
    im = Image.new("L", (size, size))
    ImageDraw.Draw(im).polygon([(x * size, y * size) for x, y in points], fill=255)
    return np.asarray(im.filter(ImageFilter.GaussianBlur(blur))).astype(np.float32) / 255


def grain(n, seed, sizes=((2.5, 0.022), (7, 0.02), (22, 0.03))):
    """Skin is never of one colour: spots of a few sizes, as logarithms."""
    r = np.random.default_rng(seed)
    out = np.zeros((n, n, 3), np.float32)
    for k, much in sizes:
        for c, own in ((None, 1.0), (0, 0.5)):  # brightness, and redness of its own
            x = gaussian_filter(r.standard_normal((n, n)).astype(np.float32), k)
            x = x / x.std() * much * own
            if c is None:
                out += x[..., None]
            else:
                out += x[..., None] * np.array([-0.3, 0.8, 0.6])
    return out


def run(a):
    A, S = Skin(a[0], a[1]), Skin(a[3], a[4])
    size, out = int(a[7]), a[6]
    quick, low = photograph(A, a[2])
    os.makedirs(out, exist_ok=True)
    ready = {}
    for p, (q, t, l) in quick.items():
        mine = (S.kind == 2) if p == "arm" else (S.kind < 2)
        n = q.shape[0]
        nail, m = paint(S.uv[mine], A.nails()[S.f[mine]][..., None], n)
        # light and shade that are left are broad and mild, lines are narrow: keep all of these, but only half of the others
        broad = gaussian_filter(q, (9 * n / 2048, 9 * n / 2048, 0))
        q = (q - broad) * 0.9 + broad * 0.45
        folder = a[5] if os.path.exists(os.path.join(a[5], f"{p}_normal.png")) else a[2]
        deep = lines(folder, p, m & (quick[p][1] if folder == a[2] else True))
        if p == "hand":
            q = q * (1 - soft_shape(SMEAR, n, 22 * n / 2048))[..., None]
        # every nail for itself: what its own middle tone is does not count, moons, edges and gloss do
        raw, on = l + quick[p][0], np.clip(nail[..., 0], 0, 1)
        if p == "hand":
            w = gaussian_filter(on, 26 * n / 2048)
            raw = raw - gaussian_filter(raw * on[..., None], (26 * n / 2048, 26 * n / 2048, 0)) / np.maximum(w, 1e-4)[..., None]
        ready[p] = (q + grain(n, 7 if p == "hand" else 8), raw, on, deep, m, mine, n)
    for spec in a[8:]:
        name, c = spec.split("=")
        back, palm, *arm = (hexa(x) for x in c.split(","))
        slow, dark = tones(S, back, palm, arm[0] if arm else back)
        for p, (q, raw, nail, deep, m, mine, n) in ready.items():
            if p == "arm" and not arm:
                continue
            l, _ = paint(S.uv[mine], slow[S.f[mine]], n)
            x = l + np.clip(q, -1.2, 0.6) - deep[..., None] * np.array([0.20, 0.30, 0.32]) * (1 - 0.35 * dark)
            if p == "hand":
                # nails are clear: the skin below shows, on dark hands a good deal lighter than around them
                bed = np.log(back) * (1 - 0.5 * dark) + np.log(palm) * 0.5 * dark + np.array([0.13, 0.21, 0.30])
                own = bed + np.clip(raw, -0.6, 0.45) * np.array([0.62, 0.66, 0.70])
                x = x + (own - x) * np.clip(nail * 1.15, 0, 1)[..., None]
            x = filled(np.exp(x), m)
            x = x.reshape(size, n // size, size, n // size, 3).mean((1, 3)) if n != size else x
            Image.fromarray((np.clip(to_srgb(x), 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(out, f"{name}_{p}.png"))
        print(name)


if __name__ == "__main__":
    run(sys.argv[1:])
