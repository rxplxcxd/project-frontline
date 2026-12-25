"""
Paints what everybody has on their hands and forearms (people.json): skin, gloves and sleeves in their own colours, and the relief that
belongs to every shape.

    python blender/hands/look.py <work folder> <bakes folder> <out folder> [relief] [who ...]

The scans are photographs of one olive jacket, one brown one and one grey glove. What makes them cloth and leather is kept: weave, seams,
folds and wear, as light and dark against the surroundings. Colour and print are the wearer's. Places the scan does not have are filled
from beside them. The glove for the field is our own (sewn.py).

Writes <shape>_<hand|arm|sleeve>_{normal,orm}.png and tone/<who>_{hand,arm}.png for tools/pack-hands.mjs.
"""
import json
import os
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, zoom

sys.path.insert(0, os.path.dirname(__file__))
import tone  # noqa: E402
from rig import RIG  # noqa: E402
from sleeve import FORE, LINING, SHARE  # noqa: E402
from tone import FINGERS, SMEAR, Skin, filled, hexa, paint, ramp, soft_shape, surely, to_lin, to_srgb  # noqa: E402

N, OUT = 2048, 1024
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)


# --- pictures
def read(folder, name, grey=False):
    return np.asarray(Image.open(os.path.join(folder, name + ".png")).convert("L" if grey else "RGB")).astype(np.float32) / 255


def save(path, x):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    x = np.asarray(x, np.float32)
    k = x.shape[0] // OUT
    x = x.reshape(OUT, k, OUT, k, -1).mean((1, 3))
    Image.fromarray((np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path)


def blur(x, s, wrap=False):
    mode = ["nearest", "wrap" if wrap else "nearest"] + ["nearest"] * (x.ndim - 2)
    return gaussian_filter(x, (s, s) + (0,) * (x.ndim - 2), mode=mode)


def slow(x, there, s, wrap=False):
    """What changes over more than `s` points only."""
    w = blur(there.astype(np.float32), s, wrap)
    y = blur((x if x.ndim == 3 else x[..., None]) * there[..., None], s, wrap) / np.maximum(w, 1e-4)[..., None]
    return filled(y, w > 0.02)


slopes = lambda n: (lambda v: v[..., :2] / np.maximum(v[..., 2:], 0.2))(n * 2 - 1)


def normal(s):
    v = np.concatenate([s, np.ones_like(s[..., :1])], -1)
    return v / np.linalg.norm(v, axis=2, keepdims=True) * 0.5 + 0.5


def oval(x, y, a, b, turn, soft=0.35):
    """1 inside an ellipse on the sheet (shares, from the top left), running out softly."""
    gy, gx = (np.mgrid[0:N, 0:N] + 0.5) / N
    c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn))
    p, q = (gx - x) * c + (gy - y) * s, -(gx - x) * s + (gy - y) * c
    return (1 - ramp(1.0, 1 + soft, np.hypot(p / a, q / b))).astype(np.float32)


def mend(layers, there, where, shift, s=26):
    """Puts something else in place of `where`: the slow part from around it, the quick part from a place `shift` (shares) away."""
    good, by = there & (where < 0.02), tuple(-int(round(d * N)) for d in shift)
    out = []
    for x in layers:
        y = x if x.ndim == 3 else x[..., None]
        low = slow(y, good, s)
        quick = np.roll((y - low) * good[..., None], (by[1], by[0]), (0, 1))
        y = y + (low + quick - y) * where[..., None]
        out.append(y if x.ndim == 3 else y[..., 0])
    return out


class Sheet:
    """A baked piece: brightness (as logarithm) and colour share of the photograph, slopes of the relief, hollows."""

    def __init__(self, folder, piece):
        c = to_lin(read(folder, f"{piece}_colour"))
        self.there = read(folder, f"{piece}_there", True) > 0.5
        self.light = np.log(np.maximum(c @ LUM, 0.004))
        self.warm = (c[..., 0] - c[..., 2]) / np.maximum(c.mean(2), 0.01)
        self.slope = slopes(read(folder, f"{piece}_normal"))
        self.hollow = read(folder, f"{piece}_hollow", True)

    def mend(self, where, shift, s=26):
        self.light, self.warm, self.slope, self.hollow = mend([self.light, self.warm, self.slope, self.hollow], self.there, where, shift, s)

    def close(self):
        """Fills the rest of the sheet."""
        t = self.there
        self.light, self.warm, self.hollow = (filled(x, t)[..., 0] for x in (self.light, self.warm, self.hollow))
        self.slope = filled(self.slope, t)

    def wear(self, within, s, keep, wrap=False):
        """Light and dark against the surroundings inside `within`, and `keep` of the wide light."""
        q = self.there & (within > 0.5)
        low = slow(self.light, q, s, wrap)[..., 0]
        return self.light - low + keep * (low - np.median(low[q]))


