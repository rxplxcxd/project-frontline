"""
Takes a sleeve off a scanned jacket: a tube of its outer cloth from the cuff to above the elbow, laid straight along the arm.

    python blender/hands/sleeve.py <name in marks.json> <scan.gltf> <skin.npz> <out.npz>

From points of the sleeve's middle rays go out all round; where cloth and lining are both met, the outer side counts. The tube is written
twice with the same corners: as it lies in the scan (`v`, for bake.py) and on a straight arm (`arm`: the wrist is the origin, +z towards the
hand, +y the side of its back), where it stands off the skin everywhere. Its open end turns inwards, so that one looks into cloth and
not through it.
"""
import json
import os
import sys

import numpy as np
from scipy.ndimage import gaussian_filter, median_filter

sys.path.insert(0, os.path.dirname(__file__))

ROUND, ALONG, INNER = 40, 46, 4  # corners round, rings along, rings of the turned-in end
FORE, MORE = 0.262, 0.15  # how long the tube is below and above the elbow (metres)
SHARE = 0.76  # so much of the sheet is for the part below the elbow
LINING = 0.05  # and so much for the turned-in end


def outer(bvh, p, d, far):
    """Where a ray from inside the sleeve leaves it for good."""
    from mathutils import Vector

    best, at, o = None, Vector(p), Vector(p)
    for _ in range(12):
        hit = bvh.ray_cast(at, Vector(d), far - (at - o).length)
        if hit[0] is None:
            break
        r = (hit[0] - o).length
        if hit[1] @ Vector(d) > 0.05 and (best is None or r - best < 0.2 * best):
            best = r
        elif best is not None and r - best > 0.2 * best:  # what lies further out is the jacket's body
            break
        at = hit[0] + Vector(d) * far * 1e-4
    return best


def straight(path):
    """The bare arm stretched out: elbow, wrist and all joint frames in line; also how long forearm and upper arm are."""
    from pose import Arm
    from rig import RIG

    A = Arm(path)
    t = A.turns({})
    for n in ("lowerarm", "twist", "hand"):
        t[RIG.index(n)] = np.eye(3)
    A.turns = lambda pose: t
    P, Q = A.joints({})
    h, l, u = (RIG.index(n) for n in ("hand", "lowerarm", "upperarm"))
    v = (A.skin(P, Q) - P[h]) @ Q[l]
    return v, A.f, np.linalg.norm(P[h] - P[l]), np.linalg.norm(P[l] - P[u])


