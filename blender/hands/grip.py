"""
Closes hands round weapons and things: finds how a real hand lies on them, with no finger inside and none in the air.

    [FROM=grips of another hand.json] python blender/hands/grip.py <folder of plain models> <hand.npz> <skin.npz> <out.json> [size] [weapon:pose ...]

Everything is worked out in the weapon's own frame as the game has it (metres, x right, y up, z ahead). The left hand is a right hand on a
mirrored weapon, there as here: one skeleton, one set of sums.

The thing becomes a field of distances. Then place, turn and all finger angles are fitted at once: pads of fingers and palm want to touch,
nothing may go in, fingers keep off each other, and every joint would rather stay as it is in a relaxed hand.
"""
import json
import os
import struct
import sys
import time

import numpy as np
from scipy.ndimage import map_coordinates
from scipy.optimize import least_squares
from scipy.signal import fftconvolve
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation

sys.path.insert(0, os.path.dirname(__file__))
from fit import normals  # noqa: E402
from pose import FINGERS, Arm, rx, ry, rz  # noqa: E402
from rig import RIG, UP  # noqa: E402

KIND = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDE = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def model(path):
    """Every named node of a plain GLB: its triangles in the file's own space, and its place."""
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    g, data = json.loads(b[20 : 20 + n]), b[20 + n + 8 :]

    def read(i):
        a = g["accessors"][i]
        v = g["bufferViews"][a["bufferView"]]
        t, w = np.dtype(KIND[a["componentType"]]), WIDE[a["type"]]
        at, step = v.get("byteOffset", 0) + a.get("byteOffset", 0), v.get("byteStride", t.itemsize * w)
        raw = np.frombuffer(data, np.uint8, step * (a["count"] - 1) + t.itemsize * w, at)
        rows = np.lib.stride_tricks.as_strided(raw, (a["count"], t.itemsize * w), (step, 1))
        return np.ascontiguousarray(rows).view(t).reshape(a["count"], w)

    out = {}

    def walk(i, M):
        q = g["nodes"][i]
        L = np.eye(4)
        if "matrix" in q:
            L = np.array(q["matrix"]).reshape(4, 4).T
        else:
            L[:3, :3] = Rotation.from_quat(q.get("rotation", [0, 0, 0, 1])).as_matrix() * np.array(q.get("scale", [1, 1, 1]))
            L[:3, 3] = q.get("translation", [0, 0, 0])
        M = M @ L
        tris = []
        if "mesh" in q:
            for p in g["meshes"][q["mesh"]]["primitives"]:
                v = read(p["attributes"]["POSITION"]).astype(float) @ M[:3, :3].T + M[:3, 3]
                tris.append(v[read(p["indices"]).ravel().astype(int)].reshape(-1, 3, 3) if "indices" in p else v.reshape(-1, 3, 3))
        flip = np.array([-1.0, 1, 1])  # the game sees models mirrored
        out[q["name"]] = {"at": M[:3, 3] * flip, "tris": (np.concatenate(tris) * flip)[:, ::-1] if tris else np.empty((0, 3, 3)), "up": None}
        for c in q.get("children", []):
            walk(c, M)
            out[g["nodes"][c]["name"]]["up"] = q["name"]

    for r in g["scenes"][g.get("scene", 0)]["nodes"]:
        walk(r, np.eye(4))
    return out


def filled(tris, step=0.003):
    """How often the surfaces close round a place (1 = inside something). Models have gaps and thin walls, this does not mind them."""
    a = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0]) / 2
    size = np.linalg.norm(a, axis=1)
    k = np.minimum(np.ceil(size / (0.0015**2)).astype(int), 40000) + 1
    r, i = np.random.default_rng(2), np.repeat(np.arange(len(tris)), k)
    p, a = scatter(tris, i, r), a[i] / k[i, None]
    lo = p.min(0) - 0.012
    n = np.ceil((p.max(0) + 0.012 - lo) / step).astype(int) + 1
    q = (p - lo) / step
    c = np.floor(q).astype(int)
    t = q - c
    V = np.zeros((3, *n))
    for o in np.ndindex(2, 2, 2):
        w = np.prod(np.where(o, t, 1 - t), 1)
        at = np.ravel_multi_index((c + o).T, n)
        for d in range(3):
            V[d] += np.bincount(at, a[:, d] * w, np.prod(n)).reshape(n)
    ax = [np.arange(-m + 1, m) * step for m in n]
    g = np.stack(np.meshgrid(*ax, indexing="ij"))
    g = -g / (4 * np.pi * np.maximum(np.sqrt((g**2).sum(0)), 1.5 * step) ** 3)
    w = sum(fftconvolve(V[d], g[d])[tuple(slice(m - 1, 2 * m - 1) for m in n)] for d in range(3))
    return lambda x: map_coordinates(w, ((x - lo) / step).T, order=1, mode="constant", cval=0.0)


def scatter(t, i, r):
    a, b = r.random(len(i)), r.random(len(i))
    k = a + b > 1
    a[k], b[k] = 1 - a[k], 1 - b[k]
    return t[i, 0] + (t[i, 1] - t[i, 0]) * a[:, None] + (t[i, 2] - t[i, 0]) * b[:, None]


class Field:
    """Distance to the nearest outer surface, negative inside, on a grid round the place where the hand will be."""

    def __init__(self, tris, lo, hi, step=0.0018):
        lo, hi = np.asarray(lo, float), np.asarray(hi, float)
        far = 0.03
        full = filled(tris)
        t = tris[((tris.max(1) > lo - far) & (tris.min(1) < hi + far)).all(1)]
        n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
        area = np.linalg.norm(n, axis=1) / 2
        n = n / np.maximum(area[:, None] * 2, 1e-12)
        i = np.repeat(np.arange(len(t)), np.minimum(np.ceil(area / (0.0009**2)).astype(int), 60000) + 1)
        p = np.concatenate([scatter(t, i, np.random.default_rng(1)), t.reshape(-1, 3)])
        n = n[np.concatenate([i, np.repeat(np.arange(len(t)), 3)])]
        # what lies inside of something else is no surface to a hand
        outer = full(p + n * 0.003) < 0.5
        p, n = p[outer], n[outer]
        size = np.ceil((hi - lo) / step).astype(int) + 1
        G = np.stack(np.meshgrid(*[lo[k] + np.arange(size[k]) * step for k in range(3)], indexing="ij"), -1).reshape(-1, 3)
        d, j = cKDTree(p).query(G, workers=-1, distance_upper_bound=far)
        met = np.isfinite(d)
        side = np.where(full(G) > 0.5, -1.0, 1.0)
        close = d < step * 1.2  # right at the surface its own direction knows better
        side[close] = np.sign(((G[close] - p[j[close]]) * n[j[close]]).sum(1) + 1e-12)
        self.lo, self.step = lo, step
        self.d = (np.where(met, d, far) * side).reshape(size).astype(np.float32)

    def __call__(self, p):
        q = (p - self.lo) / self.step
        return map_coordinates(self.d, q.T, order=1, mode="nearest").astype(float)


# ------------------------------------------------------------------------------------------------ the hand

ORDER = [(f, 4) for f in FINGERS[1:]] + [("thumb", 5), ("ring_00", 1), ("pinky_00", 1)]
# from, to: how far joints go (degrees)
LIMIT = {"index": [(-14, 14), (-18, 88), (0, 105), (-4, 70)], "middle": [(-9, 9), (-18, 90), (0, 108), (-4, 72)], "ring": [(-11, 11), (-18, 92), (0, 108), (-4, 72)], "pinky": [(-22, 12), (-18, 92), (0, 105), (-4, 72)]}
LIMIT |= {"thumb": [(-48, 28), (-25, 48), (-22, 22), (-14, 62), (-22, 78)], "ring_00": [(-4, 9)], "pinky_00": [(-6, 18)]}
SOFT = {"index": (5, 24, 24, 14), "middle": (4, 24, 24, 14), "ring": (4, 24, 24, 14), "pinky": (6, 24, 24, 14), "thumb": (13, 13, 9, 16, 18), "ring_00": (4,), "pinky_00": (6,)}


