"""
Makes the game's people: figures of the Microsoft Rocketbox library (MIT), cleaned of every real flag, name and badge, dressed
in the colours of the game's factions with its own patches, on the game's own skeleton.

    python blender/people/build.py [--out dir] [--size 2048] [--draft] [faction/n ...]

Writes per look a plain GLB (mesh, skin, resting pose) and its pictures as PNG; tools/pack-people.mjs makes the shipped files.
"""
import argparse
import json
import os
import struct
import sys
import time

import bpy  # noqa: F401  (before mathutils)
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import atlas  # noqa: E402
import cast  # noqa: E402
import cloth  # noqa: E402
import rig  # noqa: E402
import source  # noqa: E402

#: how rough a stuff is where its shine is the usual one, how much its shine map changes that, and the least it gets
STUFF = {
    "cloth": (0.88, 1.1, 0.5), "nylon": (0.72, 1.3, 0.38), "shell": (0.66, 1.2, 0.4), "leather": (0.55, 1.6, 0.28), "rubber": (0.62, 1.2, 0.35),
    "skin": (0.60, 1.2, 0.48), "hair": (0.62, 1.4, 0.42), "plastic": (0.46, 1.2, 0.2), "metal": (0.38, 0.7, 0.18), "glass": (0.07, 0.0, 0.05),
    "eye": (0.14, 0.0, 0.1), "paint": (0.33, 0.6, 0.18), "band": (0.42, 0.4, 0.3),
}
#: where the eyes of a standing figure shall be: the middle of the ball a head shot has to hit (packages/game-core/src/combat.ts)
EYES = 1.632


