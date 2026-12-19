"""
Weapon + attachment generator. Every weapon is modelled from parametric parts:
receiver, barrel, handguard, stock, grip, magazine, sights. Outputs one GLB per weapon
and per attachment into apps/game-client/public/assets/weapons/.

Run: python blender/generators/weapons.py   (uses the bpy module)
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "lib"))
import fl  # noqa: E402

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "apps", "game-client", "public", "assets", "weapons")
REPORT = []


def materials(accent="#3a3d36"):
    return {
        "body": fl.mat("wpn_body", "#2b2d30", rough=0.55, metal=0.15),
        "metal": fl.mat("wpn_metal", "#17181a", rough=0.38, metal=0.85),
        "accent": fl.mat("wpn_accent", accent, rough=0.75, metal=0.0),
        "detail": fl.mat("wpn_detail", "#6c6e70", rough=0.3, metal=0.9),
        "glass": fl.mat("wpn_glass", "#1a2a33", rough=0.05, metal=0.2, alpha=0.35),
        "glow": fl.mat("wpn_glow", "#ff2a2a", rough=0.5, emission="#ff2a2a", emission_strength=6.0),
        "rubber": fl.mat("wpn_rubber", "#101010", rough=0.95),
    }


def rail(name, y0, y1, z, m, parent, width=0.022):
    """Picatinny-style rail with teeth."""
    parts = [fl.box(name + "_base", (width, abs(y1 - y0), 0.008), (0, (y0 + y1) / 2, z), m["metal"], bevel=0.001, parent=parent)]
    n = int(abs(y1 - y0) / 0.01)
    for i in range(n):
        y = min(y0, y1) + 0.005 + i * 0.01
        parts.append(fl.box(f"{name}_t{i}", (width + 0.004, 0.005, 0.005), (0, y, z + 0.006), m["metal"], parent=parent))
    return fl.join(parts, name)


def iron_sights(m, parent, z, rear_y, front_y):
    rs = fl.join([
        fl.box("rs_base", (0.024, 0.018, 0.012), (0, rear_y, z + 0.006), m["metal"], bevel=0.002, parent=parent),
        fl.box("rs_ear_l", (0.004, 0.01, 0.018), (0.008, rear_y, z + 0.02), m["metal"], parent=parent),
        fl.box("rs_ear_r", (0.004, 0.01, 0.018), (-0.008, rear_y, z + 0.02), m["metal"], parent=parent),
    ], "rear_sight")
    fs = fl.join([
        fl.box("fs_base", (0.02, 0.016, 0.014), (0, front_y, z + 0.007), m["metal"], bevel=0.002, parent=parent),
        fl.box("fs_post", (0.003, 0.004, 0.016), (0, front_y, z + 0.022), m["metal"], parent=parent),
        fl.box("fs_wing_l", (0.003, 0.012, 0.02), (0.009, front_y, z + 0.02), m["metal"], parent=parent),
        fl.box("fs_wing_r", (0.003, 0.012, 0.02), (-0.009, front_y, z + 0.02), m["metal"], parent=parent),
    ], "front_sight")
    fl.empty("sight", (0, rear_y + 0.02, z + 0.027), parent)
    fl.empty("sight_front", (0, front_y, z + 0.027), parent)
    return rs, fs


def magazine(name, m, parent, loc, length, depth=0.06, width=0.026, curve=0.0, mat_key="body"):
    """Curved box magazine extending downwards from loc."""
    segs = 6
    parts = []
    for i in range(segs):
        t0 = i / segs
        zc = loc[2] - length * (t0 + 0.5 / segs)
        yc = loc[1] - curve * (t0 + 0.5 / segs) ** 1.6 * length
        parts.append(fl.box(f"{name}_s{i}", (width, depth, length / segs + 0.002), (loc[0], yc, zc), m[mat_key], bevel=0.003, parent=parent, rot=(-curve * t0 * 0.8, 0, 0)))
    parts.append(fl.box(f"{name}_base", (width + 0.006, depth + 0.012, 0.012), (loc[0], loc[1] - curve * length * 0.95, loc[2] - length - 0.004), m["metal"], bevel=0.003, parent=parent, rot=(-curve * 0.8, 0, 0)))
    return fl.join(parts, name)


# Built from licensed source models by blender/importers/*.py instead (see blender/vendor/*/SOURCE.md).
# Set FRONTLINE_PROCEDURAL_ALL=1 to regenerate the old procedural stand-ins anyway.
VENDOR_BUILT = set() if os.environ.get("FRONTLINE_PROCEDURAL_ALL") else {"w_kv7", "a_ranger", "a_vgrip", "a_suppressor"}


def finish(root, name, extras):
    if name in VENDOR_BUILT:
        print(f"  {name}: skipped (built by blender/importers from a vendor model)")
        return
    if root is not None:
        fl.consolidate(root)
    fl.finalize()
    tris = fl.tri_count()
    path = os.path.join(OUT, name + ".glb")
    size = fl.export_glb(path, extras)
    REPORT.append({"asset": name, "tris": tris, "bytes": size})
    print(f"  {name}: {tris} tris, {size // 1024} KB")


# ------------------------------------------------------------------ KV-7 Kestrel (AR)
def kv7():
    fl.reset()
    m = materials("#4b4a3f")
    root = fl.empty("w_kv7")
    # upper/lower receiver
    fl.box("upper", (0.038, 0.24, 0.05), (0, 0.02, 0.01), m["body"], bevel=0.004, parent=root)
    fl.box("lower", (0.034, 0.17, 0.045), (0, 0.03, -0.035), m["body"], bevel=0.004, parent=root)
    fl.box("magwell", (0.036, 0.075, 0.04), (0, -0.045, -0.05), m["body"], bevel=0.004, parent=root)
    fl.box("ejection_cover", (0.003, 0.07, 0.02), (-0.0205, 0.0, 0.012), m["metal"], parent=root)
    fl.box("forward_assist", (0.012, 0.025, 0.014), (-0.024, 0.06, 0.02), m["metal"], bevel=0.002, parent=root)
    # handguard (M-LOK style) with slots
    hg = fl.box("handguard", (0.044, 0.30, 0.05), (0, -0.25, 0.012), m["accent"], bevel=0.006, segments=2, parent=root)
    for i in range(5):
        for side in (1, -1):
            fl.box(f"mlok_{i}_{side}", (0.002, 0.03, 0.009), (side * 0.0225, -0.15 - i * 0.05, 0.005), m["metal"], parent=root)
    rail("top_rail", 0.13, -0.38, 0.041, m, root)
    # barrel + gas block + muzzle device
    fl.cyl("barrel", 0.0085, 0.26, (0, -0.52, 0.015), m["metal"], parent=root)
    fl.box("gasblock", (0.02, 0.022, 0.024), (0, -0.42, 0.02), m["metal"], bevel=0.003, parent=root)
    fl.cyl("muzzle_dev", 0.012, 0.055, (0, -0.665, 0.015), m["metal"], verts=8, parent=root)
    fl.empty("muzzle", (0, -0.695, 0.015), root)
    fl.empty("muzzle_mount", (0, -0.65, 0.015), root)
    # stock: buffer tube + adjustable stock
    fl.cyl("buffer", 0.015, 0.16, (0, 0.2, 0.005), m["metal"], parent=root)
    fl.box("stock", (0.04, 0.15, 0.07), (0, 0.29, -0.012), m["accent"], bevel=0.008, segments=2, parent=root, taper=(0.85, 0.7))
    fl.box("buttpad", (0.042, 0.018, 0.12), (0, 0.37, -0.025), m["rubber"], bevel=0.006, parent=root)
    # pistol grip + trigger guard
    fl.box("grip", (0.03, 0.045, 0.1), (0, 0.095, -0.095), m["accent"], bevel=0.006, segments=2, parent=root, rot=(0.32, 0, 0))
    fl.box("trigger_guard", (0.006, 0.07, 0.004), (0, 0.035, -0.072), m["metal"], parent=root)
    fl.box("trigger", (0.005, 0.006, 0.02), (0, 0.04, -0.062), m["detail"], parent=root, rot=(0.25, 0, 0))
    # charging handle (animated bolt)
    bolt = fl.box("bolt", (0.034, 0.03, 0.01), (0, 0.13, 0.038), m["metal"], bevel=0.002, parent=root)
    bolt.name = "bolt"
    # magazine (separate node for reload)
    mag = magazine("mag", m, root, (0, -0.045, -0.06), 0.15, depth=0.062, curve=0.28, mat_key="body")
    mag.name = "mag"
    iron_sights(m, root, 0.045, 0.1, -0.36)
    fl.empty("optic_mount", (0, 0.0, 0.049), root)
    fl.empty("under_mount", (0, -0.27, -0.016), root)
    fl.empty("laser_mount", (-0.024, -0.3, 0.012), root)
    fl.empty("grip_R", (0, 0.095, -0.08), root)
    fl.empty("grip_L", (0, -0.25, -0.012), root)
    fl.empty("eject", (-0.025, 0.0, 0.015), root)
    finish(root, "w_kv7", {"class": "AR"})


# ------------------------------------------------------------------ VX-9 Vesper (SMG)
def vx9():
    fl.reset()
    m = materials("#2f3236")
    root = fl.empty("w_vx9")
    fl.box("receiver", (0.042, 0.28, 0.06), (0, -0.02, 0.005), m["body"], bevel=0.008, segments=2, parent=root)
    fl.box("upper_top", (0.036, 0.26, 0.014), (0, -0.02, 0.042), m["metal"], bevel=0.003, parent=root)
    rail("top_rail", 0.09, -0.12, 0.052, m, root)
    fl.box("shroud", (0.046, 0.12, 0.05), (0, -0.2, 0.008), m["accent"], bevel=0.008, parent=root)
    for i in range(4):
        fl.box(f"vent_{i}", (0.048, 0.012, 0.006), (0, -0.16 - i * 0.025, 0.026), m["metal"], parent=root)
    fl.cyl("barrel", 0.009, 0.09, (0, -0.3, 0.008), m["metal"], parent=root)
    fl.empty("muzzle", (0, -0.345, 0.008), root)
    fl.empty("muzzle_mount", (0, -0.34, 0.008), root)
    # folding stock (wire)
    fl.box("stock_arm_l", (0.006, 0.2, 0.01), (0.018, 0.22, 0.01), m["metal"], parent=root)
    fl.box("stock_arm_r", (0.006, 0.2, 0.01), (-0.018, 0.22, 0.01), m["metal"], parent=root)
    fl.box("stock_pad", (0.045, 0.014, 0.075), (0, 0.32, -0.01), m["rubber"], bevel=0.005, parent=root)
    fl.box("grip", (0.03, 0.045, 0.095), (0, 0.06, -0.075), m["accent"], bevel=0.006, segments=2, parent=root, rot=(0.25, 0, 0))
    fl.box("trigger_guard", (0.006, 0.06, 0.004), (0, 0.005, -0.048), m["metal"], parent=root)
    fl.box("trigger", (0.005, 0.006, 0.018), (0, 0.012, -0.038), m["detail"], parent=root)
    fl.box("fwd_grip_stub", (0.03, 0.03, 0.03), (0, -0.21, -0.035), m["accent"], bevel=0.006, parent=root)
    bolt = fl.box("bolt", (0.008, 0.02, 0.014), (-0.024, -0.05, 0.025), m["detail"], bevel=0.002, parent=root)
    bolt.name = "bolt"
    mag = magazine("mag", m, root, (0, -0.07, -0.025), 0.17, depth=0.032, width=0.024, curve=0.08, mat_key="metal")
    mag.name = "mag"
    iron_sights(m, root, 0.058, 0.08, -0.13)
    fl.empty("optic_mount", (0, -0.01, 0.06), root)
    fl.empty("under_mount", (0, -0.2, -0.018), root)
    fl.empty("laser_mount", (-0.026, -0.2, 0.0), root)
    fl.empty("grip_R", (0, 0.06, -0.06), root)
    fl.empty("grip_L", (0, -0.21, -0.03), root)
    fl.empty("eject", (-0.025, -0.03, 0.02), root)
    finish(root, "w_vx9", {"class": "SMG"})


# ------------------------------------------------------------------ M-12 Breaker (shotgun)
def m12():
    fl.reset()
    m = materials("#1f2022")
    root = fl.empty("w_m12")
    fl.box("receiver", (0.04, 0.2, 0.065), (0, 0.0, 0.0), m["metal"], bevel=0.006, parent=root)
    fl.cyl("barrel", 0.012, 0.5, (0, -0.35, 0.018), m["metal"], parent=root)
    fl.cyl("tube", 0.012, 0.4, (0, -0.3, -0.012), m["metal"], parent=root)
    fl.box("vent_rib", (0.008, 0.48, 0.006), (0, -0.35, 0.033), m["metal"], parent=root)
    pump = fl.box("bolt", (0.05, 0.16, 0.045), (0, -0.22, -0.012), m["accent"], bevel=0.01, segments=2, parent=root)
    for i in range(6):
        fl.box(f"pump_ridge_{i}", (0.054, 0.008, 0.035), (0, -0.16 - i * 0.022, -0.012), m["rubber"], parent=pump)
    pump.name = "bolt"
    fl.box("stock", (0.042, 0.3, 0.08), (0, 0.26, -0.03), m["accent"], bevel=0.01, segments=2, parent=root, rot=(-0.12, 0, 0), taper=(1, 0.6))
    fl.box("buttpad", (0.045, 0.02, 0.13), (0, 0.41, -0.06), m["rubber"], bevel=0.006, parent=root)
    fl.box("grip_wrist", (0.034, 0.08, 0.06), (0, 0.11, -0.05), m["accent"], bevel=0.008, parent=root, rot=(0.4, 0, 0))
    fl.box("trigger_guard", (0.006, 0.07, 0.004), (0, 0.06, -0.048), m["metal"], parent=root)
    fl.box("trigger", (0.005, 0.006, 0.018), (0, 0.06, -0.038), m["detail"], parent=root)
    fl.box("shell_port", (0.003, 0.06, 0.03), (-0.0205, 0.0, 0.005), m["detail"], parent=root)
    mag = fl.box("mag", (0.02, 0.02, 0.02), (0, -0.0, -0.04), m["metal"], parent=root)  # loading gate (shell insert anim)
    mag.name = "mag"
    fl.box("bead", (0.004, 0.004, 0.006), (0, -0.59, 0.039), m["detail"], parent=root)
    fl.box("rear_notch", (0.02, 0.012, 0.01), (0, 0.08, 0.037), m["metal"], parent=root)
    fl.empty("sight", (0, 0.1, 0.046), root)
    fl.empty("sight_front", (0, -0.59, 0.046), root)
    fl.empty("muzzle", (0, -0.6, 0.018), root)
    fl.empty("muzzle_mount", (0, -0.595, 0.018), root)
    fl.empty("optic_mount", (0, 0.0, 0.034), root)
    fl.empty("laser_mount", (-0.03, -0.22, -0.01), root)
    fl.empty("grip_R", (0, 0.11, -0.045), root)
    fl.empty("grip_L", (0, -0.22, -0.02), root)
    fl.empty("eject", (-0.025, 0.0, 0.01), root)
    finish(root, "w_m12", {"class": "SHOTGUN"})


# ------------------------------------------------------------------ SR-3 Sentinel (DMR)
def sr3():
    fl.reset()
    m = materials("#5b5444")
    root = fl.empty("w_sr3")
    fl.box("upper", (0.04, 0.26, 0.052), (0, 0.02, 0.012), m["body"], bevel=0.004, parent=root)
    fl.box("lower", (0.036, 0.18, 0.05), (0, 0.03, -0.035), m["body"], bevel=0.004, parent=root)
    fl.box("handguard", (0.05, 0.38, 0.056), (0, -0.3, 0.012), m["accent"], bevel=0.008, segments=2, parent=root)
    rail("top_rail", 0.14, -0.46, 0.044, m, root)
    fl.cyl("barrel", 0.0105, 0.34, (0, -0.64, 0.015), m["metal"], parent=root)
    fl.cyl("muzzle_dev", 0.016, 0.07, (0, -0.83, 0.015), m["metal"], verts=8, parent=root)
    fl.empty("muzzle", (0, -0.87, 0.015), root)
    fl.empty("muzzle_mount", (0, -0.81, 0.015), root)
    fl.box("stock", (0.044, 0.26, 0.09), (0, 0.27, -0.02), m["accent"], bevel=0.01, segments=2, parent=root, taper=(1, 0.7))
    fl.box("cheek", (0.04, 0.12, 0.02), (0, 0.26, 0.035), m["accent"], bevel=0.006, parent=root)
    fl.box("buttpad", (0.046, 0.02, 0.13), (0, 0.41, -0.03), m["rubber"], bevel=0.006, parent=root)
    fl.box("grip", (0.032, 0.046, 0.1), (0, 0.1, -0.095), m["accent"], bevel=0.006, segments=2, parent=root, rot=(0.3, 0, 0))
    fl.box("trigger_guard", (0.006, 0.07, 0.004), (0, 0.04, -0.072), m["metal"], parent=root)
    bolt = fl.box("bolt", (0.034, 0.03, 0.01), (0, 0.14, 0.042), m["metal"], bevel=0.002, parent=root)
    bolt.name = "bolt"
    mag = magazine("mag", m, root, (0, -0.045, -0.06), 0.1, depth=0.07, width=0.03, curve=0.05, mat_key="metal")
    mag.name = "mag"
    fl.box("bipod_fold", (0.03, 0.12, 0.016), (0, -0.4, -0.025), m["metal"], bevel=0.003, parent=root)
    iron_sights(m, root, 0.048, 0.11, -0.44)
    fl.empty("optic_mount", (0, 0.0, 0.052), root)
    fl.empty("under_mount", (0, -0.3, -0.016), root)
    fl.empty("grip_R", (0, 0.1, -0.08), root)
    fl.empty("grip_L", (0, -0.28, -0.012), root)
    fl.empty("eject", (-0.025, 0.0, 0.015), root)
    finish(root, "w_sr3", {"class": "DMR"})


# ------------------------------------------------------------------ LR-50 Longreach (bolt sniper)
def lr50():
    fl.reset()
    m = materials("#3c4a3a")
    root = fl.empty("w_lr50")
    fl.box("chassis", (0.05, 0.5, 0.06), (0, -0.05, -0.012), m["accent"], bevel=0.01, segments=2, parent=root)
    fl.cyl("action", 0.02, 0.22, (0, 0.02, 0.02), m["metal"], parent=root)
    fl.cyl("barrel", 0.013, 0.62, (0, -0.58, 0.02), m["metal"], r2=0.011, parent=root)
    fl.cyl("brake", 0.02, 0.08, (0, -0.92, 0.02), m["metal"], verts=8, parent=root)
    for i in range(3):
        fl.box(f"brake_port_{i}", (0.045, 0.01, 0.008), (0, -0.9 - i * 0.02, 0.02), m["metal"], parent=root)
    fl.empty("muzzle", (0, -0.965, 0.02), root)
    fl.empty("muzzle_mount", (0, -0.9, 0.02), root)
    bolt = fl.join([
        fl.cyl("bolt_body", 0.008, 0.06, (-0.024, 0.07, 0.03), m["detail"], axis="X", parent=root),
        fl.sphere("bolt_knob", 0.012, (-0.05, 0.07, 0.03), m["detail"], parent=root),
    ], "bolt")
    fl.box("stock", (0.05, 0.3, 0.1), (0, 0.33, -0.03), m["accent"], bevel=0.012, segments=2, parent=root, taper=(1, 0.75))
    fl.box("thumbhole", (0.052, 0.06, 0.03), (0, 0.22, -0.04), m["rubber"], parent=root)
    fl.box("cheek", (0.046, 0.14, 0.024), (0, 0.32, 0.03), m["accent"], bevel=0.008, parent=root)
    fl.box("buttpad", (0.052, 0.022, 0.14), (0, 0.49, -0.04), m["rubber"], bevel=0.008, parent=root)
    fl.box("grip", (0.034, 0.05, 0.09), (0, 0.17, -0.085), m["accent"], bevel=0.008, parent=root, rot=(0.35, 0, 0))
    fl.box("trigger_guard", (0.006, 0.06, 0.004), (0, 0.11, -0.05), m["metal"], parent=root)
    mag = fl.box("mag", (0.032, 0.07, 0.06), (0, -0.04, -0.065), m["metal"], bevel=0.004, parent=root)
    mag.name = "mag"
    # integrated scope
    scope = fl.empty("scope", (0, 0, 0), root)
    fl.cyl("scope_tube", 0.016, 0.3, (0, -0.02, 0.085), m["metal"], parent=scope)
    fl.cyl("scope_obj", 0.026, 0.09, (0, -0.2, 0.085), m["metal"], r2=0.018, parent=scope)
    fl.cyl("scope_eye", 0.021, 0.07, (0, 0.15, 0.085), m["metal"], r2=0.017, parent=scope)
    fl.cyl("scope_turret_top", 0.012, 0.025, (0, -0.02, 0.11), m["detail"], axis="Z", parent=scope)
    fl.cyl("scope_turret_side", 0.012, 0.025, (-0.025, -0.02, 0.085), m["detail"], axis="X", parent=scope)
    fl.cyl("lens_front", 0.023, 0.003, (0, -0.246, 0.085), m["glass"], parent=scope)
    fl.box("ring_f", (0.038, 0.014, 0.05), (0, -0.09, 0.06), m["metal"], bevel=0.003, parent=scope)
    fl.box("ring_r", (0.038, 0.014, 0.05), (0, 0.07, 0.06), m["metal"], bevel=0.003, parent=scope)
    fl.empty("sight", (0, 0.2, 0.085), root)
    fl.empty("sight_front", (0, -0.24, 0.085), root)
    fl.box("bipod_l", (0.01, 0.2, 0.01), (0.02, -0.45, -0.05), m["metal"], parent=root, rot=(0.1, 0, 0))
    fl.box("bipod_r", (0.01, 0.2, 0.01), (-0.02, -0.45, -0.05), m["metal"], parent=root, rot=(0.1, 0, 0))
    fl.empty("grip_R", (0, 0.17, -0.07), root)
    fl.empty("grip_L", (0, -0.25, -0.03), root)
    fl.empty("eject", (-0.03, 0.04, 0.03), root)
    fl.empty("optic_mount", (0, 0.0, 0.06), root)
    finish(root, "w_lr50", {"class": "SNIPER"})


# ------------------------------------------------------------------ P9 Warden (pistol)
def p9():
    fl.reset()
    m = materials("#2a2b2d")
    root = fl.empty("w_p9")
    slide = fl.box("bolt", (0.028, 0.19, 0.032), (0, -0.04, 0.02), m["metal"], bevel=0.004, segments=2, parent=root)
    for i in range(6):
        fl.box(f"serration_{i}", (0.03, 0.003, 0.02), (0, 0.035 - i * 0.006, 0.022), m["detail"], parent=slide)
    slide.name = "bolt"
    fl.box("frame", (0.026, 0.17, 0.022), (0, -0.04, -0.008), m["body"], bevel=0.004, parent=root)
    fl.box("grip", (0.03, 0.05, 0.11), (0, 0.035, -0.068), m["body"], bevel=0.008, segments=2, parent=root, rot=(0.28, 0, 0))
    for i in range(5):
        fl.box(f"stipple_{i}", (0.032, 0.03, 0.006), (0, 0.04 + i * 0.004, -0.04 - i * 0.015), m["rubber"], parent=root, rot=(0.28, 0, 0))
    fl.box("trigger_guard", (0.006, 0.05, 0.004), (0, -0.02, -0.033), m["body"], parent=root)
    fl.box("trigger", (0.005, 0.005, 0.016), (0, -0.008, -0.024), m["detail"], parent=root)
    fl.cyl("barrel_tip", 0.006, 0.012, (0, -0.135, 0.022), m["detail"], parent=root)
    mag = fl.box("mag", (0.024, 0.04, 0.02), (0, 0.04, -0.125), m["metal"], bevel=0.002, parent=root, rot=(0.28, 0, 0))
    mag.name = "mag"
    # rear sight with a notch: the front post sits in the gap, its top on the sight line
    fl.box("rear_sight_base", (0.022, 0.008, 0.004), (0, 0.045, 0.038), m["metal"], parent=root)
    for side in (-1, 1):
        fl.box(f"rear_sight_{'l' if side < 0 else 'r'}", (0.008, 0.008, 0.006), (side * 0.0075, 0.045, 0.041), m["metal"], parent=root)
    fl.box("front_sight", (0.0035, 0.006, 0.007), (0, -0.125, 0.039), m["metal"], parent=root)
    dot = fl.mat("wpn_sightdot", "#ffb347", rough=0.4, emission="#ff9a2e", emission_strength=2.5)
    fl.cyl("front_sight_dot", 0.0011, 0.001, (0, -0.1217, 0.0405), dot, parent=root)
    fl.empty("sight", (0, 0.06, 0.0425), root)
    fl.empty("sight_front", (0, -0.125, 0.0425), root)
    fl.empty("muzzle", (0, -0.142, 0.022), root)
    fl.empty("muzzle_mount", (0, -0.14, 0.022), root)
    fl.empty("optic_mount", (0, 0.0, 0.036), root)
    fl.empty("laser_mount", (0, -0.09, -0.024), root)
    fl.empty("grip_R", (0, 0.04, -0.06), root)
    fl.empty("grip_L", (0, 0.03, -0.08), root)
    fl.empty("eject", (-0.016, -0.02, 0.03), root)
    finish(root, "w_p9", {"class": "PISTOL"})


# ------------------------------------------------------------------ attachments
def attachments():
    def start(name):
        fl.reset()
        return materials(), fl.empty(name)

    m, r = start("a_reddot")
    fl.box("base", (0.026, 0.05, 0.012), (0, 0, 0.006), m["metal"], bevel=0.002, parent=r)
    fl.cyl("tube", 0.017, 0.045, (0, 0, 0.032), m["body"], parent=r)
    fl.cyl("lens", 0.014, 0.002, (0, -0.02, 0.032), m["glass"], parent=r)
    fl.sphere("dot", 0.0012, (0, 0.0, 0.032), m["glow"], parent=r)
    fl.empty("sight", (0, 0.06, 0.032), r)
    finish(r, "a_reddot", {"sightHeight": 0.032})

    m, r = start("a_holo")
    fl.box("base", (0.03, 0.07, 0.014), (0, 0, 0.007), m["body"], bevel=0.003, parent=r)
    fl.box("hood_l", (0.004, 0.05, 0.035), (0.016, -0.005, 0.03), m["body"], bevel=0.002, parent=r)
    fl.box("hood_r", (0.004, 0.05, 0.035), (-0.016, -0.005, 0.03), m["body"], bevel=0.002, parent=r)
    fl.box("hood_t", (0.036, 0.05, 0.004), (0, -0.005, 0.049), m["body"], bevel=0.002, parent=r)
    fl.box("window", (0.028, 0.002, 0.03), (0, -0.025, 0.032), m["glass"], parent=r)
    fl.torus("ring", 0.004, 0.0004, (0, -0.0, 0.032), m["glow"], parent=r, rot=(math.pi / 2, 0, 0), seg=16, mseg=4)
    fl.empty("sight", (0, 0.06, 0.032), r)
    finish(r, "a_holo", {"sightHeight": 0.032})

    m, r = start("a_ranger")
    fl.box("base", (0.026, 0.06, 0.014), (0, 0, 0.007), m["metal"], bevel=0.002, parent=r)
    fl.cyl("tube", 0.016, 0.13, (0, 0, 0.04), m["body"], parent=r)
    fl.cyl("obj", 0.021, 0.04, (0, -0.08, 0.04), m["body"], r2=0.016, parent=r)
    fl.cyl("eye", 0.019, 0.035, (0, 0.08, 0.04), m["body"], r2=0.016, parent=r)
    fl.cyl("lens", 0.019, 0.002, (0, -0.1, 0.04), m["glass"], parent=r)
    fl.empty("sight", (0, 0.11, 0.04), r)
    finish(r, "a_ranger", {"sightHeight": 0.04})

    m, r = start("a_comp")
    fl.cyl("body", 0.014, 0.06, (0, -0.03, 0), m["metal"], verts=8, parent=r)
    for i in range(3):
        fl.box(f"port_{i}", (0.03, 0.006, 0.006), (0, -0.015 - i * 0.015, 0.008), m["detail"], parent=r)
    fl.empty("muzzle", (0, -0.062, 0), r)
    finish(r, "a_comp", {"length": 0.06})

    m, r = start("a_suppressor")
    fl.cyl("can", 0.02, 0.17, (0, -0.085, 0), m["body"], verts=20, bevel=0.004, parent=r)
    fl.cyl("cap", 0.016, 0.01, (0, -0.172, 0), m["metal"], parent=r)
    fl.empty("muzzle", (0, -0.18, 0), r)
    finish(r, "a_suppressor", {"length": 0.17})

    m, r = start("a_flash")
    fl.cyl("body", 0.012, 0.05, (0, -0.025, 0), m["metal"], verts=10, parent=r)
    for i in range(4):
        a = i * math.pi / 2
        fl.box(f"slot_{i}", (0.003, 0.03, 0.003), (math.cos(a) * 0.012, -0.035, math.sin(a) * 0.012), m["detail"], parent=r)
    fl.empty("muzzle", (0, -0.052, 0), r)
    finish(r, "a_flash", {"length": 0.05})

    m, r = start("a_vgrip")
    fl.box("clamp", (0.026, 0.04, 0.012), (0, 0, -0.006), m["metal"], bevel=0.002, parent=r)
    fl.cyl("grip", 0.015, 0.09, (0, 0, -0.055), m["body"], axis="Z", r2=0.017, parent=r)
    finish(r, "a_vgrip", {})

    m, r = start("a_agrip")
    fl.box("clamp", (0.026, 0.06, 0.012), (0, 0, -0.006), m["metal"], bevel=0.002, parent=r)
    fl.box("wedge", (0.024, 0.07, 0.03), (0, 0.0, -0.025), m["body"], bevel=0.006, parent=r, taper=(1, 0.3))
    finish(r, "a_agrip", {})

    m, r = start("a_laser")
    fl.box("box", (0.022, 0.05, 0.026), (0, 0, 0), m["body"], bevel=0.003, parent=r)
    fl.cyl("lens", 0.005, 0.004, (0, -0.026, 0.004), m["glow"], parent=r)
    fl.empty("beam", (0, -0.03, 0.004), r)
    finish(r, "a_laser", {})

    for name, length in (("a_extmag", 0.22), ("a_fastmag", 0.15)):
        m, r = start(name)
        mag = magazine("mag", m, r, (0, 0, 0), length, depth=0.062, curve=0.28)
        if name == "a_fastmag":
            fl.box("pull_tab", (0.012, 0.02, 0.03), (0, -0.04, -length - 0.02), m["rubber"], parent=r)
        finish(r, name, {"length": length})


# ------------------------------------------------------------------ first person arms
def arms():
    fl.reset()
    glove = fl.mat("glove", "#2b2a28", rough=0.85)
    sleeve = fl.mat("sleeve", "#33404a", rough=0.9)
    skin = fl.mat("skin", "#c99a7a", rough=0.6)
    watch = fl.mat("detail", "#111111", rough=0.4, metal=0.6)
    for side, sx in (("R", -1), ("L", 1)):
        root = fl.empty("arm_" + side)
        # hand pivot at origin, forearm extends towards +Y (back towards the elbow)
        fl.box("palm", (0.075, 0.09, 0.034), (0, 0.0, 0.0), glove, bevel=0.014, segments=3, parent=root)
        fl.box("fingers", (0.072, 0.03, 0.05), (sx * 0.004, -0.048, -0.02), glove, bevel=0.012, segments=2, parent=root)
        fl.cyl("thumb", 0.011, 0.055, (sx * -0.038, -0.03, 0.012), glove, parent=root, rot=(math.pi / 2 - 0.4, 0, sx * 0.6))
        fl.box("knuckle_pad", (0.07, 0.03, 0.01), (0, -0.03, 0.019), fl.mat("rubber", "#151515", rough=0.9), bevel=0.004, parent=root)
        fl.loft("forearm", [(0.03, 0.034, 0.03), (0.09, 0.042, 0.036), (0.2, 0.047, 0.042), (0.32, 0.05, 0.045)], skin, verts=14, parent=root, loc=(0, 0, 0)).rotation_euler = (-math.pi / 2, 0, 0)
        fl.loft("sleeve", [(0.1, 0.05, 0.046), (0.18, 0.054, 0.05), (0.42, 0.058, 0.054)], sleeve, verts=14, parent=root).rotation_euler = (-math.pi / 2, 0, 0)
        fl.loft("cuff", [(0.04, 0.04, 0.036), (0.07, 0.042, 0.037)], glove, verts=14, parent=root).rotation_euler = (-math.pi / 2, 0, 0)
        if side == "L":
            fl.box("watch", (0.03, 0.03, 0.012), (0, 0.085, 0.04), watch, bevel=0.003, parent=root)
    finish(None, "arms", {})


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for f in (kv7, vx9, m12, sr3, lr50, p9, attachments, arms):
        print("generating", f.__name__)
        f()
    with open(os.path.join(OUT, "_report.json"), "w") as fh:
        json.dump(REPORT, fh, indent=1)
