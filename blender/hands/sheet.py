"""
Cuts the arm into a hand and an arm and lays the skin of both out flat, once for all hands and gloves.

    python blender/hands/sheet.py <skin.npz> <out.npz> [picture.png]

The hand: its back and its palm next to each other, fingers up, cut along the sides of the fingers. The back is larger, since that is
what one sees of one's own hands. The arm, from a hand's breadth behind the wrist: a tube, cut along its underside. Straight seams come
from the shortest way over the mesh that stays on the edge between back and palm.
"""
import heapq
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from fit import FLIP, normals  # noqa: E402
from pose import FINGERS, Arm  # noqa: E402
from rig import RIG  # noqa: E402

RING = -0.034  # the hand ends here (metres behind the wrist)
PALM = 0.8  # size of the palm's piece against that of the back
FLAT = {"index": [-1, 4, 6, 4], "middle": [1, 4, 6, 4], "ring": [4, 4, 6, 4], "pinky": [9, 4, 6, 4], "ring_00": -4, "pinky_00": -8, "thumb": [12, 34, 0, 0, 0]}


def around(f):
    """Edges, the faces at each, and the neighbours of every corner."""
    e2f, near = {}, {}
    for i, r in enumerate(f):
        for a in range(4):
            p, q = int(r[a]), int(r[(a + 1) % 4])
            e2f.setdefault((min(p, q), max(p, q)), []).append(i)
            near.setdefault(p, set()).add(q), near.setdefault(q, set()).add(p)
    return e2f, near


def rings(f, e2f, count):
    """The rings of the arm from its open end on, as sets of corners."""
    ring = {p for e, fs in e2f.items() if len(fs) == 1 for p in e}
    seen, out = set(ring), [ring]
    of = {}
    for i, r in enumerate(f):
        for p in r:
            of.setdefault(int(p), []).append(i)
    for _ in range(count):
        ring = {int(p) for q in ring for i in of[q] for p in f[i]} - seen
        seen |= ring
        out.append(ring)
    return out


def way(a, b, near, price, shut=()):
    """The cheapest way over the edges from corner a to corner b."""
    cost, back, todo, shut = {a: 0.0}, {}, [(0.0, a)], set(shut) - {a, b}
    while todo:
        c, p = heapq.heappop(todo)
        if p == b:
            break
        if c > cost[p]:
            continue
        for q in near[p]:
            if q in shut:
                continue
            d = c + price(p, q)
            if d < cost.get(q, 1e9):
                cost[q], back[q] = d, p
                heapq.heappush(todo, (d, q))
    out = [b]
    while out[-1] != a:
        out.append(back[out[-1]])
    return out[::-1]


def cut(A):
    """Seams, and what belongs to the back (1), the palm (0) and the arm (2)."""
    v, f, w = A.v, A.f.astype(int), A.w
    e2f, near = around(f)
    n = normals(v, A.f)
    up = np.einsum("ni,iab->nab", w, A.R)[:, :, 1]
    up /= np.linalg.norm(up, axis=1, keepdims=True)
    if (n * up).sum(1)[v[:, 1] > 0.02].mean() < 0:
        n = -n
    # the thumb's back looks up beside its nail; the seam of its inner side runs where one does not see it from above
    side = np.abs((n * up).sum(1))
    price = lambda p, q: np.linalg.norm(v[p] - v[q]) * (1 + 45 * (0.5 * (side[p] + side[q])) ** 2)
    R = rings(f, e2f, 40)
    at = [np.mean([v[i][2] for i in r]) if r else 9 for r in R]
    k = int(np.argmin([abs(z - RING) for z in at]))
    ring = R[k]
    print(f"the hand ends at ring {k}, {at[k] * 1000:.0f} mm, {len(ring)} corners round")
    edge = lambda s: min(ring, key=lambda i: side[i] * 0.05 - s * v[i][0])
    tip = {}
    for i, q in enumerate(FINGERS):
        j = RIG.index(f"{q}_03")
        s = np.where(w[:, j] > 0.6)[0]
        p = A.tips[i] - 0.003 * A.R[j][:, 1]
        d = A.R[j][:, 2]
        tip[q] = int(s[np.argmin(np.linalg.norm(v[s] - (p + d * 0.012), axis=1) + 0.004 * side[s])])
    stops = [edge(-1)] + [tip[q] for q in FINGERS] + [edge(1)]
    line, used = [], set()
    for a, b in zip(stops, stops[1:]):
        p = way(a, b, near, price, used | (ring - {a, b}))
        line += p[:-1]
        used |= set(p)
    line.append(stops[-1])
    seam = {(min(a, b), max(a, b)) for a, b in zip(line, line[1:])}
    rim = {e for e in e2f if e[0] in ring and e[1] in ring}
    # flood from the middle of the back
    kind = np.full(len(f), -1)
    beyond = np.array([all(int(p) in set().union(*R[: k + 1]) for p in r) for r in f])
    kind[beyond] = 2
    c = v[f].mean(1)
    for start, name in ((np.array([0.0, 0.03, 0.05]), 1), (np.array([0.0, -0.04, 0.05]), 0)):
        s = np.where(kind < 0)[0]
        i = int(s[np.argmin(np.linalg.norm(c[s] - start, axis=1))])
        kind[i], todo = name, [i]
        while todo:
            r = f[todo.pop()]
            for a in range(4):
                e = (min(int(r[a]), int(r[(a + 1) % 4])), max(int(r[a]), int(r[(a + 1) % 4])))
                if e in seam or e in rim:
                    continue
                for j in e2f[e]:
                    if kind[j] < 0:
                        kind[j] = name
                        todo.append(j)
    print("faces: back", (kind == 1).sum(), "palm", (kind == 0).sum(), "arm", (kind == 2).sum(), "nowhere", (kind < 0).sum())
    # the arm's cut: from the ring to the open end along the underside, on the little finger's side
    under = up * -0.8 + np.array([0.6, 0, 0])
    low = lambda i: 1 - n[i] @ (under[i] / np.linalg.norm(under[i]))
    a, b = min(ring, key=low), min(R[0], key=low)
    p = way(a, b, near, lambda p, q: np.linalg.norm(v[p] - v[q]) * (1 + 4 * (low(p) + low(q))), ring - {a})
    seam |= {(min(a, b), max(a, b)) for a, b in zip(p, p[1:])}
    return kind, seam | rim, k, ring


