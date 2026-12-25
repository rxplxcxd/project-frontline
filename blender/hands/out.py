"""
Writes hands, gloves and sleeves as plain models for tools/pack-hands.mjs.

    python blender/hands/out.py <skin.npz> <out folder> <name>=<hand.npz | sleeve.npz> ...

A hand file holds the meshes "hand" and "arm" (the bare forearm), a sleeve file the mesh "sleeve". All hang on the same joints
(rig.py), but each has its own resting place, since each is a scan of its own; the game only needs where the joints go.

The files are right-handed like every glTF: x is turned round against the game's axes. Read as it stands, in the game's left-handed
world, such a file shows a left arm; the right one is the same behind a mirror (engine/hands).
"""
import json
import os
import struct
import sys

import numpy as np
from scipy.spatial.transform import Rotation

sys.path.insert(0, os.path.dirname(__file__))
from fit import normals  # noqa: E402
from rig import RIG  # noqa: E402

FLIP = np.array([-1.0, 1.0, 1.0])
ramp = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def corners(v, n, w, f, uv):
    """One corner for every place on the sheet, triangles that face outwards."""
    key = np.concatenate([f.reshape(-1, 1).astype(float), np.round(uv.reshape(-1, 2), 6)], 1)
    _, first, at = np.unique(key, axis=0, return_index=True, return_inverse=True)
    i, t = f.ravel()[first], uv.reshape(-1, 2)[first]
    q = at.reshape(-1, 4)
    tri = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    p, m = v[i] * FLIP, n[i] * FLIP
    out = (np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]]) * m[tri].sum(1)).sum(1)
    if np.sum(out) < 0:
        tri = tri[:, ::-1]
    k = np.argsort(-w[i], axis=1)[:, :4]
    share = np.take_along_axis(w[i], k, 1)
    return {"POSITION": p, "NORMAL": m, "TEXCOORD_0": np.stack([t[:, 0], 1 - t[:, 1]], 1), "JOINTS_0": k, "WEIGHTS_0": share / share.sum(1, keepdims=True)}, tri


def write(path, pieces, J, R):
    """`pieces`: name -> (attributes, triangles). `J`, `R`: where the joints rest in the game's axes."""
    blob, views, acc = bytearray(), [], []

    def put(a, comp, kind, target=None, norm=False, mm=False):
        a = np.ascontiguousarray(a)
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": a.nbytes, **({"target": target} if target else {})})
        acc.append({"bufferView": len(views) - 1, "componentType": comp, "count": len(a), "type": kind, **({"normalized": True} if norm else {}), **({"min": a.min(0).tolist(), "max": a.max(0).tolist()} if mm else {})})
        blob.extend(a.tobytes())
        return len(acc) - 1

    S = np.diag(FLIP)
    nodes, binds = [], []
    for n, j, r in zip(RIG, J, R):
        q = Rotation.from_matrix(S @ r @ S)
        M = np.eye(4)
        M[:3, :3], M[:3, 3] = q.as_matrix(), j * FLIP
        nodes.append({"name": n, "translation": (j * FLIP).tolist(), "rotation": q.as_quat().tolist()})
        binds.append(np.linalg.inv(M).T.astype("<f4"))
    nodes.append({"name": "joints", "children": list(range(len(RIG)))})
    meshes, tops = [], [len(RIG)]
    for name, (a, tri) in pieces.items():
        attr = {
            "POSITION": put(a["POSITION"].astype("<f4"), 5126, "VEC3", 34962, mm=True), "NORMAL": put(a["NORMAL"].astype("<f4"), 5126, "VEC3", 34962),
            "TEXCOORD_0": put(a["TEXCOORD_0"].astype("<f4"), 5126, "VEC2", 34962), "JOINTS_0": put(a["JOINTS_0"].astype("<u2"), 5123, "VEC4", 34962),
            "WEIGHTS_0": put(a["WEIGHTS_0"].astype("<f4"), 5126, "VEC4", 34962),
        }
        meshes.append({"name": name, "primitives": [{"attributes": attr, "indices": put(tri.astype("<u4").ravel(), 5125, "SCALAR", 34963)}]})
        nodes.append({"name": name, "mesh": len(meshes) - 1, "skin": 0})
        tops.append(len(nodes) - 1)
    doc = {
        "asset": {"version": "2.0", "generator": "project-frontline blender/hands/out.py"}, "scene": 0, "scenes": [{"nodes": tops}], "nodes": nodes, "meshes": meshes,
        "skins": [{"joints": list(range(len(RIG))), "inverseBindMatrices": put(np.array(binds).reshape(-1, 16), 5126, "MAT4")}],
        "accessors": acc, "bufferViews": views, "buffers": [{"byteLength": 0}],
    }
    while len(blob) % 4:
        blob.append(0)
    doc["buffers"][0]["byteLength"] = len(blob)
    js = json.dumps(doc).encode()
    js += b" " * (-len(js) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(blob)))
        f.write(struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(blob), 0x004E4942) + bytes(blob))


def sleeve(d, like):
    """A sleeve lies on a straight arm: turning the hand turns its end, bending the elbow bends its middle."""
    fore, upper = float(np.linalg.norm(like["J"][3] - like["J"][1])), float(np.linalg.norm(like["J"][1] - like["J"][0]))
    J = np.zeros((len(RIG), 3))
    J[RIG.index("twist"), 2], J[RIG.index("lowerarm"), 2], J[RIG.index("upperarm"), 2] = -fore / 2, -fore, -fore - upper
    z, w = d["arm"][:, 2], np.zeros((len(d["arm"]), len(RIG)))
    up = 1 - ramp(-fore - 0.055, -fore + 0.045, z)
    # the cuff turns nearly as far as the hand, but it does not bend with it
    turn = ramp(-fore + 0.03, -0.02, z)
    w[:, RIG.index("upperarm")] = up
    w[:, RIG.index("lowerarm")] = (1 - up) * (1 - turn)
    w[:, RIG.index("twist")] = (1 - up) * turn
    return d["arm"], w, J, np.repeat(np.eye(3)[None], len(RIG), 0)


def run(skin, out, jobs):
    like = np.load(skin)
    os.makedirs(out, exist_ok=True)
    for job in jobs:
        name, path = job.split("=")
        d = np.load(path)
        f, uv, kind = d["f"].astype(int), d["uv"], d["kind"]
        if "arm" in d:
            v, w, J, R = sleeve(d, like)
            parts = {"sleeve": np.ones(len(f), bool)}
        else:
            v, w, J, R = d["v"], d["w"].copy(), d["J"], d["R"]
            parts = {"hand": kind < 2, "arm": kind == 2}
        # in the game's left-handed axes the corners run the other way round
        n = -normals(v, f)
        pieces = {}
        for p, on in parts.items():
            pieces[p] = corners(v, n, w, f[on], uv[on])
        write(os.path.join(out, f"{name}.glb"), pieces, J, R)
        print(name, {p: (len(a["POSITION"]), len(t)) for p, (a, t) in pieces.items()}, "corners and triangles")


if __name__ == "__main__":
    run(sys.argv[1], sys.argv[2], sys.argv[3:])
