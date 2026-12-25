"""
A glove of our own for the field: it sits and folds like the photographed leather glove, and carries what such a glove has: woven cloth on the
back, a moulded guard over the knuckles, ribs and shields on the fingers, a strap round the wrist, doubled leather in the palm, seams
and stitches. Grooves and ribs lean by fourteen degrees like everything the game draws (documentation/DESIGN_SYSTEM.md).

    python blender/hands/sewn.py <work folder> <bakes folder>

Reads the leather glove (fine_leather.npz, leather_fine.npz and its bake), writes the finished shape (fine_tactical.npz,
tactical_fine.npz) and what look.py paints it with (<bakes>/tactical/sewn.npz). Everything is reckoned in metres on the hand itself, not on
the sheet, so nothing is drawn out where the sheet is.
"""
import os
import sys

import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter

sys.path.insert(0, os.path.dirname(__file__))
from fit import normals  # noqa: E402
from look import N, leather  # noqa: E402
from rig import RIG  # noqa: E402
from tone import FINGERS, Skin, paint, ramp, take  # noqa: E402

SLASH = np.tan(np.radians(14))
MM = 0.001


# --- shapes, all in metres
def box(x, y, a, b, r):
    """How far inside a box with round corners (half sides `a` and `b`) a place lies; below 0 outside."""
    q, p = np.abs(x) - (a - r), np.abs(y) - (b - r)
    return r - (np.hypot(np.maximum(q, 0), np.maximum(p, 0)) + np.minimum(np.maximum(q, p), 0))


def edge(d, wide):
    """A moulded edge: 0 outside, rounding up to 1 at `wide` inside."""
    t = np.clip(d / wide, 0, 1)
    return np.sqrt(1 - (1 - t) ** 2)


def rib(s, pitch, wide):
    """Round ribs every `pitch` along `s`."""
    t = (s / pitch % 1 - 0.5) * pitch / (wide / 2)
    return np.sqrt(np.clip(1 - t * t, 0, 1))


def stitch(d, run, wide=0.34 * MM, pitch=2.5 * MM, long=1.75 * MM):
    """Thread along a line: `d` away from it, `run` along it. Gives the thread, and the groove it is pulled into."""
    t = np.clip((long / 2 - np.abs((run / pitch % 1 - 0.5) * pitch)) / (0.3 * MM), 0, 1)
    return np.exp(-((d / wide) ** 2)) * t, np.exp(-((d / (2.4 * wide)) ** 2))


class Hand:
    """Where on the hand every point of the sheet lies."""

    def __init__(self, S):
        self.S, m = S, S.kind < 2
        g = np.stack([S.w[:, [RIG.index(f"{q}_0{k}") for k in (1, 2, 3)]].sum(1) for q in FINGERS], 1)
        x, self.there = paint(S.uv[m], np.concatenate([S.v, S.n, g], 1)[S.f[m]].astype(np.float32), N)
        self.p, self.n, self.g = x[..., :3], x[..., 3:6], x[..., 6:]
        _, self.top = paint(S.uv[S.kind == 1], np.zeros(S.f[S.kind == 1].shape + (1,), np.float32), N)
        # metres to a point of the sheet, both ways
        self.du, self.dv = (np.linalg.norm(np.gradient(self.p, axis=a), axis=2) for a in (1, 0))
        self.size = np.median(np.sqrt(self.du * self.dv)[self.there])

    def even(self, x, s):
        """Blurred by `s` metres within the pieces."""
        k = s / self.size
        w = gaussian_filter(self.there.astype(np.float32), k)
        return gaussian_filter(x * self.there, k) / np.maximum(w, 1e-3)

    def slopes(self, h):
        """What a relief of `h` metres does to the normal (to the right and up on the sheet)."""
        x, y = -np.gradient(h, axis=1) / np.maximum(self.du, self.size * 0.3), np.gradient(h, axis=0) / np.maximum(self.dv, self.size * 0.3)
        # not across the edge of a piece
        inner = distance_transform_edt(self.there) > 1.5
        return np.stack([x, y], -1) * inner[..., None]

    def finger(self, a):
        """The points of a finger: how far out they lie, how far round from the middle of its back (metres), and its bones' lengths."""
        S, q = self.S, FINGERS[a]
        at = np.where((self.g[..., a] > 0.5) & self.there)
        P, n, far, turn, start = self.p[at], self.n[at], None, None, 0.0
        i = [RIG.index(f"{q}_0{k}") for k in (1, 2, 3)]
        ends = [S.J[i[1]], S.J[i[2]], S.tips[a]]
        L = [np.linalg.norm(e - S.J[j]) for e, j in zip(ends, i)]
        for k, j in enumerate(i):
            d, r = (P - S.J[j]) @ S.R[j][:, 2], np.arctan2(n @ S.R[j][:, 0], n @ S.R[j][:, 1]) * 0.0085
            on = d > 0
            far = d if k == 0 else np.where(on, start + d, far)
            turn = r if k == 0 else np.where(on, r, turn)
            start += L[k]
        return at, far, turn, L


