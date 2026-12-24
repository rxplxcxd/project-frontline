"""
Pictures of finished looks, to judge them before the game sees them:

    python blender/people/view.py <folder> <out.jpg> <look> [look ...] [--views front,back,left,face] [--height 900] [--pose rest|bind] [--far]
    python blender/people/view.py <folder> <out.jpg> <look> [look ...] --moves <moves.gz> --clips walk,run [--at 8] [--from 80] [--height 400]

Reads the plain GLB with Blender's own importer, so the skin is checked by somebody else's code too. The second form shows clips
of blender/people/clips.py, each as a row of figures at even times.
"""
import argparse
import gzip
import json
import math
import os
import struct

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image

VIEWS = {  # camera position round the figure in degrees, height it looks at, how much of the figure is in the picture, lens
    "front": (0, 0.92, 2.05, 70), "back": (180, 0.92, 2.05, 70), "left": (55, 0.92, 2.05, 70), "right": (-55, 0.92, 2.05, 70),
    "face": (18, 1.60, 0.42, 85), "faceback": (160, 1.60, 0.42, 85), "chest": (12, 1.30, 0.72, 80), "chestback": (190, 1.30, 0.72, 80), "hand": (30, 1.42, 0.5, 80), "feet": (125, 0.22, 0.55, 80),
}


def load(folder, look, pose, far=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(folder, look + ".glb"), bone_heuristic="BLENDER")
    arm = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    if pose == "bind":
        arm.data.pose_position = "REST"
    pic = {k: bpy.data.images.load(os.path.join(folder, f"{look}_{k}.png")) for k in ("colour", "normal", "orm")}
    for k in ("normal", "orm"):
        pic[k].colorspace_settings.name = "Non-Color"
    for o in [o for o in bpy.context.scene.objects if o.type == "MESH"]:
        if not o.data.materials or not o.data.uv_layers:
            o.hide_render = True
            continue
        kind = o.name.split(".")[0]
        # tools/pack-people.mjs adds a body with few triangles for the distance
        if kind == ("body" if far else "far"):
            o.hide_render = True
            continue
        m = bpy.data.materials.new("m_" + kind)
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes["Principled BSDF"]
        t = {}
        for k, im in pic.items():
            t[k] = nt.nodes.new("ShaderNodeTexImage")
            t[k].image = im
        s = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(t["orm"].outputs[0], s.inputs[0])
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs[0].default_value = 0.5
        nt.links.new(t["colour"].outputs[0], mix.inputs[6])
        nt.links.new(s.outputs[0], mix.inputs[7])
        nt.links.new(mix.outputs[2], b.inputs["Base Color"])
        nt.links.new(s.outputs[1], b.inputs["Roughness"])
        nt.links.new(s.outputs[2], b.inputs["Metallic"])
        # the shipped maps are made for the frame the engine derives from the run of the picture; Blender's own is near enough
        n = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(t["normal"].outputs[0], n.inputs["Color"])
        nt.links.new(n.outputs[0], b.inputs["Normal"])
        if kind not in ("body", "far"):
            nt.links.new(t["colour"].outputs[1], b.inputs["Alpha"])
        o.data.materials.clear()
        o.data.materials.append(m)