def pack(pose):
    return np.concatenate([np.atleast_1d(np.asarray(pose[n], float)) for n, _ in ORDER])


def unpack(x):
    out, i = {}, 0
    for n, k in ORDER:
        out[n] = x[i : i + k] if k > 1 else x[i]
        i += k
    return out


LO, HI = (np.concatenate([[q[s] for q in LIMIT[n]] for n, _ in ORDER]).astype(float) for s in (0, 1))
SIGMA = np.concatenate([SOFT[n] for n, _ in ORDER]).astype(float)
WHERE = {}
for _n, _k in ORDER:
    WHERE[_n] = slice(len(WHERE) and max(s.stop for s in WHERE.values()), (len(WHERE) and max(s.stop for s in WHERE.values())) + _k)


class Hand:
    """The hand alone, coarse enough to be tried thousands of times."""

    def __init__(self, hand, skin, size=1.0, coarse=2007):
        A = Arm(hand, skin)
        n = min(coarse, len(A.v))
        nv = normals(A.v, A.f)
        back = np.einsum("ni,iab->nab", A.w, A.R)[:, :, 1]
        if np.corrcoef((nv * back).sum(1), np.einsum("ij,ij->i", A.v - np.einsum("ni,ia->na", A.w, A.J), back))[0, 1] < 0:
            nv = -nv
        keep = np.where((A.v[:n, 2] > -0.03) & (A.w[:n, RIG.index("upperarm")] + A.w[:n, RIG.index("lowerarm")] < 0.2))[0]
        self.A, self.size, self.keep = A, size, keep
        self.first = RIG.index("hand")
        self.w = A.w[keep][:, self.first :]
        self.w = self.w / self.w.sum(1, keepdims=True)
        self.v, self.n = A.v[keep], nv[keep]
        self.names = RIG[self.first :]
        self.up = [self.names.index(UP[q]) if q != "hand" else -1 for q in self.names]
        self.at, self.J, self.R = [A.at[i] for i in range(self.first, len(RIG))], A.J[self.first :], A.R[self.first :]
        # every corner in the frame of every joint that moves it
        self.local = np.einsum("nja,jab->njb", self.v[:, None] - self.J[None], self.R)
        self.four = [(j, np.where(self.w[:, j] > 0)[0]) for j in range(len(self.names))]
        self.tip = {f: A.R[RIG.index(f"{f}_03")].T @ (A.tips[k] - A.J[RIG.index(f"{f}_03")]) for k, f in enumerate(FINGERS)}
        face = np.einsum("jab,na->njb", self.R, self.n)[:, :, 1]  # how far a corner looks out of the back of every joint
        self.pads = {}
        for f in FINGERS:
            for k in (1, 2, 3):
                j = self.names.index(f"{f}_0{k}")
                p = self.local[:, j]
                m = (self.w[:, j] > 0.55) & (face[:, j] < -0.55)
                if k == 3:  # the soft part of the tip, not its very end
                    m &= p[:, 2] < self.tip[f][2] - 0.004
                self.pads[f"{f}{k}"] = np.where(m)[0]
        h = lambda q: self.w[:, self.names.index(q)]
        palm, fy = self.v, face[:, 0]
        self.pads["heel"] = np.where((h("hand") + h("pinky_00") > 0.7) & (fy < -0.5) & (palm[:, 0] > 0.012) & (palm[:, 2] < 0.055) & (palm[:, 2] > 0.012))[0]
        self.pads["middle"] = np.where((h("hand") + h("pinky_00") + h("ring_00") > 0.6) & (fy < -0.5) & (np.abs(palm[:, 0]) < 0.018) & (palm[:, 2] > 0.045) & (palm[:, 2] < 0.08))[0]
        self.pads["row"] = np.where((fy < -0.4) & (palm[:, 2] > 0.075) & (palm[:, 2] < 0.1) & (palm[:, 0] > -0.03))[0]
        j = self.names.index("thumb_01")
        self.pads["ball"] = np.where((self.w[:, j] > 0.4) & (fy < -0.2) & (palm[:, 2] > 0.012))[0]
        self.pads["thumb1"] = self.pads["ball"]
        # where a grip's back sits: the hollow between the ball of the thumb and the first finger
        self.pads["web"] = np.argsort(np.linalg.norm(self.v - [-0.034, -0.014, 0.060], axis=1))[:12]
        assert all(len(p) for p in self.pads.values()), {k: len(p) for k, p in self.pads.items()}
        self.faces = {}  # which joint carries a pad, and where the pad looks in that joint's frame
        for k, p in self.pads.items():
            j = self.names.index(f"{k[:-1]}_0{k[-1]}") if k[-1].isdigit() else self.names.index("thumb_01") if k == "ball" else 0
            m = self.R[j].T @ self.n[p].mean(0)
            self.faces[k] = (j, m / np.linalg.norm(m))
        at = np.full(len(A.v), -1)
        at[keep] = np.arange(len(keep))
        f = np.load(skin)["f"]
        t = np.concatenate([f[:, :3], f[:, [0, 2, 3]]]) if f.shape[1] == 4 else f
        t = at[t]
        self.tris = t[(t >= 0).all(1)]

    def turns(self, pose):
        return self.A.turns({k: v for k, v in pose.items()})[self.first :]

    def joints(self, pose, p, R):
        """All joints with the wrist at p, turned by R."""
        t = self.turns(pose)
        P, Q = [p], [R]
        for i in range(1, len(self.names)):
            u = self.up[i]
            P.append(P[u] + Q[u] @ (self.at[i] * self.size))
            Q.append(Q[u] @ t[i])
        return np.array(P), np.array(Q)

    def skin(self, P, Q):
        out = np.zeros_like(self.v)
        for j, k in self.four:
            out[k] += self.w[k, j : j + 1] * (self.local[k, j] * self.size @ Q[j].T + P[j])
        return out


FROM = {}  # grips already found for a hand of another size
SEG = [(f, k) for f in FINGERS for k in (1, 2, 3)]
THICK = {"thumb": (0.0105, 0.0098, 0.0088), "index": (0.0092, 0.0084, 0.0074), "middle": (0.0092, 0.0085, 0.0076), "ring": (0.0088, 0.0080, 0.0072), "pinky": (0.0078, 0.0070, 0.0064)}


def between(a0, a1, b0, b1):
    """Distances of pairs of straight pieces."""
    u, v, w = a1 - a0, b1 - b0, a0 - b0
    a, b, c, d, e = (u * u).sum(1), (u * v).sum(1), (v * v).sum(1), (u * w).sum(1), (v * w).sum(1)
    D = np.maximum(a * c - b * b, 1e-12)
    s = np.clip((b * e - c * d) / D, 0, 1)
    t = np.clip((b * s + e) / c, 0, 1)
    s = np.clip((b * t - d) / a, 0, 1)
    return np.linalg.norm(w + u * s[:, None] - v * t[:, None], axis=1)


def bend(R, fore):
    """How far a wrist is bent towards its back and towards the little finger (degrees) with the forearm along `fore`."""
    a = R.T @ (fore / np.linalg.norm(fore))
    return np.degrees(np.arctan2(a[1], a[2])), np.degrees(np.arctan2(a[0], a[2]))


def reach(d):
    """What is far off pulls too, but not ever harder."""
    return d / (1 + max(d, 0) / 25)


def turn(v):
    return Rotation.from_rotvec(np.radians(v)).as_matrix()


# what a hand touches when it holds something: palm, then fingers from the knuckles out
PALM = {"heel": 1.2, "middle": 1.4, "ball": 0.8, "web": 1.4, "row": 0.3, "thumb3": 0.9, "thumb2": 0.5}


def fingers(*names):
    return {f"{f}{k}": w for f in names for k, w in ((1, 0.6), (2, 0.9), (3, 1.1))}


# other places to begin from: how far along the hand's own axes (mm) and turned (degrees)
STARTS = [((0, 0, 0), (0, 0, 0)), ((9, 0, -4), (0, 0, 0)), ((-7, 3, -2), (0, 0, 0)), ((0, 5, -8), (0, 12, 0)), ((3, 3, 0), (0, -12, 0)), ((4, 6, -6), (10, 0, 6))]