def run(name, path, skin, out):
    import scan

    m = json.load(open(os.path.join(os.path.dirname(__file__), "marks.json")))[name]
    unit = m["metre"]
    o = scan.load(path)
    if m.get("mirror"):
        o.data.transform(scan.Matrix.Diagonal((-1, 1, 1, 1)))
        o.data.flip_normals()
    bvh = scan.tree(o)
    line = np.array(m["middle"], float)  # from the cuff upwards
    long = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    s = np.r_[np.linspace(0, FORE, 31), FORE + np.linspace(0, MORE, ALONG - 31 + 1)[1:]] * unit + m.get("edge", 0.0) * unit
    P = np.stack([np.interp(s, long, line[:, k]) for k in range(3)], 1)
    if s[-1] > long[-1]:
        d = (line[-1] - line[-2]) / np.linalg.norm(line[-1] - line[-2])
        P += np.maximum(0, s - long[-1])[:, None] * d
    side = np.array(m["outside"], float)
    phi = np.arange(ROUND) / ROUND * 2 * np.pi + np.pi  # the seam of the sheet runs along the palm's side
    for turn in range(4):
        T = np.gradient(P, axis=0)
        T = np.stack([gaussian_filter(T[:, k], 2.5, mode="nearest") for k in range(3)], 1)
        a = -T / np.linalg.norm(T, axis=1, keepdims=True)  # towards the hand
        y = side - a * (a @ side)[:, None]
        y /= np.linalg.norm(y, axis=1, keepdims=True)
        x = np.cross(a, y)
        D = np.cos(phi)[None, :, None] * y[:, None] + np.sin(phi)[None, :, None] * x[:, None]
        r = np.array([[outer(bvh, P[i], D[i, k], m.get("far", 0.13) * unit) or np.nan for k in range(ROUND)] for i in range(len(P))])
        lost = np.isnan(r).mean()
        # gaps from their neighbours, strays out
        for _ in range(40):
            if not np.isnan(r).any():
                break
            q = np.pad(r, ((1, 1), (0, 0)), mode="edge")
            q = np.concatenate([q[:, -1:], q, q[:, :1]], 1)
            near = np.nanmean(np.stack([q[:-2, 1:-1], q[2:, 1:-1], q[1:-1, :-2], q[1:-1, 2:]]), 0)
            r = np.where(np.isnan(r), near, r)
        calm = median_filter(np.concatenate([r[:, -4:], r, r[:, :4]], 1), (5, 5), mode="nearest")[:, 4:-4]
        r = np.where(np.abs(r - calm) > 0.18 * calm, calm, r)
        C = P + (r[..., None] * D).mean(1)
        if turn < 3:
            C = np.stack([gaussian_filter(C[:, k], 1.5, mode="nearest") for k in range(3)], 1)
            P = P + (C - P) - a * ((C - P) * a).sum(1)[:, None]
    print(f"{name}: {lost * 100:.1f} % of the rays met nothing; round the cuff {2 * np.pi * r[1].mean() / unit * 100:.1f} cm, at the elbow {2 * np.pi * r[30].mean() / unit * 100:.1f} cm")
    r = gaussian_filter(r, m.get("smooth", 0.7), mode=("nearest", "wrap"))
    outside = P[:, None] + r[..., None] * D
    # --- straight on the arm
    z = m.get("start", 0.012) - (s - s[0]) / unit
    rr = r / unit * m.get("wide", 1.0)
    v0, f0, fore, upper = straight(skin)
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree

    body = BVHTree.FromPolygons(v0.tolist(), f0.tolist())
    mid = np.zeros((len(z), 2))
    for i, h in enumerate(z):
        hits = [body.ray_cast(Vector((0, 0, h)), Vector((np.sin(p), np.cos(p), 0)), 0.2)[0] for p in phi]
        hits = np.array([[q.x, q.y] for q in hits if q is not None])
        if len(hits) > ROUND // 2:
            mid[i] = hits.mean(0)
        elif i:
            mid[i] = mid[i - 1]
    mid = np.stack([gaussian_filter(mid[:, k], 3, mode="nearest") for k in range(2)], 1)
    skin_at = np.zeros_like(rr)
    for i, h in enumerate(z):
        for k, p in enumerate(phi):
            q = body.ray_cast(Vector((mid[i, 0], mid[i, 1], h)), Vector((np.sin(p), np.cos(p), 0)), 0.2)[0]
            if q is not None:
                skin_at[i, k] = (q - Vector((mid[i, 0], mid[i, 1], h))).length
    for much in (0.006, 0.0045, 0.0035):
        rr = gaussian_filter(np.maximum(rr, skin_at + much), 0.45, mode=("nearest", "wrap"))
    rr = np.maximum(rr, skin_at + 0.003)
    on = np.stack([mid[:, None, 0] + rr * np.sin(phi), mid[:, None, 1] + rr * np.cos(phi), np.repeat(z[:, None], ROUND, 1)], 2)
    # --- the turned-in end
    fold = [(0.0015, 0.0012), (0.004, 0.004), (0.006, 0.016), (0.0075, 0.034)][:INNER]
    ins, on_in = [], []
    for thin, up in reversed(fold):
        ins.append(P[0] + (r[0] - thin * unit)[:, None] * D[0] - a[0] * up * unit)
        q = np.maximum(rr[0] - thin, 0.026)
        on_in.append(np.stack([mid[0, 0] + q * np.sin(phi), mid[0, 1] + q * np.cos(phi), np.full(ROUND, z[0] - up)], 1))
    V, A = np.concatenate([np.array(ins), outside]), np.concatenate([np.array(on_in), on])
    n = len(V)
    at = lambda i, k: i * ROUND + k % ROUND
    f = np.array([[at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)] for i in range(n - 1) for k in range(ROUND)])
    # looked at from outside the corners run the same way round as those of the skin
    h = np.r_[np.linspace(0, LINING * 0.8, INNER), LINING + (1 - LINING) * np.where(s - s[0] <= FORE * unit, SHARE * (s - s[0]) / (FORE * unit), SHARE + (1 - SHARE) * ((s - s[0]) / unit - FORE) / MORE)]
    gap = 0.004
    u = lambda k: gap + (1 - 2 * gap) * k / ROUND
    uv = np.array([[[u(k), 1 - h[i]], [u(k + 1), 1 - h[i]], [u(k + 1), 1 - h[i + 1]], [u(k), 1 - h[i + 1]]] for i in range(n - 1) for k in range(ROUND)])
    V, A = V.reshape(-1, 3), A.reshape(-1, 3)
    # away from the middle: the corners' order that the scan's own handedness asks for
    c = np.cross(V[f[:, 1]] - V[f[:, 0]], V[f[:, 2]] - V[f[:, 0]])
    far = (c * (V[f].mean(1) - np.repeat(np.concatenate([np.repeat(P[:1], INNER, 0), P]), ROUND, 0)[f].mean(1))).sum(1)[INNER * ROUND :]
    if far.mean() < 0:
        f, uv = f[:, ::-1], uv[:, ::-1]
    inner = np.repeat(np.arange(n - 1) < INNER, ROUND)
    np.savez(out, v=V, f=f, uv=uv, kind=np.full(len(f), 2), inner=inner, unit=unit, arm=A, fore=fore, upper=upper, ring=np.repeat(np.arange(n), ROUND))
    print(len(V), "corners", len(f), "faces; it stands", np.round((rr[:31].min() * 1000, rr[:31].max() * 1000)), "mm off the arm's middle")


if __name__ == "__main__":
    run(*sys.argv[1:5])