def unfold(A, kind, seam):
    P, Q = A.joints(FLAT)
    v = A.skin(P, Q)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = bpy.data.meshes.new("arm")
    me.from_pydata(v[:, FLIP].tolist(), [], A.f.tolist())
    me.uv_layers.new(name="uv")
    for e in me.edges:
        e.use_seam = tuple(sorted(e.vertices)) in seam
    o = bpy.data.objects.new("arm", me)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method="MINIMUM_STRETCH", iterations=100, margin=0)
    bpy.ops.object.mode_set(mode="OBJECT")
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers[0].data.foreach_get("uv", uv)
    return uv.reshape(-1, 4, 2).astype(np.float64), v


def lay(A, uv, v, kind):
    q = A.f.astype(int)
    P = {n: A.joints(FLAT)[0][RIG.index(n)] for n in RIG}
    area = lambda r: 0.5 * np.linalg.norm(np.cross(v[r[:, 2]] - v[r[:, 0]], v[r[:, 3]] - v[r[:, 1]]), axis=1).sum()
    turn = lambda p: ((p[:, 2, 0] - p[:, 0, 0]) * (p[:, 3, 1] - p[:, 1, 1]) - (p[:, 2, 1] - p[:, 0, 1]) * (p[:, 3, 0] - p[:, 1, 0])) * 0.5
    out, size = np.empty_like(uv), {}
    for piece in (1, 0, 2):
        s = kind == piece
        p, r = uv[s], q[s]
        p = p * np.sqrt(area(r) / abs(turn(p).sum()))
        flat, c = p.reshape(-1, 2), v[r].reshape(-1, 3)
        # upright: the wrist (or the elbow) down, the fingers (or the wrist) up
        low, high = ("hand", "middle_03") if piece < 2 else ("upperarm", "hand")
        g = lambda n: flat[np.argsort(np.linalg.norm(c - P[n], axis=1))[:16]].mean(0)
        t = g(high) - g(low)
        t /= np.linalg.norm(t)
        flat = np.stack([flat @ [t[1], -t[0]], flat @ t], 1)
        if turn(flat.reshape(-1, 4, 2)).sum() < 0:  # as seen from outside, not mirrored
            flat[:, 0] *= -1
        flat -= flat.min(0)
        size[piece] = flat.max(0)
        out[s] = flat.reshape(-1, 4, 2)
        print(f"piece {piece}: {size[piece].round(3)} m")
    gap = 0.012
    # the hand's sheet: back and palm side by side
    k = min((1 - 3 * gap) / (size[1][0] + size[0][0] * PALM), (1 - 2 * gap) / size[1][1])
    out[kind == 1] = out[kind == 1] * k + [gap, gap]
    out[kind == 0] = out[kind == 0] * k * PALM + [1 - gap - size[0][0] * k * PALM, gap]
    # the arm's sheet: as large as it goes both ways
    out[kind == 2] = out[kind == 2] / size[2] * (1 - 2 * gap) + gap
    print(f"a metre of the back is {k:.2f} sheets ({k * 1024:.0f} points of 1024), of the arm {(1 - 2 * gap) / size[2][0]:.2f} round and {(1 - 2 * gap) / size[2][1]:.2f} along")
    return out


if __name__ == "__main__":
    A = Arm(sys.argv[1])
    kind, seam, k, ring = cut(A)
    uv, v = unfold(A, kind, seam)
    uv = lay(A, uv, v, kind)
    np.savez(sys.argv[2], uv=uv, kind=kind, ring=sorted(ring))
    if len(sys.argv) > 3:
        from PIL import Image, ImageDraw

        n = 1000
        im = Image.new("RGB", (n * 2, n), (40, 42, 46))
        g = ImageDraw.Draw(im)
        for r, k in zip(uv, kind):
            g.polygon([((x + (k == 2)) * n, (1 - y) * n) for x, y in r], fill=[(150, 120, 100), (190, 150, 120), (110, 140, 170)][k], outline=(20, 20, 20))
        im.save(sys.argv[3])
