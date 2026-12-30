"""
The lamp of the left hand and its battery, out of two models that were given away (CC BY 4.0, listed in content/ASSET_LICENSES.md and in the credits).

    node tools/asset-manager/am.mjs fetch sketchfab:98f0519806ff4c4bbfcb9c1c7a922896      (once)
    node tools/asset-manager/am.mjs fetch sketchfab:5b384653539f4805ab44340b78e97953
    /home/user/.venv-blender/bin/python -I blender/generators/lamp_found.py [out.glb]

18 cm long as its maker made it. In the game its light goes along y and its origin lies in the fist (blender/hands/grip.py, ITEMS["torch"]).
Written in Blender's coordinates: x right, -y the game's forward (+z), z up.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "apps/game-client/public/assets/weapons/torch.glb")
sys.path.insert(0, os.path.join(HERE, "..", "lib"))
from found import *  # noqa: E402,F403
from found import FROM, SCENE, TAG, bpy, box, finish, join, np, take  # noqa: E402

TAG[0] = "tl"
FROM.update({"torch": "98f0519806ff4c4bbfcb9c1c7a922896", "cell": "5b384653539f4805ab44340b78e97953"})
HEAD = 0.086  # from the fist to the glass

r = bpy.data.objects.new("p_torch", None)
SCENE.collection.objects.link(r)
for name, part in (("body", "Main"), ("glass", "Glass")):
    o = take("torch", part)
    lo, hi = box(o)
    if name == "body":
        # which end the glass is at says which way it shines
        g = take("torch", "Glass")
        gl, gh = box(g)
        bpy.data.objects.remove(g)
        ax = int(np.argmax(hi - lo))
        up = (gl[ax] + gh[ax]) > (lo[ax] + hi[ax])
        end = hi[ax] if up else lo[ax]
        mid = (lo + hi) / 2
        from mathutils import Matrix, Vector
        away = Vector([0, 0, 0])
        away[ax] = 1 if up else -1
        M = Matrix.Translation((0, 0, HEAD)) @ away.rotation_difference(Vector((0, 0, 1))).to_matrix().to_4x4() @ Matrix.Translation(-Vector([end if i == ax else mid[i] for i in range(3)]))
    o.data.transform(M)
    o.name = o.data.name = f"torch__{name}"
    o.parent = r
    print(name, box(o), [m.name for m in o.data.materials])
# the end cap comes off at its groove, for the battery
import bmesh  # noqa: E402

SEAM = -0.075
body = bpy.data.objects["torch__body"]
cap = body.copy()
cap.data = body.data.copy()
SCENE.collection.objects.link(cap)
cap.name = cap.data.name = "torch__cap"
for o, keep in ((body, 1), (cap, -1)):
    b = bmesh.new()
    b.from_mesh(o.data)
    all_ = b.verts[:] + b.edges[:] + b.faces[:]
    bmesh.ops.bisect_plane(b, geom=all_, plane_co=(0, 0, SEAM), plane_no=(0, 0, keep), clear_inner=True)
    b.to_mesh(o.data)
    b.free()
    # a dark floor inside: one looks into a tube
    ring = [v.co for v in o.data.vertices if abs(v.co.z - SEAM) < 1e-5]
    rad = min((v.x ** 2 + v.y ** 2) ** 0.5 for v in ring)
    bpy.ops.mesh.primitive_circle_add(vertices=20, radius=rad + 0.0004, fill_type="NGON", location=(0, 0, SEAM + (0.0015 if keep > 0 else -0.0015)), rotation=(3.14159265 if keep > 0 else 0, 0, 0))
    d = bpy.context.object
    d.data.materials.append(dark_mat := bpy.data.materials.get("tl_inside") or bpy.data.materials.new("tl_inside"))
    dark_mat.use_nodes = True
    n = dark_mat.node_tree.nodes["Principled BSDF"]
    n.inputs["Base Color"].default_value = (0.012, 0.012, 0.013, 1)
    n.inputs["Roughness"].default_value = 0.8
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    name = o.name
    j = join([o, d])
    j.name = j.data.name = name
    j.parent = r
    print(name, box(j), "tube", round(rad, 4))
from mathutils import Matrix, Vector  # noqa: E402

cap = bpy.data.objects["torch__cap"]
cap.data.transform(Matrix.Translation((0, 0, -SEAM)))


def point(name, z, under):
    e = bpy.data.objects.new(name, None)
    e.location = (0, 0, z)
    SCENE.collection.objects.link(e)
    e.parent = under


point("torch__at_light", HEAD, r)
point("torch__at_cap", SEAM, r)

# the battery: 65 mm, standing on its middle, + up
c = bpy.data.objects.new("p_cell", None)
SCENE.collection.objects.link(c)
o = join([take("cell", n) for n in ("Battery_0", "Battery_1", "Battery_2")])
lo, hi = box(o)
ax = int(np.argmax(hi - lo))
way = Vector([1 if i == ax else 0 for i in range(3)])
k = 0.065 / float(hi[ax] - lo[ax])
o.data.transform(way.rotation_difference(Vector((0, 0, 1))).to_matrix().to_4x4() @ Matrix.Scale(k, 4) @ Matrix.Translation(-Vector((lo + hi) / 2)))
o.name = o.data.name = "cell__body"
o.parent = c
print("cell", box(o), [m.name for m in o.data.materials])
finish(OUT, {"torch": 512, "cell": 256}, "blender/generators/lamp_found.py")
