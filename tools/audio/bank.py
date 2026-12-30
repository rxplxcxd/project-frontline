"""
Builds the sounds of the world: bullet hits, breaking, landing pieces and blasts, each for its
material. Every clip is layered from CC0 recordings (tools/audio/sources.json), levelled by ear-like
loudness and written into one MP3 with an index, so the game fetches a single small file.

  python -I tools/audio/bank.py .asset-cache apps/game-client/public/audio/world apps/game-client/src/content/worldSounds.json [sheet.jpg]

Clips are named <family>_<size> or hit_<surface>; apps/game-client/src/audio/worldSounds.ts plays them.
A layer is (recording, gain, start s, speed, length s, low-pass Hz, high-pass Hz); speed below 1 makes it
bigger and deeper.
"""
import json
import os
import subprocess
import sys

import numpy as np
from scipy.signal import butter, sosfilt

CACHE, OUT, INDEX = sys.argv[1:4]
HERE = os.path.dirname(os.path.abspath(__file__))
SR = 44100
SRC = json.load(open(f"{HERE}/sources.json"))
rng = np.random.default_rng(20261222)
_loaded, used = {}, set()


def rec(name):
    """A recording by '<pack>/<file without ending>', mono, silence cut off, peak 1."""
    if name in _loaded:
        return _loaded[name]
    pack, n = name.split("/")
    d = f"{CACHE}/{SRC[pack]['cache']}"
    hits = [os.path.join(r, f) for r, _, fs in os.walk(d) for f in fs if os.path.splitext(f)[0].replace(".mp3", "") == n and "__MACOSX" not in r and not f.endswith((".json", ".txt"))]
    if not hits:
        raise SystemExit(f"{name}: no such recording in {d}")
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", sorted(hits)[0], "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    a = np.frombuffer(raw, np.float32).astype(np.float64)
    a = a / np.abs(a).max()
    on = np.flatnonzero(np.abs(a) > 0.02)
    a = a[max(0, on[0] - 40) : on[-1] + 1]
    used.add(pack)
    _loaded[name] = a
    return a


def band(a, lo=None, hi=None):
    if lo:
        a = sosfilt(butter(3, min(lo, SR * 0.45), "low", fs=SR, output="sos"), a)
    if hi:
        a = sosfilt(butter(2, hi, "high", fs=SR, output="sos"), a)
    return a


def L(name, gain=1.0, at=0.0, speed=1.0, cut=None, lo=None, hi=None, skip=0.0):
    a = rec(name) if isinstance(name, str) else name
    a = a[int(skip * SR) :]
    if skip:  # taken out of the middle: no click at the start
        a = a.copy()
        a[: int(0.006 * SR)] *= np.linspace(0, 1, int(0.006 * SR))
    if speed != 1:
        n = int(len(a) / speed)
        a = np.interp(np.arange(n) * speed, np.arange(len(a)), a)
    if cut and len(a) > cut * SR:
        a = a[: int(cut * SR)].copy()
        k = min(len(a), int(max(0.02, cut * 0.45) * SR))
        a[-k:] *= np.linspace(1, 0, k) ** 1.6
    return band(a.copy(), lo, hi) * gain, at


def thump(f0, f1, decay, gain=1.0, at=0.0):
    """The weight of a big thing: a short falling tone, felt more than heard."""
    n = int(decay * 5 * SR)
    t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t / (decay * 0.35))
    a = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / decay)
    a[: int(0.002 * SR)] *= np.linspace(0, 1, int(0.002 * SR))
    return a * gain, at


def whine(f0, f1, dur, gain=1.0, at=0.0):
    """A bullet glancing off: a tumbling, falling whistle with air around it."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t / (dur * 0.42)) + 40 * np.sin(2 * np.pi * (31 + 12 * rng.random()) * t)
    ph = 2 * np.pi * np.cumsum(f) / SR
    tone = np.sin(ph) + 0.35 * np.sin(2.01 * ph) + 0.12 * np.sin(3.02 * ph)
    wob = 0.72 + 0.28 * np.sin(2 * np.pi * (24 + 10 * rng.random()) * t + rng.random() * 6)
    air = band(rng.standard_normal(n), f0 * 1.6, f1 * 0.9) * 0.22
    e = np.minimum(t / 0.012, 1) * np.exp(-t / (dur * 0.36))
    return (tone * wob + air) * e * gain * 0.5, at


def rubble(names, n, span, gain, speed=(0.7, 1.2), start=0.05):
    """Bits raining down: many small recordings, dense at first, thinning out."""
    out = []
    for i in range(n):
        at = start + span * (i / n) ** 1.5 + rng.random() * span * 0.06
        g = gain * (1 - 0.75 * at / (span + start)) * (0.5 + 0.7 * rng.random())
        out.append(L(names[int(rng.integers(len(names)))], g, at, speed[0] + (speed[1] - speed[0]) * rng.random()))
    return out


ROCKS = [f"bf/bfh1_rock_falling_0{i}" for i in (2, 4, 5, 6, 7, 8, 9)] + ["bf/bfh1_rock_hit_01"]
STICKS = [f"mw/wood_falling_0{i}" for i in (2, 3, 4)] + ["bf/bfh1_wood_breaking_02", "mw/wood_cracking_02", "mw/wood_cracking_04", "bf/bfh1_wood_falling_02"]
SHARDS = ["bf/bfh1_glass_falling_01", "bf/bfh1_glass_falling_03", "bf/bfh1_glass_falling_04", "bf/bfh1_glass_hit_01", "bf/bfh1_glass_hit_02", "sx/sfx100v2_glass_04"]
SCRAP = ["bf/bfh1_metal_falling_03", "bf/bfh1_metal_falling_04", "bf/bfh1_metal_falling_05", "mw/metal_hit_02", "wm/metal2", "mi/clink2"]


def BREATH(skip, dur):
    """A single breath, a little slower than it was taken, without the hum below and the hiss above it."""
    return L("om/breath-male", 1, 0, 0.86, dur / 0.86, 8500, 150, skip)


def CLOTH(skip, dur, gain=1.0, at=0.0, speed=1.0):
    """A piece of somebody handling heavy cloth, without the rumble below it."""
    return L("fr/rustling", gain, at, speed, dur, 9000, 140, skip)


def tablets(n, span, gain):
    """Tablets knocking about in a plastic box."""
    out = []
    for i in range(n):
        at = span * (i / n) ** 1.2 + rng.random() * 0.02
        out.append(L(W + ("wood12", "wood9", "wood3")[i % 3], gain * (0.45 + 0.55 * rng.random()), at, 2.3 + 0.9 * rng.random(), 0.05, 11000, 900))
    return out


def roller(dur, speed):
    """Two small wheels on a steel rope: a dry whirr that beats with their turns, and the rope singing under them."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    turn = 0.62 + 0.38 * np.abs(np.sin(np.pi * 33 * speed * t)) ** 3
    air = band(rng.standard_normal(n), 5200, 700) * turn
    rope = band(rng.standard_normal(n), 1500 * speed, 1150 * speed) * (0.8 + 0.2 * np.sin(2 * np.pi * 7 * t)) * 1.6
    e = np.minimum(np.minimum(t / 0.12, 1), np.minimum((dur - t) / 0.14, 1))
    return [((air * 0.5 + rope * 0.5) * e * 0.5, 0.0), L("mi/clink2", 0.12, 0.2, 1.4, 0.06, 7000, 600), L("mi/clink2", 0.1, 0.71, 1.25, 0.06, 7000, 600)]


