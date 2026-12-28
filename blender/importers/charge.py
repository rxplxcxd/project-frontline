"""
The charge of Search and Destroy, from the CC0 "Demolition Charge" of 3dassets.dev (blender/vendor/3dassets/SOURCE.md).

Output: apps/game-client/public/assets/props/charge.glb with two props, both with their origin under the middle of the blocks:
  p_charge       as it is set: the strapped blocks, the cable and the box with the lamp (surface `charge_lamp`,
                 which the game makes blink)
  p_charge_pack  the blocks alone, the way they are carried on a back

Run: python -I blender/importers/charge.py && node tools/pack-glb.mjs apps/game-client/public/assets/props/charge.glb
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "lib"))
import bpy  # noqa: E402
import mathutils  # noqa: E402
import ext_props as ext  # noqa: E402
import fl  # noqa: E402

SRC = "mega-weapon-pack-demolition-charge-69fe4f85.glb"


def loose(objs):
    out = []
    for o in objs:
        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        bpy.ops.mesh.separate(type="LOOSE")
        out += list(bpy.context.selected_objects)
    return out


def centre(o):
    return sum((o.matrix_world @ v.co for v in o.data.vertices), mathutils.Vector()) / max(1, len(o.data.vertices))


def join(objs, name, root):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    o.parent = root
    return o


def to_base(o, by):
    """Origin under the middle of the blocks, and a little larger than life, so that one sees it across a hold."""
    lo, hi = by
    o.data.transform(mathutils.Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))
    o.data.transform(mathutils.Matrix.Scale(1.35, 4))


fl.reset()
root, meshes = ext.import_prop("charge", SRC, None)
ext.merge_materials()
lamp = bpy.data.materials["emberGreen"]
lamp.name = "charge_lamp"
b = lamp.node_tree.nodes["Principled BSDF"].inputs
b["Base Color"].default_value = (0.35, 0.02, 0.015, 1)
b["Emission Color"].default_value = (1, 0.05, 0.02, 1)
bpy.data.materials["emberRed"].name = "charge_band"
b = bpy.data.materials["charge_band"].node_tree.nodes["Principled BSDF"].inputs
b["Base Color"].default_value = (0.32, 0.035, 0.025, 1)
b["Emission Color"].default_value = (0, 0, 0, 1)
b["Emission Strength"].default_value = 0
# painted sheet, not fresh plaster: the source is so light that it shines in the sun
bpy.data.materials["polymerTan"].node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.19, 0.155, 0.1, 1)
parts = loose(meshes)
tan = [o for o in parts if o.material_slots and o.material_slots[0].material.name == "polymerTan"]
lo, hi = ext.bounds(tan)
print("blocks", lo, hi, "all", ext.bounds(parts))
pack = [o for o in parts if all(lo[i] - 0.03 <= centre(o)[i] <= hi[i] + 0.03 for i in range(3))]
pack = [o for o in pack if o.material_slots[0].material.name != "polymerBlack"]
root2 = fl.empty("p_charge_pack")
copies = []
for o in pack:
    c = o.copy()
    c.data = o.data.copy()
    bpy.context.scene.collection.objects.link(c)
    copies.append(c)
a, p = join(parts, "charge_all", root), join(copies, "charge_blocks", root2)
to_base(a, (lo, hi))
to_base(p, (lo, hi))
print("charge", ext.bounds([a]), "pack", ext.bounds([p]), "tris", fl.tri_count([a]), fl.tri_count([p]))
print(fl.export_glb(os.path.join(ext.OUT, "charge.glb"), {"source": "blender/importers/charge.py"}))
