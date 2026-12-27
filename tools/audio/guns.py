"""
Builds the sounds of the weapons from recordings of real ones: every shot near, far and suppressed, and what the hands do with the
weapon (magazine, bolt, pump, shells, an empty chamber). All sources are CC0 (tools/audio/guns.json); nothing here is synthesised.

  python -I tools/audio/guns.py .asset-cache apps/game-client/public/audio/guns apps/game-client/src/content/gunSounds.json

Clips are named <what>_<weapon>; apps/game-client/src/audio/gunSounds.ts plays them in place of the stand-ins of audio/synth.ts.

  near        the microphone beside the weapon: hard and dry. Under it, quietly, the roll of the same kind of weapon from further away
  far         the microphone down the range: the crack first, the muzzle a tenth of a second later, then the land answers
  suppressed  the near one without its hard front and without what is above the hiss, with the action to be heard over it
"""
import json
import os
import subprocess
import sys

import numpy as np
from scipy.signal import butter, sosfilt

CACHE, OUT, INDEX = sys.argv[1:4]
SR = 44100
SRC = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "guns.json")))
_loaded = {}


def rec(name):
    """A recording by '<pack>/<file without ending>', mono, peak 1, from its first moment on."""
    if name not in _loaded:
        pack, n = name.split("/")
        d = f"{CACHE}/{SRC[pack]['cache']}"
        hits = [os.path.join(r, f) for r, _, fs in os.walk(d) for f in fs if os.path.splitext(f)[0] == n and "__MACOSX" not in r and not f.endswith((".json", ".txt", ".zip", ".7z"))]
        if not hits:
            raise SystemExit(f"{name}: no such recording in {d}")
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", sorted(hits)[0], "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
        a = np.frombuffer(raw, np.float32).astype(np.float64)
        _loaded[name] = a / np.abs(a).max()
    return _loaded[name]


def band(a, low=None, high=None, order=2):
    if low:
        a = sosfilt(butter(order, low, "low", fs=SR, output="sos"), a)
    if high:
        a = sosfilt(butter(2, high, "high", fs=SR, output="sos"), a)
    return a


def cut(name, at, dur, speed=1.0, fade=0.5, lead=0.0015):
    """`dur` seconds from the sound that begins at about `at`: found to the sample, faded out over the last part, faster or slower."""
    a = rec(name)
    i0 = max(0, int((at - 0.03) * SR))
    w = np.abs(a[i0 : i0 + int(0.09 * SR)])
    i = i0 + int(np.argmax(w > w.max() * 0.2)) - int(lead * SR)
    a = a[max(0, i) : i + int(dur * speed * SR)].copy()
    n = int(len(a) / speed)
    a = np.interp(np.arange(n) * speed, np.arange(len(a)), a)
    k = int(0.001 * SR)
    a[:k] *= np.linspace(0, 1, k)
    k = max(1, int(n * fade))
    a[-k:] *= np.linspace(1, 0, k) ** 1.8
    return a


def roll(name, at, dur, speed):
    """What the land answers to a shot heard from far: from the loudest moment after the crack on, dying away evenly."""
    a = rec(name)[int(at * SR) : int((at + 0.4) * SR)]
    n = int(0.006 * SR)
    e = np.convolve(a * a, np.ones(n) / n, "same")
    i = int(at * SR) + int(0.05 * SR) + int(np.argmax(e[int(0.05 * SR) :]))
    a = rec(name)[i : i + int(dur * speed * SR)]
    m = int(len(a) / speed)
    a = np.interp(np.arange(m) * speed, np.arange(len(a)), a)
    a[: int(0.004 * SR)] *= np.linspace(0, 1, int(0.004 * SR))
    return a * np.exp(-np.arange(m) / SR / (dur * 0.32))


def mix(*layers):
    out = np.zeros(max(int(at * SR) + len(a) for a, _, at in layers))
    for a, g, at in layers:
        i = int(at * SR)
        out[i : i + len(a)] += a * g
    return out