def sew(S, L):
    """The relief (metres) and what is made of what. `L`: the leather glove as look.py cleans it."""
    H = Hand(S)
    x, z, top = H.p[..., 0], H.p[..., 2], H.top
    h, zero = np.zeros((N, N), np.float32), lambda: np.zeros((N, N), np.float32)
    cloth, rubber, shade, guard, solid = top.astype(np.float32), zero(), zero(), zero(), zero()  # solid: shields and tag

    def put(where, new, at=np.s_[:, :]):
        """Lays something on: `where` 0..1, `new` its height above what was there."""
        h[at] += where * new

    # cloth: fine ribs across, a stronger thread every seven millimetres along
    across, along = x.copy(), z.copy()
    F = [H.finger(a) for a in range(5)]
    for at, far, turn, _ in F:
        across[at], along[at] = turn, far
    weave = 0.5 + 0.5 * np.cos(2 * np.pi * (along / (1.6 * MM) + 0.12 * np.cos(2 * np.pi * across / (2.4 * MM))))
    grid = rib(across, 7 * MM, 0.9 * MM)

    # the guard: one plate over the four knuckles, a dome on each, slanted grooves between them
    K = np.array([S.J[RIG.index(f"{q}_01")] for q in FINGERS[1:]])
    line = np.polyval(np.polyfit(K[:, 0], K[:, 2], 2), x) - 5.0 * MM
    b, t = z - line, (x - K[0, 0]) / (K[3, 0] - K[0, 0])
    half = 13.0 * MM - 2.2 * MM * np.clip(t, 0, 1)
    a = x - (K[0, 0] + K[3, 0]) / 2 + SLASH * b
    wide = (K[3, 0] - K[0, 0]) / 2 + 9.0 * MM
    # the thumb's and the fingers' far ends are not on the back of the hand
    near = top & (z > 0.03) & (H.p[..., 1] > -0.004)
    d = np.where(near, box(a, b * 12 * MM / half, wide, 12 * MM, 5.5 * MM), -1)
    flange = d + 3.2 * MM
    plate = edge(d, 1.3 * MM)
    put(edge(flange, 0.6 * MM), 0.55 * MM)
    put(plate, 1.5 * MM)
    mid = (K[1:, 0] + K[:-1, 0]) / 2
    ends = np.concatenate([[K[0, 0] - 8.6 * MM], mid, [K[3, 0] + 8.6 * MM]])
    dome = zero()
    for i in range(4):
        c, w = (ends[i] + ends[i + 1]) / 2, (ends[i + 1] - ends[i]) / 2 - 0.9 * MM
        s = x - c + SLASH * b
        e = (np.abs(s / w) ** 3 + np.abs(b / (half - 2.0 * MM)) ** 3) ** (1 / 3)
        up = 2.5 * MM * np.clip(1 - e**3, 0, 1) ** 0.6
        # two slits, as if it could breathe
        for q in (-1, 1):
            up = up - 0.9 * MM * edge(box(s - q * 1.7 * MM, b + 0.3 * MM, 0.75 * MM, 4.2 * MM, 0.7 * MM), 0.5 * MM) * ramp(0.5 * MM, 1.4 * MM, up)
        dome = np.maximum(dome, up * (d > 0))
    put(1, dome)
    seam, groove = stitch(flange - 1.6 * MM, x + 0.6 * b)
    on = (flange > 0) & (d < 0)
    put(on, 0.22 * MM * seam - 0.16 * MM * groove)
    shade += on * (0.55 * seam - 0.25 * groove)
    rubber = np.maximum(rubber, ramp(-0.1 * MM, 0.2 * MM, d))
    cloth *= 1 - ramp(-0.15 * MM, 0.15 * MM, flange)
    guard = ramp(-0.4 * MM, 0.6 * MM, flange)

    # fingers: slanted ribs behind the middle joint, a shield before it, a cap over the tip
    for i, (at, far, turn, (l1, l2, l3)) in enumerate(F):
        back, s = top[at], far + SLASH * turn
        k = zero()[at]
        if i:
            r = back * ramp(0, 0.7 * MM, box(turn, far - (12.5 * MM + l1 - 7 * MM) / 2, 7.2 * MM, (l1 - 7 * MM - 12.5 * MM) / 2, 2.5 * MM))
            # a rib never ends half way: the pattern is fitted to the length there is
            m = max(2, int((l1 - 20 * MM) / (4.6 * MM)))
            ribs = rib(s - 12.5 * MM, (l1 - 19.5 * MM) / m, 3.4 * MM)
            put(r, 1.15 * MM * ribs, at)
            k = np.maximum(k, r * (ribs > 0.12))
        first, second = (l1, l1 + l2) if i else (0.012, l1)
        mid_, half_ = (first + second) / 2 + (0.5 * MM if i else 2 * MM), (second - first) / 2 - (5.2 * MM if i else 7 * MM)
        q = np.where(back, box(turn + SLASH * (far - mid_), far - mid_, 6.0 * MM if i else 7 * MM, half_, 2.4 * MM), -1)
        put(edge(q, 0.9 * MM), 1.0 * MM, at)
        put(edge(q - 1.5 * MM, 0.5 * MM) * (q > 0), -0.35 * MM * (np.abs(turn + SLASH * (far - mid_)) < 0.6 * MM), at)
        k = np.maximum(k, ramp(-0.1 * MM, 0.2 * MM, q))
        solid[at] = np.maximum(solid[at], ramp(-1.5 * MM, 0, q))
        rubber[at] = np.maximum(rubber[at], k)
        cloth[at] = cloth[at] * (1 - k)
        # the tip is leather all round, sewn on
        c = far - (l1 + l2 + (5 * MM if i else 4 * MM)) - 1.2 * MM * np.cos(turn / (6 * MM))
        cap = ramp(-0.2 * MM, 0.2 * MM, c) * back
        cloth[at] = cloth[at] * (1 - cap)
        put(cap, 0.35 * MM * np.exp(-np.maximum(c, 0) / (2.2 * MM)), at)
        seam, groove = stitch(c - 1.3 * MM, turn)
        put(back, 0.2 * MM * seam - 0.14 * MM * groove, at)
        shade[at] += back * (0.5 * seam - 0.25 * groove)
        # a smooth pad inside the tips that touch things
        if i < 3:
            e = box(turn_in(turn), far - (l1 + l2 + l3 * 0.55), 6.2 * MM, l3 * 0.42, 5 * MM)
            pad = ~back & (np.abs(turn) > 0.012)
            put(pad, -0.30 * MM * np.exp(-((e / (0.45 * MM)) ** 2)) + 0.22 * MM * edge(e, 0.8 * MM), at)
            shade[at] += pad * (-0.35 * np.exp(-((e / (0.5 * MM)) ** 2)) + 0.10 * ramp(0, 0.6 * MM, e))

    # doubled leather in the palm, sewn on with two rows
    palm = H.there & ~top
    u, v = x - 0.012, z - 0.038
    u, v = u * np.cos(0.14) - v * np.sin(0.14), u * np.sin(0.14) + v * np.cos(0.14)
    d = np.where(palm & (H.g.max(2) < 0.5), box(u, v, 0.0265, 0.0285, 9 * MM), -1)
    put(edge(d, 0.5 * MM), 0.6 * MM)
    for inside in (1.4, 3.0):
        seam, groove = stitch(d - inside * MM, u + v)
        put(d > 0, 0.2 * MM * seam - 0.15 * MM * groove)
        shade += (d > 0) * (0.42 * seam - 0.25 * groove)
    shade += 0.07 * ramp(0, 0.4 * MM, d) - 0.35 * np.exp(-((d / (0.5 * MM)) ** 2)) * palm

    # the strap round the wrist: a cuff of soft cloth under it, a tongue that ends on the back with a tag
    c = -0.0275 + 0.05 * (x - 0.008)
    d = box(z - c, 0 * z, 10.5 * MM, 1, 0.5 * MM) * H.there + (~H.there) * -1.0
    under = ramp(0, 0.4 * MM, c + 14.5 * MM - z)
    cloth = np.where(palm, np.maximum(cloth, under), cloth)
    end = box(x + SLASH * (z - c) + 0.010, z - c, 0.0265, 10.5 * MM, 4 * MM)
    tongue = np.where(top, end, d)
    put(edge(d, 0.7 * MM), 0.7 * MM)
    put(edge(tongue, 0.8 * MM), 1.3 * MM)
    cloth *= 1 - ramp(-0.1 * MM, 0.2 * MM, d)
    seam, groove = stitch(tongue - 1.8 * MM, x + z)
    put(tongue > 0, 0.2 * MM * seam - 0.15 * MM * groove)
    shade += (tongue > 0) * (0.5 * seam - 0.25 * groove)
    # rows of loops where the tongue has not covered them
    bare = ramp(0, 0.6 * MM, d - 1.2 * MM) * (1 - ramp(-0.8 * MM, 0, tongue))
    put(bare, 0.22 * MM * (np.sin(x / (0.42 * MM)) * np.sin(z / (0.42 * MM))))
    shade += bare * 0.12
    tag = np.where(top, box(x + SLASH * (z - c) - 0.0055, z - c, 6.6 * MM, 5.4 * MM, 1.6 * MM), -1)
    bars = (np.abs(((x + 2.2 * SLASH * (z - c) - 0.0055) / (3.4 * MM) + 0.5) % 1 - 0.5) * 3.4 * MM < 0.95 * MM) & (tag > 1.5 * MM)
    put(edge(tag, 0.7 * MM), 0.9 * MM)
    put(ramp(0, 1, H.even(bars.astype(np.float32), 0.15 * MM)), 0.4 * MM)
    rubber = np.maximum(rubber, ramp(-0.1 * MM, 0.2 * MM, tag))
    solid = np.maximum(solid, ramp(0, 1.5 * MM, tongue) * top)
    shade += 0.55 * bars

    # seams where back and palm meet, bound with a narrow band
    rim = distance_transform_edt(H.there) * H.size
    band = np.exp(-((rim / (1.5 * MM)) ** 4)) * (z > c + 11 * MM) * H.there
    put(band * (1 - rubber), 0.35 * MM)
    cloth *= 1 - band * (rubber < 0.5)
    seam, groove = stitch(rim - 2.3 * MM, along)
    plain = top * (rubber < 0.3) * (guard < 0.3) * (z > c + 11 * MM)
    put(plain, 0.18 * MM * seam - 0.12 * MM * groove)
    shade += plain * (0.4 * seam - 0.2 * groove) - 0.45 * np.exp(-((rim / (0.35 * MM)) ** 2)) * H.there

    put(cloth, 0.10 * MM * weave + 0.08 * MM * grid)
    shade += cloth * (0.26 * (weave - 0.5) + 0.03 * grid)
    # moulded rubber has a skin of fine grain
    grain = gaussian_filter(np.random.default_rng(5).standard_normal((N, N)).astype(np.float32), 1.1)
    put(rubber, 0.02 * MM * grain / grain.std())
    return H, h, cloth, rubber, shade, guard, solid


