"""
Operator (character) generator.

A segmented, rigid-skinned character: every body segment is a mesh parented to a joint
node (j_*). The client animates joints procedurally (locomotion, aim, reload, hit
reactions) and builds a Havok ragdoll from the same segments on death.
Gear variants (helmets, vests, masks...) are exported as hidden-by-default child nodes
named v_<kind>_<style>; the client shows the ones a faction/look seed selects.
Materials are slots (mat_cloth, mat_pants, mat_vest, ...) recoloured per faction.
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "lib"))
import fl  # noqa: E402

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "apps", "game-client", "public", "assets", "characters")


def mats():
    return {
        "skin": fl.mat("skin", "#c99a7a", rough=0.55),
        "cloth": fl.mat("cloth", "#33404a", rough=0.92),
        "pants": fl.mat("pants", "#2b333b", rough=0.92),
        "vest": fl.mat("vest", "#2a3138", rough=0.85),
        "helmet": fl.mat("helmet", "#252b31", rough=0.6, metal=0.05),
        "glove": fl.mat("glove", "#1d1d1d", rough=0.85),
        "boot": fl.mat("boot", "#1b1a18", rough=0.7),
        "accent": fl.mat("accent", "#d8e2f0", rough=0.7),
        "reflect": fl.mat("reflect", "#cfd6d8", rough=0.35, emission="#cfd6d8", emission_strength=0.15),
        "visor": fl.mat("visor", "#0d1418", rough=0.05, metal=0.6),
        "hair": fl.mat("hair", "#2a1d14", rough=0.9),
        "detail": fl.mat("detail", "#141516", rough=0.5, metal=0.4),
        "eye": fl.mat("eye", "#0b0b0b", rough=0.2),
        "pouch": fl.mat("pouch", "#262c31", rough=0.9),
    }


def limb(name, parent, length, r_top, r_bot, material, ry_scale=0.9, bulge=0.12, verts=12, down=True):
    """Tapered limb from joint origin downwards (-Z)."""
    rings = []
    n = 6
    for i in range(n + 1):
        t = i / n
        r = r_top + (r_bot - r_top) * t
        r *= 1 + bulge * math.sin(t * math.pi)
        z = -length * t if down else length * t
        rings.append((z, r, r * ry_scale))
    if down:
        rings = list(reversed(rings))
    return fl.loft(name, rings, material, verts=verts, parent=parent)


def make():
    """Builds the procedural operator (body + every gear variant) in the current scene."""
    fl.reset()
    m = mats()
    root = fl.empty("operator")
    hips = fl.empty("j_hips", (0, 0, 0.98), root)
    # pelvis / belt
    fl.loft("pelvis", [(-0.12, 0.15, 0.1), (-0.04, 0.17, 0.115), (0.06, 0.165, 0.11), (0.1, 0.15, 0.1)], m["pants"], verts=16, parent=hips)
    fl.loft("belt", [(0.055, 0.172, 0.118), (0.095, 0.17, 0.116)], m["detail"], verts=16, parent=hips)
    fl.box("buckle", (0.05, 0.01, 0.035), (0, -0.118, 0.075), m["detail"], bevel=0.003, parent=hips)
    spine = fl.empty("j_spine", (0, 0, 0.09), hips)
    fl.loft("abdomen", [(0.0, 0.158, 0.105), (0.09, 0.165, 0.112), (0.18, 0.18, 0.118)], m["cloth"], verts=16, parent=spine)
    chest = fl.empty("j_chest", (0, 0, 0.17), spine)
    fl.loft("torso", [(0.0, 0.18, 0.118), (0.08, 0.2, 0.125), (0.16, 0.205, 0.122), (0.22, 0.18, 0.105), (0.26, 0.09, 0.07)], m["cloth"], verts=18, parent=chest)
    neck = fl.empty("j_neck", (0, 0, 0.24), chest)
    fl.loft("neck_m", [(-0.03, 0.06, 0.06), (0.06, 0.052, 0.055), (0.1, 0.05, 0.05)], m["skin"], verts=12, parent=neck)
    head = fl.empty("j_head", (0, -0.008, 0.08), neck)
    # head: skull + jaw + nose + ears + brow
    fl.sphere("skull", 0.1, (0, 0.005, 0.11), m["skin"], scale=(0.92, 1.05, 1.18), segs=20, rings=14, parent=head)
    fl.box("jaw", (0.12, 0.1, 0.07), (0, -0.035, 0.035), m["skin"], bevel=0.03, segments=3, parent=head)
    fl.box("nose", (0.022, 0.03, 0.045), (0, -0.103, 0.09), m["skin"], bevel=0.008, parent=head, taper=(0.6, 0.7))
    fl.box("brow", (0.11, 0.025, 0.018), (0, -0.088, 0.127), m["skin"], bevel=0.008, parent=head)
    for sx in (1, -1):
        fl.box(f"ear_{sx}", (0.012, 0.035, 0.055), (sx * 0.093, 0.005, 0.1), m["skin"], bevel=0.006, parent=head)
        fl.sphere(f"eye_{sx}", 0.011, (sx * 0.035, -0.088, 0.108), m["eye"], parent=head)
    fl.sphere("hair_m", 0.102, (0, 0.012, 0.135), m["hair"], scale=(0.94, 1.06, 0.95), segs=18, rings=10, parent=head)

    # ---- arms (rest pose: hanging, slightly out)
    for side, sx in (("L", 1), ("R", -1)):
        sh = fl.empty(f"j_shoulder_{side}", (sx * 0.19, 0.0, 0.2), chest)
        fl.sphere(f"deltoid_{side}", 0.062, (0, 0, -0.02), m["cloth"], scale=(1, 1, 1.05), parent=sh)
        limb(f"upperarm_{side}", sh, 0.28, 0.056, 0.046, m["cloth"])
        el = fl.empty(f"j_elbow_{side}", (0, 0, -0.28), sh)
        sleeve = limb(f"forearm_{side}", el, 0.25, 0.046, 0.036, m["cloth"])
        sleeve.name = f"v_sleeve_long_{side}"
        skin = limb(f"forearm_skin_{side}", el, 0.25, 0.042, 0.032, m["skin"])
        skin.name = f"v_sleeve_short_{side}"
        fl.loft(f"cuff_{side}", [(-0.04, 0.043, 0.04), (0.0, 0.05, 0.047)], m["cloth"], verts=12, parent=el).name = f"v_sleeve_short_cuff_{side}"
        fl.sphere(f"elbowpad_{side}", 0.05, (0, 0.012, 0.0), m["pouch"], scale=(0.9, 1, 0.8), parent=el).name = f"v_elbowpad_{side}"
        hand = fl.empty(f"j_hand_{side}", (0, 0, -0.255), el)
        fl.box(f"palm_{side}", (0.045, 0.08, 0.09), (0, -0.01, -0.045), m["glove"], bevel=0.016, segments=2, parent=hand)
        fl.cyl(f"thumb_{side}", 0.012, 0.05, (sx * -0.0, -0.045, -0.03), m["glove"], parent=hand, rot=(0.6, 0, 0))

    # ---- legs
    for side, sx in (("L", 1), ("R", -1)):
        th = fl.empty(f"j_thigh_{side}", (sx * 0.095, 0, -0.06), hips)
        limb(f"thigh_{side}", th, 0.44, 0.088, 0.062, m["pants"], bulge=0.08)
        fl.box(f"cargo_{side}", (0.03, 0.09, 0.11), (sx * 0.085, 0, -0.2), m["pants"], bevel=0.01, parent=th)
        kn = fl.empty(f"j_knee_{side}", (0, 0, -0.44), th)
        limb(f"shin_{side}", kn, 0.43, 0.062, 0.046, m["pants"], bulge=0.14)
        fl.box(f"kneepad_{side}", (0.09, 0.04, 0.1), (0, -0.05, -0.02), m["pouch"], bevel=0.018, segments=2, parent=kn).name = f"v_kneepad_{side}"
        ft = fl.empty(f"j_foot_{side}", (0, 0, -0.44), kn)
        fl.loft(f"bootcuff_{side}", [(-0.02, 0.05, 0.05), (0.09, 0.055, 0.055)], m["boot"], verts=12, parent=ft)
        fl.box(f"boot_{side}", (0.1, 0.27, 0.09), (0, -0.045, -0.02), m["boot"], bevel=0.028, segments=3, parent=ft)
        fl.box(f"sole_{side}", (0.105, 0.275, 0.025), (0, -0.045, -0.058), m["detail"], bevel=0.008, parent=ft)

    # ---- gear variants -------------------------------------------------
    def variant(name, parent, parts):
        e = fl.empty("v_" + name, (0, 0, 0), parent)
        for p in parts:
            p.parent = e
        return e

    # helmets
    variant("helmet_ballistic", head, [
        fl.sphere("hb_shell", 0.122, (0, 0.008, 0.135), m["helmet"], scale=(0.98, 1.08, 0.92), segs=20, rings=12),
        fl.box("hb_rail_l", (0.012, 0.1, 0.025), (0.118, 0.0, 0.11), m["detail"], bevel=0.004),
        fl.box("hb_rail_r", (0.012, 0.1, 0.025), (-0.118, 0.0, 0.11), m["detail"], bevel=0.004),
        fl.box("hb_nvg", (0.05, 0.02, 0.035), (0, -0.115, 0.165), m["detail"], bevel=0.005),
        fl.box("hb_ear_l", (0.03, 0.06, 0.07), (0.105, 0.005, 0.085), m["detail"], bevel=0.015),
        fl.box("hb_ear_r", (0.03, 0.06, 0.07), (-0.105, 0.005, 0.085), m["detail"], bevel=0.015),
        fl.box("hb_band", (0.01, 0.01, 0.06), (0, 0.13, 0.15), m["accent"]),
    ])
    variant("helmet_cap", head, [
        fl.sphere("cap_dome", 0.108, (0, 0.01, 0.14), m["helmet"], scale=(0.97, 1.04, 0.78), segs=18, rings=10),
        fl.box("cap_brim", (0.15, 0.09, 0.01), (0, -0.115, 0.135), m["helmet"], bevel=0.004, rot=(-0.15, 0, 0)),
        fl.box("cap_patch", (0.05, 0.005, 0.03), (0, -0.103, 0.17), m["accent"]),
        fl.box("ear_l_cap", (0.03, 0.05, 0.06), (0.1, 0.005, 0.085), m["detail"], bevel=0.012),
        fl.box("ear_r_cap", (0.03, 0.05, 0.06), (-0.1, 0.005, 0.085), m["detail"], bevel=0.012),
    ])
    variant("helmet_beanie", head, [
        fl.sphere("beanie", 0.11, (0, 0.01, 0.142), m["helmet"], scale=(0.97, 1.04, 0.92), segs=18, rings=10),
        fl.loft("beanie_fold", [(0.075, 0.1, 0.108), (0.11, 0.102, 0.11)], m["helmet"], verts=16),
    ])
    variant("helmet_bump", head, [
        fl.sphere("bump", 0.118, (0, 0.006, 0.14), m["helmet"], scale=(0.97, 1.06, 0.86), segs=20, rings=12),
        fl.box("bump_vent", (0.03, 0.12, 0.012), (0, 0.0, 0.243), m["detail"], bevel=0.004),
        fl.box("bump_logo", (0.04, 0.005, 0.02), (0, -0.124, 0.17), m["accent"]),
    ])
    variant("helmet_maritime", head, [
        fl.sphere("mh_shell", 0.124, (0, 0.01, 0.135), m["helmet"], scale=(0.99, 1.08, 0.92), segs=20, rings=12),
        fl.box("mh_visor", (0.17, 0.02, 0.06), (0, -0.118, 0.17), m["visor"], bevel=0.01),
        fl.box("mh_light", (0.025, 0.03, 0.025), (0.11, -0.04, 0.16), m["reflect"], bevel=0.005),
        fl.box("mh_stripe", (0.2, 0.18, 0.012), (0, 0.01, 0.235), m["accent"], bevel=0.004),
    ])
    variant("helmet_hood", head, [
        fl.sphere("hood", 0.13, (0, 0.03, 0.12), m["cloth"], scale=(0.98, 1.1, 1.1), segs=18, rings=12),
    ])
    variant("mask", head, [
        fl.box("mask_lower", (0.13, 0.08, 0.09), (0, -0.05, 0.045), m["detail"], bevel=0.035, segments=3),
        fl.loft("mask_neck", [(-0.06, 0.07, 0.068), (0.02, 0.07, 0.068)], m["detail"], verts=14),
    ])
    variant("glasses", head, [
        fl.box("glasses", (0.13, 0.015, 0.03), (0, -0.098, 0.11), m["visor"], bevel=0.008),
    ])
    variant("headset", head, [
        fl.loft("hs_band", [(0.2, 0.1, 0.09), (0.22, 0.1, 0.09)], m["detail"], verts=14),
        fl.box("hs_mic", (0.01, 0.06, 0.01), (-0.07, -0.08, 0.05), m["detail"], rot=(0, 0, 0.6)),
    ])

    # vests (on chest)
    def pouches(z, count, y, mat):
        out = []
        for i in range(count):
            x = (i - (count - 1) / 2) * 0.072
            out.append(fl.box(f"pouch_{z}_{i}", (0.06, 0.04, 0.1), (x, y, z), mat, bevel=0.01))
        return out

    variant("vest_plate", chest, [
        fl.box("plate_front", (0.32, 0.06, 0.32), (0, -0.135, 0.11), m["vest"], bevel=0.02, segments=2),
        fl.box("plate_back", (0.32, 0.06, 0.32), (0, 0.13, 0.12), m["vest"], bevel=0.02, segments=2),
        fl.loft("cummerbund", [(-0.08, 0.19, 0.13), (0.0, 0.2, 0.135)], m["vest"], verts=16),
        fl.box("strap_l", (0.05, 0.27, 0.02), (0.1, 0, 0.27), m["vest"], bevel=0.005),
        fl.box("strap_r", (0.05, 0.27, 0.02), (-0.1, 0, 0.27), m["vest"], bevel=0.005),
        fl.box("radio", (0.05, 0.04, 0.1), (0.13, -0.15, 0.16), m["detail"], bevel=0.006),
        fl.box("antenna", (0.008, 0.008, 0.18), (0.13, 0.15, 0.3), m["detail"]),
        fl.box("id_panel", (0.16, 0.005, 0.05), (0, -0.168, 0.22), m["accent"]),
        *pouches(0.0, 3, -0.175, m["pouch"]),
    ])
    variant("vest_chestrig", chest, [
        fl.box("rig", (0.3, 0.04, 0.16), (0, -0.14, 0.02), m["vest"], bevel=0.015),
        fl.box("rig_strap_l", (0.04, 0.26, 0.02), (0.09, 0, 0.24), m["vest"]),
        fl.box("rig_strap_r", (0.04, 0.26, 0.02), (-0.09, 0, 0.24), m["vest"]),
        *pouches(0.03, 4, -0.165, m["pouch"]),
    ])
    variant("vest_light", chest, [
        fl.loft("soft", [(-0.03, 0.195, 0.13), (0.2, 0.205, 0.13)], m["vest"], verts=18),
        fl.box("light_panel", (0.2, 0.005, 0.05), (0, -0.133, 0.15), m["accent"]),
        fl.box("light_pouch", (0.06, 0.035, 0.08), (0.08, -0.14, 0.02), m["pouch"], bevel=0.01),
    ])
    variant("vest_float", chest, [
        fl.box("float_l", (0.14, 0.08, 0.3), (0.08, -0.13, 0.1), m["accent"], bevel=0.035, segments=2),
        fl.box("float_r", (0.14, 0.08, 0.3), (-0.08, -0.13, 0.1), m["accent"], bevel=0.035, segments=2),
        fl.loft("float_collar", [(0.2, 0.15, 0.13), (0.28, 0.13, 0.11)], m["accent"], verts=16),
        fl.box("float_back", (0.3, 0.07, 0.3), (0, 0.13, 0.1), m["accent"], bevel=0.03),
        fl.box("float_strobe", (0.03, 0.03, 0.03), (0.12, -0.18, 0.2), m["reflect"], bevel=0.006),
    ])
    variant("backpack", chest, [
        fl.box("pack", (0.26, 0.12, 0.32), (0, 0.2, 0.08), m["pouch"], bevel=0.03, segments=2),
        fl.box("pack_top", (0.2, 0.08, 0.06), (0, 0.21, 0.25), m["vest"], bevel=0.02),
    ])
    variant("reflective", chest, [
        fl.loft("refl_band", [(0.1, 0.207, 0.128), (0.13, 0.208, 0.129)], m["reflect"], verts=18),
    ])
    variant("collar", chest, [
        fl.loft("collar_m", [(0.22, 0.12, 0.1), (0.3, 0.1, 0.09)], m["cloth"], verts=16),
    ])
    variant("hood_down", chest, [
        fl.sphere("hood_back", 0.1, (0, 0.11, 0.25), m["cloth"], scale=(1.2, 0.7, 0.7)),
    ])
    # holster on right thigh
    th_r = [o for o in fl.bpy.data.objects if o.name == "j_thigh_R"][0]
    variant("holster", th_r, [
        fl.box("holster_m", (0.04, 0.09, 0.16), (-0.1, 0.0, -0.14), m["detail"], bevel=0.012),
    ])


def build():
    make()
    fl.finalize()
    tris = fl.tri_count()
    path = os.path.join(OUT, "operator.glb")
    size = fl.export_glb(path, {"rig": "segmented-v1"})
    print(f"  operator: {tris} tris, {size // 1024} KB")
    return {"asset": "operator", "tris": tris, "bytes": size}


if __name__ == "__main__":
    # Standalone run = preview of the procedural gear on its old segmented body, written to the temp
    # folder. The shipped operator is built by blender/importers/operator_ubc.py, which uses make().
    import tempfile

    OUT = tempfile.gettempdir()
    rep = build()
    print(f"  preview written to {os.path.join(OUT, 'operator.glb')}")