F = "ff/"
# recording, moments. Two weapons of a kind where one alone would repeat itself too soon
SHOTS = {
    "kv7": dict(near=[(F + "C_28P", 0.61), (F + "C_28P", 3.25), (F + "C_28P", 6.02), (F + "C_28P", 9.15), (F + "D_32P", 0.70), (F + "D_32P", 5.64)],
                far=[(F + "C_31P", 0.34), (F + "C_31P", 4.40), (F + "D_24P", 0.55), (F + "D_24P", 3.91)], speed=1.0, long=0.62, roll=0.34, db=6.0),
    "vx9": dict(near=[(F + "P_30P", 0.96), (F + "P_30P", 4.38), (F + "P_30P", 8.24), (F + "P_30P", 11.42), (F + "G_31P", 0.31), (F + "G_31P", 3.50)],
                far=[(F + "G_20P", 0.34), (F + "G_20P", 2.25), (F + "P_32P", 0.80)], speed=1.06, long=0.45, roll=0.22, db=4.0),
    "m12": dict(near=[(F + "N_30P", 1.70), (F + "N_30P", 4.96), (F + "O_21P", 0.43), (F + "O_21P", 3.46), (F + "K_22P", 0.84)],
                far=[(F + "O_17P", 0.69), (F + "O_17P", 3.71), (F + "K_17P", 0.91)], speed=0.9, long=0.95, roll=0.5, db=7.5),
    "lr50": dict(near=[(F + "M_21P", 1.03), (F + "M_21P", 5.01), (F + "M_21P", 9.15), (F + "M_21P", 14.13)],
                 far=[(F + "M_26P", 1.14), (F + "M_26P", 6.10), (F + "E_18P", 0.36)], speed=0.8, long=1.5, roll=0.62, db=8.5),
    "sr3": dict(near=[(F + "U_14P", 3.58), (F + "U_14P", 6.75), (F + "U_14P", 10.21), (F + "U_14P", 13.29), (F + "U_14P", 16.77)],
                far=[(F + "U_19P", 2.61), (F + "U_19P", 8.02), (F + "W_24P", 0.75)], speed=0.93, long=0.85, roll=0.42, db=6.8),
    "p9": dict(near=[(F + "X_39P", 1.41), (F + "X_39P", 6.44), (F + "X_39P", 10.66), (F + "H_21P", 0.46), (F + "H_21P", 3.08)],
               far=[(F + "X_31P", 1.08), (F + "X_31P", 5.24), (F + "F_41P", 0.43)], speed=1.0, long=0.42, roll=0.24, db=4.0),
}
AR, GR, S1, S2, HR, CO, RA, EC, LK = "gr/assaultriflereload1_0", "gr/gunreload1", "sn/gun_reload.1", "sn/gun_reload.2", "hr/reload", "gr/shotguncock_0", "sh/Rack", "ec/equipment_clicks3", "lk/gun_reload_lock_or_click_sound"
FS, RS = "sh/4 Shell Reload", "sh/First Shell"
# what the hands do: kind -> weapon -> variants, each a list of (recording, moment, length, speed, gain, when)
HANDS = {
    "magout": {
        "kv7": [[(AR, 0.26, 0.24, 1.0, 1, 0)], [(GR, 0.12, 0.22, 0.98, 1, 0)]],
        "vx9": [[(GR, 0.12, 0.2, 1.14, 1, 0)], [(AR, 0.26, 0.22, 1.15, 1, 0)]],
        "sr3": [[(AR, 0.26, 0.26, 0.9, 1, 0)], [(S1, 0.29, 0.22, 0.9, 1, 0)]],
        "lr50": [[(S1, 0.29, 0.26, 0.82, 1, 0)], [(AR, 0.26, 0.28, 0.82, 1, 0)]],
        "p9": [[(HR, 0.10, 0.2, 1.05, 1, 0)]],
    },
    "magin": {
        "kv7": [[(AR, 1.04, 0.17, 1.0, 1, 0)], [(GR, 1.28, 0.26, 1.0, 1, 0)]],
        "vx9": [[(GR, 1.28, 0.22, 1.14, 1, 0)], [(AR, 1.04, 0.16, 1.14, 1, 0)]],
        "sr3": [[(GR, 1.28, 0.28, 0.9, 1, 0)], [(S1, 0.59, 0.26, 0.92, 1, 0)]],
        "lr50": [[(S1, 0.59, 0.3, 0.82, 1, 0)], [(GR, 1.28, 0.3, 0.8, 1, 0)]],
        "p9": [[(HR, 0.66, 0.22, 1.05, 1, 0)]],
    },
    # drawn back
    "draw": {
        "kv7": [[(AR, 1.21, 0.07, 1.0, 1, 0)]], "vx9": [[(HR, 1.03, 0.08, 0.95, 1, 0)]], "sr3": [[(AR, 1.21, 0.075, 0.88, 1, 0)]],
        "m12": [[(CO, 0.05, 0.15, 1.0, 1, 0)], [(RA, 0.64, 0.16, 1.0, 1, 0)]],
        "lr50": [[(RA, 0.64, 0.17, 0.92, 0.8, 0), (EC, 1.53, 0.1, 0.9, 0.5, 0)], [(CO, 0.05, 0.16, 0.86, 1, 0)]],
        "p9": [[(HR, 1.03, 0.08, 1.05, 1, 0)]],
    },
    # and home again
    "clack": {
        "kv7": [[(AR, 1.28, 0.24, 1.0, 1, 0)], [(AR, 1.21, 0.3, 1.04, 1, 0)]],
        "vx9": [[(HR, 1.11, 0.24, 0.92, 1, 0)], [(AR, 1.28, 0.2, 1.16, 1, 0)]],
        "sr3": [[(AR, 1.21, 0.32, 0.88, 1, 0)], [(S2, 1.09, 0.24, 0.95, 1, 0)]],
        "m12": [[(CO, 0.22, 0.22, 1.0, 1, 0)], [(RA, 0.83, 0.26, 1.0, 1, 0)]],
        "lr50": [[(RA, 0.83, 0.26, 0.9, 1, 0)], [(CO, 0.22, 0.24, 0.86, 1, 0)]],
        "p9": [[(HR, 1.11, 0.24, 1.08, 1, 0)]],
    },
    "shell": {"m12": [[(FS, 1.16, 0.3, 1.0, 1, 0)], [(FS, 2.21, 0.3, 1.02, 1, 0)], [(FS, 3.27, 0.3, 0.98, 1, 0)], [(RS, 0.49, 0.3, 1.0, 1, 0)]]},
    # the magazine meets the edge of the well
    "slip": {
        "kv7": [[(EC, 2.19, 0.12, 0.95, 1, 0)], [(EC, 3.29, 0.12, 0.95, 1, 0)]], "vx9": [[(EC, 2.19, 0.11, 1.1, 1, 0)]], "sr3": [[(EC, 3.29, 0.13, 0.88, 1, 0)]],
        "lr50": [[(EC, 2.19, 0.14, 0.8, 1, 0)]], "p9": [[(EC, 3.29, 0.1, 1.2, 1, 0)]], "m12": [[(EC, 2.81, 0.1, 1.0, 1, 0)]],
    },
    # a trigger pulled on nothing
    "dry": {k: [[(LK, 0.02, 0.12, s, 1, 0)]] for k, s in dict(kv7=1.0, vx9=1.1, m12=0.9, lr50=0.85, sr3=0.95, p9=1.2).items()},
}
HANDS_DB = {"magout": -5, "magin": -3, "draw": -5, "clack": -2.5, "shell": -4, "slip": -7, "dry": -9}