def orm(path, hollow, rough):
    save(path, np.stack([hollow, rough, np.zeros_like(hollow)], -1))


# --- gloves
def tactical(bakes):
    """The glove sewn by sewn.py: cloth on the back, rubber and leather for the rest."""
    t = Sheet.__new__(Sheet)
    for n, x in np.load(f"{bakes}/tactical/sewn.npz").items():
        setattr(t, n, x if n == "there" else x.astype(np.float32))
    return t


def leather(bakes):
    t = Sheet(f"{bakes}/leather", "hand")
    # below the band the scan is torn: cuff and stud give way to plain leather
    gy, gx = (np.mgrid[0:N, 0:N] + 0.5) / N
    torn = ramp(0.897, 0.903, gy).astype(np.float32)
    t.there &= gy < 0.9
    t.close()
    for k in ("light", "hollow"):
        x = getattr(t, k)
        setattr(t, k, x + (blur(x, 30) - x) * torn)
    t.slope = t.slope * (1 - torn)[..., None]
    t.cloth = np.ones((N, N), np.float32)
    t.detail = np.clip(t.wear(t.cloth, 90, 0.35), -1.2, 0.9)
    t.detail = np.where(t.detail > 0, t.detail * 0.6, t.detail)  # worn creases are paler, not bright
    t.rough = 0.6 - np.clip(t.detail, -0.3, 0.6) * 0.16
    return t


def back_of(work, shape):
    """1 on the back of the hand and of the fingers, 0 on the palm, on the sheet."""
    S = Skin(f"{work}/fine_{shape}.npz", f"{work}/{shape}_fine.npz")
    m = S.kind < 2
    return S, m


def along(S):
    """For every corner how far out on its finger it sits (metres from the first joint; -1 on the hand itself), and which finger."""
    out, whose = np.full(len(S.v), -1.0), np.full(len(S.v), -1)
    for a, q in enumerate(FINGERS):
        i = [RIG.index(f"{q}_0{k}") for k in (1, 2, 3)]
        mine = S.w[:, i].sum(1) > 0.5
        far, at = np.full(len(S.v), -1.0), 0.0
        for k, j in enumerate(i):
            d = (S.v - S.J[j]) @ S.R[j][:, 2]
            far = np.where((d > 0) | (k == 0), at + d, far)
            at += np.linalg.norm(S.J[i[k + 1]] - S.J[j]) if k < 2 else 0
        out[mine], whose[mine] = far[mine], a
    return out, whose


def ends(S):
    """Where a glove without finger tips stops (metres from each finger's first joint)."""
    L = lambda q, k: np.linalg.norm(S.J[RIG.index(f"{q}_0{k + 1}")] - S.J[RIG.index(f"{q}_0{k}")])
    return np.array([L("thumb", 1) + 0.55 * L("thumb", 2)] + [L(q, 1) - 0.007 for q in FINGERS[1:]])


def fingerless(work):
    """The tactical glove with the fingers of the bare hand coming out of it."""
    T, B = dict(np.load(f"{work}/tactical_fine.npz")), np.load(f"{work}/strong_fine.npz")
    # the bare hand, standing as the glove does
    turn = np.einsum("nij,nkj->nik", T["R"], B["R"])
    p = np.einsum("nij,vj->vni", turn, B["v"]) + (T["J"] - np.einsum("nij,nj->ni", turn, B["J"]))[None]
    bare = np.einsum("vn,vni->vi", B["w"], p)
    S = Skin(f"{work}/fine_tactical.npz", f"{work}/tactical_fine.npz")
    far, whose = along(S)
    stop = ends(S)[whose]
    k = np.where(whose >= 0, ramp(stop - 0.002, stop + 0.0015, far), 0)[:, None]
    T["v"] = T["v"] * (1 - k) + bare * k
    T["w"] = T["w"] * (1 - k) + B["w"] * k
    np.savez(f"{work}/fingerless_fine.npz", **T)
    m = S.kind < 2
    val = np.stack([np.where(whose >= 0, far - stop, -0.05)], -1)
    # a corner of the hand beside a finger must not count as far away
    out, there = paint(S.uv[m], val[S.f[m]], N)
    return out[..., 0], there