RUSTLE = "rustle01"
B, M, C, W = "bf/bfh1_", "mw/", "cr/", "wm/"

CLIPS = {
    # ---- bullets
    "hit_stone": [
        [L("qi/qubodupImpactStone", 0.6, 0, 1.3, 0.16), L(B + "rock_falling_06", 0.9), L(B + "rock_breaking_03", 0.3, 0.035, 1.1, 0.3)],
        [L(B + "rock_hit_01", 1), L("qi/qubodupImpactStone", 0.55, 0, 1.45, 0.14), L(B + "rock_falling_07", 0.35, 0.05)],
        [L(B + "rock_falling_05", 0.9), L(B + "rock_falling_08", 0.6, 0.004, 1.1), L(B + "rock_falling_04", 0.25, 0.09)],
        [L(B + "rock_breaking_01", 0.9, 0, 1.2, 0.26), L("qi/qubodupImpactStone", 0.45, 0, 1.5, 0.12)],
        [L(B + "rock_falling_09", 0.9, 0, 1.1, 0.34), L(B + "hit_08", 0.5)],
    ],
    "hit_metal": [
        [L("mi/clink1_0", 0.9), L(B + "metal_hit_01", 0.7)],
        [L("mi/clink2", 0.9), L(M + "metal_hit_02", 0.55)],
        [L("mi/clink3", 0.9), L(B + "metal_hit_03", 0.5)],
        [L(W + "metal3", 0.8, 0, 1.12), L(M + "metal_hit_04", 0.7)],
        [L(W + "metal7", 0.8), L(M + "metal_hit_05", 0.7)],
    ],
    "ricochet": [
        [whine(3300, 1150, 0.5, 0.8, 0.006), L(M + "metal_hit_02", 0.5)],
        [whine(2500, 780, 0.62, 0.8, 0.006), L("mi/clink2", 0.45)],
        [whine(4100, 1700, 0.38, 0.75, 0.004), L(B + "metal_hit_01", 0.6)],
        [whine(1900, 640, 0.55, 0.8, 0.008), L(B + "rock_hit_01", 0.6)],
    ],
    "hit_sheet": [
        [L(M + "metal_sheet_01", 1), L(B + "metal_hit_01", 0.35)],
        [L(M + "metal_sheet_02", 1, 0, 1.08), L(M + "metal_hit_01", 0.35)],
        [L(M + "metal_sheet_04", 1)],
        [L(M + "metal_sheet_05", 1, 0, 1.1), L(M + "metal_hit_04", 0.3)],
        [L(W + "metal6", 0.7, 0, 0.9), L(M + "metal_sheet_01", 0.7, 0, 0.88)],
    ],
    "hit_wood": [
        [L(M + "wood_hit_01", 0.9), L(M + "wood_cracking_02", 0.7), L(M + "wood_hit_07", 0.35)],
        [L(M + "wood_hit_03", 0.9), L(M + "wood_cracking_04", 0.6, 0.004)],
        [L(M + "wood_hit_06", 0.9, 0, 0.9), L(B + "wood_breaking_02", 0.6)],
        [L("sx/sfx100v2_wood_02", 0.9, 0, 1, 0.2), L(M + "wood_cracking_03", 0.4, 0.02)],
        [L("sx/sfx100v2_wood_01", 0.8, 0, 1.1, 0.2), L(M + "wood_hit_04", 0.5)],
    ],
    "hit_plaster": [
        [L(B + "hit_08", 0.9), L(B + "rock_falling_08", 0.5, 0.01, 0.9, None, 5000)],
        [L(B + "hit_06", 0.8, 0, 1.2, 0.16), L("cc/impactcrunch04", 0.5, 0.0, 1.3, 0.22, 6000, None, 0.12)],
        [L(B + "rock_falling_02", 0.9, 0, 1.1, None, 5500), L(M + "wood_hit_07", 0.4)],
    ],
    "hit_ceramic": [
        [L(B + "glass_hit_01", 0.8, 0, 0.72), L(B + "rock_falling_06", 0.7)],
        [L("sa/glass_02", 0.9, 0, 0.82), L(B + "rock_hit_01", 0.6), L(B + "rock_falling_04", 0.3, 0.06)],
        [L(B + "hit_12", 0.8), L(B + "glass_falling_01", 0.3, 0.05, 0.7)],
    ],
    "hit_glass": [
        [L(B + "glass_hit_02", 0.9), L(B + "glass_falling_01", 0.4, 0.04)],
        [L("sx/sfx100v2_glass_04", 0.9), L(B + "glass_falling_03", 0.45, 0.03)],
        [L("sa/glass_01", 0.9), L(B + "glass_hit_01", 0.45, 0.02, 1.1)],
        [L("sa/glass_05", 0.9), L(B + "glass_breaking_05", 0.4, 0.02, 1.15, 0.2)],
    ],
    "hit_plastic": [
        [L(W + "wood17", 0.9, 0, 0.9), L(B + "hit_09", 0.5)],
        [L(W + "wood15", 0.9), L(B + "hit_04", 0.5)],
        [L(W + "wood6", 0.8, 0, 0.85), L(B + "hit_03", 0.5)],
    ],
    "hit_soft": [
        [L(M + "wood_hit_09", 1, 0, 1.1, None, 1700), L("rp/cloth3", 0.4, 0, 1.2, 0.16)],
        [L(B + "hit_02", 0.9, 0, 1.3, 0.16, 1500), L("rp/cloth1", 0.4, 0, 1.3, 0.16)],
        [L("sx/sfx100v2_wood_hit_02", 1, 0, 1.2, None, 1600), L("rp/cloth4", 0.35, 0.005, 1.2, 0.16)],
    ],
    "hit_earth": [
        [L(M + "wood_hit_08", 0.9, 0, 1.0, None, 1400), L("st/gravel", 0.5, 0.0, 1.2, 0.16)],
        [L("sx/sfx100v2_wood_hit_03", 0.8, 0, 0.8, 0.14, 1600), L(B + "rock_falling_02", 0.5, 0.01, 0.9, None, 3000)],
        [L("qi/qubodupImpactMeat02", 0.7, 0, 0.9, 0.2, 2400), L(B + "rock_falling_08", 0.4, 0.03, 0.8, None, 4000)],
        [L(M + "wood_hit_08", 0.8, 0, 0.85, None, 1200), L(B + "falling_06", 0.35, 0.01, 1.0, 0.22, 4500)],
    ],
    "hit_water": [[L(f"wa/splash_{i}", 1, 0, 1.0, 0.45)] for i in ("02", "05", "09", "12")],
    "hit_plant": [
        [L("rl/rustle03", 0.9, 0, 1.2, 0.24), L(M + "wood_cracking_01", 0.35, 0.01)],
        [L("rl/rustle09", 0.9, 0, 1.2, 0.24), L(M + "wood_cracking_03", 0.3, 0.02)],
        [L("rl/rustle14", 0.9, 0, 1.2, 0.24), L(B + "wood_breaking_02", 0.3, 0.015)],
    ],
    # ---- breaking
    "glass_s": [[L(B + "glass_breaking_02", 1)], [L(B + "glass_breaking_05", 1)], [L("sx/sfx100v2_glass_05", 1)], [L("sa/glass_03", 1), L(B + "glass_falling_01", 0.5, 0.1)]],
    "glass_m": [
        [L(B + "glass_breaking_04", 1), L(B + "glass_breaking_01", 0.5), *rubble(SHARDS, 4, 0.5, 0.3, (0.9, 1.15), 0.2)],
        [L(B + "glass_breaking_06", 1), L("sa/glass_04", 0.6), *rubble(SHARDS, 3, 0.4, 0.3, (0.9, 1.1), 0.35)],
        [L(B + "glass_breaking_03", 1), L(B + "glass_breaking_01", 0.6, 0.0, 0.9), *rubble(SHARDS, 5, 0.6, 0.35, (0.85, 1.1), 0.15)],
    ],
    "glass_l": [
        [L("gb/glass_breaking", 1), L(B + "glass_breaking_01", 0.7), *rubble(SHARDS, 8, 1.1, 0.35, (0.8, 1.1), 0.25)],
        [L("gb/glass_breaking", 0.9, 0.02, 0.86), L(B + "glass_breaking_04", 0.8), thump(130, 70, 0.05, 0.4), *rubble(SHARDS, 9, 1.2, 0.4, (0.75, 1.05), 0.2)],
        [L(B + "glass_breaking_01", 0.9, 0, 0.8), L(B + "glass_breaking_06", 0.9, 0.05, 0.9), L("gb/glass_breaking", 0.5, 0.12, 1.1), *rubble(SHARDS, 8, 1.0, 0.4, (0.8, 1.1), 0.3)],
    ],
    "glass_fall": [[L(B + f"glass_falling_0{i}", 1)] for i in (1, 2, 3, 4)],
    "ceramic_s": [
        [L(B + "breaking_02", 0.9), L(B + "glass_hit_01", 0.6, 0, 0.7)],
        [L("sa/glass_02", 0.8, 0, 0.74), L(B + "rock_falling_05", 0.7), L(B + "rock_falling_04", 0.3, 0.09)],
        [L(B + "glass_breaking_05", 0.9, 0, 0.62), L(B + "rock_falling_06", 0.6)],
    ],
    "ceramic_m": [
        [L(B + "breaking_01", 1), L(B + "glass_breaking_02", 0.4, 0.02, 0.65)],
        [L(B + "glass_breaking_04", 0.8, 0, 0.6), L(B + "rock_breaking_03", 0.8)],
        [L(B + "falling_03", 0.9, 0, 0.85), L(B + "rock_breaking_01", 0.6)],
    ],
    "wood_s": [
        [L(M + "wood_breaking_01", 1)],
        [L(M + "wood_breaking_02", 0.9), L(M + "wood_hit_03", 0.5)],
        [L(B + "wood_breaking_03", 0.9), L(M + "wood_cracking_03", 0.5, 0.02), L(M + "wood_hit_07", 0.4)],
        [L(C + "crack10", 0.9, 0, 1.15, 0.45)],
    ],
    "wood_m": [
        [L(C + "crack07", 1, 0, 1.05), *rubble(STICKS, 3, 0.5, 0.3, start=0.25)],
        [L(C + "crack10", 1, 0, 0.92), L(M + "wood_breaking_01", 0.6), *rubble(STICKS, 4, 0.6, 0.3, start=0.2)],
        [L(C + "impactwood12", 0.9), L(M + "wood_breaking_02", 0.4, 0.03)],
        [L(C + "impactwood14", 0.8), L(C + "crack05", 0.7, 0.04, 1.1, 0.8, None, None, 0.38)],
        [L(C + "crack09", 0.9, 0, 1.0), *rubble(STICKS, 4, 0.5, 0.35, start=0.3)],
    ],
    "wood_l": [
        [L(C + "impactwood13", 0.9, 0, 0.92), L(C + "crack01", 0.8, 0.05), thump(110, 52, 0.09, 0.4), *rubble(STICKS, 7, 1.1, 0.4, (0.6, 1.0), 0.4)],
        [L(C + "impactwood11", 0.9, 0, 0.88), L(C + "crack04", 0.8, 0.03), *rubble(STICKS, 6, 1.0, 0.4, (0.6, 1.0), 0.45)],
        [L(C + "impactwood22", 1), *rubble(STICKS, 5, 0.8, 0.35, (0.65, 1.0), 0.6)],
        [L(C + "impactwood10", 0.9, 0, 0.9), L(C + "crack03", 0.7, 0.06, 1, 1.3), thump(95, 48, 0.1, 0.4)],
    ],
    "wood_fall": [[L(M + "wood_falling_01", 1)], [L(M + "wood_falling_02", 1)], [L(M + "wood_falling_03", 1)], [L(M + "wood_falling_05", 1)], [L(B + "wood_falling_01", 1)], [L(B + "wood_falling_02", 1)]],
    # a tree: the trunk gives way with cracks and a groan, then the crown comes down through the leaves
    "tree_break": [
        [L(C + "crack01", 0.9), L("tr/chop-tree-fall", 0.8, 0.1, 0.9, 1.5), L(C + "crack05", 0.5, 0.5, 0.8, 0.9)],
        [L(C + "crack04", 0.9, 0, 0.92), L("tr/chop-tree-fall", 0.8, 0.15, 0.82, 1.6), L(C + "crack10", 0.6, 0.7, 0.8)],
    ],
    "tree_land": [
        [L("tr/chop-tree-fall", 1, 0, 0.9, None, None, None, 1.55), L("rl/rustle03", 0.8, 0, 0.7), L("rl/rustle14", 0.7, 0.12, 0.6), thump(80, 38, 0.13, 0.7, 0.05), *rubble(STICKS, 5, 0.9, 0.3, (0.6, 0.9), 0.15)],
        [L(C + "impactwood13", 0.8, 0.04, 0.75), L("rl/rustle09", 0.9, 0, 0.65), L("rl/rustle03", 0.7, 0.15, 0.55), thump(76, 36, 0.14, 0.7, 0.06), *rubble(STICKS, 6, 1.0, 0.3, (0.55, 0.9), 0.2)],
    ],
    "plaster_s": [
        [L(B + "breaking_03", 0.9, 0, 1, None, 6000), L(B + "hit_08", 0.5)],
        [L("cc/impactcrunch04", 0.9, 0, 1.1, 0.35, 7000, None, 0.1)],
        [L(B + "rock_falling_02", 0.9, 0, 0.9, None, 6000), L(B + "falling_06", 0.5, 0.02)],
    ],
    "plaster_m": [
        [L("qi/qubodupImpactStone", 0.7, 0, 0.95, 0.35, 5000), L(B + "falling_01", 0.8, 0.04, 0.9, None, 7000)],
        [L("br/rock_break_0", 0.9, 0, 1.05, None, 7000), L("cc/impactcrunch03", 0.5, 0.03, 1, 0.45, 6000)],
        [L(M + "wood_close_01", 0.8, 0, 0.9), L(B + "falling_05", 0.7, 0.03, 1, None, 7000)],
    ],
    "plaster_l": [
        [L("br/rock_break_0", 1, 0, 0.75, None, 6500), L(B + "falling_01", 0.8, 0.08, 0.75, None, 6000), thump(90, 45, 0.1, 0.5), *rubble(ROCKS, 6, 0.9, 0.3, (0.7, 1.0), 0.3)],
        [L("qi/qubodupImpactWood", 0.9, 0, 0.75, None, 5000), L(B + "falling_04", 0.7, 0.05, 0.9, 1.1, 6000), thump(85, 42, 0.1, 0.5), *rubble(ROCKS, 6, 0.9, 0.3, (0.7, 1.0), 0.35)],
    ],
    "stone_s": [
        [L("qi/qubodupImpactStone", 0.8, 0, 1.1, 0.3), L(B + "rock_breaking_03", 0.8, 0.01)],
        [L(B + "rock_breaking_01", 1, 0, 0.95), L(B + "hit_06", 0.4)],
        [L(B + "rock_falling_09", 0.9, 0, 0.85), L("qi/qubodupImpactStone", 0.6, 0, 1.0, 0.3)],
        [L("br/rock_break_0", 0.9, 0, 1.25), L(B + "rock_falling_07", 0.5, 0.08, 0.9)],
    ],
    "stone_m": [
        [L("br/rock_break_0", 1, 0, 0.9), L(B + "rock_breaking_02", 0.8, 0.03, 0.85), thump(100, 50, 0.07, 0.5), *rubble(ROCKS, 6, 0.8, 0.4, (0.65, 1.0), 0.15)],
        [L("qi/qubodupImpactStone", 1, 0, 0.75), L(B + "falling_01", 0.8, 0.05, 0.85), *rubble(ROCKS, 7, 0.9, 0.4, (0.6, 1.0), 0.2)],
        [L(B + "rock_breaking_01", 1, 0, 0.7), L("cc/impactcrunch03", 0.5, 0.04, 0.8), thump(105, 48, 0.07, 0.5), *rubble(ROCKS, 7, 0.9, 0.4, (0.6, 0.95), 0.2)],
        [L("br/rock_break_0", 1, 0, 0.8), L(B + "rock_falling_03", 0.8, 0.08, 0.8), *rubble(ROCKS, 6, 0.8, 0.4, (0.6, 1.0), 0.25)],
    ],
    "stone_l": [
        [L("br/rock_break_0", 1, 0, 0.6), L("cv/cave_in_-_starninjas_0", 0.75, 0.05, 0.8, 1.9), thump(75, 34, 0.17, 0.9), *rubble(ROCKS, 12, 1.7, 0.5, (0.5, 0.9), 0.3)],
        [L("qi/qubodupImpactStone", 1, 0, 0.5), L(B + "falling_04", 0.9, 0.06, 0.62), thump(70, 32, 0.18, 0.9), *rubble(ROCKS, 13, 1.8, 0.5, (0.5, 0.9), 0.25)],
        [L("br/rock_break_0", 0.9, 0, 0.52), L(B + "falling_05", 0.8, 0.1, 0.6), L("cv/cave_in_-_starninjas_0", 0.5, 0.2, 0.7, 1.7, 5000), thump(80, 36, 0.16, 0.9), *rubble(ROCKS, 12, 1.6, 0.5, (0.5, 0.85), 0.35)],
    ],
    "stone_fall": [[L(B + f"rock_falling_0{i}", 1, 0, s)] for i, s in ((1, 1), (2, 0.9), (3, 1), (7, 0.8), (8, 0.85), (9, 0.9))],
    "metal_s": [[L(M + "metal_sheet_03", 1)], [L(B + "metal_falling_03", 1), L(M + "metal_sheet_05", 0.5)], [L(W + "metal5", 0.9, 0, 0.85), L(M + "metal_sheet_02", 0.6, 0, 0.9)]],
    "metal_m": [
        [L(B + "metal_falling_01", 1), L(M + "metal_slam_01", 0.6)],
        [L(B + "metal_falling_02", 1), L(M + "metal_sheet_06", 0.5, 0, 0.8)],
        [L(M + "metal_falling_01", 0.9), L("qi/qubodupImpactMetal", 0.8)],
        [L("qi/qubodupImpactMetal", 1, 0, 0.9), L(M + "metal_sheet_06", 0.8, 0.02, 0.7), *rubble(SCRAP, 3, 0.5, 0.3, (0.7, 1.0), 0.2)],
    ],
    "metal_l": [
        [L("mi/bong1", 0.6, 0, 0.6, 1.2), L(B + "metal_falling_01", 0.9, 0.02, 0.7), L("qi/qubodupImpactMetal", 0.8, 0, 0.65), thump(85, 40, 0.13, 0.7), *rubble(SCRAP, 6, 1.2, 0.35, (0.55, 0.9), 0.4)],
        [L("qi/qubodupImpactMetal", 1, 0, 0.55), L(M + "metal_falling_01", 0.9, 0.03, 0.7), L(M + "metal_slam_01", 0.8, 0, 0.6), thump(80, 38, 0.14, 0.7), *rubble(SCRAP, 5, 1.0, 0.35, (0.55, 0.9), 0.6)],
        [L(M + "metal_slam_01", 1, 0, 0.5), L(B + "metal_falling_02", 0.9, 0.02, 0.6), L("sa/metal_08", 0.6, 0, 0.8), thump(75, 36, 0.14, 0.7), *rubble(SCRAP, 6, 1.1, 0.35, (0.5, 0.9), 0.5)],
    ],
    "metal_fall": [[L(B + "metal_falling_03", 1, 0, 0.9)], [L(B + "metal_falling_04", 1)], [L(B + "metal_falling_05", 1, 0, 0.9)], [L(M + "metal_falling_02", 0.9)], [L(W + "metal2", 1, 0, 0.9)]],
    # ---- whole things that tip over or land: a dull blow, a rattle, no breaking
    "wood_drop": [
        [L(M + "wood_hit_01", 0.9, 0, 0.72), thump(120, 62, 0.05, 0.45), L(M + "wood_falling_02", 0.4, 0.07, 0.8)],
        [L(M + "wood_hit_06", 0.9, 0, 0.66), thump(110, 58, 0.055, 0.45), L(M + "wood_hit_03", 0.4, 0.13, 0.85)],
        [L("sx/sfx100v2_wood_02", 0.9, 0, 0.78), L(M + "wood_falling_05", 0.45, 0.05, 0.85), thump(125, 64, 0.045, 0.4)],
    ],
    "metal_drop": [
        [L(M + "metal_slam_01", 0.8, 0, 0.85), L(B + "metal_falling_03", 0.6, 0.04, 0.8), thump(110, 58, 0.06, 0.4)],
        [L(W + "metal2", 0.9, 0, 0.72), L(B + "metal_falling_05", 0.5, 0.09, 0.8), thump(105, 55, 0.06, 0.4)],
        [L(M + "metal_hit_04", 0.9, 0, 0.7), L(M + "metal_falling_02", 0.5, 0.05, 0.85)],
    ],
    "stone_drop": [
        [L("qi/qubodupImpactStone", 1, 0, 0.7), thump(95, 46, 0.08, 0.6), L(B + "rock_falling_07", 0.4, 0.08, 0.8)],
        [L(B + "rock_hit_01", 1, 0, 0.55), thump(90, 44, 0.09, 0.6), L(B + "rock_falling_03", 0.4, 0.06, 0.8)],
    ],
    "plastic_drop": [
        [L(W + "wood6", 0.9, 0, 0.7), L(W + "wood8", 0.4, 0.1, 0.85)],
        [L(W + "wood17", 0.9, 0, 0.72), L(W + "wood13", 0.4, 0.12, 0.8)],
    ],
    "plastic_s": [[L(W + "wood12", 0.8, 0, 0.9), L(B + "breaking_02", 0.6)], [L(W + "wood9", 0.8), L(M + "wood_cracking_04", 0.5)], [L(W + "wood3", 0.8, 0, 0.85), L(B + "hit_10", 0.5)]],
    "plastic_m": [
        [L("cc/impactcrunch01", 0.8, 0, 1, 0.5, None, None, 0.12), L(W + "wood4", 0.6, 0.02, 0.75), *rubble([W + "wood2", W + "wood8", W + "wood13"], 3, 0.4, 0.4, (0.8, 1.1), 0.25)],
        [L("cc/impactcrunch02", 0.8, 0, 1.1, 0.5, None, None, 0.06), L(W + "wood12", 0.7, 0, 0.7), *rubble([W + "wood2", W + "wood8", W + "wood13"], 3, 0.4, 0.4, (0.8, 1.1), 0.3)],
    ],
    "plastic_fall": [[L(W + "wood2", 1, 0, 0.9)], [L(W + "wood8", 0.9)], [L(W + "wood13", 0.9, 0, 0.9)]],
    "soft_m": [
        [L("rp/dropLeather", 0.9, 0, 0.9), L(M + "wood_hit_09", 0.6, 0, 0.9, None, 1500)],
        [L("rp/cloth1", 0.7), L("qi/qubodupImpactMeat02", 0.6, 0, 0.8, 0.3, 1800)],
        [L("rp/cloth4", 0.7, 0, 0.9), L(B + "hit_02", 0.7, 0, 1, None, 1500)],
    ],
    "wire_m": [
        [L(M + "metal_spring_01", 0.9), L(M + "keys_03", 0.35, 0.03, 0.8, 0.4)],
        [L(M + "metal_spring_02", 0.9), L(B + "metal_falling_05", 0.4, 0.05)],
        [L(M + "metal_spring_01", 0.8, 0, 0.8), L(M + "metal_spring_02", 0.6, 0.09, 0.9)],
    ],
    "rope_l": [
        [L(M + "wood_cracking_03", 0.8, 0, 0.7), L(M + "metal_spring_02", 0.5, 0.01, 0.6), whine(900, 180, 0.35, 0.5, 0.02), L("rp/clothBelt", 0.6, 0.12)],
        [L(B + "wood_breaking_01", 0.8, 0, 0.8), L(M + "metal_spring_01", 0.5, 0, 0.6), whine(1100, 220, 0.4, 0.5, 0.03), L("rp/clothBelt2", 0.6, 0.16)],
    ],
    # ---- blasts: a hard front, the body, then what comes back from the surroundings
    "blast": [
        [L("ba/bang_09", 0.8, 0, 0.8), L("ex/explosion", 1, 0.004, 0.9), thump(95, 34, 0.2, 1.0), L("ck/Chunky_Explosion", 0.5, 0.05, 1.0, 2.2)],
        [L("ba/cannon_02", 0.8, 0, 0.8), L("ex/explosion", 0.9, 0.004, 0.75), thump(88, 32, 0.22, 1.0), L("ck/Chunky_Explosion", 0.55, 0.06, 0.9, 2.3)],
        [L("ba/bang_06", 0.8, 0, 0.75), L("du/explosion_dull", 0.8, 0, 0.6), L("ex/explosion", 0.9, 0.01, 0.82), thump(100, 36, 0.2, 1.0), L("cv/cave_in_-_starninjas_0", 0.35, 0.12, 0.8, 1.9, 3500)],
    ],
    "blast_l": [
        [L("ba/bang_09", 0.8, 0, 0.6), L("ex/explosion", 1, 0.004, 0.6), thump(78, 26, 0.36, 1.2), L("ck/Chunky_Explosion", 0.8, 0.05, 0.72, 3.4), L("cv/cave_in_-_starninjas_0", 0.4, 0.3, 0.6, 2.6, 3000)],
        [L("ba/cannon_01", 0.8, 0, 0.6), L("ex/explosion", 1, 0.004, 0.52), thump(72, 24, 0.4, 1.2), L("ck/Chunky_Explosion", 0.8, 0.08, 0.65, 3.4)],
    ],
    "blast_far": [
        [L("mf/NenadSimic_-_Muffled_Distant_Explosion", 1, 0, 1.0, 3.0)],
        [L("sf/explosion_somewhere_far", 1, 0, 1.0, 3.0, 1600)],
        [L("mf/NenadSimic_-_Muffled_Distant_Explosion", 0.8, 0, 0.82, 3.2), L("sf/explosion_somewhere_far", 0.4, 0.05, 0.85, 2.8, 900)],
    ],
    # ---- one's own lungs: single breaths out of one recording of somebody who has just run
    "breath_in": [[BREATH(0.355, 0.35)], [BREATH(1.205, 0.48)], [BREATH(2.085, 0.40)], [BREATH(2.875, 0.46)]],
    # ---- what one's own hands do: grenades, medicine, bandages, the armour plate
    "own_pin": [
        [L("cl/small_metal_clasp", 0.9, 0, 1.0, 0.05, None, 300, 0.132), L("rp/beltHandle1", 0.5, 0.035, 0.8, 0.2, None, None, 0.095)],
        [L("ec/equipmentclick", 0.9, 0, 0.9, 0.08, None, 250, 0.535), L("rp/beltHandle2", 0.5, 0.04, 0.8, 0.22, None, None, 0.27)],
    ],
    "own_throw": [
        [L("sx/sfx100v2_air_03", 0.5, 0, 0.62, 0.3, 2600, 220), L("rp/cloth2", 0.8, 0.02, 1.1)],
        [L("sx/sfx100v2_air_03", 0.5, 0, 0.55, 0.32, 2200, 200), L("rp/cloth3", 0.8, 0, 1.15)],
    ],
    "own_can_open": [
        [L("cl/small_metal_clasp", 0.55, 0, 1.25, 0.04, None, 600, 0.135), L("sa/metal_11", 0.5, 0.03, 1.5, 0.09, None, 700, 0.07), L("sx/sfx100v2_air_02", 0.55, 0.035, 1.15, 0.42, None, 1500, 0.03)],
    ],
    "own_gulp": [
        [L("bo/swallow-01", 1, 0, 0.9, 0.17, 5200, 120, 0.035)],
        [L("bo/swallow-03", 1, 0, 0.95, 0.26, 4600, 170, 0.09)],
        [L("bo/swallow-05", 1, 0, 0.95, 0.24, 4600, 170, 0.575)],
    ],
    "own_cap": [
        [L("bo/bottle-close-02", 1, 0, 1.1, 0.09, None, 250, 0.812)],
        [L("bo/bottle-open-01", 1, 0, 1.1, 0.08, None, 250, 0.283)],
        [L("bo/bottle-close-01", 1, 0, 1.05, 0.09, None, 250, 0.462)],
    ],
    "own_rattle": [tablets(7, 0.15, 1), tablets(8, 0.17, 1), tablets(6, 0.13, 1)],
    "own_cloth": [[L("rp/cloth4", 1, 0, 1, None, None, 120)], [CLOTH(3.62, 0.5)], [CLOTH(6.8, 0.48)], [CLOTH(5.05, 0.42)]],
    "own_zip": [[L("zi/zipper-1", 1, 0, 1.12, None, None, 260), CLOTH(4.05, 0.4, 0.25, 0.1)], [L("zi/zipper-1", 1, 0, 1.24, None, None, 260), CLOTH(2.0, 0.4, 0.25, 0.08)]],
    "own_inject": [
        [L("ec/equipmentclick", 1, 0, 0.85, 0.07, None, 200, 2.005), thump(170, 90, 0.018, 0.5), L("sx/sfx100v2_air_03", 0.3, 0.02, 1.5, 0.16, None, 1800)],
    ],
    "own_wrap": [
        [CLOTH(4.05, 0.36, 1, 0, 0.92), L("pa/Paper Sound - 2", 0.22, 0.03, 0.8, 0.26, 5200, 700, 0.16)],
        [CLOTH(7.1, 0.34, 1, 0, 0.92), L("pa/Paper Sound - 2", 0.22, 0.02, 0.85, 0.24, 5200, 700, 0.2)],
        [CLOTH(13.36, 0.34, 1, 0, 0.95), L("pa/Paper Sound - 2", 0.2, 0.04, 0.75, 0.26, 5200, 700, 0.18)],
    ],
    "own_tear": [
        [L("pa/Paper Ripped - 1", 1, 0, 0.88, 0.24, 9000, 260, 0.265)],
        [L("pa/Paper Ripped - 1", 1, 0, 0.98, 0.21, 9000, 260, 0.27), CLOTH(3.45, 0.2, 0.3, 0.02)],
    ],
    "own_pat": [
        [L("rp/dropLeather", 0.8, 0, 1.25, 0.16, 3600, None, 0.1), thump(135, 72, 0.022, 0.55)],
        [L("rp/handleSmallLeather2", 0.8, 0, 1.05, 0.15, 4200, None, 0.11), thump(125, 68, 0.024, 0.55)],
    ],
    "own_latch": [[L("rp/metalLatch", 0.9, 0, 1.15, 0.16, None, 200, 0.032), L("td/tape_recorder_opening", 0.6, 0.05, 1.1, 0.14, None, 300, 0.4)]],
    "own_tin": [
        [L("td/tape_recorder_closing", 0.7, 0, 0.95, 0.12, None, 250, 0.815), L("rp/metalPot2", 0.35, 0.01, 1.25, 0.22, 7000, 350, 0.4)],
        [L("td/tape_recorder_opening", 0.7, 0, 0.9, 0.16, None, 250, 0.405), L("rp/metalPot2", 0.3, 0.015, 1.1, 0.2, 7000, 350, 0.42)],
    ],
    "own_velcro": [
        [L("cb/opening_0", 1, 0, 1.35, 0.3, None, 1000, 1.48), CLOTH(6.8, 0.3, 0.35)],
        [L("cb/opening_0", 1, 0, 1.2, 0.3, None, 1000, 1.55), CLOTH(4.05, 0.3, 0.35)],
    ],
    "own_slide": [
        [CLOTH(3.2, 0.42, 1, 0, 0.8), L("cb/grabbing3_0", 0.25, 0, 0.7, 0.4, 5000, 900, 0.05), L("rp/dropLeather", 0.35, 0.05, 0.8)],
        [CLOTH(2.28, 0.42, 1, 0, 0.8), L("cb/grabbing3_0", 0.25, 0.02, 0.65, 0.4, 5000, 900, 0.03), L("rp/dropLeather", 0.35, 0.04, 0.75)],
    ],
    "own_plate_in": [
        [L("qi/qubodupImpactStone", 0.45, 0, 1.15, 0.12, 5000), L(W + "wood6", 0.7, 0.002, 0.8, 0.12), L("rp/dropLeather", 0.9, 0.004, 0.85, 0.3, None, None, 0.1), thump(112, 56, 0.045, 0.8)],
        [L("qi/qubodupImpactStone", 0.45, 0, 1.25, 0.12, 5000), L(W + "wood17", 0.7, 0.002, 0.78, 0.12), L("rp/dropLeather", 0.9, 0.004, 0.8, 0.3, None, None, 0.1), thump(106, 54, 0.05, 0.8)],
    ],
    # ---- the lamp: the flat of a hand on its housing with something loose inside, a battery against its spring, a contact that gives way
    "own_lamp_hit": [
        [L("rp/dropLeather", 0.75, 0, 1.45, 0.1, 5200, None, 0.1), L("mi/clink2", 0.34, 0.001, 0.92, 0.12, 6500, 350), L("mw/keys_01", 0.12, 0.012, 1.3, 0.1, None, 1800), thump(210, 120, 0.014, 0.4)],
        [L("rp/handleSmallLeather2", 0.8, 0, 1.4, 0.1, 5200, None, 0.11), L("mi/clink3", 0.3, 0.001, 0.86, 0.12, 6500, 350), L("mw/keys_04", 0.12, 0.012, 1.25, 0.1, None, 1800), thump(196, 112, 0.015, 0.4)],
    ],
    "own_lamp_cell": [[L("rp/metalLatch", 0.7, 0, 1.4, 0.1, None, 300, 0.032), L("mi/clink1_0", 0.22, 0.02, 1.25, 0.14, 7000, 500), CLOTH(4.05, 0.12, 0.2)]],
    "own_lamp_fault": [[L("ec/equipmentclick", 0.6, 0, 1.3, 0.05, None, 500, 2.005), L("mw/keys_05", 0.16, 0.03, 1.4, 0.12, None, 2000), L("ec/equipmentclick", 0.45, 0.14, 1.45, 0.05, None, 500, 2.005)]],
    # ---- one's own body: hands on edges and rungs, elbows and boots on the ground, straps and buckles
    "own_edge": [
        [L("rp/dropLeather", 0.8, 0, 1.1, 0.2, 4200, None, 0.1), L("qi/qubodupImpactStone", 0.25, 0, 1.5, 0.07, 6000), thump(120, 64, 0.026, 0.6), L("om/scrape2", 0.18, 0.03, 1.3, 0.16, 7000, 300, 0.12)],
        [L("rp/handleSmallLeather2", 0.8, 0, 0.92, 0.2, 4200, None, 0.11), L("qi/qubodupImpactStone", 0.22, 0.004, 1.7, 0.07, 6000), thump(112, 60, 0.028, 0.6), L("om/scrape1", 0.18, 0.03, 1.4, 0.16, 7000, 300, 0.1)],
        [L("rp/dropLeather", 0.8, 0, 0.98, 0.22, 4000, None, 0.1), L("qi/qubodupImpactStone", 0.2, 0.003, 1.35, 0.07, 6000), thump(126, 66, 0.024, 0.6)],
    ],
    "own_rung": [
        [L("mi/clink2", 0.22, 0, 0.62, 0.2, 5200, 250), L("rp/handleSmallLeather2", 0.8, 0, 1.1, 0.14, 4600, None, 0.11), thump(150, 88, 0.02, 0.45)],
        [L("mi/clink2", 0.2, 0, 0.55, 0.22, 4800, 220), L("rp/dropLeather", 0.75, 0, 1.3, 0.14, 4600, None, 0.1), thump(142, 82, 0.02, 0.45)],
        [L("mi/clink2", 0.2, 0.002, 0.7, 0.18, 5200, 260), L("rp/handleSmallLeather2", 0.75, 0, 1.22, 0.13, 4600, None, 0.11), thump(158, 90, 0.018, 0.45)],
        [L("wm/metal2", 0.2, 0, 0.7, 0.2, 5000, 250), L("rp/dropLeather", 0.75, 0, 1.18, 0.15, 4600, None, 0.1), thump(146, 84, 0.02, 0.45)],
    ],
    "own_heave": [
        [L("om/320142__owlstorm__blanket-movement-4", 1, 0, 1.25, 0.62, 8000, 150, 0.3), L("rp/clothBelt2", 0.3, 0.06, 0.9, 0.5, 9000, 200, 0.05)],
        [L("om/320141__owlstorm__blanket-movement-3", 1, 0, 1.25, 0.66, 8000, 150, 1.3), L("rp/clothBelt", 0.3, 0.05, 0.92, 0.5, 9000, 200, 0.02)],
    ],
    "own_drag": [
        [L("om/320143__owlstorm__blanket-movement-5", 0.8, 0, 1.1, 0.42, 6500, 140, 1.95), L("om/scrape1", 0.34, 0.05, 0.75, 0.36, 5200, 240, 0.02), thump(88, 52, 0.03, 0.4, 0.02)],
        [L("om/320143__owlstorm__blanket-movement-5", 0.8, 0, 1.05, 0.42, 6500, 140, 3.35), L("om/scrape2", 0.34, 0.03, 0.8, 0.36, 5200, 240, 0.05), thump(84, 50, 0.03, 0.4, 0.02)],
        [L("om/320141__owlstorm__blanket-movement-3", 0.8, 0, 1.1, 0.42, 6500, 140, 1.7), L("om/scrape1", 0.3, 0.06, 0.68, 0.38, 4800, 240, 0.05), thump(92, 54, 0.03, 0.4, 0.02)],
        [L("om/320142__owlstorm__blanket-movement-4", 0.8, 0, 1.0, 0.42, 6500, 140, 0.95), L("om/scrape2", 0.3, 0.05, 0.7, 0.38, 4800, 240, 0.02), thump(86, 50, 0.03, 0.4, 0.02)],
    ],
    "own_skid": [
        [L("om/stumble", 0.7, 0, 0.9, 0.2, 7000, 120), L("om/scrape1", 0.8, 0.03, 0.55, 0.9, 6000, 200), L("rl/" + RUSTLE, 0.25, 0.05, 0.8, 0.7, 6500, 500), L("om/320143__owlstorm__blanket-movement-5", 0.5, 0, 0.9, 0.75, 6500, 140, 3.2)],
        [L("om/stumble", 0.7, 0, 0.82, 0.2, 7000, 120, 0.17), L("om/scrape2", 0.8, 0.02, 0.5, 0.95, 6000, 200, 0.05), L("rl/" + RUSTLE, 0.22, 0.05, 0.7, 0.7, 6000, 500), L("om/320143__owlstorm__blanket-movement-5", 0.5, 0, 0.85, 0.75, 6500, 140, 1.9)],
    ],
    "own_down": [
        [thump(96, 46, 0.05, 1.0), L("rp/dropLeather", 0.8, 0, 0.75, 0.32, 3600, None, 0.1), L("om/320144__owlstorm__blanket-movement-6", 0.7, 0, 1.2, 0.5, 7000, 140, 0.28), L("rp/beltHandle1", 0.25, 0.05, 0.85, 0.3)],
        [thump(90, 44, 0.055, 1.0), L("rp/dropLeather", 0.8, 0.01, 0.7, 0.34, 3400, None, 0.1), L("om/320142__owlstorm__blanket-movement-4", 0.7, 0, 1.1, 0.5, 7000, 140, 0.95), L("rp/beltHandle2", 0.22, 0.05, 0.85, 0.35)],
    ],
    "own_stow": [
        [L("rp/clothBelt", 0.8, 0, 1.2, 0.42, None, 160), CLOTH(6.8, 0.4, 0.4), L("rp/dropLeather", 0.5, 0.12, 1.0, 0.2, 5000, None, 0.1)],
        [L("rp/clothBelt2", 0.8, 0, 1.2, 0.42, None, 160), CLOTH(4.05, 0.4, 0.4), L("rp/dropLeather", 0.5, 0.11, 0.95, 0.2, 5000, None, 0.1)],
    ],
    "own_draw": [
        [L("rp/handleSmallLeather", 0.8, 0, 1.0, 0.28), L("rp/metalClick", 0.3, 0.13, 0.8, 0.12, 7000, 300, 0.09), L("ec/equipmentclick", 0.35, 0.16, 0.7, 0.08, None, 200, 0.535), CLOTH(5.05, 0.3, 0.3)],
        [L("rp/handleSmallLeather2", 0.8, 0, 0.9, 0.28), L("rp/metalClick", 0.3, 0.12, 0.72, 0.12, 7000, 300, 0.27), L("ec/equipmentclick", 0.35, 0.15, 0.65, 0.08, None, 200, 2.005), CLOTH(3.62, 0.3, 0.3)],
    ],
    "own_kit": [
        [L("rp/beltHandle1", 0.7, 0, 1.05, 0.16, 9000, 250, 0.02), L("rp/clothBelt2", 0.4, 0, 1.15, 0.2, 9000, 250, 0.1)],
        [L("rp/beltHandle2", 0.7, 0, 1.1, 0.18, 9000, 250, 0.08), L("rp/clothBelt", 0.4, 0, 1.2, 0.2, 9000, 250, 0.05)],
        [L("rp/beltHandle1", 0.6, 0.01, 0.95, 0.16, 9000, 250, 0.06), CLOTH(7.1, 0.2, 0.5)],
        [L("rp/beltHandle2", 0.6, 0.01, 0.98, 0.18, 9000, 250, 0.2), CLOTH(3.45, 0.2, 0.5)],
    ],
    "own_wheels": [[*roller(1.15, 1)], [*roller(1.15, 0.94)]],
    "breath_out": [[BREATH(0.0, 0.36)], [BREATH(0.82, 0.385)], [BREATH(1.665, 0.42)], [BREATH(2.465, 0.42)], [BREATH(3.41, 0.325)]],
}
LOOPS = {"fire": ("fl/fire", 5.0)}
# how loud each group sits against the others (dB), before the game's own distances and volumes
LEVEL = {"hit": -3, "ricochet": -7, "glass": -2, "blast": 2, "fire": -9, "breath_in": -13, "breath_out": -7, "own": -4}