def loudness(a):
    """Loudest 120 ms, weighted roughly as the ear does."""
    w, n = band(a, 9000, 180), int(0.12 * SR)
    e = np.convolve(w * w, np.ones(n) / n, "same") if len(w) > n else np.full(1, (w * w).sum() / n)
    return float(np.sqrt(e.max()) + 1e-9)


def finish(a, db, top=0.92):
    a = a * (0.17 * 10 ** (db / 20) / loudness(a))
    # a shot is loud through its body, not through a peak of a millisecond: that one is rounded, never cut
    over = np.abs(a) > top * 0.6
    a[over] = np.sign(a[over]) * (top * 0.6 + top * 0.4 * np.tanh((np.abs(a[over]) - top * 0.6) / (top * 0.4)))
    on = np.flatnonzero(np.abs(a) > 0.0025)
    a = a[: on[-1] + 1].copy()
    k = min(len(a), int(0.02 * SR))
    a[-k:] *= np.linspace(1, 0, k)
    return a


CLIPS = {}
for gun, s in SHOTS.items():
    v, far = s["speed"], s["far"]
    rolls = [band(roll(f, t, s["long"] + 0.25, v), 2600, 60) for f, t in far]
    near = []
    for i, (f, t) in enumerate(s["near"]):
        a = cut(f, t, s["long"], v, 0.7)
        # the weight below 160 Hz that a small loudspeaker leaves out is given a little more room
        a = a + 0.5 * band(a, 220, 45)
        r = rolls[i % len(rolls)]
        near.append(mix((a, 1.0, 0), (r / (np.abs(r).max() + 1e-9), s["roll"] * np.abs(a).max() * 0.55, 0.012)))
    CLIPS[f"shot_{gun}"] = [finish(a, s["db"]) for a in near]
    CLIPS[f"far_{gun}"] = [finish(band(cut(f, t, 1.5 + s["long"] * 0.5, v, 0.65), 5200, 50), s["db"] - 7.5) for f, t in far]
    quiet = []
    for i, (f, t) in enumerate(s["near"][:4]):
        a = band(cut(f, t, 0.17 + 0.1 * s["long"], v * 0.94, 0.85), 1700, 110, 3)
        k = int(0.004 * SR)
        a[:k] *= np.linspace(0.15, 1, k)
        act = cut(*((AR, 1.28, 0.1, 1.15) if i % 2 else (HR, 1.11, 0.1, 1.1)))
        quiet.append(mix((a / np.abs(a).max(), 1.0, 0), (band(act, 8000, 900) / np.abs(act).max(), 0.22, 0.018)))
    CLIPS[f"sup_{gun}"] = [finish(a, s["db"] - 9) for a in quiet]
