"""
Four faces out of every one, laid on to the scan once more: round finger tips, and a relief that starts from the true shape.

    python blender/hands/fine.py <skin.npz> <sheet.npz> <fit.npz> <name in marks.json> <scan.gltf> <out.npz>

Corners, weights and sheet are the same for all scans, so all hands and gloves share one skeleton and one layout.
"""
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from fit import edges, wrap  # noqa: E402


def split(f):
    """Which corners the new ones lie between: the old ones, the middles of the edges, the middles of the faces."""
    E = edges(f)
    at = {tuple(e): len(range(int(f.max()) + 1)) + i for i, e in enumerate(E.tolist())}
    n, m = int(f.max()) + 1, len(E)
    q = np.empty((len(f), 4, 4), int)
    for i, r in enumerate(f.astype(int)):
        mid = [at[tuple(sorted((int(r[a]), int(r[(a + 1) % 4]))))] for a in range(4)]
        for a in range(4):
            q[i, a] = (r[a], mid[a], n + m + i, mid[(a + 3) % 4])
    return E, q.reshape(-1, 4)


def mean(x, f, E):
    """Values of corners, carried on to the new corners in a straight line."""
    return np.concatenate([x, x[E].mean(1), x[f.astype(int)].mean(1)])


def smooth(v, f, E):
    """Places by Catmull and Clark: the shape gets rounder, not only denser."""
    f = f.astype(int)
    n = len(v)
    F = v[f].mean(1)
    count = np.zeros(len(E))
    at = {tuple(e): i for i, e in enumerate(E.tolist())}
    es = np.zeros_like(v, shape=(len(E), 3))
    for i, r in enumerate(f):
        for a in range(4):
            k = at[tuple(sorted((int(r[a]), int(r[(a + 1) % 4]))))]
            es[k] += F[i]
            count[k] += 1
    mid = v[E].mean(1)
    edge = np.where((count == 2)[:, None], (mid * 2 + es) / 4, mid)
    val = np.bincount(E.ravel(), minlength=n).astype(float)
    fs, fc, ms = np.zeros_like(v), np.zeros(n), np.zeros_like(v)
    for a in range(4):
        np.add.at(fs, f[:, a], F)
        np.add.at(fc, f[:, a], 1)
    for a in range(2):
        np.add.at(ms, E[:, a], mid)
    k = val[:, None]
    out = (fs / fc[:, None] + 2 * ms / k + (k - 3) * v) / k
    rim = np.unique(E[count == 1])
    out[rim] = v[rim]
    return np.concatenate([out, edge, F])


if __name__ == "__main__":
    skin, sheet, fit = (np.load(p) for p in sys.argv[1:4])
    import scan
    from mathutils import Vector

    mark = json.load(open(os.path.join(os.path.dirname(__file__), "marks.json")))[sys.argv[4]]
    f = skin["f"]
    E, q = split(f)
    w = mean(skin["w"], f, E)
    k = np.argsort(-w, axis=1)[:, :4]
    keep = np.zeros_like(w)
    np.put_along_axis(keep, k, np.take_along_axis(w, k, 1), 1)
    w = keep / keep.sum(1, keepdims=True)
    # the sheet, corner by corner of every face
    u = sheet["uv"]
    uv = np.empty((len(f), 4, 4, 2))
    for a in range(4):
        b, d = (a + 1) % 4, (a + 3) % 4
        uv[:, a, 0], uv[:, a, 1], uv[:, a, 2], uv[:, a, 3] = u[:, a], (u[:, a] + u[:, b]) / 2, u.mean(1), (u[:, a] + u[:, d]) / 2
    x = smooth(fit["v"], f, E)
    o = scan.load(sys.argv[5])
    if mark.get("mirror"):
        o.data.transform(scan.Matrix.Diagonal((-1, 1, 1, 1)))
        o.data.flip_normals()
    bvh = scan.tree(o)
    near = lambda p: (lambda h: (np.array(h[0]), np.array(h[1])))(bvh.find_nearest(Vector(p)))
    free = None
    K = dict(zip(fit["names"].tolist(), fit["K"]))
    if "ends" in mark:
        d = K["lowerarm"] - K["hand"]
        free = (x - K["hand"]) @ d / (d @ d) > mark["ends"]
    x, off, ok = wrap(x, q, near, float(fit["unit"]), free, rounds=24, stiff=0.8, soft=0.015, reach=0.006)
    np.savez(sys.argv[6], v=x, f=q, w=w, uv=uv.reshape(-1, 4, 2), kind=np.repeat(sheet["kind"], 4), unit=fit["unit"], ok=ok, off=off, K=fit["K"], names=fit["names"], tips=fit["tips"])
    print(len(x), "corners", len(q), "faces")