# --- sleeves
def place():
    """For every row of a sleeve's sheet the way up from the cuff's edge (metres; below 0 inside), for every column 0..1 round the arm."""
    h = (np.arange(N) + 0.5) / N
    s = (h - LINING) / (1 - LINING) / SHARE * FORE
    return np.repeat(s[:, None], N, 1).astype(np.float32), np.repeat(h[None], N, 0).astype(np.float32)


def rows(m):
    return int(round((LINING + m / FORE * SHARE * (1 - LINING)) * N))


CM = SHARE * (1 - LINING) / FORE * N / 100  # points to a centimetre along the arm


def jacket(bakes, name):
    t = Sheet(f"{bakes}/{name}", "arm")
    gy, gx = (np.mgrid[0:N, 0:N] + 0.5) / N
    if name == "army":
        # above the elbow it ran into the jacket's body
        t.there &= ~((gy > 0.885) & ((gx < 0.185) | (gx > 0.855)))
    if name == "bomber":
        # a wrist shines through beside the button, and light through the seam
        t.there &= oval(0.225, 0.05, 0.075, 0.075, 0) < 0.02
        t.there &= ~((gx < 0.055) & (gy > 0.4)) & ~((gx > 0.955) & (gy > 0.4)) & (np.abs(t.warm) > 0.05)
    # cloth runs on where the scan has none, from further up the arm or from beside it; the rims of the holes go with them
    rest = np.clip(blur((distance_transform_edt(t.there) < 11).astype(np.float32), 5, True) * 1.6, 0, 1)
    for shift in ((0.0, -0.12), (0.2, 0.0), (-0.2, 0.0), (0.0, -0.24), (0.36, -0.12)):
        src = np.roll(rest < 0.02, (-int(shift[1] * N), -int(shift[0] * N)), (0, 1))
        now = np.minimum(rest, blur(src.astype(np.float32), 5, True) ** 2)
        t.mend(now, shift, 34)
        t.there = t.there | (now > 0.5)
        rest = np.where(rest > 0, np.clip(rest - now, 0, 1), 0)
        rest[rest < 0.03] = 0
    t.close()
    inside = 1 - ramp(LINING - 0.004, LINING + 0.001, gy)
    t.inside = inside.astype(np.float32)
    out = inside < 0.5
    t.there = np.ones((N, N), bool)
    t.detail = np.clip(t.wear(out.astype(np.float32), 70 if name == "army" else 55, 0.3 if name == "army" else 0.1, True), -1.4, 0.7)
    t.detail = t.detail * (1 - inside) + inside * -0.9
    t.slope = t.slope * (1 - inside)[..., None]
    t.hollow = t.hollow * (1 - inside) + 0.55 * inside
    t.rough = np.clip(0.9 - np.clip(t.detail, -0.3, 0.6) * 0.14, 0.6, 1) * (1 - inside) + 0.95 * inside
    return t


def noise(seed, s, block=1):
    """Even noise round the arm, in blocks of `block` points; every value between 0 and 1 as often as any other."""
    n = N // block
    x = gaussian_filter(np.random.default_rng(seed).standard_normal((n, n)).astype(np.float32), s / block, mode=("reflect", "wrap"))
    x = np.argsort(np.argsort(x, axis=None)).reshape(n, n) / (n * n)
    return np.repeat(np.repeat(x, block, 0), block, 1)[:N, :N].astype(np.float32)


def camo(tones, seed):
    """Printed blots with stepped edges in three tones."""
    big, small = 32, 16  # sides of the steps: about 5.6 and 2.8 mm
    x = noise(seed, 1.5 * CM, big) * 0.52 + noise(seed + 1, 0.62 * CM, small) * 0.33 + noise(seed + 2, 0.28 * CM, small) * 0.15
    y = noise(seed + 3, 1.3 * CM, big) * 0.5 + noise(seed + 4, 0.55 * CM, small) * 0.34 + noise(seed + 5, 0.28 * CM, small) * 0.16
    dark, pale = x > np.quantile(x, 0.72), y > np.quantile(y, 0.64)
    out = np.where(pale[..., None], tones[2], tones[1])
    out = np.where(dark[..., None], tones[0], out)
    return blur(out.astype(np.float32), 1.2, True)


