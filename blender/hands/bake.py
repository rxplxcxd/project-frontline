"""
Takes colour, relief, roughness and hollows off a scan and on to the flat sheets of hand and arm.

    python blender/hands/bake.py <scan.gltf> <fine.npz> <out folder> <size> [hand|arm|both] [mirror] [shape] [loose]

"shape" is for scans without pictures of their own: only relief and hollows. "loose" looks further out and in: cloth with folds.

Writes <piece>_{colour,normal,rough,hollow}.png and <piece>_there.png (where the scan had something); what lies outside the pieces is filled
from their edges, so that no background shines in from far away.
"""
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import scan  # noqa: E402


def fill(im, there):
    """What is not there, from what is: halving the picture until everything is covered, and back up."""
    levels = [(im * there[..., None], there.astype(np.float32))]
    while levels[-1][0].shape[0] > 1:
        c, a = levels[-1]
        h = c.shape[0] // 2
        c, a = c.reshape(h, 2, h, 2, -1).sum((1, 3)), a.reshape(h, 2, h, 2).sum((1, 3))
        k = np.maximum(a, 1e-6)
        levels.append((c / k[..., None] * (a > 0)[..., None], (a > 0).astype(np.float32)))
    out = levels[-1][0]
    for c, a in reversed(levels[:-1]):
        up = out.repeat(2, 0).repeat(2, 1)
        out = np.where(a[..., None] > 0, c, up)
    return out


def bake(path, fine, folder, size, pieces, mirror=False, shape=False, reach=0.005, lift=0.0025):
    o = scan.load(path)
    if mirror:
        o.data.transform(scan.Matrix.Diagonal((-1, 1, 1, 1)))
        o.data.flip_normals()
    d = np.load(fine)
    s = d
    if shape:
        o.data.materials.clear()
        o.data.materials.append(bpy.data.materials.new("plain"))
        o.data.materials[0].use_nodes = True
        o.data.polygons.foreach_set("material_index", np.zeros(len(o.data.polygons), np.int32))
    unit, sc = float(d["unit"]), bpy.context.scene
    sc.render.engine, sc.cycles.samples, sc.cycles.use_denoising = "CYCLES", 4, False
    sc.render.bake.use_selected_to_active, sc.render.bake.use_cage = True, False
    sc.render.bake.cage_extrusion, sc.render.bake.max_ray_distance = lift * unit, (lift + reach) * unit
    sc.render.bake.margin = 0
    mats = [m.material for m in o.material_slots if m.material]
    heads = []
    for m in mats:
        nt = m.node_tree
        b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        e, ao = nt.nodes.new("ShaderNodeEmission"), nt.nodes.new("ShaderNodeAmbientOcclusion")
        ao.samples, ao.inputs["Distance"].default_value = 24, 0.012 * unit
        heads.append((nt, b, out, e, ao))

    def show(what):
        for nt, b, out, e, ao in heads:
            for l in list(out.inputs[0].links):
                nt.links.remove(l)
            if what == "normal":
                nt.links.new(b.outputs[0], out.inputs[0])
                continue
            for l in list(e.inputs[0].links):
                nt.links.remove(l)
            src = b.inputs["Base Color" if what == "colour" else "Roughness"]
            if what == "hollow":
                nt.links.new(ao.outputs["AO"], e.inputs[0])
            elif src.links:
                nt.links.new(src.links[0].from_socket, e.inputs[0])
            else:
                v = src.default_value
                e.inputs[0].default_value = tuple(v) if what == "colour" else (v, v, v, 1)
            nt.links.new(e.outputs[0], out.inputs[0])

    os.makedirs(folder, exist_ok=True)
    for piece in pieces:
        mine = (s["kind"] == 2) if piece == "arm" else (s["kind"] < 2)
        # only the piece's own faces, but the soft shading of the whole skin
        from fit import normals

        n = normals(d["v"], d["f"])
        q = d["f"][mine].astype(int)
        used, at = np.unique(q, return_inverse=True)
        me = bpy.data.meshes.new(piece)
        me.from_pydata(d["v"][used].tolist(), [], at.reshape(-1, 4).tolist())
        me.uv_layers.new(name="uv")
        me.uv_layers[0].data.foreach_set("uv", s["uv"][mine].astype(np.float32).ravel())
        me.shade_smooth()
        me.normals_split_custom_set_from_vertices(n[used].tolist())
        t = bpy.data.objects.new(piece, me)
        sc.collection.objects.link(t)
        m = bpy.data.materials.new(piece)
        m.use_nodes = True
        me.materials.append(m)
        node = m.node_tree.nodes.new("ShaderNodeTexImage")
        m.node_tree.nodes.active = node
        for x in bpy.context.scene.objects:
            x.select_set(x in (o, t))
        bpy.context.view_layer.objects.active = t
        got = {}
        for what in ("normal", "hollow") if shape else ("colour", "normal", "rough", "hollow"):
            im = bpy.data.images.new(f"{piece}_{what}", size, size, alpha=True, float_buffer=True)
            im.colorspace_settings.name = "Non-Color"
            im.generated_color = (0, 0, 0, 0)
            node.image = im
            show(what)
            sc.cycles.samples = 1 if what == "rough" else 4 if what != "hollow" else 8
            bpy.ops.object.bake(type="NORMAL" if what == "normal" else "EMIT", use_clear=True)
            p = np.empty(size * size * 4, np.float32)
            im.pixels.foreach_get(p)
            got[what] = p.reshape(size, size, 4)[::-1]
            bpy.data.images.remove(im)
        # a ray that met nothing leaves black
        there = (got["hollow"][..., 3] > 0.5) & (got["normal"][..., :3].sum(2) > 0.05)
        print(f"{piece}: {there.mean() * 100:.1f} % of the sheet covered")
        from PIL import Image

        srgb = lambda x: np.where(x <= 0.0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - 0.055)
        for what, p in got.items():
            c = fill(p[..., :3], there)
            if what == "normal":
                v = c * 2 - 1
                v /= np.maximum(np.linalg.norm(v, axis=2, keepdims=True), 1e-6)
                c = v * 0.5 + 0.5
            if what == "colour":
                c = srgb(np.clip(c, 0, 1))
            c = (np.clip(c, 0, 1) * 255 + 0.5).astype(np.uint8)
            Image.fromarray(c if what in ("colour", "normal") else c[..., 0]).save(os.path.join(folder, f"{piece}_{what}.png"))
        Image.fromarray((there * 255).astype(np.uint8)).save(os.path.join(folder, f"{piece}_there.png"))
        bpy.data.objects.remove(t)


if __name__ == "__main__":
    a = sys.argv
    which = next((x for x in a[5:] if x in ("hand", "arm")), "both")
    far = {"reach": 0.03, "lift": 0.014} if "loose" in a[5:] else {}
    bake(a[1], a[2], a[3], int(a[4]), ["hand", "arm"] if which == "both" else [which], "mirror" in a[5:], "shape" in a[5:], **far)