for kind, guns in HANDS.items():
    for gun, variants in guns.items():
        CLIPS[f"{kind}_{gun}"] = [finish(band(mix(*[(cut(f, t, d, v, 0.55), g, at) for f, t, d, v, g, at in layers]), None, 90), HANDS_DB[kind]) for layers in variants]

GAP = 0.06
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
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-codec:a", "libmp3lame", "-b:a", "112k", "-map_metadata", "-1", f"{OUT}/bank.mp3"], input=whole.tobytes(), check=True)
json.dump({"rate": SR, "length": round(len(whole) / SR, 3), "clips": index}, open(INDEX, "w"), separators=(",", ":"))
print(f"{sum(map(len, index.values()))} clips of {len(index)} kinds, {len(whole) / SR:.1f} s, {os.path.getsize(f'{OUT}/bank.mp3') // 1024} KB")
for k in ("shot", "far", "sup"):
    print(k, " ".join(f"{g}: {np.mean([len(a) / SR for a in CLIPS[f'{k}_{g}']]):.2f} s peak {max(np.abs(a).max() for a in CLIPS[f'{k}_{g}']):.2f}" for g in SHOTS))

# the front of a shot has to be the loudest of it
def front(a):
    n = int(0.01 * SR)
    e = np.sqrt(np.convolve(a * a, np.ones(n) / n, "same"))
    return e[: int(0.05 * SR)].max() / e[int(0.06 * SR) :].max()


for g in SHOTS:
    print(g, "front against roll:", " ".join(f"{front(a):.1f}" for a in CLIPS[f"shot_{g}"]))