def plaid(tones, up, round_):
    """Brushed cotton: dark bands and thin bright lines both ways, woven, so that they mix where they cross."""
    base, dark, line = tones
    a, b = up / 0.052 % 1, round_ * 6 % 1

    def bands(t):
        d = ramp(0.06, 0.075, t) * (1 - ramp(0.30, 0.315, t)) * 0.72 + ramp(0.40, 0.41, t) * (1 - ramp(0.45, 0.46, t)) * 0.55 + ramp(0.86, 0.87, t) * (1 - ramp(0.91, 0.92, t)) * 0.4
        l = ramp(0.172, 0.178, t) * (1 - ramp(0.198, 0.204, t)) + ramp(0.625, 0.632, t) * (1 - ramp(0.655, 0.662, t)) * 0.8
        return d[..., None], l[..., None]

    # threads of both directions lie on top by turns, in slanting rows
    gy, gx = np.mgrid[0:N, 0:N]
    twill = ((gx + gy) // 3 % 4 < 2).astype(np.float32)[..., None]
    out = 0
    for t, w in ((a, 0.5 + 0.22 * (twill - 0.5) * 2), (b, 0.5 - 0.22 * (twill - 0.5) * 2)):
        d, l = bands(t)
        c = base * (1 - d) + dark * d
        out = out + (c * (1 - l * 0.75) + line * l * 0.75) * w
    return out


def seam(up, at, wide=0.0012):
    """A dark line round the arm, `at` metres up."""
    return np.exp(-(((up - at) / wide) ** 2))[..., None]


def cloth(spec, sheets, who, shape):
    t, up_round = sheets["bomber" if shape == "bomber" else "army"], place()
    up, round_ = up_round
    tones = [hexa(x).astype(np.float32) for x in spec["tones"]]
    kind, seed = spec.get("print", "plain"), sum(map(ord, who))
    detail = t.detail * spec.get("worn", 1.0)
    side = np.abs(round_ - 0.5)
    if kind == "camo":
        c = camo(tones, seed)
    elif kind == "plaid":
        c = plaid(tones, up, round_)
    else:
        c = np.broadcast_to(tones[0], (N, N, 3)).astype(np.float32)
    band = lambda a, b, e=0.0007: (ramp(a - e, a + e, up) * (1 - ramp(b - e, b + e, up)))[..., None]
    if kind == "tape":
        # a dark cuff, and tape that shines when a lamp meets it
        c = c + (tones[1] - c) * band(-1, 0.052)
        for a, b in ((0.062, 0.107), (0.235, 0.28)):
            c = c + (tones[2] - c) * band(a, b)
            for e in (a + 0.0025, b - 0.0025):
                c = c * (1 - 0.35 * seam(up, e, 0.0006))
    if kind == "gauntlet":
        # the glove's long cuff lies over the sleeve; then two chevrons of tape
        v = np.abs(side - 0.25) * 0.075
        for (a, b), tape in (((0.118, 0.146), tones[2]), ((0.158, 0.19), tones[3])):
            w = ramp(a - 0.0007, a + 0.0007, up - v) * (1 - ramp(b - 0.0007, b + 0.0007, up - v))
            c = c + (tape - c) * w[..., None]
        c = c + (tones[1] - c) * band(-1, 0.098)
        c = c * (1 - 0.55 * seam(up, 0.0985, 0.0014)) * (1 - 0.4 * seam(up, 0.0925, 0.0006)) * (1 - 0.4 * seam(up, 0.006, 0.0006))
        # soot and salt water
        c = c * (1 - 0.35 * ramp(0.55, 0.95, noise(seed + 9, 0.9 * CM)) * ramp(0.2, 0.8, noise(seed + 8, 0.12 * CM)))[..., None]
    if spec.get("cuff"):
        c = c + (hexa(spec["cuff"]).astype(np.float32) - c) * band(-1, 0.05)
    # cloth is never dyed quite evenly
    detail = detail + (noise(seed + 6, 1.1 * CM) - 0.5) * 0.10 + (noise(seed + 7, 1.6) - 0.5) * 0.05
    return c * np.exp(detail)[..., None]


def knitted(t, up, round_):
    """Relief and shade of a jersey: ribs along the arm, deep ones at the cuff, the folds of the jacket softened."""
    cuff = 1 - ramp(0.058, 0.062, up)
    r = lambda n: 0.5 + 0.5 * np.cos(round_ * n * 2 * np.pi)
    stitch = 0.5 + 0.5 * np.cos(up / 0.0032 * 2 * np.pi + np.pi * np.cos(round_ * 92 * 2 * np.pi))
    h = (r(46) ** 0.6 * 1.5 + 0.12 * stitch) * cuff + (r(92) ** 0.7 * 0.55 + 0.22 * stitch) * (1 - cuff)
    h = h - 0.9 * seam(up, 0.06, 0.002)[..., 0]
    h = blur(h.astype(np.float32), 1.2, True) * (1 - t.inside)
    k = 4.2
    d = np.stack([-(np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k / 2, np.gradient(h, axis=0) * k], -1)
    folds = blur(t.slope, 11, True) * 0.9
    low = h - blur(h, 14, True)
    broad = blur(t.detail * (1 - t.inside), 16, True)
    return d + folds, np.clip(low * 0.55, -0.6, 0.35) + broad * 0.7


def run(work, bakes, out, *what):
    here = os.path.dirname(os.path.abspath(__file__))
    folk = json.load(open(f"{here}/people.json"))
    names = [w for w in what if w != "relief"] or list(folk)
    os.makedirs(f"{out}/tone", exist_ok=True)
    gloves = {"tactical": tactical(bakes), "leather": leather(bakes)}
    tips, _ = fingerless(work)
    bare = ramp(-0.0004, 0.0004, tips)
    sheets = {n: jacket(bakes, n) for n in ("army", "bomber")}
    up, round_ = place()
    knit = knitted(sheets["army"], up, round_)
    if not what or "relief" in what:
        A = Skin(f"{work}/fine_arm.npz", f"{work}/arm_fine.npz")
        m = A.kind < 2
        nail, _ = paint(A.uv[m], A.nails()[A.f[m]][..., None], N)
        nail = np.clip(blur(nail, 3) * 1.2, 0, 1)
        photo, strong, slim = (slopes(read(f"{bakes}/{d}", "hand_normal")) for d in ("skin", "strong", "slim"))
        smear = soft_shape(SMEAR, N, 22)[..., None]
        rough = read(f"{bakes}/skin", "hand_rough", True)
        rough = rough + (np.median(rough[nail[..., 0] < 0.1]) - rough) * smear[..., 0]
        rough = rough - 0.16 * nail[..., 0]
        save(f"{out}/strong_hand_normal.png", normal(strong * (1 - nail) + photo * nail))
        orm(f"{out}/strong_hand_orm.png", read(f"{bakes}/strong", "hand_hollow", True), rough)
        save(f"{out}/slim_hand_normal.png", normal(slim * (1 - smear) + strong * 0.7 * smear))
        orm(f"{out}/slim_hand_orm.png", read(f"{bakes}/slim", "hand_hollow", True) * (1 - smear[..., 0]) + smear[..., 0], rough)
        _, m = paint(A.uv[A.kind == 2], np.zeros(A.f[A.kind == 2].shape + (1,)), N)
        sure = surely(read(f"{bakes}/skin", "arm_there", True) > 0.5, m)[..., None]
        for s in ("strong", "tactical"):
            save(f"{out}/{s}_arm_normal.png", normal(slopes(read(f"{bakes}/skin", "arm_normal")) * sure))
            orm(f"{out}/{s}_arm_orm.png", read(f"{bakes}/skin", "arm_hollow", True), read(f"{bakes}/skin", "arm_rough", True))
        for n, t in gloves.items():
            save(f"{out}/{n}_hand_normal.png", normal(t.slope))
            orm(f"{out}/{n}_hand_orm.png", t.hollow, t.rough)
        t = gloves["tactical"]
        hem = np.exp(-(((tips + 0.0012) / 0.0007) ** 2))
        k = bare[..., None]
        save(f"{out}/fingerless_hand_normal.png", normal(t.slope * (1 - k) + strong * k + np.stack(np.gradient(blur(hem, 2))[::-1], -1) * np.array([-9.0, 9.0])))
        orm(f"{out}/fingerless_hand_orm.png", (t.hollow * (1 - bare) + bare) * (1 - 0.5 * np.exp(-(((tips - 0.0008) / 0.0011) ** 2))), t.rough * (1 - bare) + rough * bare)
        for n in ("army", "bomber", "shirt"):
            t = sheets["bomber" if n == "bomber" else "army"]
            save(f"{out}/{n}_sleeve_normal.png", normal(t.slope))
            orm(f"{out}/{n}_sleeve_orm.png", t.hollow, t.rough)
        save(f"{out}/knit_sleeve_normal.png", normal(knit[0]))
        orm(f"{out}/knit_sleeve_orm.png", np.clip(sheets["army"].hollow * (1 + np.minimum(knit[1], 0) * 0.5), 0, 1), np.full((N, N), 0.96, np.float32))
        print("relief of all shapes")
    # skin first: all of one shape at once
    for shape in ("strong", "slim"):
        jobs = [f"{n}={','.join(folk[n]['skin'])}" for n in names if "skin" in folk[n] and (folk[n]["hand"] == "slim") == (shape == "slim")]
        if jobs:
            s = "arm" if shape == "slim" else "strong"
            tone.run([f"{work}/fine_arm.npz", f"{work}/arm_fine.npz", f"{bakes}/skin", f"{work}/fine_{s}.npz", f"{work}/{s}_fine.npz", f"{bakes}/{shape}", f"{out}/tone", str(OUT), *jobs])
    S, m = back_of(work, "leather")
    palm, _ = paint(S.uv[m], (1 - ramp(-0.35, 0.25, S.back))[S.f[m]][..., None], N)
    palm = filled(palm, _)[..., 0]
    # on the back of a work glove: finger tips, and a band behind the knuckles (metres from where each begins)
    far, whose = along(S)
    L = lambda q, k: np.linalg.norm(S.J[RIG.index(f"{q}_0{k + 1}")] - S.J[RIG.index(f"{q}_0{k}")])
    tip = np.where(whose >= 0, far - np.array([L(q, 1) + L(q, 2) for q in FINGERS])[whose] + 0.004, -0.05)
    K = np.array([S.J[RIG.index(f"{q}_01")] for q in FINGERS[1:]])
    K = K[np.argsort(K[:, 0])]
    line = S.v[:, 2] - np.interp(S.v[:, 0], K[:, 0], K[:, 2])
    spots, _ = paint(S.uv[m], np.stack([tip, line, whose == 0], -1)[S.f[m]].astype(np.float32), N)
    patches = np.maximum(ramp(-0.0008, 0.0008, spots[..., 0]), ramp(-0.030, -0.0285, spots[..., 1]) * (1 - ramp(-0.0045, -0.003, spots[..., 1])) * (1 - spots[..., 2]))
    for who in names:
        p = folk[who]
        if "glove" in p:
            a, b = (hexa(x).astype(np.float32) for x in p["glove"])
            t = gloves["leather" if p["hand"] == "leather" else "tactical"]
            if p["hand"] == "leather":
                k = palm
                if who == "hct_2":
                    k = np.maximum(k, patches)  # yellow hide with dark ones sewn on
                c = a * (1 - k)[..., None] + b * k[..., None]
            else:
                c = b * (1 - t.cloth)[..., None] + a * t.cloth[..., None]
            c = to_srgb(c * np.exp(t.detail)[..., None])
            if p["hand"] == "fingerless":
                skin = np.asarray(Image.open(f"{out}/tone/{who}_hand.png")).astype(np.float32) / 255
                skin = np.stack([zoom(skin[..., i], N // OUT, order=1, grid_mode=True, mode="nearest") for i in range(3)], -1)
                c = c * (1 - 0.45 * np.exp(-(((tips + 0.0004) / 0.0006) ** 2)))[..., None]
                c = c * (1 - bare)[..., None] + skin * (1 - 0.35 * np.exp(-((tips / 0.0022) ** 2)))[..., None] * bare[..., None]
            save(f"{out}/tone/{who}_hand.png", c)
        if p.get("sleeve") == "knit":
            c = np.broadcast_to(hexa(p["cloth"]["tones"][0]), (N, N, 3)) * np.exp(knit[1] + (noise(5, 1.4) - 0.5) * 0.16 - 0.9 * sheets["army"].inside)[..., None]
            save(f"{out}/tone/{who}_arm.png", to_srgb(c))
        elif p.get("sleeve"):
            save(f"{out}/tone/{who}_arm.png", to_srgb(cloth(p["cloth"], sheets, who, p["sleeve"])))
        print(who, p["hand"], p.get("sleeve"))


if __name__ == "__main__":
    run(*sys.argv[1:])