class Look:
    """One figure on the bench: its pages and pieces, and the tools to work on them."""

    def __init__(self, spec, size, draft):
        self.size, self.draft = size, draft
        figs = []
        for who, take in spec["parts"]:
            f = source.Figure(who)
            if "shape" in spec:
                spec["shape"](f)
            f.piece, f.names = atlas.pieces(f)
            f.open = atlas.openness(f, 24 if draft else 48)
            keep = np.ones(len(f.tri), bool)
            for i, (p, k) in enumerate(f.names):
                t = f.piece == i
                want = take is None or (p in take and (take[p] is None or (k in take[p] if not isinstance(take[p], dict) else k not in take[p]["not"])))
                if not want or ((f.open * f.area)[t].sum() < 0.012 * f.area[t].sum() and p != "head_") :
                    keep[t] = False
            # hair and lashes come twice, once for each side: the material shows both sides of one
            page = np.array([p for p, _ in f.names])[f.piece]
            sheer = np.flatnonzero(keep & (page == "opacity"))
            if len(sheer):
                spot = np.sort(np.round(f.co[f.tri[sheer]] * 5e3).astype(np.int64) @ [1, 1 << 20, 1 << 40], axis=1)
                _, first = np.unique(spot, axis=0, return_index=True)
                keep[np.setdiff1d(sheer, sheer[first])] = False
            # single triangles that see nothing at all, inside of what stays
            keep &= ~((f.open <= 0) & self.buried(f))
            f.keep = keep
            figs.append(f)
        self.figs = figs
        base = figs[0]
        eye = (base.joints["eye_l"] + base.joints["eye_r"])[1] / 2
        self.scale = EYES / eye
        self.pages = {}
        for n, f in enumerate(figs):
            for p in sorted(set(f.page[f.keep])):
                t = f.keep & (f.page == p)
                pc = np.array([k for _, k in f.names])[f.piece[t]]
                c = f.picture(p, "color")
                pg = cloth.Page(p, c if c is not None else np.full((256, 256, 3), 0.2, np.float32), f.picture(p, "normal"), f.picture(p, "specular"), f.uv[t], pc)
                pg.stuff = np.full(max(pg.lab.max(), pc.max()) + 1, "skin" if p == "head" else "hair" if p == "opacity" else "nylon" if p == "equipment" else "cloth", object)
                pg.areas = []
                for i in np.unique(pc):
                    own = f.tri[t][pc == i].ravel()
                    if sum(f.w[v].get("eye_l", 0) + f.w[v].get("eye_r", 0) for v in own) > 0.8 * len(own):
                        pg.stuff[i] = "eye"
                self.pages[(n, p)] = pg
        self.worths = {}

    @staticmethod
    def buried(f):
        # a triangle goes only when its neighbours see nothing either
        dark = np.zeros(len(f.co), np.int32) + 1
        np.minimum.at(dark, f.tri.ravel(), np.repeat((f.open <= 0).astype(np.int32), 3))
        return dark[f.tri].min(1) > 0

    def page(self, p, n=None):
        if n is None:
            n = next(i for i, q in self.pages if q == p)
        return self.pages[(n, p)]

    def has(self, p):
        return any(q == p for _, q in self.pages)

    def stuff(self, p, kind, pieces=None, n=None):
        s = self.page(p, n).stuff
        for i in range(len(s)) if pieces is None else [i for i in pieces if i < len(s)]:
            s[i] = kind

    def area(self, p, kind, mask, n=None):
        """Another stuff inside of a piece: a knitted cap that is drawn on the head."""
        self.page(p, n).areas.append((kind, np.asarray(mask, np.float32)))

    def worth(self, p, k, pieces=None, n=None):
        if n is None:
            n = next(i for i, q in self.pages if q == p)
        for i in range(400) if pieces is None else pieces:
            self.worths[(n, p, i)] = k

    def surfaces(self):
        """Roughness and metal of every page from its shine and what its pieces are made of."""
        for pg in self.pages.values():
            pg.rough = np.empty(pg.lab.shape, np.float32)
            for kind in set(pg.stuff[np.unique(pg.lab)]):
                m = pg.on([i for i, s in enumerate(pg.stuff) if s == kind])
                base, gain, least = STUFF[kind]
                mid = np.median(pg.shine[m & pg.inside]) if (m & pg.inside).any() else 0.08
                pg.rough[m] = np.clip(base - gain * (pg.shine[m] - mid), least, 0.97)
                if kind == "metal":
                    pg.metal[m] = 1
                elif kind in ("nylon", "leather", "plastic"):
                    c = atlas.srgb(pg.colour[m])
                    grey = 1 - cloth.step(c.max(-1) - c.min(-1), 0.05, 0.14)
                    pg.metal[m] = cloth.step(pg.shine[m], 0.36, 0.5) * grey
                    pg.rough[m] += (0.36 - pg.rough[m]) * pg.metal[m]
            for kind, a in pg.areas:
                base, gain, least = STUFF[kind]
                q = (a > 0.5) & pg.inside
                mid = np.median(pg.shine[q]) if q.any() else 0.08
                pg.rough += (np.clip(base - gain * (pg.shine - mid), least, 0.97) - pg.rough) * a

    # ------------------------------------------------------------------------------------------------ one mesh, one picture
    def join(self):
        co, tri, nor, uv, page, piece, area, w, o = [], [], [], [], [], [], [], [], 0
        self.kinds = []
        for n, f in enumerate(self.figs):
            k = f.keep
            co.append(f.co * self.scale)
            tri.append(f.tri[k] + o)
            o += len(f.co)
            nor.append(f.nor[k])
            uv.append(f.uv[k] % 1.00001)
            page += [f"{n}:{p}" for p in f.page[k]]
            piece.append(f.piece[k] + (max(x.max() for x in piece) + 1 if piece else 0))
            area.append(f.area[k] * self.scale ** 2)
            w += f.w

        class Joined:
            pass

        j = Joined()
        j.co, j.tri, j.nor, j.uv = np.concatenate(co), np.concatenate(tri), np.concatenate(nor), np.concatenate(uv)
        j.page, j.area, j.w = np.array(page), np.concatenate(area), w
        _, j.piece = np.unique(np.concatenate(piece), return_inverse=True)
        j.names = [None] * (j.piece.max() + 1)
        a = 0
        for n, f in enumerate(self.figs):
            m = int(f.keep.sum())
            for q, i in zip(j.piece[a:a + m], f.piece[f.keep]):
                j.names[q] = (n, *f.names[i])
            a += m
        base = self.figs[0]
        base.co, keep_co = base.co * self.scale, base.co
        base.joints, keep_j = {k: v * self.scale for k, v in base.joints.items()}, base.joints
        j.bind = rig.bind(base)
        base.co, base.joints = keep_co, keep_j
        return j

    def dress(self, out, name):
        t0 = time.time()
        j = self.join()
        worth = np.ones(len(j.names))
        for i, (n, p, k) in enumerate(j.names):
            kind = self.pages[(n, p)].stuff[k]
            v = {"skin": 1.25, "eye": 1.3, "glass": 0.5, "hair": 0.8}.get(kind, 1.0)
            if p == "head" and k == 0 and kind == "skin":
                v = 1.75
            worth[i] = self.worths.get((n, p, k), v)
        uv, density = atlas.lay_out(j, j.piece, worth, self.size, 5 if self.size >= 2048 else 4)
        carry = atlas.Carry(j, uv, self.size, 1 if self.draft else 2)
        at = lambda key: self.pages[(int(key.split(":")[0]), key.split(":", 1)[1])]
        colour = carry.colour(lambda p: at(p).colour)
        normal = carry.normal(lambda p: at(p).normal * 0.5 + 0.5)
        rm = carry.colour(lambda p: np.stack([at(p).rough, at(p).metal, at(p).rough], -1))
        alpha = carry.colour(lambda p: at(p).alpha if at(p).alpha is not None else np.ones(at(p).lab.shape, np.float32), 1)[..., 0]
        sheer = np.array([self.pages[(n, p)].alpha is not None for n, p, _ in j.names])
        kind = np.array([self.pages[(n, p)].stuff[k] for n, p, k in j.names])
        part = np.where(sheer[j.piece] & (kind[j.piece] == "hair"), 1, np.where(sheer[j.piece] & (kind[j.piece] == "glass"), 2, 0))
        mesh = weld(j, uv, part)
        ao = shade(mesh, self.size // 2, 8 if self.draft else 48)
        orm = np.stack([ao, rm[..., 0], rm[..., 1]], -1)
        os.makedirs(out, exist_ok=True)
        stem = os.path.join(out, name)
        rgba = np.concatenate([atlas.srgb(colour), alpha[..., None]], -1) if (part == 1).any() or (part == 2).any() else atlas.srgb(colour)
        for k, im in (("colour", rgba), ("normal", normal), ("orm", orm)):
            Image.fromarray(np.uint8(np.clip(im, 0, 1) * 255 + 0.5)).save(f"{stem}_{k}.png", compress_level=1)
        write_glb(f"{stem}.glb", mesh, j.bind)
        print(f"  {name}: {len(mesh['index'][0]) // 3} + {len(mesh['index'][1]) // 3} + {len(mesh['index'][2]) // 3} triangles, {len(mesh['pos'])} corners, "
              f"{density:.0f} px/m, {carry.cover.astype(bool).mean() * 100:.0f} % of the picture used, {time.time() - t0:.0f} s")
        return mesh


def weld(j, uv, part):
    """Corners that agree in everything become one; the parts (cloth, hair, glass) as index lists over the same corners."""
    n = len(j.tri)
    v = j.tri.reshape(-1)
    names = list(j.bind)
    col = {k: i for i, k in enumerate(names)}
    W = np.zeros((len(j.co), 4), np.float32)
    J = np.zeros((len(j.co), 4), np.uint8)
    for i in np.unique(v):
        top = sorted(j.w[i].items(), key=lambda kv: -kv[1])[:4]
        s = sum(x for _, x in top) or 1
        for q, (k, x) in enumerate(top):
            J[i, q], W[i, q] = col[k], x / s
    q = np.c_[v, np.round(j.nor.reshape(-1, 3) * 400), np.round(uv.reshape(-1, 2) * 65536), np.repeat(part, 3)].astype(np.int64)
    _, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(n, 3)
    return {
        "pos": j.co[v[first]].astype(np.float32), "nor": j.nor.reshape(-1, 3)[first].astype(np.float32), "uv": uv.reshape(-1, 2)[first].astype(np.float32),
        "joints": J[v[first]], "weights": W[v[first]], "index": [inv[part == k].reshape(-1) for k in (0, 1, 2)], "names": names,
    }


def shade(mesh, size, samples, reach=0.16):
    """Occlusion inside a hand's breadth, baked with Cycles into the new layout. 0..1, at twice the size asked for."""
    sc = bpy.context.scene
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    idx = np.concatenate([mesh["index"][0], mesh["index"][1]]).reshape(-1, 3)
    me = bpy.data.meshes.new("figure")
    p = mesh["pos"]
    me.from_pydata([tuple(v) for v in np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1)], [], [tuple(int(i) for i in t) for t in idx])
    lay = me.uv_layers.new(name="UVMap")
    lay.data.foreach_set("uv", mesh["uv"][idx.reshape(-1)].ravel())
    me.shade_smooth()
    ob = bpy.data.objects.new("figure", me)
    sc.collection.objects.link(ob)
    m = bpy.data.materials.new("ao")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out, em, ao, tex = (nt.nodes.new(k) for k in ("ShaderNodeOutputMaterial", "ShaderNodeEmission", "ShaderNodeAmbientOcclusion", "ShaderNodeTexImage"))
    ao.inputs["Distance"].default_value = reach
    ao.samples = 8
    nt.links.new(ao.outputs["AO"], em.inputs["Color"])
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    im = bpy.data.images.new("ao", size, size, float_buffer=True)
    im.colorspace_settings.name = "Non-Color"
    tex.image = im
    nt.nodes.active = tex
    me.materials.append(m)
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = max(1, samples // 8)
    sc.cycles.use_denoising = False
    sc.render.bake.margin = 6
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type="EMIT")
    a = np.empty(size * size * 4, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(size, size, 4)[::-1, :, 0]
    from scipy.ndimage import gaussian_filter
    a = gaussian_filter(a, 0.8)
    return np.asarray(Image.fromarray(a).resize((size * 2, size * 2), Image.BICUBIC))


def write_glb(path, mesh, bind):
    names = mesh["names"]
    pose = rig.rest(bind)
    blob, views, acc = bytearray(), [], []

    def put(a, comp, kind, target=None, norm=False, mm=False):
        while len(blob) % 4:
            blob.append(0)
        d = a.tobytes()
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(d), **({"target": target} if target else {})})
        blob.extend(d)
        acc.append({"bufferView": len(views) - 1, "componentType": comp, "count": len(a) if kind != "SCALAR" else a.size, "type": kind, **({"normalized": True} if norm else {}),
                    **({"min": a.min(0).tolist(), "max": a.max(0).tolist()} if mm else {})})
        return len(acc) - 1

    at = {
        "POSITION": put(mesh["pos"], 5126, "VEC3", 34962, mm=True), "NORMAL": put(mesh["nor"], 5126, "VEC3", 34962), "TEXCOORD_0": put(np.stack([mesh["uv"][:, 0], 1 - mesh["uv"][:, 1]], 1), 5126, "VEC2", 34962),
        "JOINTS_0": put(mesh["joints"], 5121, "VEC4", 34962), "WEIGHTS_0": put(mesh["weights"], 5126, "VEC4", 34962),
    }
    inv = []
    for n in names:
        _, pos, B, _ = bind[n]
        m = np.eye(4)
        m[:3, :3], m[:3, 3] = B, pos
        inv.append(np.linalg.inv(m).T.ravel())
    ibm = put(np.array(inv, np.float32).reshape(-1, 16), 5126, "MAT4")
    nodes, order = [], {n: i for i, n in enumerate(names)}
    for n in names:
        p, t, q = pose[n]
        nodes.append({"name": n, "translation": [float(x) for x in t], "rotation": [float(x) for x in q]})
    for n in names:
        p = pose[n][0]
        if p is not None:
            nodes[order[p]].setdefault("children", []).append(order[n])
    meshes, tops, mats = [], [order[n] for n in names if pose[n][0] is None], []
    for k, (idx, nm) in enumerate(zip(mesh["index"], ("body", "hair", "glass"))):
        if not len(idx):
            continue
        mats.append({"name": f"mat_{nm}", "pbrMetallicRoughness": {}, "doubleSided": nm != "body", **({"alphaMode": "MASK", "alphaCutoff": 0.42} if nm == "hair" else {"alphaMode": "BLEND"} if nm == "glass" else {})})
        meshes.append({"name": nm, "primitives": [{"attributes": at, "indices": put(idx.astype(np.uint16 if idx.max() < 65535 else np.uint32), 5123 if idx.max() < 65535 else 5125, "SCALAR", 34963), "material": len(mats) - 1}]})
        nodes.append({"name": nm, "mesh": len(meshes) - 1, "skin": 0})
        tops.append(len(nodes) - 1)
    doc = {"asset": {"version": "2.0", "generator": "project-frontline blender/people"}, "scene": 0, "scenes": [{"nodes": tops}], "nodes": nodes, "meshes": meshes, "materials": mats,
           "skins": [{"joints": [order[n] for n in names], "inverseBindMatrices": ibm, "skeleton": order["root"]}], "accessors": acc, "bufferViews": views, "buffers": [{"byteLength": len(blob)}]}
    while len(blob) % 4:
        blob.append(0)
    doc["buffers"][0]["byteLength"] = len(blob)
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)))
        f.write(struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(blob), 0x004E4942) + bytes(blob))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(HERE, "..", "..", ".asset-cache", "people"))
    ap.add_argument("--size", type=int, default=2048)
    ap.add_argument("--draft", action="store_true")
    ap.add_argument("looks", nargs="*")
    a = ap.parse_args()
    todo = a.looks or [f"{f}/{i}" for f, ls in cast.LOOKS.items() for i in range(len(ls))]
    for k in todo:
        f, i = k.split("/")
        spec = cast.LOOKS[f][int(i)]
        t = time.time()
        lk = Look(spec, a.size, a.draft)
        spec["work"](lk, cast.FACTIONS[f])
        if os.environ.get("PAGES"):
            for (n, p), pg in lk.pages.items():
                Image.fromarray(np.uint8(np.clip(atlas.srgb(pg.colour), 0, 1) * 255)).save(os.path.join(os.environ["PAGES"], f"{f}_{i}_{n}{p}.png"), compress_level=1)
        lk.dress(a.out, f"{f}_{i}")
        print(f"{k}: {time.time() - t:.0f} s", flush=True)


if __name__ == "__main__":
    main()
