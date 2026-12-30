"""
Builds the steps: one boot on every ground of the game, at a walk, coming down from a height, and what water on the ground adds to it.
Every clip is layered from CC0 recordings (tools/audio/ground.json), levelled by ear-like loudness and written into one MP3 with an index.

  python -I tools/audio/ground.py .asset-cache apps/game-client/public/audio/ground apps/game-client/src/content/groundSounds.json

Clips: step_<ground>, land_<ground>, step_wet, land_wet. A layer is (recording, gain, start s, speed, length s, low-pass Hz, high-pass Hz).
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
SRC = json.load(open(f"{HERE}/ground.json"))
_loaded = {}


def rec(name):
    """A recording by '<pack>/<file without ending>', mono, from its first sound on, peak 1."""
    if name not in _loaded:
        pack, n = name.split("/")
        d = f"{CACHE}/{SRC[pack]['cache']}"
        hits = sorted(os.path.join(r, f) for r, _, fs in os.walk(d) for f in fs if os.path.splitext(f)[0] == n and f.lower().endswith((".wav", ".ogg", ".flac", ".mp3")) and "__MACOSX" not in r)
        if not hits:
            raise SystemExit(f"{name}: no such recording in {d}")
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", hits[0], "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
        a = np.frombuffer(raw, np.float32).astype(np.float64)
        a = a / np.abs(a).max()
        on = np.flatnonzero(np.abs(a) > 0.03)
        _loaded[name] = a[max(0, on[0] - 60) : on[-1] + 1]
    return _loaded[name]


def band(a, lo=None, hi=None):
    if lo:
        a = sosfilt(butter(3, min(lo, SR * 0.45), "low", fs=SR, output="sos"), a)
    if hi:
        a = sosfilt(butter(2, hi, "high", fs=SR, output="sos"), a)
    return a


def loudness(a):
    """The loudest eighth of a second as the ear hears it: without the rumble and the hiss."""
    w, n = band(a, 9000, 180), int(0.12 * SR)
    e = np.convolve(w * w, np.ones(n) / n, "same") if len(w) > n else np.full(1, (w * w).sum() / n)
    return float(np.sqrt(e.max()) + 1e-9)


def L(name, gain=1.0, at=0.0, speed=1.0, cut=None, lo=None, hi=None, skip=0.0):
    a = rec(name)[int(skip * SR) :]
    if cut:
        a = a[: int(cut * speed * SR)]
    if speed != 1:
        a = np.interp(np.arange(int(len(a) / speed)) * speed, np.arange(len(a)), a)
    a = band(a, lo, hi)
    a = a.copy()
    k = min(len(a), int(0.003 * SR))
    if skip:
        a[:k] *= np.linspace(0, 1, k)
    f = max(1, int(len(a) * 0.45))
    a[-f:] *= np.linspace(1, 0, f) ** 1.6
    # every layer enters equally loud: the gains below are what one hears of it
    return a * (gain * 0.1 / loudness(a)), at


def mix(layers):
    out = np.zeros(max(int(at * SR) + len(a) for a, at in layers))
    for a, at in layers:
        out[int(at * SR) : int(at * SR) + len(a)] += a
    return out


def finish(a, db, top=0.9):
    a = band(a, None, 55)  # what no loudspeaker gives back only takes room from the rest
    a = a * (0.1 * 10 ** (db / 20) / loudness(a))
    over = np.abs(a) > top * 0.6
    a[over] = np.sign(a[over]) * (top * 0.6 + top * 0.4 * np.tanh((np.abs(a[over]) - top * 0.6) / (top * 0.4)))
    on = np.flatnonzero(np.abs(a) > 0.0015)
    a = a[: on[-1] + 1].copy()
    k = min(len(a), int(0.015 * SR))
    a[-k:] *= np.linspace(1, 0, k)
    return a


BOOT = [f"rp/footstep0{i}" for i in (0, 1, 2, 3, 7, 8)]
SOFT = [f"rp/footstep0{i}" for i in (4, 5, 6, 9)]
GRAVEL = [f"sn/Corsica_S-Walking_on_snow_covered_gravel_{i:02d}" for i in (9, 10, 11, 12, 13, 14)]
CRUST = [f"sn/Corsica_S-Walking_on_snow_covered_gravel_and_ice_{i:02d}" for i in (3, 6, 9, 12, 18, 21)]
SAND = [f"fa/Fantozzi-Sand{i}" for i in ("L1", "R1", "L2", "R2", "L3", "R3")]
STONE = [f"fa/Fantozzi-Stone{i}" for i in ("L1", "R1", "L2", "R2", "L3", "R3")]
HARD = [f"ms/metal_steps_{i:02d}" for i in (3, 7, 10, 11, 19, 24)]
WOOD = ["st/wood03", "st/wood01", "st/wood02"]


def of(l, i):
    return l[i % len(l)]


# what one hears of a boot on each ground: heel and sole first, then what the ground itself does. `i` tells the variants apart, `s` makes them bigger and deeper
def ground(kind, i, s=1.0):
    v = (1.0 + 0.05 * ((i * 7) % 5 - 2) / 2) / s
    boot, soft, stone = of(BOOT, i), of(SOFT, i), of(STONE, i)
    return {
        "concrete": lambda: [L(boot, 1.0, 0, v), L(stone, 0.42, 0.008, v, hi=700)],
        "asphalt": lambda: [L(boot, 0.9, 0, 0.95 * v, lo=4200), L(of(SAND, i), 0.34, 0.01, 1.05 * v, 0.2, hi=900), L(stone, 0.25, 0.012, 0.95 * v)],
        "tile": lambda: [L(of(HARD, i), 0.8, 0, 1.12 * v), L(boot, 0.6, 0.004, 1.1 * v), L(stone, 0.35, 0.01, 1.2 * v, hi=1500)],
        "metal": lambda: [L(boot, 0.85, 0, 0.98 * v), L("mw/metal_sheet_06", 0.42, 0.003, (0.72 + 0.05 * (i % 4)) * v, 0.34, lo=3200), L(of(["mi/thud3", "mw/misc_15"], i), 0.3, 0.004, 0.7 * v, 0.3, lo=1800)],
        "grate": lambda: [L(boot, 0.7, 0, 1.04 * v), L(of(["mi/clink1_0", "mi/bing1", "mi/thud3"], i), 0.34, 0.004, (0.7 + 0.04 * (i % 3)) * v, 0.28, lo=5000), L(of(["mw/metal_falling_02", "mw/metal_spring_01"], i), 0.22, 0.03 + 0.008 * (i % 3), 0.8 * v, 0.22, lo=5200, hi=500)],
        "wood": lambda: [L(of(WOOD, i), 0.9, 0, (0.95 + 0.06 * (i // 3)) * v), L(soft, 0.75, 0.002, v), L(of(["mw/wood_misc_07", "mw/wood_hit_08", "mw/wood_slam_04"], i), 0.3, 0.004, 0.9 * v, 0.25, lo=2200)],
        "carpet": lambda: [L(soft, 1.0, 0, 0.9 * v, lo=1300), L("fr/" + of(FABRIC, i), 0.22, 0.02, v, 0.16, lo=3500)],
        "rubber": lambda: [L(soft, 1.0, 0, 0.98 * v, lo=2200), L(stone, 0.16, 0.01, 0.8 * v, lo=2400)],
        "sand": lambda: [L(of(SAND, i), 1.0, 0, 0.92 * v, lo=6500), L(soft, 0.4, 0.004, 0.85 * v, lo=700)],
        "gravel": lambda: [L(of(GRAVEL, i), 1.0, 0, 1.12 * v, 0.42), L("st/gravel", 0.5, 0.005, (0.96 + 0.05 * (i % 3)) * v, 0.24), L(soft, 0.3, 0, v, lo=900)],
        "snow": lambda: [L(of(CRUST, i), 0.55, 0, 0.94 * v, 0.44, lo=5000), L(of(GRAVEL, i + 2), 0.75, 0.01, 0.82 * v, 0.4, lo=1500), L(soft, 0.25, 0, 0.8 * v, lo=500)],
        "grass": lambda: [L("rl/" + of(["rustle05", "rustle09", "rustle17", "rustle03", "rustle13"], i), 0.55, 0.004, 0.85 * v, 0.2, lo=6500), L(of(["st/leaves01", "st/leaves02"], i), 0.5, 0.01, 0.9 * v, 0.28, lo=6000), L(soft, 0.6, 0, 0.85 * v, lo=900)],
        "mud": lambda: [L("st/mud02", 0.8, 0.01, (0.8 + 0.06 * (i % 3)) * v), L("wa/" + of(["slime_09", "slime_15", "slime_13", "slime_03"], i), 0.45, 0.02, 0.9 * v, 0.24, lo=3800), L(soft, 0.6, 0, 0.8 * v, lo=700)],
        "glass": lambda: [L(boot, 0.7, 0, v), L("gb/glass_breaking", 0.4, 0.006, 1.25 * v, 0.16, hi=1800, skip=0.1 + 0.07 * (i % 5)), L(stone, 0.5, 0.008, 1.3 * v, hi=2200)],
        "water": lambda: [L("wa/" + of(["splash_03", "splash_15", "splash_13", "splash_05", "splash_09"], i), 0.9, 0.0, (0.9 + 0.04 * (i % 4)) * v, 0.46, lo=7000), L("wa/bubble_02", 0.3, 0.05, 0.9 * v), L(soft, 0.35, 0, 0.8 * v, lo=600)],
        "wet": lambda: [L("wa/" + of(["splash_15", "splash_03", "splash_13", "splash_05"], i), 1.0, 0.004, (1.3 + 0.07 * (i % 3)) * v, 0.17, lo=8000, hi=900)],
    }[kind]()


FABRIC = sorted(os.path.splitext(f)[0] for r, _, fs in os.walk(f"{CACHE}/{SRC['fr']['cache']}") for f in fs if f.lower().endswith((".wav", ".ogg", ".flac", ".mp3")))
# how loud each ground answers (dB against concrete): what one walks on decides who hears it
DB = {"concrete": 0, "asphalt": -0.5, "tile": 1.5, "metal": 2.5, "grate": 3, "wood": 1.5, "carpet": -5, "rubber": -3, "sand": -2, "gravel": 2.5, "snow": 0, "grass": -2, "mud": 0, "glass": 2.5, "water": 2.5, "wet": -4}
CLIPS = {}
for kind, db in DB.items():
    CLIPS[f"step_{kind}"] = [finish(mix(ground(kind, i)), db) for i in range(6)]
    CLIPS[f"land_{kind}"] = [finish(mix(ground(kind, i, 1.18) + [(a * 0.7, at + 0.028 + 0.012 * i) for a, at in ground(kind, i + 3, 1.08)]), db + 5) for i in range(2)]

# a body sliding over the ground in its kit: cloth, and grit that is dragged along
CLIPS["slide"] = [finish(mix([L("fr/" + of(FABRIC, i), 0.7, 0, 0.8, 0.7, lo=5000), L(of(SAND, i), 0.7, 0.02, 0.5, 0.6, lo=4500), L(of(SAND, i + 1), 0.55, 0.3, 0.45, 0.6, lo=3500), L(of(SOFT, i), 0.6, 0, 0.7, lo=700)]), 1) for i in range(3)]

# what bodies and thrown things do in a fight
BANG = ["cannon_05", "bang_06"]
SWISH = [f"sw/swish-{i}" for i in (3, 5, 7, 9)]
CLIPS["melee_swing"] = [finish(mix([L(of(SWISH, i), 1.0, 0, 0.8), L("fr/" + of(FABRIC, i), 0.35, 0.03, 1.1, 0.25, lo=5000)]), 3) for i in range(4)]
CLIPS["melee_hit"] = [finish(mix([L(f"hp/hit{n}.mp3", 1.0, 0, 0.95, 0.4, lo=6000), L(of(["mw/misc_15", "mi/thud3"], i), 0.35, 0.002, 0.8, 0.2, lo=3500), L("fr/" + of(FABRIC, i), 0.2, 0.05, 1, 0.2)]), 9) for i, n in enumerate(("10", "14", "17", "15"))]
CLIPS["imp_flesh"] = [finish(mix([L(m, 1.0, 0, v, 0.3, lo=5000), L(f"hp/hit{n}.mp3", 0.5, 0, 1.2, 0.2, lo=2500)]), 6) for m, v, n in (("im/qubodupImpactMeat01", 1.1, "12"), ("im/qubodupImpactMeat02", 1.1, "13"), ("im/qubodupImpactMeat01", 0.95, "18"), ("im/qubodupImpactMeat02", 1.25, "11"))]
CLIPS["armor_break"] = [finish(mix([L("im/qubodupImpactStone", 0.9, 0, 1.15), L("gb/glass_breaking", 0.35, 0.01, 0.8, 0.3, lo=4500, hi=700), L("mw/misc_15", 0.5, 0.004, 0.8, 0.3)]), 8)]
# steel on the ground, rolling out
CLIPS["nade_bounce"] = [finish(mix([L("mi/" + of(["clink3", "clink1_0", "clink2"], i), 0.8, 0, 0.7 + 0.06 * i, lo=6000), L("mi/thud3", 0.6, 0.001, 0.95, 0.2, lo=2500)]), 5) for i in range(3)]
CLIPS["pouch"] = [finish(mix([L("rp/" + of(["handleSmallLeather", "handleSmallLeather2", "clothBelt"], i), 1.0), L("fr/" + of(FABRIC, i), 0.5, 0.06, 1, 0.3)]), 0) for i in range(3)]
# a can that empties itself: one breath of steam after the other, each weaker
CLIPS["smoke_hiss"] = [finish(mix([L(f"sh/steam hisses - Marker #{1 + (i + k) % 4}", 0.9 ** k, 0.42 * k, 0.72, lo=7000, hi=500) for k in range(9)]), 2) for i in range(2)]
# no fire in it, all edge: the crack of a banger in a closed place
CLIPS["flashbang"] = [finish(mix([L(f"fw/{n}", 1.0, 0, 1.1, 1.2), L("im/qubodupImpactStone", 0.5, 0, 0.7), L("gb/glass_breaking", 0.12, 0.03, 1.5, 0.4, hi=2500)]), 13) for n in BANG]
# a blade that goes in, a fist that lands, and a blade that comes out of its sheath
CLIPS["blade_hit"] = [finish(mix([L("rp/" + of(["knifeSlice", "knifeSlice2"], i), 0.8, 0, 1 + 0.12 * (i // 2)), L(f"im/qubodupImpactMeat0{1 + i % 2}", 0.9, 0.012, 1.05 - 0.1 * (i // 2), 0.3, lo=5000)]), 7) for i in range(4)]
CLIPS["fist_hit"] = [finish(mix([L(f"hp/hit{n}.mp3", 1.0, 0, 1.12, 0.3, lo=5000), L(f"im/qubodupImpactMeat0{1 + i % 2}", 0.35, 0.002, 1.2, 0.2, lo=3000), L("fr/" + of(FABRIC, i), 0.25, 0.04, 1.1, 0.2)]), 7) for i, n in enumerate(("12", "13", "18", "10"))]
CLIPS["blade_draw"] = [finish(mix([L("rp/drawKnife" + n, 1.0, 0, 1.05), L("fr/" + of(FABRIC, i), 0.4, 0, 1, 0.3)]), -1) for i, n in enumerate("123")]

GAP = 0.05
pcm, index, at = [np.zeros(int(0.1 * SR))], {}, 0.1
for key, list_ in CLIPS.items():
    for a in list_:
        index.setdefault(key, []).append([round(at, 4), round(len(a) / SR, 4)])
        pcm += [a, np.zeros(int(GAP * SR))]
        at += (len(a) + int(GAP * SR)) / SR
whole = np.concatenate(pcm).astype(np.float32)
# a click at the very start tells the game how far the decoder moved everything
whole[0] = 0.95
os.makedirs(OUT, exist_ok=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-codec:a", "libmp3lame", "-b:a", "96k", "-map_metadata", "-1", f"{OUT}/bank.mp3"], input=whole.tobytes(), check=True)
json.dump({"rate": SR, "length": round(len(whole) / SR, 3), "clips": index}, open(INDEX, "w"), separators=(",", ":"))
print(f"{sum(map(len, index.values()))} clips of {len(index)} kinds, {len(whole) / SR:.1f} s, {os.path.getsize(f'{OUT}/bank.mp3') // 1024} KB")
for k in CLIPS:
    a = CLIPS[k]
    f = [np.abs(np.fft.rfft(x, SR)) ** 2 for x in a]
    c = [(s * np.arange(len(s))).sum() / s.sum() for s in f]
    print(f"{k:14s} {min(len(x) for x in a) / SR:.2f}-{max(len(x) for x in a) / SR:.2f} s, peak {max(np.abs(x).max() for x in a):.2f}, middle {min(c):5.0f}-{max(c):5.0f} Hz, onset {max(np.argmax(np.abs(x) > 0.25 * np.abs(x).max()) for x in a) / SR * 1000:3.0f} ms")
