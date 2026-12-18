"""
Builds the skinned Frontline operator from two CC0 Quaternius packages:

  * Universal Base Characters (male body, 65-bone skeleton)  -> blender/vendor/quaternius-ubc
  * Universal Animation Library (clips on the same skeleton) -> blender/vendor/quaternius-ual

What the script adds on top:
  * clothing shells cut from the body by skin weights (shirt, long sleeves, trousers, boots,
    gloves). Shells are copies of the body surface, smoothed and pushed out along the normals, so
    they keep the body's skin weights and deform with it. Body skin under them is removed.
  * the faction gear of the procedural operator (helmets, vests, masks, headsets, ...) from
    blender/generators/character.py, fitted to this body and parented to its bones. They keep
    their `v_<kind>_<style>` names; the client shows the ones a faction look selects.
  * material slots named like the procedural operator (skin, cloth, pants, vest, helmet, glove,
    boot, ...) so the client recolours them per faction.
  * the animation clips the game uses, as glTF animations on the same skeleton.

Output: apps/game-client/public/assets/characters/operator_ubc.glb (+ _report_ubc.json)
Run:    python blender/importers/operator_ubc.py   (bpy module; see blender/README.md)
"""
import json
import math
import os
import sys

import bpy  # noqa: I001  (must be imported before bmesh)
import bmesh
import mathutils
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "lib"))
sys.path.insert(0, os.path.join(HERE, "..", "generators"))
import fl  # noqa: E402
import character  # noqa: E402

UBC = os.path.join(HERE, "..", "vendor", "quaternius-ubc")
UAL = os.path.join(HERE, "..", "vendor", "quaternius-ual", "UAL1_Standard.glb")
OUT = os.path.join(HERE, "..", "..", "apps", "game-client", "public", "assets", "characters")
GLB = "operator_ubc.glb"

# clips the client uses (UAL names); everything else in the library is dropped
CLIPS = [
    "Idle_Loop", "Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop", "Crouch_Idle_Loop", "Crouch_Fwd_Loop",
    "Jump_Start", "Jump_Loop", "Jump_Land", "Death01", "Hit_Chest", "Hit_Head", "Pistol_Idle_Loop", "Roll",
]

FINGERS = ("index", "middle", "pinky", "ring", "thumb")

# Colour slots, in the order of the client's palette (apps/game-client/src/engine/characters.ts,
# PAL_SLOTS). Every kit mesh carries its slot in a second UV set (u = (slot + 0.5) / 16) and uses
# one shared material, so the client can draw all clothing and gear of a character in one call.
PAL_SLOTS = ["skin", "cloth", "pants", "vest", "helmet", "glove", "boot", "accent", "reflect", "visor", "hair", "detail", "eye", "pouch", "sclera"]
PAL_W = 16
# metres of surface per tile of the client's fabric detail texture, per slot (UV0 scale)
DETAIL_SCALE = {"cloth": 30, "pants": 30, "glove": 70, "boot": 70, "detail": 40, "hair": 60, "skin": 60}


def region_of_bone(name):
    if name in ("Head", "neck_01"):
        return "head"
    if name.startswith(("spine", "clavicle")):
        return "torso"
    if name.startswith("upperarm"):
        return "upperarm"
    if name.startswith("lowerarm"):
        return "forearm"
    if name.startswith("hand") or name.startswith(FINGERS):
        return "hand"
    if name in ("pelvis", "root"):
        return "pelvis"
    if name.startswith("thigh"):
        return "thigh"
    if name.startswith("calf"):
        return "calf"
    if name.startswith(("foot", "ball")):
        return "foot"
    return "torso"