def mix(layers):
    n = max(int(at * SR) + len(a) for a, at in layers)
    out = np.zeros(n)
    for a, at in layers:
        i = int(at * SR)
        out[i : i + len(a)] += a
    return out


def loudness(a, low=180):
    """Loudest 120 ms, weighted roughly as the ear does; `low`: what lies below counts less."""
    w = band(a, 9000, low)
    n = int(0.12 * SR)
    e = np.convolve(w * w, np.ones(n) / n, "same") if len(w) > n else np.full(1, (w * w).sum() / n)
    return float(np.sqrt(e.max()) + 1e-9)


def finish(a, db, low=180):
    a = a * (0.17 * 10 ** (db / 20) / loudness(a, low))
    peak = np.abs(a).max()
    # blasts live below 100 Hz: loud enough without being pressed flat
    if peak > 1.6:
        a, peak = a * (1.6 / peak), 1.6
    if peak > 0.9:  # round the tops instead of cutting them
        a = np.tanh(a / 0.9 * 1.05) * 0.9
    # end where nothing is heard any more
    on = np.flatnonzero(np.abs(a) > 0.0025)
    a = a[: on[-1] + 1].copy()
    k = min(len(a), int(0.02 * SR))
    a[-k:] *= np.linspace(1, 0, k)
    return a


