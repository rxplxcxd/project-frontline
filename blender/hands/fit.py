"""
Lays the clean arm of base.py on to a scan: first its joints go where the scan has them, then its skin is drawn on to the scan's,
stiffly at first and softer with every round, until it lies on it everywhere.

    python blender/hands/fit.py <base.npz | skin.npz> <name in marks.json> <scan.gltf> <out.npz>

The first scan is laid out from the clean base; all others from what rig.py made of that one, whose joints are where a hand has them.
marks.json says for every scan where the joints are: the middle of the scan behind places picked in straight pictures (scan.py).
Result: the arm's corners in the scan's own space, the joints there, and how far each corner is from the scan.
"""
import json
import os
import sys

import numpy as np
from scipy import sparse
from scipy.sparse.linalg import splu

sys.path.insert(0, os.path.dirname(__file__))
import base as clean  # noqa: E402

FINGERS = ("thumb", "index", "middle", "ring", "pinky")
JOINTS, PARENT = clean.JOINTS, clean.PARENT
NEXT = {f"{f}_0{k}": f"{f}_0{k + 1}" if k < 3 else f"{f}_tip" for f in FINGERS for k in (1, 2, 3)}
NEXT |= {"upperarm": "lowerarm", "lowerarm": "hand", "twist": "hand", "ring_00": "ring_01", "pinky_00": "pinky_01"}
# left-handed frame of the arm (x, y up, z ahead) and Blender's right-handed one (x, y ahead, z up)
FLIP = [0, 2, 1]