def turn_in(turn):
    """Round from the middle of the inside of a finger instead of from that of its back."""
    return np.abs(turn) - np.pi * 0.0085


def bridged(S, k):
    """The skin of the glove where something stiff (`k` 0..1) lies on it: no longer in the valleys, and even."""
    E, n, x = S.E, S.n, S.v.copy()
    deg = np.bincount(E.ravel(), minlength=len(x))[:, None]
    for i in range(70):
        m = np.stack([np.bincount(E.ravel(), x[E[:, ::-1].ravel(), c], len(x)) for c in range(3)], 1) / deg
        d = ((m - x) * n).sum(1)
        x += n * ((np.maximum(d, 0) if i < 60 else d * 0.5) * k)[:, None]
    return x


def run(work, bakes):
    S, L = Skin(f"{work}/fine_leather.npz", f"{work}/leather_fine.npz"), leather(bakes)
    m = S.kind < 2
    many = np.maximum(np.bincount(S.f[m].ravel(), minlength=len(S.v)), 1)
    corners = lambda x: np.bincount(S.f[m].ravel(), take(x[..., None], S.uv[m])[..., 0].ravel(), len(S.v)) / many
    # first the stiff pieces find their even ground, then everything is laid out on it
    H, *_, guard, solid = sew(S, L)
    S.v = bridged(S, ramp(0.1, 0.5, corners(H.even(np.maximum(guard, solid), 1.0 * MM))))
    n = normals(S.v, S.f)
    S.n = n * np.sign((n * S.n).sum())
    H, h, cloth, rubber, shade, guard, _ = sew(S, L)
    # what is large enough moves the corners, the rest is relief
    low, stiff = corners(H.even(h, 2.0 * MM)), corners(H.even(guard, 0.8 * MM))
    d, r = dict(np.load(f"{work}/fine_leather.npz")), dict(np.load(f"{work}/leather_fine.npz"))
    r["v"] = d["v"] = S.v + S.n * low[:, None]
    # the guard does not bend with the fingers
    k = ramp(0.35, 0.85, stiff)[:, None]
    r["w"] = r["w"] * (1 - k) + np.eye(len(RIG))[RIG.index("hand")] * k
    np.savez(f"{work}/fine_tactical.npz", **d)
    np.savez(f"{work}/tactical_fine.npz", **r)
    mesh, _ = paint(S.uv[m], low[S.f[m]][..., None].astype(np.float32), N)
    fine = H.slopes(h - H.even(mesh[..., 0], 1.0 * MM))
    # folds of the scan: all of them in the leather, the wide ones under cloth, none in what is moulded
    wide = np.stack([H.even(L.slope[..., i], 2.2 * MM) for i in (0, 1)], -1)
    keep = (cloth * 0.75 + H.top * (1 - cloth) * 0.55)[..., None]
    slope = np.where(H.top[..., None], wide * keep, L.slope) * (1 - rubber)[..., None] + fine
    hollow = np.where(H.top, H.even(L.hollow, 2.2 * MM), L.hollow)
    for s, deep, much in ((0.5, 0.35, 0.35), (1.6, 0.9, 0.45), (4.0, 2.0, 0.4)):
        hollow = hollow * (1 - much * np.clip((H.even(h, s * MM) - h) / (deep * MM), 0, 1))
    worn = np.clip((h - H.even(h, 0.9 * MM)) / (0.5 * MM), 0, 1)
    folds = np.where(H.top, H.even(L.detail, 1.8 * MM), L.detail)
    detail = folds * (cloth * 0.45 + (1 - cloth) * (1 - rubber) * 0.9) + shade * (1 - rubber * 0.4) + rubber * (-0.42 + 0.5 * worn) + (1 - rubber) * (1 - cloth) * 0.12 * worn
    detail = detail - 0.35 * (1 - hollow)
    rough = 0.9 * cloth + 0.52 * rubber + 0.66 * np.clip(1 - cloth - rubber, 0, 1) - 0.08 * worn * (1 - cloth) - np.clip(detail, -0.3, 0.5) * 0.08
    os.makedirs(f"{bakes}/tactical", exist_ok=True)
    np.savez(f"{bakes}/tactical/sewn.npz", there=H.there, **{n: v.astype(np.float16) for n, v in dict(slope=np.clip(slope, -3, 3), hollow=np.clip(hollow, 0, 1), cloth=cloth, detail=np.clip(detail, -1.6, 0.9), rough=np.clip(rough, 0.3, 1)).items()})
    print(f"{H.size * 1e6:.0f} thousandths of a millimetre to a point; highest {h.max() * 1000:.1f} mm, corners moved by up to {low.max() * 1000:.1f} mm, {int((k > 0.5).sum())} of them stiff")


if __name__ == "__main__":
    run(*sys.argv[1:3])
