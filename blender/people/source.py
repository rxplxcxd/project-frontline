"""
Reads one figure of the Microsoft Rocketbox avatar library (MIT licence, see SOURCE.md): its mesh, its skin weights, its
joints and its photographed textures ("pages": one per material, 1024 or 2048 px).

Everything leaves this module in the axes of glTF (x to the figure's left, y up, z to the front), in metres.
"""
import glob
import os

import bpy
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get("ROCKETBOX", os.path.join(HERE, "..", "..", ".asset-cache", "rocketbox"))

SIDE = {"L ": "_l", "R ": "_r"}
LIMB = {"Clavicle": "clavicle", "UpperArm": "upperarm", "Forearm": "lowerarm", "Hand": "hand", "Thigh": "thigh", "Calf": "calf", "Foot": "foot", "Toe0": "ball"}
BODY = {"Pelvis": "pelvis", "Spine": "spine_01", "Spine1": "spine_02", "Spine2": "spine_03", "Neck": "neck_01", "Head": "Head"}
FINGER = ("thumb", "index", "middle", "ring", "pinky")
#: joints of the face that stay: a figure blinks and looks around, it does not talk
FACE = {"LEye": "eye_l", "REye": "eye_r", "LEyeBlinkTop": "lid_l", "REyeBlinkTop": "lid_r"}


def joint(bone):
    """What a bone of the library is called on the game's skeleton."""
    b = bone.replace("Bip01 ", "")
    if b in BODY:
        return BODY[b]
    if b in FACE:
        return FACE[b]
    side = SIDE.get(b[:2])
    if side:
        n = b[2:]
        if n in LIMB:
            return LIMB[n] + side
        if n.startswith("Finger"):
            return f"{FINGER[int(n[6])]}_0{1 + (int(n[7]) if len(n) > 7 else 0)}{side}"
    return "Head"  # the other joints of the face


def gl(v):
    """Blender's axes to those of glTF."""
    v = np.asarray(v, float)
    return np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)


class Figure:
    """
    co: corners (V, 3); tri: triangles as corners (T, 3); nor: normals per triangle corner (T, 3, 3); uv: (T, 3, 2), v upwards;
    page: name of the page per triangle; joints: name -> position; w: weights per corner {joint: weight}
    """

    def __init__(self, who):
        self.who = who.split("/")[-1]
        self.dir = os.path.join(ROOT, "Assets", "Avatars", who)
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.wm.fbx_import(filepath=os.path.join(self.dir, "Export", self.who + ".fbx"))
        arm = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
        ob = next(o for o in bpy.context.scene.objects if o.type == "MESH")
        me = ob.data
        me.calc_loop_triangles()
        mw = np.array(ob.matrix_world)
        n = len(me.vertices)
        co = np.empty(n * 3)
        me.vertices.foreach_get("co", co)
        self.co = gl(co.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3])
        t = len(me.loop_triangles)
        a = np.empty(t * 3, np.int32)
        me.loop_triangles.foreach_get("vertices", a)
        self.tri = a.reshape(-1, 3).copy()
        me.loop_triangles.foreach_get("loops", a)
        loops = a.reshape(-1, 3)
        k = len(me.loops)
        cn = np.empty(k * 3, np.float32)
        me.corner_normals.foreach_get("vector", cn)
        rot = np.linalg.inv(mw[:3, :3]).T
        cn = gl(cn.reshape(-1, 3) @ rot.T)
        long = np.linalg.norm(cn, axis=1, keepdims=True)
        self.nor = (cn / np.where(long > 1e-6, long, 1))[loops]
        flat = np.cross(self.co[self.tri[:, 1]] - self.co[self.tri[:, 0]], self.co[self.tri[:, 2]] - self.co[self.tri[:, 0]])
        flat /= np.maximum(np.linalg.norm(flat, axis=1, keepdims=True), 1e-12)
        lost = ~(np.linalg.norm(np.nan_to_num(self.nor), axis=2) > 0.5)  # a few corners of the earrings have none
        self.nor = np.where(lost[..., None], flat[:, None, :], self.nor).astype(np.float32)
        uv = np.empty(k * 2, np.float32)
        me.uv_layers[0].data.foreach_get("uv", uv)
        self.uv = uv.reshape(-1, 2)[loops].astype(float)
        mi = np.empty(t, np.int32)
        me.loop_triangles.foreach_get("material_index", mi)
        names = [m.name.split("_", 1)[1] for m in me.materials]
        self.page = np.array(names)[mi]
        aw = np.array(arm.matrix_world)
        self.joints = {}
        for b in arm.data.bones:
            j = joint(b.name)
            p = gl(aw[:3, :3] @ np.array(b.head_local) + aw[:3, 3])
            if j != "Head" or b.name.endswith(" Head"):
                self.joints[j] = p
        groups = [joint(g.name) for g in ob.vertex_groups]
        self.w = []
        for v in me.vertices:
            acc = {}
            for g in v.groups:
                if g.weight > 0:
                    acc[groups[g.group]] = acc.get(groups[g.group], 0.0) + g.weight
            self.w.append(acc)
        # the library's figures are open at no triangle twice, but some have triangles without a size
        e1, e2 = self.co[self.tri[:, 1]] - self.co[self.tri[:, 0]], self.co[self.tri[:, 2]] - self.co[self.tri[:, 0]]
        self.area = 0.5 * np.linalg.norm(np.cross(e1, e2), axis=1)
        self.take(self.area > 1e-10)

    def take(self, keep):
        """Only these triangles stay."""
        for k in ("tri", "nor", "uv", "page", "area"):
            setattr(self, k, getattr(self, k)[keep])

    def file(self, page, kind):
        fs = sorted(glob.glob(os.path.join(self.dir, "Textures", f"*_{page}_{kind}*.tga")), key=len)
        return fs[0] if fs else None

    def picture(self, page, kind):
        """A page as float32 0..1 (H, W, 3 or 4), first row at the top."""
        f = self.file(page, kind)
        if not f:
            return None
        im = Image.open(f)
        return np.asarray(im.convert("RGBA" if im.mode == "RGBA" else "RGB"), np.float32) / 255