def import_gltf(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def skin_material(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    col = nt.nodes.new("ShaderNodeTexImage")
    col.image = bpy.data.images.load(os.path.join(UBC, "T_Superhero_Male_Light_1k.png"))
    nt.links.new(col.outputs["Color"], bsdf.inputs["Base Color"])
    nrm_t = nt.nodes.new("ShaderNodeTexImage")
    nrm_t.image = bpy.data.images.load(os.path.join(UBC, "T_Superhero_Male_Normal_1k.png"))
    nrm_t.image.colorspace_settings.name = "Non-Color"
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(nrm_t.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.55
    return mat


def vertex_regions(obj):
    """Dominant body region per vertex, from the skin weights."""
    names = {g.index: g.name for g in obj.vertex_groups}
    out = []
    for v in obj.data.vertices:
        acc = {}
        for g in v.groups:
            r = region_of_bone(names.get(g.group, ""))
            acc[r] = acc.get(r, 0.0) + g.weight
        out.append(max(acc, key=acc.get) if acc else "torso")
    return out


def make_shell(body, name, keep, offset, smooth, material):
    """Copy of the body faces touching `keep` vertices, smoothed and pushed out along normals."""
    ob = body.copy()
    ob.data = body.data.copy()
    ob.name = name
    ob.data.name = name
    bpy.context.scene.collection.objects.link(ob)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.verts.ensure_lookup_table()
    drop = [f for f in bm.faces if not any(keep[v.index] for v in f.verts)]
    bmesh.ops.delete(bm, geom=drop, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    # the glTF import splits vertices along UV seams; weld them or the shell cracks open there
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    # straighten the zig-zag cut edges (1D smoothing along each open boundary)
    border = [v for v in bm.verts if v.is_boundary]
    for _ in range(6):
        new_co = {}
        for v in border:
            nb = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
            if len(nb) == 2:
                new_co[v] = v.co * 0.5 + (nb[0].co + nb[1].co) * 0.25
        for v, c in new_co.items():
            v.co = c
    inner = [v for v in bm.verts if not v.is_boundary]
    for _ in range(smooth):
        bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * offset
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.materials.clear()
    ob.data.materials.append(material)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def cut_face_opening(ob, eye, hood):
    """Removes the part of a head-gear shell that would cover the face and ears.

    The procedural helmets are near-full spheres; on a real head they have to stop at the brow in
    front, above the ears at the sides and at the nape behind."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    brow = eye.z + 0.032
    drop = []
    for f in bm.faces:
        c = f.calc_center_median()
        front = c.y < eye.y + 0.07  # eyes sit at the front of the head (character faces -Y)
        side = abs(c.x - eye.x) > 0.05
        if hood:
            limit = brow if (front and not side) else eye.z - 0.12
        else:
            limit = brow if front and not side else (eye.z + 0.0 if front else eye.z - 0.045)
        if c.z < limit:
            drop.append(f)
    bmesh.ops.delete(bm, geom=drop, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(ob.data)
    bm.free()


def wrap_outside(ob, target, offset):
    """Pushes vertices that are inside `target` out onto its surface (Shrinkwrap, outside mode)."""
    mod = ob.modifiers.new("wrap", "SHRINKWRAP")
    mod.target = target
    mod.wrap_method = "NEAREST_SURFACEPOINT"
    mod.wrap_mode = "OUTSIDE"  # only vertices inside the target move; the rest keeps its shape
    mod.offset = offset
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.remove(mod)
    old = ob.data
    ob.data = me
    bpy.data.meshes.remove(old)


def to_kit(ob, kit, from_body):
    """Slot index per face into UV1, fabric-detail UVs into UV0, single material `kit`."""
    me = ob.data
    slots = []
    for m in me.materials:
        n = (m.name if m else "mat_detail")[4:].split(".")[0]
        if n == "skin_procedural":
            n = "skin"
        slots.append(PAL_SLOTS.index(n) if n in PAL_SLOTS else PAL_SLOTS.index("detail"))
    iris = None
    if ob.name == "eyes":
        slots = [PAL_SLOTS.index("sclera")]
        # iris: the front cap of each eyeball (character faces -Y)
        iris = {}
        for side in (-1, 1):
            vs = [v.co for v in me.vertices if (v.co.x > 0) == (side > 0)]
            if vs:
                front = min(vs, key=lambda c: c.y)
                iris[side] = front
    elif ob.name == "brows":
        slots = [PAL_SLOTS.index("hair")]
    for ca in list(me.color_attributes):
        me.color_attributes.remove(ca)
    bm = bmesh.new()
    bm.from_mesh(me)
    if from_body and bm.loops.layers.uv:
        uv0 = bm.loops.layers.uv[0]
        k = DETAIL_SCALE.get(PAL_SLOTS[slots[0]] if slots else "detail", 14)
        for f in bm.faces:
            for lp in f.loops:
                lp[uv0].uv = lp[uv0].uv * k
    else:
        uv0 = bm.loops.layers.uv[0] if bm.loops.layers.uv else bm.loops.layers.uv.new("UVMap")
        for f in bm.faces:
            ax = max(range(3), key=lambda i: abs(f.normal[i]))
            for lp in f.loops:
                c = lp.vert.co * 12
                lp[uv0].uv = (c.y, c.z) if ax == 0 else (c.x, c.z) if ax == 1 else (c.x, c.y)
    while len(bm.loops.layers.uv) > 1:
        bm.loops.layers.uv.remove(bm.loops.layers.uv[-1])
    uv1 = bm.loops.layers.uv.new("slot")
    for f in bm.faces:
        s = slots[f.material_index] if f.material_index < len(slots) else PAL_SLOTS.index("detail")
        if iris:
            c = f.calc_center_median()
            fr = iris.get(1 if c.x > 0 else -1)
            if fr is not None and (c - fr).length < 0.0068:
                s = PAL_SLOTS.index("eye")
        for lp in f.loops:
            lp[uv1].uv = ((s + 0.5) / PAL_W, 0.5)
        f.material_index = 0
    bm.to_mesh(me)
    bm.free()
    me.materials.clear()
    me.materials.append(kit)


def bbox(points):
    a = np.array(points)
    return a.min(0), a.max(0)


def parent_to_bone(obj, arm, bone, world):
    obj.parent = arm
    obj.parent_type = "BONE"
    obj.parent_bone = bone
    obj.matrix_world = world


def build():
    # 1. procedural gear (helmets, vests, ...) from the old operator generator
    character.make()
    bpy.context.view_layer.update()
    joints = {o.name: o.matrix_world.copy() for o in bpy.data.objects if o.name.startswith("j_")}
    gear = {}  # variant -> (joint, variant world matrix, [(mesh, matrix relative to the variant)])
    for v in [o for o in bpy.data.objects if o.name.startswith("v_")]:
        if v.name.startswith("v_sleeve"):
            continue  # forearm parts of the old body; the new sleeves are clothing shells
        if v.type == "EMPTY":
            parts = [(ch, v.matrix_world.inverted() @ ch.matrix_world) for ch in fl.descendants(v) if ch.type == "MESH"]
        elif v.type == "MESH" and v.parent and v.parent.name.startswith("j_"):
            parts = [(v, mathutils.Matrix.Identity(4))]
        else:
            continue
        gear[v.name] = (v.parent.name, v.matrix_world.copy(), parts)
    keep = {ch for (_, _, parts) in gear.values() for ch, _ in parts}
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    for vname, (_, _, parts) in gear.items():
        for i, (ch, _) in enumerate(parts):
            ch.name = f"{vname}_m{i}"
    slot = {m.name[4:]: m for m in bpy.data.materials if m.name.startswith("mat_")}
    slot["skin"].name = "mat_skin_procedural"

    # 2. body + skeleton
    new = import_gltf(os.path.join(UBC, "Superhero_Male_FullBody.gltf"))
    arm = next(o for o in new if o.type == "ARMATURE")
    arm.name = "operator"
    meshes = [o for o in new if o.type == "MESH"]
    body = max(meshes, key=lambda o: len(o.data.polygons))
    body.name = "body"
    for o in meshes:
        if o is body:
            continue
        mats = [m.name for m in o.data.materials if m]
        o.name = "eyes" if any("Eye" in n for n in mats) else "brows"
        if o.name == "brows":
            o.data.materials.clear()
            o.data.materials.append(slot["hair"])
        else:
            o.data.materials.clear()
            o.data.materials.append(slot["eye"])
    for o in new:
        if o.type not in ("ARMATURE", "MESH"):
            bpy.data.objects.remove(o, do_unlink=True)

    eye_obj = next(o for o in bpy.data.objects if o.name == "eyes")
    eye_c = sum((eye_obj.matrix_world @ mathutils.Vector(c) for c in eye_obj.bound_box), mathutils.Vector()) / 8

    # 3. animation clips
    acts_before = set(bpy.data.actions)
    ual = import_gltf(UAL)
    for o in ual:
        bpy.data.objects.remove(o, do_unlink=True)
    clips = []
    for a in list(bpy.data.actions):
        if a in acts_before:
            bpy.data.actions.remove(a)
            continue
        if a.name not in CLIPS:
            bpy.data.actions.remove(a)
            continue
        clips.append(a)
    arm.animation_data_create()
    for a in sorted(clips, key=lambda x: CLIPS.index(x.name)):
        tr = arm.animation_data.nla_tracks.new()
        tr.name = a.name
        st = tr.strips.new(a.name, 0, a)
        if hasattr(st, "action_slot") and a.slots:
            st.action_slot = a.slots[0]
        a.use_fake_user = True

    arm.data.pose_position = "REST"  # fit everything to the bind pose, not to an NLA frame

    # 4. clothing shells from skin weights
    reg = vertex_regions(body)
    co = [body.matrix_world @ v.co for v in body.data.vertices]
    hand_x = abs((arm.matrix_world @ arm.data.bones["hand_r"].head_local).x)
    wrist = [r == "forearm" and abs(c.x) > hand_x - 0.035 for r, c in zip(reg, co)]
    neck_cut = (arm.matrix_world @ arm.data.bones["neck_01"].head_local).z + 0.02

    def sel(fn):
        return [bool(fn(r, c)) for r, c in zip(reg, co)]

    shirt = make_shell(body, "shirt", sel(lambda r, c: r in ("torso", "upperarm") or (r == "head" and c.z < neck_cut)), 0.016, 8, slot["cloth"])
    sleeve_l = make_shell(body, "v_sleeve_long_L", sel(lambda r, c: r == "forearm" and c.x > 0), 0.013, 5, slot["cloth"])
    sleeve_r = make_shell(body, "v_sleeve_long_R", sel(lambda r, c: r == "forearm" and c.x < 0), 0.013, 5, slot["cloth"])
    pants = make_shell(body, "pants", sel(lambda r, c: r in ("pelvis", "thigh") or (r == "calf" and c.z > 0.2)), 0.024, 10, slot["pants"])
    boots = make_shell(body, "boots", sel(lambda r, c: r == "foot" or (r == "calf" and c.z <= 0.27)), 0.02, 24, slot["boot"])
    # flat soles: the lowest 2.5 cm of the boot shell become one plane
    zs = [v.co.z for v in boots.data.vertices]
    sole = min(zs)
    for v in boots.data.vertices:
        if v.co.z < sole + 0.025:
            v.co.z = sole + (v.co.z - sole) * 0.15
    gloves = make_shell(body, "gloves", [r == "hand" or w for r, w in zip(reg, wrist)], 0.0045, 1, slot["glove"])
    # face mask: the lower face and neck of the head itself, so it follows jaw, nose and cheeks
    mask = make_shell(
        body, "v_mask_shell",
        sel(lambda r, c: r == "head" and neck_cut - 0.03 < c.z < eye_c.z - 0.028 and c.y < eye_c.y + 0.072),
        0.007, 2, slot["detail"],
    )
    # short hair: the scalp above the hairline, a few millimetres out (hidden under helmets)
    def scalp(r, c):
        if r != "head":
            return False
        dy = c.y - eye_c.y
        if dy < 0.03:
            return c.z > eye_c.z + 0.05
        if dy < 0.1 and abs(c.x) > 0.06:
            return c.z > eye_c.z + 0.035
        return c.z > eye_c.z - 0.055
    hair = make_shell(body, "hair", sel(scalp), 0.004, 1, slot["hair"])
    shells = [shirt, sleeve_l, sleeve_r, pants, boots, gloves, hair]
    pants_co = [pants.matrix_world @ v.co for v in pants.data.vertices]

    # 5. remove body skin that is always covered (keep head, neck and forearms)
    covered = [r in ("torso", "upperarm", "pelvis", "thigh", "calf", "foot", "hand") for r in reg]
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table()
    drop = [f for f in bm.faces if all(covered[v.index] for v in f.verts)]
    bmesh.ops.delete(bm, geom=drop, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(body.data)
    bm.free()
    # forearm skin goes into its own kit part: only short-sleeved looks show it, so long sleeves
    # never have skin poking through them
    fore = body.copy()
    fore.data = body.data.copy()
    fore.name = "v_forearms_skin"
    bpy.context.scene.collection.objects.link(fore)
    reg_now = vertex_regions(body)
    for ob, keep_fore in ((fore, True), (body, False)):
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bm.verts.ensure_lookup_table()
        drop = [f for f in bm.faces if all(reg_now[v.index] in ("forearm", "hand") for v in f.verts) != keep_fore]
        bmesh.ops.delete(bm, geom=drop, context="FACES")
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
        bm.to_mesh(ob.data)
        bm.free()
    fore.data.materials.clear()
    fore.data.materials.append(slot["skin"])
    body.data.materials.clear()
    body.data.materials.append(skin_material("mat_skin"))
    for ca in list(body.data.color_attributes):
        body.data.color_attributes.remove(ca)
    while len(body.data.uv_layers) > 1:
        body.data.uv_layers.remove(body.data.uv_layers[-1])

    # 6. fit the gear to this body
    def pts(fn):
        return [c for r, c in zip(reg, co) if fn(r, c)]

    hmin, hmax = bbox(pts(lambda r, c: r == "head" and c.z > neck_cut + 0.05))
    chest_lo, chest_hi = 1.28, 1.42
    tmin, tmax = bbox(pts(lambda r, c: r == "torso" and chest_lo < c.z < chest_hi and abs(c.x) < 0.24))
    # procedural reference sizes (see character.py): head box relative to j_head, torso relative to j_chest
    ph_min, ph_max = np.array([-0.1, -0.11, 0.0]), np.array([0.1, 0.11, 0.23])
    pt_half = np.array([0.205, 0.125])
    hs = (hmax - hmin) / (ph_max - ph_min)
    hs = np.clip(hs, 0.85, 1.25)
    hc = (hmin + hmax) / 2 - ((ph_min + ph_max) / 2) * hs
    ts = np.array([(tmax[0] - tmin[0]) / 2 / pt_half[0], (tmax[1] - tmin[1]) / 2 / pt_half[1] + 0.011 / pt_half[1]])
    ts = np.clip(ts, 0.85, 1.35)
    chest_y = (tmin[1] + tmax[1]) / 2
    j_chest = joints["j_chest"].translation
    anchors = {
        "j_head": ("Head", mathutils.Matrix.LocRotScale(mathutils.Vector(hc), None, mathutils.Vector(hs))),
        "j_chest": ("spine_03", mathutils.Matrix.LocRotScale(mathutils.Vector((0, chest_y, j_chest.z)), None, mathutils.Vector((ts[0], ts[1], 1.0)))),
    }

    def bone_head(b):
        return arm.matrix_world @ arm.data.bones[b].head_local

    for side, sx in (("L", "l"), ("R", "r")):
        anchors[f"j_thigh_{side}"] = (f"thigh_{sx}", mathutils.Matrix.Translation(bone_head(f"thigh_{sx}")))
        # kneepad: sit on the front of the trouser leg at knee height (procedural pad is 5 cm in front
        # of its knee joint, 2 cm below it)
        kn = bone_head(f"calf_{sx}")
        front = min(c.y for c in pants_co if abs(c.z - (kn.z - 0.02)) < 0.03 and (c.x > 0) == (sx == "l"))
        anchors[f"j_knee_{side}"] = (f"calf_{sx}", mathutils.Matrix.Translation(mathutils.Vector((kn.x, front - 0.008 + 0.05, kn.z))))
        anchors[f"j_elbow_{side}"] = (f"lowerarm_{sx}", mathutils.Matrix.Translation(bone_head(f"lowerarm_{sx}")))
    # Gear is skinned rigidly (weight 1 to one bone) instead of parented to the bone: glTF
    # exporters re-orient imported bones, and bone-parented nodes came out rotated and shifted.
    gear_objs = []
    gear_tris = 0
    for vname, (jname, vworld, parts) in gear.items():
        if vname == "v_mask":
            for ch, _ in parts:
                bpy.data.objects.remove(ch, do_unlink=True)
            mask.name = "v_mask"
            gear_objs.append(mask)
            gear_tris += sum(len(p.vertices) - 2 for p in mask.data.polygons)
            continue
        if jname not in anchors:
            print("  ! no anchor for", vname, jname)
            continue
        bone, anchor = anchors[jname]
        world = anchor @ (joints[jname].inverted() @ vworld)
        objs = []
        for ch, rel in parts:
            ch.parent = None
            ch.matrix_world = mathutils.Matrix.Identity(4)
            ch.data.transform(world @ rel)
            objs.append(ch)
        ob = fl.join(objs, vname)
        if vname.startswith("v_helmet"):
            cut_face_opening(ob, eye_c, vname == "v_helmet_hood")
        # keep every gear vertex outside the surface it rests on (plates hug the chest, caps sit on
        # the scalp, pads on the trousers) instead of floating or cutting into the body
        target = body if jname == "j_head" else shirt if jname == "j_chest" else pants if jname.startswith(("j_thigh", "j_knee")) else sleeve_l if jname == "j_elbow_L" else sleeve_r
        wrap_outside(ob, target, 0.006 if jname == "j_head" else 0.004)
        ob.matrix_world = mathutils.Matrix.Identity(4)
        vg = ob.vertex_groups.new(name=bone)
        vg.add(list(range(len(ob.data.vertices))), 1.0, "REPLACE")
        gear_objs.append(ob)
        gear_tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)

    # 7. one kit material: slot in UV1, fabric-detail coordinates in UV0
    kit = bpy.data.materials.new("mat_kit")
    kit.use_nodes = True
    eyes = next(o for o in bpy.data.objects if o.name == "eyes")
    brows = next(o for o in bpy.data.objects if o.name == "brows")
    fore = next(o for o in bpy.data.objects if o.name == "v_forearms_skin")
    gear_objs.append(fore)
    for o in [*shells, *gear_objs, eyes, brows]:
        to_kit(o, kit, from_body=o in shells or o in (mask, fore, eyes, brows))
    kit_base = fl.join([shirt, pants, boots, gloves, hair, eyes, brows], "kit_base")
    sleeves = fl.join([sleeve_l, sleeve_r], "v_sleeve_long")
    shells = [kit_base, sleeves]

    # 8. everything on the armature
    for o in [body, *shells, *gear_objs]:
        o.parent = arm
        o.matrix_parent_inverse = arm.matrix_world.inverted()
        mod = next((m for m in o.modifiers if m.type == "ARMATURE"), None)
        if mod is None:
            mod = o.modifiers.new("arm", "ARMATURE")
        mod.object = arm

    for o in list(bpy.data.objects):
        top = o
        while top.parent:
            top = top.parent
        if top is not arm:
            bpy.data.objects.remove(o, do_unlink=True)

    arm.data.pose_position = "POSE"
    tris = fl.tri_count()
    body_tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in [body, *shells])
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, GLB)
    bpy.context.scene["frontline"] = {"rig": "ubc-v1"}
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_extras=True,
        export_cameras=False,
        export_lights=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_jpeg_quality=88,
        export_skins=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_def_bones=False,
        export_optimize_animation_size=True,
    )
    size = os.path.getsize(path)
    rep = {
        "asset": "operator_ubc",
        "tris": tris,
        "tris_body_and_clothes": body_tris,
        "tris_gear_all_variants": gear_tris,
        "bytes": size,
        "clips": [a.name for a in sorted(clips, key=lambda x: CLIPS.index(x.name))],
        "head_fit": [round(float(x), 3) for x in hs],
        "chest_fit": [round(float(x), 3) for x in ts],
        "sources": ["blender/vendor/quaternius-ubc", "blender/vendor/quaternius-ual"],
        "license": "CC0-1.0 (Quaternius) + project-original gear and clothing",
        "palette_slots": PAL_SLOTS,
        "variants": sorted(o.name for o in gear_objs) + ["v_sleeve_long"],
    }
    print(f"  operator_ubc: {tris} tris ({body_tris} body+clothes), {size // 1024} KB, {len(clips)} clips")
    with open(os.path.join(OUT, "_report_ubc.json"), "w") as fh:
        json.dump(rep, fh, indent=1)
    return rep


if __name__ == "__main__":
    build()