def stage(height, samples):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device, sc.cycles.samples, sc.cycles.use_denoising = "CPU", samples, True
    sc.view_settings.view_transform = "AgX"
    sc.render.resolution_y = height
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.42, 0.46, 0.52, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.55
    for at, power, size, col in (((-2.2, -2.6, 3.2), 190, 1.6, (1, 0.95, 0.88)), ((2.6, 1.8, 2.6), 170, 1.2, (0.8, 0.9, 1)), ((0.3, -3.2, 1.2), 40, 2.0, (1, 1, 1))):
        l = bpy.data.lights.new("l", "AREA")
        l.energy, l.size, l.color = power, size, col
        o = bpy.data.objects.new("l", l)
        o.location = at
        o.rotation_euler = (Vector((0, 0, 1)) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(o)


def shoot(view, path, wide):
    sc = bpy.context.scene
    ang, z, tall, lens = VIEWS[view]
    c = bpy.data.cameras.new("c")
    c.lens, c.sensor_fit, c.sensor_height = lens, "VERTICAL", 36
    d = tall / 2 / math.tan(math.atan(18 / lens))
    a = math.radians(ang)
    o = bpy.data.objects.new("c", c)
    o.location = (math.sin(a) * d, -math.cos(a) * d, z + 0.02 * d)
    o.rotation_euler = (Vector((0, 0, z)) - o.location).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(o)
    sc.camera = o
    sc.render.resolution_x = round(sc.render.resolution_y * wide)
    sc.render.filepath = path
    sc.render.image_settings.file_format = "PNG"
    bpy.ops.render.render(write_still=True)


class Moves:
    """The file of clips.py, read as the game reads it."""

    def __init__(self, path):
        raw = gzip.decompress(open(path, "rb").read())
        n = struct.unpack("<I", raw[:4])[0]
        self.head, self.data = json.loads(raw[4:4 + n]), np.frombuffer(raw, "<i2", offset=4 + n)

    def track(self, at, n, wide):
        return np.cumsum(self.data[at:at + n * wide].reshape(wide, n).astype(np.int64), axis=1).astype(np.int16).T.astype(float)

    def pose(self, kind, clip, t):
        """Turns of the joints (parent's frame) and the place of the pelvis at a time (0..1)."""
        c = self.head["kinds"][kind]["clips"][clip]
        f = t * (c["n"] - 1)
        i = min(c["n"] - 2, int(f))
        a = f - i
        at = lambda v: v[i] * (1 - a) + v[i + 1] * a if len(v) > 1 else v[0]
        p = at(self.track(c["pelvis"], c["n"], 3)) * 1e-4
        return {j: (lambda q: q / np.linalg.norm(q))(at(self.track(o, n, 4) / 32767)) for j, (o, n) in c["tracks"].items()}, p


def turn(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


class Skin:
    """Joints, weights and corners of a plain GLB, bent here and not by Blender."""

    def __init__(self, path):
        b = open(path, "rb").read()
        n = struct.unpack("<I", b[12:16])[0]
        self.j, self.bin = json.loads(b[20:20 + n]), b[28 + n:]
        skin = self.j["skins"][0]
        self.nodes = [self.j["nodes"][i] for i in skin["joints"]]
        self.names = [x["name"] for x in self.nodes]
        up = {c: i for i, x in enumerate(self.j["nodes"]) for c in x.get("children", [])}
        back = {i: k for k, i in enumerate(skin["joints"])}
        self.parent = [back.get(up.get(i), -1) for i in skin["joints"]]
        self.ibm = self.array(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
        thigh, calf = (np.array(self.nodes[self.names.index(k)]["translation"]) for k in ("thigh_l", "calf_l"))
        self.thigh = float(np.linalg.norm(calf))

    def array(self, i):
        a = self.j["accessors"][i]
        v = self.j["bufferViews"][a["bufferView"]]
        k = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[a["type"]]
        t = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[a["componentType"]]
        x = np.frombuffer(self.bin, t, a["count"] * k, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, k).astype(float)
        return x / np.iinfo(t).max if a.get("normalized") else x

    def bend(self, rot, pelvis, more={}):
        """Joints as in rot (frame of the parent); more turns some of them about the vertical on top of that."""
        W = []
        for i, x in enumerate(self.nodes):
            m = np.eye(4)
            m[:3, :3] = turn(rot.get(x["name"], x.get("rotation", [0, 0, 0, 1])))
            m[:3, 3] = pelvis if x["name"] == "pelvis" and pelvis is not None else x.get("translation", [0, 0, 0])
            W.append(W[self.parent[i]] @ m if self.parent[i] >= 0 else m)
            if x["name"] in more:
                c, s = math.cos(more[x["name"]]), math.sin(more[x["name"]])
                W[i] = np.block([[np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]) @ W[i][:3, :3], W[i][:3, 3:]], [np.array([[0, 0, 0, 1.0]])]])
        self.world = {n: w for n, w in zip(self.names, W)}
        S = np.array(W) @ self.ibm
        out = {}
        for mesh in self.j["meshes"]:
            for p in mesh["primitives"]:
                a = p["attributes"]
                M = np.einsum("vk,vkij->vij", self.array(a["WEIGHTS_0"]), S[self.array(a["JOINTS_0"]).astype(int)])
                co, no = self.array(a["POSITION"]), self.array(a["NORMAL"])
                no = np.einsum("vij,vj->vi", M[:, :3, :3], no)
                used = np.unique(self.array(p["indices"]).astype(int))  # Blender leaves out the corners nobody uses
                out[mesh["name"]] = ((np.einsum("vij,vj->vi", M[:, :3, :3], co) + M[:, :3, 3])[used], (no / np.maximum(1e-9, np.linalg.norm(no, axis=1, keepdims=True)))[used])
        return out


def placed(o, got, by=(0, 0)):
    """A copy of a part, bent as Skin.bend says, by so much to the side."""
    co, no = got[o.name.split(".")[0]]
    m = o.data.copy()
    assert len(m.vertices) == len(co), (o.name, len(m.vertices), len(co))
    to = np.stack([co[:, 0], -co[:, 2], co[:, 1]], 1)
    to[:, :2] += by
    m.vertices.foreach_set("co", to.astype(np.float32).ravel())
    m.normals_split_custom_set_from_vertices(np.stack([no[:, 0], -no[:, 2], no[:, 1]], 1).tolist())
    n = bpy.data.objects.new(o.name, m)
    bpy.context.scene.collection.objects.link(n)


def rows_of_moves(a):
    """One row per look and clip: the figure at even times, seen from the side."""
    moves, rows = Moves(a.moves), []
    for look in a.looks:
        skin = Skin(os.path.join(a.folder, look + ".glb"))
        kind = min(moves.head["kinds"], key=lambda k: abs(moves.head["kinds"][k]["thigh"] - skin.thigh))
        for clip in a.clips.split(","):
            load(a.folder, look, "rest", a.far)
            sc = bpy.context.scene
            sc.render.film_transparent = False
            made = [o for o in sc.objects if o.type == "MESH" and not o.hide_render]
            ang = math.radians(getattr(a, "from"))
            side = np.array([math.cos(ang), math.sin(ang)])
            step, loop = a.step, clip not in ("death",)
            for i in range(a.at):
                t = i / (a.at if loop else a.at - 1)
                got = skin.bend(*moves.pose(kind, clip, t))
                for o in made:
                    placed(o, got, side * step * (i - (a.at - 1) / 2))
            for o in made:
                o.hide_render = True
            bpy.ops.mesh.primitive_plane_add(size=60)
            stage(a.height, a.samples)
            c = bpy.data.cameras.new("c")
            wide = step * a.at / 2.1
            c.type, c.ortho_scale = "ORTHO", 2.1 * max(1, wide)
            o = bpy.data.objects.new("c", c)
            o.location = (math.sin(ang) * 6, -math.cos(ang) * 6, 1.5)
            o.rotation_euler = (Vector((0, 0, 0.95)) - o.location).to_track_quat("-Z", "Y").to_euler()
            sc.collection.objects.link(o)
            sc.camera = o
            sc.render.resolution_x = round(a.height * wide)
            sc.render.filepath = f"{a.out}.row.png"
            sc.render.image_settings.file_format = "PNG"
            bpy.ops.render.render(write_still=True)
            rows.append(np.asarray(Image.open(sc.render.filepath).convert("RGB")))
            os.remove(sc.render.filepath)
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder"), ap.add_argument("out"), ap.add_argument("looks", nargs="+")
    ap.add_argument("--views", default="front,back,face")
    ap.add_argument("--height", type=int, default=900)
    ap.add_argument("--samples", type=int, default=16)
    ap.add_argument("--pose", default="rest")
    ap.add_argument("--far", action="store_true")
    ap.add_argument("--moves"), ap.add_argument("--clips", default="walk")
    ap.add_argument("--at", type=int, default=8), ap.add_argument("--from", type=float, default=80), ap.add_argument("--step", type=float, default=0.95)
    a = ap.parse_args()
    rows = rows_of_moves(a) if a.moves else []
    for look in [] if a.moves else a.looks:
        load(a.folder, look, a.pose, a.far)
        stage(a.height, a.samples)
        row = []
        for v in a.views.split(","):
            p = f"{a.out}.{look}.{v}.png"
            shoot(v, p, 1.0 if v.startswith(("face", "chest", "hand", "feet")) else 0.62 if a.pose == "bind" else 0.95)
            row.append(np.asarray(Image.open(p).convert("RGB")))
            os.remove(p)
        rows.append(np.concatenate(row, 1))
    w = max(r.shape[1] for r in rows)
    Image.fromarray(np.concatenate([np.pad(r, ((0, 0), (0, w - r.shape[1]), (0, 0))) for r in rows], 0)).save(a.out, quality=90)


if __name__ == "__main__":
    main()