GAP = 0.06
pcm, index, at = [np.zeros(int(0.1 * SR))], {}, 0.1
for key, variants in CLIPS.items():
    db = LEVEL.get(key, LEVEL.get(key.split("_")[0], 0))
    for v in variants:
        a = finish(mix(v), db, 55 if key.startswith("blast") else 180)
        index.setdefault(key, []).append([round(at, 4), round(len(a) / SR, 4)])
        pcm += [a, np.zeros(int(GAP * SR))]
        at += (len(a) + int(GAP * SR)) / SR
for key, (name, dur) in LOOPS.items():
    a = rec(name)
    n, x = int(dur * SR), int(0.6 * SR)
    a = a[int(1.0 * SR) : int(1.0 * SR) + n + x].copy()
    f = np.linspace(0, 1, x)
    a[:x] = a[:x] * np.sqrt(f) + a[n : n + x] * np.sqrt(1 - f)
    a = finish(a[:n], LEVEL.get(key, 0))[:n]
    index[key] = [[round(at, 4), round(len(a) / SR, 4)]]
    pcm += [a, np.zeros(int(GAP * SR))]
    at += (len(a) + int(GAP * SR)) / SR
whole = np.concatenate(pcm).astype(np.float32)
# a click at the very start tells the game how far the decoder moved everything
whole[0] = 0.9
os.makedirs(OUT, exist_ok=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-codec:a", "libmp3lame", "-b:a", "96k", "-map_metadata", "-1", f"{OUT}/bank.mp3"], input=whole.tobytes(), check=True)
json.dump({"rate": SR, "length": round(len(whole) / SR, 3), "clips": index}, open(INDEX, "w"), separators=(",", ":"))
print(f"{sum(map(len, index.values()))} clips of {len(index)} kinds, {len(whole) / SR:.1f} s, {os.path.getsize(f'{OUT}/bank.mp3') // 1024} KB; packs used: {', '.join(sorted(used))}")

if len(sys.argv) > 4:
    from PIL import Image, ImageDraw
    from scipy.signal import stft

    cells = [(k, i, s, d) for k, v in index.items() for i, (s, d) in enumerate(v)]
    cols, w, h, h2, span = 12, 150, 70, 22, 2.0
    im = Image.new("RGB", (cols * (w + 4), ((len(cells) + cols - 1) // cols) * (h + h2 + 15)), (20, 20, 24))
    d_ = ImageDraw.Draw(im)
    for n, (k, i, s, d) in enumerate(cells):
        b = np.zeros(int(span * SR))
        a = whole[int(s * SR) : int((s + min(d, span)) * SR)]
        b[: len(a)] = a
        _, _, Z = stft(b, SR, nperseg=1024, noverlap=768)
        m = np.clip((20 * np.log10(np.abs(Z) + 1e-7) + 95) / 60, 0, 1)
        fy = np.geomspace(40, 20000, h)[::-1]
        g = m[np.clip((fy / (SR / 1024)).astype(int), 0, 512)][:, np.linspace(0, m.shape[1] - 1, w).astype(int)]
        rgb = np.stack([np.clip(g * 1.6, 0, 1), np.clip(g * 1.6 - 0.45, 0, 1), np.clip(0.35 * g + (g > 0.85) * 0.6, 0, 1)], -1)
        x0, y0 = (n % cols) * (w + 4), (n // cols) * (h + h2 + 15)
        im.paste(Image.fromarray((rgb * 255).astype("uint8")), (x0, y0 + 12))
        e = np.abs(b)[: w * (len(b) // w)].reshape(w, -1).max(1)
        for x in range(w):
            v = int(e[x] * h2 / 2)
            d_.line([(x0 + x, y0 + 12 + h + h2 // 2 - v), (x0 + x, y0 + 12 + h + h2 // 2 + v)], fill=(120, 200, 255))
        d_.text((x0 + 2, y0), f"{k} {i} {d:.2f}s", fill=(230, 230, 230))
    im.save(sys.argv[4], quality=88)