def turn(a, b):
    """The shortest turn that takes direction a to b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    c, k = np.cross(a, b), a @ b
    K = np.array([[0, -c[2], c[1]], [c[2], 0, -c[0]], [-c[1], c[0], 0]])
    return np.eye(3) + K + K @ K / (1 + k) if k > -0.9999 else -np.eye(3)


def basis(a, b):
    """Axes of the back of a hand: along a, b across it."""
    z = a / np.linalg.norm(a)
    x = b - z * (b @ z)
    x /= np.linalg.norm(x)
    return np.stack([x, np.cross(z, x), z], 1)


def bones(J, K):
    """For every joint the turn and the stretch along the bone that take its place in J to that in K."""
    j, k = (dict(q) for q in (J, K))
    size = np.mean([np.linalg.norm(k[a] - k["hand"]) / np.linalg.norm(j[a] - j["hand"]) for a in ("index_01", "middle_01", "ring_01", "pinky_01")])
    R, S = {}, {}
    hand = basis(k["middle_01"] - k["hand"], k["pinky_01"] - k["index_01"]) @ basis(j["middle_01"] - j["hand"], j["pinky_01"] - j["index_01"]).T
    fore = turn(hand @ (j["hand"] - j["lowerarm"]), k["hand"] - k["lowerarm"]) @ hand
    for n in JOINTS:
        if n == "hand":
            R[n], S[n] = hand, (np.array([0, 0, 1.0]), 1.0)
            continue
        up = PARENT[JOINTS.index(n)]
        before = fore if n in ("upperarm", "lowerarm", "twist") else R[JOINTS[up]]
        d0, d1 = j[NEXT[n]] - j[n], k[NEXT[n]] - k[n]
        R[n] = turn(before @ d0, d1) @ before
        S[n] = (d0 / np.linalg.norm(d0), np.linalg.norm(d1) / np.linalg.norm(d0) / size)
    return R, S, size


def pose(v, w, J, K):
    """The corners v, moved with their joints from J to K (dicts of places by name)."""
    R, S, size = bones(J, K)
    out = np.zeros_like(v)
    for i, n in enumerate(JOINTS):
        d, s = S[n]
        p = v - J[n]
        p = p + np.outer(p @ d, d) * (s - 1)
        out += w[:, i:i + 1] * ((p * size) @ R[n].T + K[n])
    return out


def edges(f):
    e = {tuple(sorted((int(r[i]), int(r[(i + 1) % len(r)])))) for r in ([x for x in q if x >= 0] for q in f) for i in range(len(r))}
    return np.array(sorted(e))


def normals(v, f):
    n = np.zeros_like(v)
    t = np.concatenate([f[:, [0, 1, 2]], f[f[:, 3] >= 0][:, [0, 2, 3]]])
    c = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    for i in range(3):
        np.add.at(n, t[:, i], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def wrap(v0, f, nearest, unit, free=None, rounds=70, soft=0.02, stiff=6.0, reach=0.02, show=print):
    """
    Draws the corners on to a surface. `nearest(p)` gives place and normal of the closest point; `unit`: a metre in this space;
    `free`: corners that only follow their neighbours.
    """
    n, E = len(v0), edges(f)
    x, last = v0.copy(), None
    i, j = E[:, 0], E[:, 1]
    # as rigid as possible: every corner's neighbourhood keeps its shape but for a turn
    for r in range(rounds):
        k = r / (rounds - 1)
        lam = stiff * (soft / stiff) ** k
        far = unit * reach * (1 - 0.8 * k)
        nv = normals(x, f)
        c, cn, dist = np.empty_like(x), np.empty_like(x), np.empty(n)
        for q in range(n):
            c[q], cn[q] = nearest(x[q])
        dist = np.linalg.norm(c - x, axis=1)
        ok = (dist < far) & ((nv * cn).sum(1) > 0.35)
        if free is not None:
            ok &= ~free
        # the turn of every neighbourhood
        d0, d1 = v0[i] - v0[j], x[i] - x[j]
        C = np.zeros((n, 3, 3))
        np.add.at(C, i, d1[:, :, None] * d0[:, None, :])
        np.add.at(C, j, d1[:, :, None] * d0[:, None, :])
        U, s, Vt = np.linalg.svd(C)
        sign = np.sign(np.linalg.det(U @ Vt))
        U[:, :, 2] *= sign[:, None]
        R = U @ Vt
        want = 0.5 * np.einsum("nab,nb->na", R[i] + R[j], d0)
        # sum over edges |xi - xj - want|² · lam + sum over corners (n·(x - c))² + 0.08 |x - c|²
        w = ok.astype(float)
        W = (w[:, None, None] * (cn[:, :, None] * cn[:, None, :] + 0.08 * np.eye(3))) + 1e-6 * np.eye(3)
        rows, cols, vals = [], [], []
        for a in range(3):
            for b in range(3):
                rows.append(np.arange(n) * 3 + a), cols.append(np.arange(n) * 3 + b), vals.append(W[:, a, b])
            for p, q, s_ in ((i, i, 1), (j, j, 1), (i, j, -1), (j, i, -1)):
                rows.append(p * 3 + a), cols.append(q * 3 + a), vals.append(np.full(len(E), lam * s_))
        A = sparse.csc_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(3 * n, 3 * n))
        rhs = np.einsum("nab,nb->na", W, c)
        np.add.at(rhs, i, lam * want)
        np.add.at(rhs, j, -lam * want)
        x = splu(A).solve(rhs.ravel()).reshape(-1, 3)
        if r % 10 == 9 or r == rounds - 1:
            show(f"  round {r + 1}: stiffness {lam:.3f}, {ok.mean() * 100:.0f} % of the corners on it, {np.median(dist[ok]) / unit * 1000:.2f} mm off in the middle, {np.percentile(dist[ok], 95) / unit * 1000:.2f} mm at most (95 %)")
    return x, dist / unit, ok


def run(base, name, path, out):
    global JOINTS, PARENT
    import scan
    from mathutils import Vector

    b, mark = np.load(base), json.load(open(os.path.join(os.path.dirname(__file__), "marks.json")))[name]
    v, w, f, tips, Jb = b["v"][:, FLIP], b["w"], b["f"], b["tips"][:, FLIP], b["J"][:, FLIP]
    if "R" in b:
        import rig

        JOINTS = rig.RIG
        PARENT = [JOINTS.index(rig.UP[n]) if rig.UP[n] else -1 for n in JOINTS]
    J = {n: p for n, p in zip(JOINTS, Jb)} | {f"{n}_tip": p for n, p in zip(FINGERS, tips)}
    o = scan.load(path)
    if mark.get("mirror"):
        o.data.transform(scan.Matrix.Diagonal((-1, 1, 1, 1)))
        o.data.flip_normals()
    bvh = scan.tree(o)
    K = {}
    for view in mark["views"]:
        got = scan.find(bvh, mark["views"][view], {n: p[1:] for n, p in mark["picks"].items() if p[0] == view})
        for n, g in got.items():
            if not g:
                raise SystemExit(f"nothing behind {n}")
            K[n] = np.array(g[mark["picks"][n][3] if len(mark["picks"][n]) > 3 else "mid"])
    K |= {n: np.array(p) for n, p in mark.get("at", {}).items()}
    for q in ("ring", "pinky"):
        K[f"{q}_00"] = K["hand"] + (K[f"{q}_01"] - K["hand"]) * 0.33
    if "elbow" in mark:
        K["lowerarm"] = np.array(mark["elbow"])
    K["twist"] = (K["lowerarm"] + K["hand"]) / 2
    # the arm above goes on straight, as on the base
    R, S, size = bones({**J}, {**K, "upperarm": K["lowerarm"] + (K["lowerarm"] - K["hand"])})
    K["upperarm"] = K["lowerarm"] + size * R["lowerarm"] @ (J["upperarm"] - J["lowerarm"])
    x0 = pose(v, w, J, K)
    unit = size
    near = lambda p: (lambda h: (np.array(h[0]), np.array(h[1])))(bvh.find_nearest(Vector(p)))
    print(f"{name}: {len(o.data.vertices)} corners in the scan, one metre is {unit:.3f} there")
    free = None
    if "ends" in mark:  # beyond this share of the forearm (0 wrist, 1 elbow) the scan has nothing
        a = (x0 - K["hand"]) @ (K["lowerarm"] - K["hand"]) / ((K["lowerarm"] - K["hand"]) ** 2).sum()
        free = a > mark["ends"]
    if "thick" in mark:  # a glove: the hand inside is that much slimmer (metres)
        for _ in range(4):
            x0 = x0 + normals(x0, f) * (mark["thick"] / 4 * unit) * (1 if free is None else 1 - free[:, None])
    x, d, ok = wrap(x0, f, near, unit, free, **mark.get("wrap", {}))
    np.savez(out, v=x, start=x0, f=f, w=w, K=np.array([K[n] for n in JOINTS]), names=JOINTS, tips=np.array([K[f"{n}_tip"] for n in FINGERS]), unit=unit, off=d, ok=ok)


if __name__ == "__main__":
    run(*sys.argv[1:5])