def close(H, field, start, touch, fore, *, points=(), stay=(12, 10), show=""):
    """
    start: (p, R, pose), the pose is what the joints would rather keep. touch: {pad: weight}. fore: which way the forearm points.
    points: (pad, place, weight), this pad comes there. stay: how far the hand may wander from its start (mm, degrees).
    """
    p0, R0, pose0 = start
    x0 = pack(pose0)
    pads = [(H.pads[k], w, H.faces[k]) for k, w in touch.items()]
    pairs = [(i, j) for i, (f, a) in enumerate(SEG) for j, (g, b) in enumerate(SEG) if FINGERS.index(f) < FINGERS.index(g) and not (a == 1 and b == 1)]
    ia, ib = np.array(pairs).T
    thick = np.array([THICK[f][k - 1] for f, k in SEG]) * H.size
    need = thick[ia] + thick[ib] - 0.0035  # soft, and side by side they touch
    three = {f: [H.names.index(f"{f}_0{k}") for k in (1, 2, 3)] for f in FINGERS}
    h = 0.0015 * np.concatenate([np.eye(3), -np.eye(3)])

    def cost(y, parts=False):
        p, R, x = p0 + y[:3] * 0.01, turn(y[3:6] * 10) @ R0, y[6:] * 10
        P, Q = H.joints(unpack(x), p, R)
        v = H.skin(P, Q)
        d = field(v) * 1000
        inside = np.maximum(0, -d)
        res = [inside * 1.3]
        mids = []
        for pad, w, _ in pads:
            o = np.argsort(d[pad])
            q = d[pad][o]
            k = max(2, len(q) // 3)
            res.append([w * 0.55 * reach(q[:k].mean()), w * 0.12 * reach(q.mean())])
            mids.append(v[pad[o[:k]]].mean(0))
        # a pad lies on a thing with its face, not with its back
        g = field((np.array(mids)[:, None] + h[None]).reshape(-1, 3)).reshape(-1, 6)
        g = g[:, :3] - g[:, 3:]
        g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-4)
        look = np.array([Q[j] @ n for _, _, (j, n) in pads])
        res.append(np.array([w for _, w, _ in pads]) * 2.2 * np.maximum(0, (look * g).sum(1) + 0.35))
        for pad, at, w in points:
            q = v[H.pads[pad]]
            res.append(w * (q.mean(0) - at) * 1000 * 0.12)
            res.append(w * (q[np.argmin(((q - at) ** 2).sum(1))] - at) * 1000 * 0.25)
        res.append((np.maximum(0, x - HI) + np.maximum(0, LO - x)) * 0.5)
        res.append((x - x0) / SIGMA * 0.55)
        # the last joint goes along with the one before it, neighbours bend alike
        res.append([(x[WHERE[f]][3] - 0.55 * x[WHERE[f]][2]) / 11 for f in FINGERS[1:]])
        for f, g_ in (("middle", "ring"), ("ring", "pinky")):
            res.append((x[WHERE[f]][1:3] - x[WHERE[g_]][1:3]) / 30)
        a0 = np.array([P[three[f][k - 1]] for f, k in SEG])
        a1 = np.array([P[three[f][k]] if k < 3 else P[three[f][2]] + Q[three[f][2]] @ (H.tip[f] * H.size) for f, k in SEG])
        res.append(np.maximum(0, need - between(a0[ia], a1[ia], a0[ib], a1[ib])) * 1000 * 0.9)
        res.append(y[:3] * 10 / stay[0])
        res.append(y[3:6] * 10 / stay[1])
        up, side = bend(R, fore)
        res.append([max(0, abs(up) - 38) / 4, max(0, side - 14) / 3, max(0, -side - 28) / 3])
        if parts:
            return p, R, x, d, inside
        return np.concatenate([np.atleast_1d(np.asarray(r, float)).ravel() for r in res])

    scale = np.r_[np.full(3, 0.4), np.full(3, 0.6), np.full(len(x0), 1.0)]
    how = dict(method="trf", x_scale=scale, diff_step=2e-3)
    tried = []
    for move, spin in STARTS:
        y0 = np.r_[R0 @ np.array(move, float) / 10, R0 @ np.array(spin, float) / 10, x0 / 10]
        tried.append(least_squares(cost, y0, max_nfev=12, ftol=1e-3, **how))
    w, name = show.split()
    if name in FROM.get(w, {}):  # the other hand's answer is a good place to begin, too
        g = FROM[w][name]
        spin = (Rotation.from_quat(g["q"]) * Rotation.from_matrix(R0).inv()).as_rotvec(degrees=True)
        tried.append(least_squares(cost, np.r_[(np.array(g["p"]) - p0) * 100, spin / 10, pack(g["deg"]) / 10], max_nfev=20, ftol=1e-3, **how))
    tried.sort(key=lambda s: s.cost)
    s = min((least_squares(cost, t.x, max_nfev=50, ftol=1e-4, xtol=1e-4, **how) for t in tried[:2]), key=lambda s: s.cost)
    p, R, x, d, inside = cost(s.x, True)
    off = {k: round(float(np.sort(d[H.pads[k]])[: max(2, len(H.pads[k]) // 3)].mean()), 1) for k in touch}
    wide = {k: v for k, v in off.items() if v > 2.5}
    print(f"{show:12s} cost {s.cost:4.0f} ({', '.join(f'{t.cost:.0f}' for t in tried)}); deepest {inside.max():.1f} mm, {(inside > 1.5).sum()} corners deeper than 1.5; wrist {bend(R, fore)[0]:.0f} up {bend(R, fore)[1]:.0f} out; in the air: {wide}")
    return p, R, unpack(x), s.cost


def alone(H, field, p, R, pose, name, base, more, show=""):
    """One finger alone, the rest of the hand stays. more(pad's corners, their distances, angles) = what it wants."""
    f = np.where(H.w[:, [H.names.index(f"{name}_0{k}") for k in (1, 2, 3)]].sum(1) > 0.6)[0]
    lim = np.array(LIMIT[name], float)
    pad = H.pads[f"{name}3"]

    def cost(y):
        a = y * 10
        P, Q = H.joints({**pose, name: a}, p, R)
        v = H.skin(P, Q)
        d = field(v[f]) * 1000
        return np.concatenate([np.maximum(0, -d) * 1.2, np.ravel(more(v[pad], field(v[pad]) * 1000)), (a - base) / SOFT[name], (np.maximum(0, a - lim[:, 1]) + np.maximum(0, lim[:, 0] - a)) * 0.6, [(a[3] - 0.5 * a[2]) / 10]])

    b = np.array(base, float)
    s = min((least_squares(cost, (b + q) / 10, diff_step=2e-3, max_nfev=80) for q in ([0, 0, 0, 0], [0, 14, 10, 4], [-7, -9, 6, 3], [6, 8, -6, -2])), key=lambda s: s.cost)
    P, Q = H.joints({**pose, name: s.x * 10}, p, R)
    v = H.skin(P, Q)
    print(f"      {show}: tip at {np.round(v[pad].mean(0) * 1000).astype(int).tolist()}, {np.sort(field(v[pad]))[:5].mean() * 1000:.1f} mm off, deepest {max(0, -field(v[f]).min() * 1000):.1f} mm, angles {np.round(s.x * 10).astype(int).tolist()}")
    return s.x * 10


# ------------------------------------------------------------------------------------------------ the weapons

d2 = np.radians
MIRROR = np.array([-1.0, 1, 1])
RELAXED = {"index": [0, 22, 28, 14], "middle": [0, 50, 55, 32], "ring": [-2, 54, 56, 32], "pinky": [-6, 56, 54, 30], "thumb": [0, 12, 0, 12, 18], "ring_00": 2, "pinky_00": 6}
SAFE = [3, 6, 8, 4]  # the first finger straight beside the trigger
READY = [2, 30, 38, 18]  # and on it
FIST = {**RELAXED, "index": [0, 48, 54, 30], "thumb": [-32, 28, 0, 12, 18]}  # round something, the thumb on its other side
BELOW = {**RELAXED, "index": [0, 38, 42, 24], "middle": [0, 42, 46, 26], "ring": [-1, 44, 46, 26], "pinky": [-4, 46, 44, 24], "thumb": [6, -6, 0, 4, 8]}
FLAT = {"index": [2, 10, 14, 8], "middle": [0, 12, 16, 8], "ring": [-2, 14, 18, 8], "pinky": [-5, 16, 20, 8], "thumb": [-4, 4, 0, 4, 6], "ring_00": 2, "pinky_00": 6}
HOOK = {**RELAXED, "index": [0, 26, 74, 40], "middle": [0, 28, 76, 42], "ring": [-2, 40, 78, 44], "pinky": [-5, 48, 72, 40], "thumb": [-14, 14, 0, 12, 14]}
PINCH = {**RELAXED, "index": [2, 46, 44, 20], "middle": [0, 50, 46, 22], "ring": [-2, 58, 56, 30], "pinky": [-6, 60, 54, 30], "thumb": [-26, 24, 0, 16, 16]}
# which way the forearms point: up from the elbows and inwards (the left one as a right one on the mirrored weapon)
FORE = {
    "right": (-0.18, 0.42, 0.89), "left": (-0.42, 0.58, 0.70), "vgrip": (-0.34, 0.46, 0.70), "agrip": (-0.42, 0.58, 0.70), "shell": (0.45, 0.65, 0.61),  # it comes from below, on the other side of the weapon as that lies there
    "mag": (-0.38, 0.72, 0.58),  # the elbow hangs lower than when it carries the weapon
    "m12 right": (-0.24, 0.22, 0.93), "p9 right": (-0.24, 0.26, 0.93), "p9 left": (-0.40, 0.30, 0.87),
    "bolt": (-0.42, 0.52, 0.74), "sr3 bolt": (-0.70, 0.62, 0.35), "p9 bolt": (-0.70, 0.62, 0.35), "lr50 bolt": (-0.24, 0.36, 0.90), "port": (-0.42, 0.60, 0.68),
}
SHELL = 0.0104

# right: where the hollow between thumb and first finger sits (y, z), how far the hand points down (degrees), the trigger's face (y, z),
# the height of the first finger beside it. left: under a handguard, the lower edge and how far ahead. mag: hollow of the hand behind it, or its base.
WEAPONS = {
    "kv7": {"right": ((-0.038, -0.161), -4, (-0.0425, -0.0685), -0.020), "left": (-0.010, 0.118), "under": (-0.017, 0.187), "mag": ((-0.122, -0.024), -26)},
    "vx9": {"right": ((-0.042, -0.088), -4, (-0.0350, 0.0100), -0.014), "left": (-0.016, 0.205), "under": (-0.018, 0.200), "mag": ((-0.128, 0.064), -22)},
    "sr3": {"right": ((-0.040, -0.117), -4, (-0.0445, -0.0265), -0.022), "left": (-0.007, 0.250), "under": (-0.016, 0.300), "mag": (-0.171, 0.049)},
    "lr50": {"right": ((-0.036, -0.190), -4, (-0.0385, -0.0897), -0.032), "left": (-0.030, 0.235), "mag": (-0.095, 0.040)},
    "m12": {"right": ((0.016, -0.142), 22, (-0.0470, -0.0655), -0.026), "left": (-0.031, 0.215)},
    "p9": {"right": ((-0.013, -0.0560), 0, (-0.0205, 0.0240), -0.004), "mag": (-0.115, -0.044)},
}


# What else is held (weapons/items.glb and bags.glb, blender/generators). The frame of every thing: x right, y up, z away from whoever holds it.
# of: the thing; skip: parts that are somewhere else by then; view: how it lies before the eyes (pitch, yaw, roll in degrees), which says where
# the forearm is. How the hand begins is either `round` something upright (how thick, how high the web between thumb and first finger sits,
# how far the back of the hand looks behind), or `hand` (where fingers point, where the back looks) with the pads `by` which it is put to `at`.
# Things of nobody: hands that hold a ring, pinch, press, or nothing. All of it as it is, also for the left hand; only the sums are mirrored.
RING = 0.0152, 0.0010
GRENADE = {"skip": ("pin",), "view": (-10, -40, 0)}
KNOB_ = {"index": [2, 40, 30, 14], "middle": [0, 42, 32, 16], "ring": [-2, 52, 46, 26], "pinky": [-6, 58, 54, 30], "thumb": [-20, 22, 0, 10, 12], "ring_00": 3, "pinky_00": 8}
THIN_ = {**KNOB_, "index": [2, 48, 36, 16], "middle": [0, 50, 40, 18], "ring": [-2, 60, 54, 28]}
LOOP_ = {"index": [0, 40, 84, 44], "middle": [0, 58, 74, 40], "ring": [-2, 62, 74, 40], "pinky": [-6, 62, 70, 36], "thumb": [-12, 14, 0, 22, 26], "ring_00": 3, "pinky_00": 7}
POINT = {"index": [0, 6, 14, 8], "middle": [0, 58, 66, 36], "ring": [-2, 62, 68, 38], "pinky": [-5, 64, 66, 36], "thumb": [-10, 24, 0, 20, 26], "ring_00": 3, "pinky_00": 8}
CUP = {"index": [3, 24, 26, 12], "middle": [0, 28, 28, 14], "ring": [-2, 32, 30, 14], "pinky": [-7, 36, 30, 14], "thumb": [-16, 14, 0, 14, 12], "ring_00": 5, "pinky_00": 12}
EASY = {"index": [3, 14, 20, 10], "middle": [0, 20, 26, 14], "ring": [-2, 26, 30, 16], "pinky": [-7, 30, 32, 16], "thumb": [-2, 4, 0, 8, 10], "ring_00": 2, "pinky_00": 6}
HAND = {**RELAXED, "index": [1, 58, 72, 38], "middle": [0, 62, 76, 40], "ring": [-2, 64, 76, 40], "pinky": [-5, 66, 72, 38], "thumb": [-14, 26, 0, 24, 30]}
ITEMS = {
    # the lever lies in the web and under the thumb, the ring looks to the other hand
    "frag": {"right": {"of": "g_frag", **GRENADE, "round": (0.036, 0.006, 14)}},
    "smoke": {"right": {"of": "g_smoke", **GRENADE, "round": (0.0325, 0.012, 14)}},
    "flash": {"right": {"of": "g_flash", **GRENADE, "round": (0.0275, 0.020, 14)}},
    "drink": {"right": {"of": "m_drink", "view": (-8, 0, 0), "round": (0.0295, 0.010, -20)}},
    # the thumb under the tab of the lid, and after it has pushed that up
    "pills": {
        "left": {"of": "m_pills", "view": (-8, 0, 0), "round": (0.0215, 0.004, -24), "points": [("thumb3", (0.0, 0.0165, -0.0250), 1.0)]},
        "flip": {"of": "m_pills", "skip": ("lid",), "view": (-8, 0, 0), "round": (0.0215, 0.004, -24), "touch": {"thumb3": 0, "thumb2": 0}, "points": [("thumb3", (0.0, 0.0420, -0.0280), 1.6)]},
    },
    # a roll by its upper end, between fingers and thumb, full and nearly used up: the hand stands on its end and leaves the rest free
    "bandage": {
        "right": {"rods": [(0.0225, -0.033, 0.033)], "hand": ((0, -1, 0), (0, 0, 1)), "at": (0, 0.017, 0), "by": ["thumb3", "index3"], "pose": KNOB_, "fore": (0.05, -0.92, 0.38), "stay": (16, 16),
                  "touch": {"thumb3": 1.6, "index3": 1.5, "middle3": 1.3, "ring3": 0.4}, "points": [("thumb3", (0, 0.015, -0.0225), 1.0), ("index3", (-0.006, 0.013, 0.0217), 0.9), ("middle3", (0.0125, 0.013, 0.0187), 0.8)]},
        "thin": {"rods": [(0.0125, -0.033, 0.033)], "hand": ((0, -1, 0), (0, 0, 1)), "at": (0, 0.017, 0), "by": ["thumb3", "index3"], "pose": THIN_, "fore": (0.05, -0.92, 0.38), "stay": (16, 16),
                 "touch": {"thumb3": 1.6, "index3": 1.5, "middle3": 1.2, "ring3": 0.3}, "points": [("thumb3", (0, 0.015, -0.0125), 1.0), ("index3", (-0.006, 0.013, 0.0110), 0.9), ("middle3", (0.0100, 0.013, 0.0075), 0.7)]},
    },
    # its left side in the hollow of the hand, the fingers behind it: the front has to be free to fall open
    "firstaid": {"left": {"of": "m_firstaid", "skip": ("front",), "view": (-24, 6, 0), "hand": ((0.20, 0.42, 0.88), (-0.94, 0.05, 0.34)), "at": (-0.064, -0.018, 0.020), "by": ["middle", "row"], "pose": {**FIST, "thumb": [-8, 14, 0, 6, 8]},
                          "touch": {"middle": 1.2, "ball": 0.8, "heel": 0.6, "row": 0.8, "thumb3": 1.0, "thumb2": 0.6, **fingers("index", "middle", "ring", "pinky")}, "stay": (22, 20)}},
    # in the fist, its needle on the little finger's side, the thumb behind the cap; and on its end, to press it in
    "injector": {
        "right": {"of": "injector", "skip": ("cap",), "view": (0, -20, 0), "round": (0.0135, 0.020, -6), "touch": {"thumb3": 0, "thumb2": 0}, "points": [("thumb3", (-0.0040, 0.0480, -0.0150), 1.6)]},
        "press": {"of": "injector", "skip": ("cap",), "view": (0, -20, 0), "round": (0.0135, 0.020, -6), "points": [("thumb3", (0.0, 0.0480, -0.002), 1.8)]},
    },
    # the lamp of the left hand, its light along y: the thumb lies along its top (-z), at the switch
    "torch": {"left": {"rods": [(0.0178, -0.095, 0.046), (0.0243, 0.046, 0.086)], "fore": (0.34, 0.86, -0.38), "round": (0.0178, 0.010, -26), "touch": {"thumb3": 1.2, "thumb2": 0.5}, "points": [("thumb3", (-0.002, 0.034, -0.0176), 1.0)]}},
    # a blade upright in the fist, its edge ahead: the thumb closes over the fingers
    "blade_field": {"right": {"of": "blade_field", "file": "blades.glb", "fore": (0.20, 0.30, 0.93), "round": (0.0165, 0.012, -30)}},
    "blade_claw": {"right": {"of": "blade_claw", "file": "blades.glb", "fore": (0.20, 0.30, 0.93), "round": (0.0150, 0.012, -30)}},
    "blade_cane": {"right": {"of": "blade_cane", "file": "blades.glb", "fore": (0.20, 0.30, 0.93), "round": (0.0175, 0.012, -30)}},
    # the open hand under it, a little to the left
    "medkit": {"left": {"slab": ((-0.131, -0.0245, -0.089), (0.131, 0.024, 0.086)), "view": (-18, 4, 0), "below": (-0.066, -0.0245, 0.004), "across": 24}},
    # by its upper right corner, fingers before it, the thumb on the side that comes to the chest
    "plate": {"right": {"of": "plate", "view": (-14, -8, 0), "hand": ((-0.62, -0.12, 0.77), (0.72, 0.42, 0.55)), "at": (0.1160, 0.1060, -0.006), "by": ["web"], "pose": {**FIST, "index": [0, 60, 30, 14], "middle": [0, 62, 30, 14], "ring": [-1, 62, 30, 14], "pinky": [-4, 62, 30, 14], "thumb": [-30, 24, 0, 6, 8]},
                         "touch": {"web": 1.0, "ball": 0.6, "row": 0.5, "thumb3": 1.4, "thumb2": 0.6, **fingers("index", "middle", "ring", "pinky")}, "points": [("web", (0.1180, 0.1080, -0.006), 0.4), ("thumb3", (0.0800, 0.0880, -0.0185), 1.2)], "stay": (22, 24)}},
    # from outside and below, the fingertips over the edge of the pocket
    "vest": {"left": {"of": "vest", "skip": ("flap",), "view": (-38, 0, 0), "seen": (0.64, 0.24, 0.73), "hand": ((0.80, 0.60, 0.05), (-0.12, 0.04, 0.99)), "at": (-0.070, -0.003, 0.010), "by": ["index3", "middle3"], "pose": {**HOOK, "index": [0, 16, 62, 40], "middle": [0, 20, 66, 42], "ring": [-2, 24, 58, 36], "pinky": [-5, 26, 50, 30], "thumb": [-4, 6, 0, 8, 10]},
                      "touch": {"index3": 1.4, "middle3": 1.3, "ring3": 0.7, "index2": 0.7, "middle2": 0.7, "ring2": 0.5, "pinky3": 0.4, "row": 0.3}, "points": [("index3", (-0.050, -0.004, 0.0030), 0.8)], "stay": (24, 22)}},
    "free": {
        # the first finger hooked into the ring of a pin, which is to be drawn to the left; the ring stands in x and y
        "ring": {"side": "left", "rods": [], "ring": True, "hand": ((1, 0.10, 0.05), (0, 0.05, 1)), "at": (-0.0085, 0, 0), "by": ["index2"], "pose": LOOP_, "fore": (0.80, 0.45, 0.35), "stay": (14, 22),
                 "touch": {"index2": 0.6, "thumb3": 0.5}, "points": [("index2", (-0.0140, 0, 0), 1.6)]},
        # thumb and first finger closed on something three millimetres thick; fingers ahead, back up
        "pinch": {"slab": ((-0.007, -0.0015, -0.007), (0.007, 0.0015, 0.007)), "hand": ((0, 0, 1), (0, 1, 0)), "at": (0, 0, 0), "by": ["thumb3", "index3"], "pose": PINCH, "fore": (0, 0.1, 0.99), "stay": (14, 12),
                  "touch": {"thumb3": 1.5, "index3": 1.5}, "points": [("thumb3", (0, -0.0015, 0), 1.6), ("index3", (0, 0.0015, 0), 1.6)]},
        # the flat hand on something that is as round as an arm
        "flat": {"rods": [(0.046, -0.12, 0.12)], "lie": True, "hand": ((0, 0, 1), (0, 1, 0)), "at": (0, 0, 0), "by": ["row", "middle"], "pose": {**FLAT, "thumb": [-10, 10, 0, 6, 8]}, "fore": (0, -0.1, 0.99), "stay": (12, 14),
                 "touch": {"middle": 0.8, "row": 1.0, "index1": 0.8, "middle1": 0.8, "ring1": 0.7, "index2": 1.0, "middle2": 1.0, "ring2": 0.9, "pinky2": 0.6, "index3": 0.8, "middle3": 0.8, "thumb3": 0.6}},
        # on an edge that runs in x: its top is y = 0, its face z = 0. The palm on it, to push oneself up; hung on it by the fingers; and round a bar of a ladder
        "ledge": {"slab": ((-0.20, -0.20, 0.0), (0.20, 0.0, 0.30)), "hand": ((-0.30, -0.04, 0.95), (0, 1, 0)), "at": (0, 0.0, 0.045), "by": ["heel", "ball", "middle"], "pose": {**FLAT, "index": [7, 2, 10, 6], "middle": [1, 2, 10, 6], "ring": [-4, 4, 12, 6], "pinky": [-12, 6, 14, 6], "thumb": [-2, 2, 0, 2, 4]}, "fore": (0.05, -0.55, 0.84), "stay": (12, 12),
                  "touch": {"heel": 1.2, "ball": 0.9, "middle": 0.6, "row": 0.9, "index2": 0.6, "middle2": 0.6, "ring2": 0.6, "index3": 1.0, "middle3": 1.0, "ring3": 0.9, "pinky3": 0.8, "thumb3": 0.8}},
        "hang": {"slab": ((-0.20, -0.25, 0.0), (0.20, 0.0, 0.20)), "hand": ((-0.06, 0.99, 0.10), (0, 0.08, -1)), "at": (0, 0.0, 0.030), "by": ["index3", "middle3", "ring3"], "pose": {**HOOK, "index": [2, 8, 82, 6], "middle": [0, 12, 84, 6], "ring": [-2, 14, 82, 6], "pinky": [-5, 14, 74, 6], "thumb": [-6, 8, 0, 6, 8]}, "fore": (0.10, 0.97, 0.20), "stay": (22, 14),
                 "touch": {"index3": 1.4, "middle3": 1.4, "ring3": 1.3, "pinky3": 1.0, "index2": 0.4, "middle2": 0.4, "row": 0.6, "thumb3": 0.5}},
        "rung": {"rods": [(0.0165, -0.20, 0.20)], "along": 0, "hand": ((-0.04, 0.72, 0.69), (0, 0.69, -0.72)), "at": (0, 0.0117, -0.0117), "by": ["row"], "pose": FIST, "fore": (0.12, 0.52, 0.84), "stay": (20, 18),
                 "touch": {"row": 1.2, "middle": 0.7, "web": 0.4, "thumb3": 1.0, "thumb2": 0.5, **fingers("index", "middle", "ring", "pinky")}},
        # the tip of the first finger on a button: its face is z = 0, one presses to +z; the others stay in the fist
        "press": {"slab": ((-0.012, -0.012, 0.0), (0.012, 0.012, 0.03)), "hand": ((0, 0.10, 0.99), (0, 0.99, -0.10)), "at": (0, 0, 0), "by": ["index3"], "pose": POINT, "fore": (0.06, 0.16, 0.98), "stay": (12, 10),
                  "touch": {"index3": 1.4}, "points": [("index3", (0, 0, 0), 1.8)]},
        "cup": {"open": CUP, "by": ["middle"], "hand": ((0, 0, 1), (0, 1, 0)), "at": (0, 0, 0), "fore": (0, 0, 1)},
        "easy": {"open": EASY, "by": ["middle"], "hand": ((0, 0, 1), (0, 1, 0)), "at": (0, 0, 0), "fore": (0, 0, 1)},
        "fist": {"open": HAND, "by": ["middle"], "hand": ((0, 0, 1), (0, 1, 0)), "at": (0, 0, 0), "fore": (0, 0, 1)},
    },
}
# how forearms lie before the eyes when a hand is somewhere before the chest
SEEN = {"right": (-0.45, 0.45, 0.77), "left": (0.45, 0.45, 0.77)}


def side_of(w, name):
    return ITEMS[w][name].get("side", "left" if name in ("left", "flip") else "right")


def forearm(w, name):
    if w in ITEMS:
        d = ITEMS[w][name]
        if "fore" in d:
            f = np.array(d["fore"], float)
        else:
            p, y, r = (np.radians(v) for v in d["view"])
            f = (ry(y) @ rx(p) @ rz(r)).T @ np.array(d.get("seen", SEEN[side_of(w, name)]))
        f = f * (MIRROR if side_of(w, name) == "left" else 1)
    else:
        f = np.array(FORE.get(f"{w} {name}", FORE[name]))
    return f / np.linalg.norm(f)


def frame(down, yaw):
    """A hand round something upright: the little finger's side goes down along it, `yaw` = how far the back of the hand looks behind."""
    y = np.array([np.cos(d2(yaw)), 0, -np.sin(d2(yaw))])
    y -= down * (y @ down)
    y /= np.linalg.norm(y)
    return np.stack([down, y, np.cross(down, y)], 1)


def lean(deg):
    return np.array([0, -np.cos(d2(deg)), -np.sin(d2(deg))])


def around(parts, skip, mid, lo, hi, *, mirror=False, plus=(), only=None):
    """The field of what is there, from `mid - lo` to `mid + hi`; the left hand gets a mirrored one."""
    t = [q["tris"] for n, q in parts.items() if len(q["tris"]) and n not in skip and (only is None or n in only)] + list(plus)
    t = np.concatenate(t)
    if mirror:
        t = (t * MIRROR)[:, ::-1]
    return Field(t, np.asarray(mid) - lo, np.asarray(mid) + hi)


def put(H, pose, R, pads, at):
    """The wrist's place that brings the middle of these pads to `at`."""
    v = H.skin(*H.joints(pose, np.zeros(3), R))
    return at - np.mean([v[H.pads[k]].mean(0) for k in pads], 0)


def right(H, W, w):
    (y, z), tilt, face, side = WEAPONS[w]["right"]
    web, front, fore = np.array([0.0, y, z]), np.array([0.001, *face]), forearm(w, "right")
    R = frame(lean(tilt), 16)
    f = around(W, ("far", "trigger"), web, [0.10, 0.16, 0.10], [0.12, 0.09, 0.18])
    pose = {**FIST, "index": READY}
    points = [("web", web, 0.35), ("index3", front, 1.6)]
    touch = {**PALM, **fingers("middle", "ring", "pinky")}
    if w == "p9":  # both thumbs lie forward along the frame
        pose["thumb"] = [-36, 26, 0, 0, 2]
        points.append(("thumb3", np.array([-0.0175, 0.000, 0.022]), 0.8))
        touch["thumb2"] = 0.2
    p, R, pose, c = close(H, f, (put(H, pose, R, ["web"], web) - R[:, 2] * 0.010, R, pose), touch, fore, points=points, show=f"{w} right")
    out = {"p": p, "R": R, "pose": pose, "ready": pose["index"]}
    back = front + [0, 0.0004, -0.0035]
    out["fire"] = alone(H, f, p, R, pose, "index", pose["index"], lambda v, d: [2.2 * 0.12 * (v.mean(0) - back) * 1000, 2.2 * 0.25 * (v[np.argmin(((v - back) ** 2).sum(1))] - back) * 1000], "pressed")
    out["rest"] = alone(H, f, p, R, pose, "index", SAFE, lambda v, d: [np.sort(d)[:5].mean() * 0.5, (v[:, 1].mean() - side) * 350], "beside")
    return out, c


def below(H, f, mid, across, fore, show, *, touch=(), tilt=30, points=()):
    """The palm up under something long: fingers up on the far side, the thumb on the near one. In the left hand's mirrored space."""
    b, g = d2(tilt), d2(across)
    y = np.array([np.sin(b), -np.cos(b), 0])
    z = np.array([0, 0, 1.0]) * np.cos(g) + np.array([-np.cos(b), -np.sin(b), 0]) * np.sin(g)
    R = np.stack([np.cross(y, z), y, z], 1)
    want = {"heel": 0.5, "middle": 1.0, "ball": 0.7, "row": 1.0, "thumb3": 1.0, "thumb2": 0.6, "web": 0.2, **fingers("index", "middle", "ring", "pinky"), **dict(touch)}
    p, R, pose, c = close(H, f, (put(H, BELOW, R, ["middle", "row"], mid), R, BELOW), want, fore, points=points, show=show)
    return {"p": p, "R": R, "pose": pose}, c


def upright(H, f, web, down, yaw, fore, show, pose=FIST, palm=PALM):
    """Round something upright, in the left hand's mirrored space."""
    R = frame(down, yaw)
    p, R, pose, c = close(H, f, (put(H, pose, R, ["web"], web) - R[:, 2] * 0.010, R, pose), {**palm, **fingers("index", "middle", "ring", "pinky")}, fore, points=[("web", web, 0.3)], show=show)
    return {"p": p, "R": R, "pose": pose}, c


def left(H, W, w):
    if w == "p9":
        return both(H, W)
    y, z = WEAPONS[w]["left"]
    mid = np.array([0.004, y, z])
    return below(H, around(W, ("far", "trigger", "charge"), mid, [0.10, 0.09, 0.13], [0.13, 0.12, 0.13], mirror=True), mid, 52, forearm(w, "left"), f"{w} left")


def under(H, W, w, name):
    """On the grips that can hang under the handguard."""
    y, z = WEAPONS[w]["under"]
    at = np.array([0, y, z])
    part = model(os.path.join(FOLDER, "kit.glb"))[f"{name}_body"]["tris"] + at
    f = around(W, ("far", "trigger", "charge"), at, [0.11, 0.17, 0.13], [0.13, 0.12, 0.13], mirror=True, plus=[part])
    if name == "agrip":
        return below(H, f, at + [0.004, -0.030, -0.018], 45, forearm(w, name), f"{w} agrip")
    return upright(H, f, at + [0, -0.030, -0.021], lean(0), 12, forearm(w, name), f"{w} vgrip")


def magazine(H, W, w):
    at = WEAPONS[w]["mag"]
    fore = forearm(w, "mag")
    if isinstance(at[0], tuple):
        web = np.array([0, *at[0]])
        f = around(W, ("far", "trigger"), web, [0.10, 0.15, 0.11], [0.13, 0.12, 0.17], mirror=True)
        return upright(H, f, web, lean(at[1]), 10, fore, f"{w} mag")
    mid = np.array([0.002, *at])
    f = around(W, ("far", "trigger"), mid, [0.12, 0.10, 0.13], [0.13, 0.14, 0.13], mirror=True)
    return below(H, f, mid, 40, fore, f"{w} mag", tilt=20)


def closed(H, g):
    """The skin of a posed hand as triangles without a hole, cut off behind the wrist."""
    P, Q = H.joints({**g["pose"], "index": g["ready"]}, g["p"], g["R"])
    v = H.skin(P, Q)
    f = H.tris
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    back = {(b, a) for a, b in e.tolist()}
    rim = np.array([q for q in e.tolist() if tuple(q) not in back])
    mid = v[np.unique(rim)].mean(0)
    cap = np.stack([v[rim[:, 1]], v[rim[:, 0]], np.repeat(mid[None], len(rim), 0)], 1)
    t = np.concatenate([v[f], cap])
    return t if np.einsum("ij,ij->", np.cross(t[:, 0], t[:, 1]), t[:, 2]) > 0 else t[:, ::-1]


def both(H, W):
    """The pistol's second hand: into the free part of the grip, its fingers over those of the first, right under the guard."""
    skin = closed(H, right(H, W, "p9")[0])
    mid = np.array([0.026, -0.058, -0.012])
    f = around(W, ("far", "trigger"), mid, [0.12, 0.11, 0.13], [0.12, 0.13, 0.15], mirror=True, plus=[skin])
    pose = {**RELAXED, "index": [0, 52, 52, 26], "middle": [0, 52, 52, 28], "ring": [-1, 52, 52, 28], "pinky": [-4, 52, 50, 26], "thumb": [8, 20, 0, 2, 4]}
    R = frame(lean(30), -8)
    touch = {"heel": 1.2, "middle": 0.8, "ball": 0.8, "row": 0.5, "thumb3": 0.8, "thumb2": 0.4, **fingers("index", "middle", "ring", "pinky")}
    p, R, pose, c = close(H, f, (put(H, pose, R, ["middle", "row"], mid), R, pose), touch, forearm("p9", "left"), points=[("thumb3", np.array([0.0175, -0.004, 0.045]), 0.5)], show="p9 left")
    return {"p": p, "R": R, "pose": pose}, c


def block(lo, hi):
    """A box as triangles, for what stands somewhere only for a while."""
    v = np.array([[(lo, hi)[i >> k & 1][k] for k in range(3)] for i in range(8)], float)
    q = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    t = np.array([[v[a], v[b], v[c]] for a, b, c, d in q] + [[v[a], v[c], v[d]] for a, b, c, d in q])
    return t if np.einsum("ij,ij->", np.cross(t[:, 0], t[:, 1]), t[:, 2]) > 0 else t[:, ::-1]


def round_():
    a = np.linspace(0, 2 * np.pi, 25)
    ring = np.stack([np.cos(a) * SHELL, np.sin(a) * SHELL, 0 * a], 1)
    lo, hi = ring + [0, 0, -0.035], ring + [0, 0, 0.032]
    return np.concatenate([np.stack(q, 1) for q in ((lo[:-1], lo[1:], hi[1:]), (lo[:-1], hi[1:], hi[:-1]), (hi[:-1], hi[1:], np.tile([0, 0, 0.032], (24, 1))), (lo[1:], lo[:-1], np.tile([0, 0, -0.035], (24, 1))))])


def shell(H, W, w):
    """A shotgun shell across the fingers, the thumb behind its rim, the palm to the belly of the weapon, which is turned to the hand. The shell lies at 0 along z."""
    f = around({}, (), [0, 0, 0], [0.13, 0.13, 0.13], [0.13, 0.13, 0.13], plus=[round_()])
    pose = {"index": [2, 30, 34, 18], "middle": [0, 32, 36, 18], "ring": [-2, 34, 38, 20], "pinky": [-5, 36, 38, 20], "thumb": [-20, 26, 0, 14, 16], "ring_00": 4, "pinky_00": 8}
    touch = {"thumb3": 1.8, "index3": 1.4, "middle3": 1.8, "ring3": 1.0}
    under_ = np.array([0.61, -0.79, 0]) * SHELL  # the side of it that lies on the fingers
    points = [("thumb3", np.array([0, 0.001, -0.037]), 1.0), ("index3", under_ + [0, 0, -0.012], 0.5), ("middle3", under_ + [0, 0, 0.006], 0.8), ("ring3", under_ + [0, 0, 0.024], 0.4)]
    R = stand((0.56, 0.60, 0.57), (0.60, -0.77, 0.22))
    p, R, pose, c = close(H, f, (put(H, pose, R, ["middle3"], under_ * 1.4), R, pose), touch, forearm(w, "shell"), points=points, stay=(16, 22), show=f"{w} shell")
    return {"p": p, "R": R, "pose": pose}, c


# The hand that lets the bolt go or works it: where (x as the hand sees it: the left one in its mirror), how it stands (fingers, back),
# the joints it would keep, what touches, and which pads go where.
BOLT = {
    # a slap with the open hand: the ball of the thumb on the paddle
    "kv7": {"at": (0.0194, -0.0235, -0.0442), "hand": ((-0.10, 0.40, 0.91), (1, 0.08, 0.05)), "pose": FLAT, "by": ["ball"],
            "touch": {"ball": 1.4, "thumb2": 0.5, "middle": 0.4, "row": 0.4, "index3": 0.4, "middle3": 0.3}, "points": [("ball", (0, 0, 0), 1.0)]},
    # two fingers hooked in front of the knob
    "vx9": {"at": (0.0355, 0.0315, 0.1505), "hand": ((-0.20, 0.30, 0.93), (0.93, 0.34, 0.05)), "pose": HOOK, "by": ["index2", "middle2"],
            "touch": {"index2": 1.4, "middle2": 0.9, "index3": 0.7, "middle3": 0.5, "thumb3": 0.5}, "points": [("index2", (0, 0.003, 0), 1.0), ("middle2", (0, -0.006, 0), 0.4)]},
    # the first finger before one wing of the handle, the thumb at its end: behind it there is no room once it is pulled, the comb of the stock comes
    "sr3": {"at": (0.0110, 0.0370, -0.1400), "hand": ((-0.62, 0.52, 0.58), (0.50, 0.82, -0.22)), "pose": PINCH, "by": ["thumb3", "index3"],
            "touch": {"thumb3": 1.5, "index3": 1.5, "middle3": 0.8, "index2": 0.4}, "points": [("index3", (0, 0, 0.0050), 1.2), ("thumb3", (0.0085, 0, -0.0050), 1.2)],
            "plus": ((-0.0157, -0.02, -0.273), (0.0157, 0.052, -0.153))},
    # the whole hand over the back of the slide
    "p9": {"at": (0.0, 0.0330, -0.0280), "hand": ((-0.62, 0.58, 0.52), (0.62, 0.72, -0.10)), "pose": {**FIST, "thumb": [-18, 26, 0, 6, 10]}, "by": ["middle", "row"],
           "touch": {"middle": 0.9, "row": 0.9, "ball": 0.6, "thumb3": 1.0, "thumb2": 0.6, **fingers("index", "middle", "ring", "pinky")}, "points": []},
    # the ball of the handle between thumb and two fingers
    "lr50": {"at": (0.0610, -0.0082, -0.0818), "hand": ((-0.52, 0.20, 0.83), (0.52, 0.84, 0.10)), "pose": PINCH, "by": ["thumb3", "index3"],
             "touch": {"thumb3": 1.5, "index3": 1.4, "middle3": 1.0, "index2": 0.5}, "points": [("thumb3", (0, 0, 0), 0.5), ("index3", (0, 0, 0), 0.5), ("middle3", (0, 0, 0), 0.3)]},
}


def bolt(H, W, w):
    b = BOLT[w]
    at, R = np.array(b["at"]), stand(*b["hand"])
    f = around(W, ("far", "trigger"), at, [0.13, 0.15, 0.13], [0.13, 0.13, 0.15], mirror=w != "lr50", plus=[block(*b["plus"])] if "plus" in b else ())
    p, R, pose, c = close(H, f, (put(H, b["pose"], R, b["by"], at), R, b["pose"]), b["touch"], forearm(w, "bolt"), points=[(k, at + d, v) for k, d, v in b["points"]], stay=(14, 18), show=f"{w} bolt")
    return {"p": p, "R": R, "pose": pose}, c


# where a shell lies when the fingers push it through the port on the right of the receiver (as the left hand sees it)
PORT = np.array([-0.0270, 0.0090, -0.0080])


def port(H, W, w):
    """Under the receiver and up on its other side, a shell on the fingers. As every shell's its place is told from the shell."""
    mid = np.array([0.004, -0.036, -0.010])
    f = around(W, ("far", "trigger", "bolt", "mag"), mid, [0.13, 0.12, 0.13], [0.13, 0.13, 0.13], mirror=True, plus=[round_() + PORT * MIRROR])
    g, c = below(H, f, mid, 34, forearm(w, "port"), f"{w} port", tilt=24, touch={"index3": 1.4, "middle3": 1.5, "ring3": 1.0, "thumb3": 0.5}, points=[("middle3", PORT + [-SHELL, 0, 0], 0.8), ("index3", PORT + [-SHELL, 0, 0.016], 0.5)])
    return {**g, "p": g["p"] - PORT}, c


def stand(fingers, back):
    """A hand by where its fingers point and where its back looks."""
    z = np.array(fingers, float) / np.linalg.norm(fingers)
    y = np.array(back, float) - z * (np.array(back, float) @ z)
    y /= np.linalg.norm(y)
    return np.stack([np.cross(y, z), y, z], 1)


def rod(r, lo, hi, axis=1):
    """A closed round bar through 0 along one of the axes."""
    a = np.linspace(0, 2 * np.pi, 41)
    ring = np.stack([np.cos(a) * r, np.sin(a) * r, 0 * a], 1)
    p, q = ring + [0, 0, lo], ring + [0, 0, hi]
    n = len(a) - 1
    t = np.concatenate([np.stack(k, 1) for k in ((p[:-1], p[1:], q[1:]), (p[:-1], q[1:], q[:-1]), (q[:-1], q[1:], np.tile([0, 0, hi], (n, 1))), (p[1:], p[:-1], np.tile([0, 0, lo], (n, 1))))])
    return t if axis == 2 else t[:, :, [1, 2, 0]] if axis == 1 else t[:, :, [2, 0, 1]]


def hoop(R, r):
    """A ring round z."""
    a, b = np.meshgrid(np.linspace(0, 2 * np.pi, 41), np.linspace(0, 2 * np.pi, 9), indexing="ij")
    v = np.stack([(R + r * np.cos(b)) * np.cos(a), (R + r * np.cos(b)) * np.sin(a), r * np.sin(b)], -1)
    p, q, u, w = v[:-1, :-1], v[1:, :-1], v[1:, 1:], v[:-1, 1:]
    return np.concatenate([np.stack(k, 2).reshape(-1, 3, 3) for k in ((p, q, u), (p, u, w))])


def item(H, w, name):
    d, left_, fore, show = ITEMS[w][name], side_of(w, name) == "left", forearm(w, name), f"{w} {name}"
    M = MIRROR if left_ else np.ones(3)
    all_ = fingers("index", "middle", "ring", "pinky")
    if "open" in d:  # nothing is held, the hand is as it is
        R = stand(np.array(d["hand"][0]) * M, np.array(d["hand"][1]) * M)
        return {"p": put(H, d["open"], R, d["by"], np.array(d["at"]) * M), "R": R, "pose": d["open"], "fore": fore}, 0
    t = [rod(r, lo, hi, d.get("along", 1)) for r, lo, hi in d.get("rods", ())]
    if d.get("lie"):  # an arm lies across under the hand, its top at 0
        t = [q[:, :, [1, 0, 2]][:, ::-1] - [0, d["rods"][0][0], 0] for q in t]
    if d.get("ring"):
        t.append(hoop(*RING))
    if "slab" in d:
        t.append(block(*d["slab"]))
    if "of" in d:
        for f in (d["file"],) if "file" in d else ("items.glb", "bags.glb"):
            parts = model(os.path.join(FOLDER, f))
            t += [q["tris"] for n, q in parts.items() if q["up"] == f"p_{d['of']}" and len(q["tris"]) and n.split("__")[1] not in d.get("skip", ())]
    t = np.concatenate(t)
    if left_:
        t = (t * MIRROR)[:, ::-1]
    room = lambda mid, k=0.14: Field(t, np.asarray(mid) - k, np.asarray(mid) + k)
    points = [(k, np.array(at) * M, v) for k, at, v in d.get("points", ())]
    if "round" in d:
        r, y, yaw = d["round"]
        R = frame(lean(0), yaw)
        web = (R[:, 1] * 0.8 - R[:, 2] * 0.6) * r + [0, y, 0]
        # a small thing is held by the fingers and the hollow of the hand, not by its edge
        palm = {**PALM, "heel": 0.25, "ball": 0.25, "row": 0.6, "thumb3": 1.2, **d.get("touch", {})}
        p, R, pose, c = close(H, room(web), (put(H, FIST, R, ["web"], web) - R[:, 2] * 0.010, R, FIST), {k: v for k, v in {**palm, **all_}.items() if v}, fore, points=[("web", web, 0.3), *points], show=show)
    elif "below" in d:
        g, c = below(H, room(np.array(d["below"]) * M), np.array(d["below"]) * M, d["across"], fore, show, tilt=8)
        p, R, pose = g["p"], g["R"], g["pose"]
    else:
        at, R = np.array(d["at"]) * M, stand(np.array(d["hand"][0]) * M, np.array(d["hand"][1]) * M)
        p, R, pose, c = close(H, room(at), (put(H, d["pose"], R, d["by"], at), R, d["pose"]), d["touch"], fore, points=points, stay=d.get("stay", (14, 16)), show=show)
    return {"p": p, "R": R, "pose": pose, "fore": fore}, c


def tell(H, g):
    out = {"p": np.round(g["p"], 4).tolist(), "q": np.round(Rotation.from_matrix(g["R"]).as_quat(), 4).tolist(), "deg": {k: np.round(v, 1).tolist() for k, v in g["pose"].items()}}
    for k in ("rest", "ready", "fire"):
        if k in g:
            out[k] = np.round(g[k], 1).tolist()
    if "fore" in g:
        out["fore"] = np.round(g["fore"], 3).tolist()
    return out


WAYS = {"right": right, "left": left, "vgrip": lambda H, W, w: under(H, W, w, "vgrip"), "agrip": lambda H, W, w: under(H, W, w, "agrip"), "mag": magazine, "shell": shell, "bolt": bolt, "port": port}
ALL = [f"{w}:{n}" for w, d in WEAPONS.items() for n in ("right", "left", *(("vgrip", "agrip") if "under" in d else ()), *(("mag",) if "mag" in d else ("shell", "port")), *(("bolt",) if w in BOLT else ()))]
THINGS = [f"{w}:{n}" for w, d in ITEMS.items() for n in d]

if __name__ == "__main__":
    FOLDER, hand, skin, out = sys.argv[1:5]
    more = sys.argv[5:]
    size = float(more.pop(0)) if more and more[0].replace(".", "").isdigit() else 1.0
    if more in (["list"], ["things"]):
        print(*(ALL if more == ["list"] else THINGS))
        sys.exit()
    H = Hand(hand, skin, size)
    if os.environ.get("FROM"):
        FROM = json.load(open(os.environ["FROM"]))
    got = json.load(open(out)) if os.path.exists(out) else {}
    for spec in more or ALL + THINGS:
        w, name = spec.split(":")
        g, _ = item(H, w, name) if w in ITEMS else WAYS[name](H, model(os.path.join(FOLDER, f"w_{w}.glb")), w)
        got.setdefault(w, {})[name] = tell(H, g)
        json.dump(got, open(out, "w"))
