"""
The flags of Capture the Flag: what does not move of them. The cloth is made and moved by the game
(apps/game-client/src/engine/flags.ts), with the colours and the emblem of the side it belongs to.

Output: apps/game-client/public/assets/props/flag.glb with two props:
  p_flag_stand   a heavy round foot with a sleeve and three fins; origin on the ground under its middle
  p_flag_pole    the pole with two clips and a knob, 2.1 m; origin at its lower end

Run: python -I blender/generators/field_flag.py && node tools/pack-glb.mjs apps/game-client/public/assets/props/flag.glb
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "lib"))
import fl  # noqa: E402

OUT = os.path.join(HERE, "..", "..", "apps", "game-client", "public", "assets", "props", "flag.glb")
fl.reset()
steel = fl.mat("flag_steel", (0.09, 0.095, 0.1), 0.55, 0.85)
edge = fl.mat("flag_worn", (0.36, 0.36, 0.35), 0.38, 1.0)
alu = fl.mat("flag_alu", (0.55, 0.56, 0.57), 0.34, 1.0)
rubber = fl.mat("flag_rubber", (0.02, 0.02, 0.021), 0.85)
brass = fl.mat("flag_brass", (0.5, 0.34, 0.12), 0.32, 1.0)

stand = fl.empty("p_flag_stand")
fl.cyl("rim", 0.235, 0.018, (0, 0, 0.009), rubber, "Z", 40, stand)
fl.cyl("plate", 0.23, 0.03, (0, 0, 0.032), steel, "Z", 40, stand, bevel=0.006)
fl.torus("lip", 0.222, 0.006, (0, 0, 0.046), edge, stand, seg=40, mseg=6)
fl.cyl("collar", 0.06, 0.03, (0, 0, 0.06), steel, "Z", 24, stand, bevel=0.005)
fl.cyl("sleeve", 0.032, 0.25, (0, 0, 0.17), steel, "Z", 20, stand, bevel=0.003)
fl.torus("mouth", 0.031, 0.005, (0, 0, 0.295), edge, stand, seg=20, mseg=6)
for i in range(3):
    a = i * math.tau / 3
    fl.box(f"fin{i}", (0.11, 0.008, 0.13), (math.cos(a) * 0.082, math.sin(a) * 0.082, 0.112), steel, 0.002, stand, (0, 0, a), taper=None)
    b = a + math.tau / 6
    fl.cyl(f"bolt{i}", 0.014, 0.014, (math.cos(b) * 0.165, math.sin(b) * 0.165, 0.052), edge, "Z", 6, stand, smooth=False)
# the wing screw that holds the pole
fl.cyl("screw", 0.007, 0.05, (0.045, 0, 0.23), edge, "X", 10, stand)
fl.box("wing", (0.006, 0.05, 0.016), (0.072, 0, 0.23), edge, 0.003, stand)

pole = fl.empty("p_flag_pole")
fl.cyl("tube_low", 0.019, 1.1, (0, 0, 0.55), alu, "Z", 18, pole)
fl.cyl("joint", 0.0225, 0.09, (0, 0, 1.1), steel, "Z", 18, pole, bevel=0.003)
fl.cyl("tube_high", 0.0165, 0.98, (0, 0, 1.58), alu, "Z", 18, pole)
fl.cyl("grip", 0.0225, 0.24, (0, 0, 0.78), rubber, "Z", 18, pole, bevel=0.003)
fl.cyl("foot", 0.0215, 0.05, (0, 0, 0.025), rubber, "Z", 16, pole, bevel=0.004)
for z in (1.41, 2.0):
    fl.cyl(f"clip{z}", 0.0215, 0.024, (0, 0, z), steel, "Z", 16, pole, bevel=0.002)
    fl.torus(f"ring{z}", 0.011, 0.0028, (0.031, 0, z), edge, pole, rot=(math.pi / 2, 0, 0), seg=14, mseg=6)
fl.cyl("cap", 0.02, 0.02, (0, 0, 2.08), brass, "Z", 16, pole, bevel=0.003)
fl.sphere("knob", 0.03, (0, 0, 2.115), brass, (1, 1, 1.1), 18, 12, pole)
fl.consolidate(stand, ())
fl.consolidate(pole, ())
print("tris", fl.tri_count())
print(fl.export_glb(OUT, {"source": "blender/generators/field_flag.py"}))
