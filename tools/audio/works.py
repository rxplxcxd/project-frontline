"""
Builds the sounds of what drives on a map: a goods train (engine, wheels, rail joints, couplings, bell) and a crane (hoist, warning, the load
set down). Everything is cut and layered from CC0 recordings (tools/audio/works.json); most of them are slowed down, which makes small
machines big ones.

  python -I tools/audio/works.py .asset-cache apps/game-client/public/audio/works apps/game-client/src/content/workSounds.json

Clips whose name begins with `loop_` are cut so that their end goes over into their beginning. apps/game-client/src/audio/works.ts plays them.
A layer is (recording, gain, start s, speed, length s, low-pass Hz, high-pass Hz).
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
SRC = json.load(open(f"{HERE}/works.json"))
rng = np.random.default_rng(20261228)
_loaded, used = {}, set()


def rec(name):
    """A recording by '<pack>/<file without ending>', mono, from its first sound on, peak 1."""
    if name not in _loaded:
        pack, n = name.split("/")
        d = f"{CACHE}/{SRC[pack]['cache']}"
        hits = sorted(os.path.join(r, f) for r, _, fs in os.walk(d) for f in fs if os.path.splitext(f)[0] == n and f.lower().endswith((".wav", ".ogg", ".flac", ".mp3", ".aif")) and "__MACOSX" not in r)
        if not hits:
            raise SystemExit(f"{name}: no such recording in {d}")
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", hits[0], "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
        a = np.frombuffer(raw, np.float32).astype(np.float64)
        a = a / np.abs(a).max()
        on = np.flatnonzero(np.abs(a) > 0.03)
        used.add(pack)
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


def strewn(names, secs, every, gain, speed, cut=None, lo=None, hi=None):
    """A long stretch out of a short recording: over and over, never twice the same, each soft at both ends."""
    out, at = [], 0.0
    while at < secs:
        a, _ = L(names[int(rng.integers(len(names)))], gain * (0.75 + 0.5 * rng.random()), 0, speed[0] + (speed[1] - speed[0]) * rng.random(), cut, lo, hi)
        n = len(a)
        w = np.sin(np.linspace(0, np.pi, n)) ** 0.6
        out.append((a * w, at))
        at += every * (0.8 + 0.4 * rng.random())
    return out


def loop(layers, secs, db, fade=0.9, skip=0.8):
    """`secs` from the middle of a longer stretch, its end drawn over its beginning."""
    a = mix(layers)
    n, f, s = int(secs * SR), int(fade * SR), int(skip * SR)
    a = band(a[s : s + n + f], None, 40)
    if len(a) < n + f:
        raise SystemExit(f"too short: {len(a) / SR:.1f} s")
    t = np.linspace(0, np.pi / 2, f)
    a = np.concatenate([a[:f] * np.sin(t) + a[n:] * np.cos(t), a[f:n]])
    a *= 0.1 * 10 ** (db / 20) / loudness(a)
    top = np.abs(a).max()
    return a * min(1, 0.92 / top)


HIT = [f"mw/metal_hit_0{i}" for i in (1, 2, 3, 4, 5)]
THUD = [f"wm/wood{i}" for i in (2, 5, 8, 11, 14, 16)]


def joint(i):
    """One axle over a gap in the rail: steel on steel, and the sleeper under it."""
    return [L(HIT[i % 5], 0.7, 0, 0.62 + 0.05 * (i % 3), 0.22, 5200, 180), L(THUD[i], 0.9, 0.004, 0.5 + 0.03 * i, 0.3, 1400), L("mi/thud2", 0.7, 0.002, 0.7 + 0.04 * i, 0.3, 700)]


def coupling(i):
    """The slack runs out between two wagons: a blow, and what is loose on them rattles after it."""
    s = 0.5 + 0.05 * i
    return [L("mw/metal_slam_01", 0.9, 0, s, 1.3, 4200), L("mi/thud3", 0.8, 0.005, 0.55 + 0.06 * i, 0.8, 1200), L(HIT[(i * 2) % 5], 0.45, 0.02, 0.45 + 0.04 * i, 0.8, 5000),
            L(f"wm/metal{1 + i * 2}", 0.3, 0.09 + 0.03 * i, 0.7, 0.7, 6000, 300), L("mw/metal_falling_01", 0.16, 0.14, 0.75 + 0.05 * i, 0.8, 7000, 500)]


CLIPS = {
    "joint": [joint(i) for i in range(6)],
    "couple": [coupling(i) for i in range(4)],
    # a small bell, slowed down until it is one of those over a level crossing
    "bell": [[L("c1/bell_01", 0.9, 0, 0.31, None, 6000, 300), L("c1/bell_01", 0.25, 0.004, 0.62, None, 7000, 700)]],
    "creak": [[L("rp/creak1", 0.8, 0, 0.5, None, 3800, 90)], [L("rp/creak2", 0.8, 0, 0.45, None, 3800, 90)], [L("rp/creak3", 0.8, 0, 0.5, None, 3800, 90)]],
    # the lever in the signal box, the switch at the foot of the crane
    "lever": [[L("mw/metal_open_01", 0.7, 0, 0.75, 0.9, 7000), L("mw/lock_open_01", 0.6, 0.12, 0.7, 0.7), L("mw/metal_slam_01", 0.5, 0.5, 0.8, 0.8, 4500)]],
    "switch": [[L("mw/lock_open_01", 0.9, 0, 0.9, 0.5), L("mw/metal_hit_02", 0.3, 0.05, 0.9, 0.3, 5000)]],
    # the crane says that it is about to move, starts, and sets its load down
    "warn": [[L("s2/sfx100v2_loop_machine_03", 0.9, 0, 0.42, 0.42, 4500, 300)]],
    "start": [[L("mw/metal_close_01", 0.6, 0, 0.6, 0.8, 5000), L("mi/thud2", 0.7, 0.02, 0.5, 0.7, 900), L("wm/metal3", 0.3, 0.1, 0.6, 0.8, 5000)]],
    "down": [[L("mw/metal_slam_01", 1, 0, 0.42, 1.8, 3500), L("mi/thud3", 1, 0, 0.42, 1.2, 700), L("mi/bong1", 0.35, 0.01, 0.4, 1.8, 2200), L("mw/metal_sheet_02", 0.3, 0.05, 0.55, 1.2, 4500, 200)]],
}
LEVEL = {"joint": 0, "couple": 3, "bell": -1, "creak": -8, "lever": -3, "switch": -7, "warn": -4, "start": -2, "down": 4}
LOOPS = {
    # steel wheels on steel: a deep roll, and the hiss of the tread over it
    "loop_roll": (lambda: strewn(["lo/rolling"], 9, 0.24, 0.8, (0.34, 0.5), 900) + strewn(["lo/rolling"], 9, 0.3, 0.55, (0.75, 1.05), 2600, 200) + strewn(["s2/sfx100v2_loop_machine_02"], 9, 2.6, 0.3, (0.7, 0.85), 5200, 900), 6, -2),
    # a big slow engine
    "loop_motor": (lambda: [L("sb/steamboat_engine", 1, 0, 0.72, None, 1500, 45)] + strewn(["s2/sfx100v2_loop_machine_01"], 9, 2.8, 0.5, (0.55, 0.62), 900), 6, 0),
    # the rail sings ahead of the train
    "loop_sing": (lambda: strewn(["lo/machine_10"], 7, 0.5, 0.5, (0.96, 1.06), 6500, 1300) + strewn(["lo/noise_03"], 7, 1.1, 0.5, (0.9, 1.25), 7500, 1500), 4, -10),
    # hoist and trolley
    "loop_hoist": (lambda: strewn([f"wi/winch - Marker #{i}" for i in (3, 5, 6, 7)], 8, 0.75, 0.9, (0.55, 0.75), 4200, 90) + strewn(["lo/machine_06"], 8, 1.2, 0.22, (0.6, 0.7), 2400, 140), 5, -3),
}

ready = {k: [finish(mix(l), LEVEL[k]) for l in v] for k, v in CLIPS.items()}
ready |= {k: [loop(make(), secs, db)] for k, (make, secs, db) in LOOPS.items()}
click = np.zeros(int(0.1 * SR))
click[int(0.02 * SR)] = 0.98  # the decoder's own delay is measured by this (clipBank.ts)
parts, index, at = [click], {}, len(click)
for k, list_ in ready.items():
    index[k] = []
    for a in list_:
        # around a loop lies more of the same, so that a decoder may move it a little
        pre, post = (a[-int(0.06 * SR) :], a[: int(0.06 * SR)]) if k.startswith("loop_") else (np.zeros(int(0.03 * SR)),) * 2
        parts += [pre, a, post]
        index[k].append([round((at + len(pre) - int(0.02 * SR)) / SR, 5), round(len(a) / SR, 5)])
        at += len(pre) + len(a) + len(post)
whole = np.concatenate(parts).astype(np.float32)
os.makedirs(OUT, exist_ok=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-codec:a", "libmp3lame", "-b:a", "96k", "-map_metadata", "-1", f"{OUT}/bank.mp3"], input=whole.tobytes(), check=True)
json.dump({"rate": SR, "length": round(len(whole) / SR, 3), "clips": index}, open(INDEX, "w"), separators=(",", ":"))
print(f"{sum(map(len, index.values()))} clips of {len(index)} kinds, {len(whole) / SR:.1f} s, {os.path.getsize(f'{OUT}/bank.mp3') // 1024} KB; packs used: {sorted(used)}")
for k, v in ready.items():
    f = [np.abs(np.fft.rfft(x, SR)) ** 2 for x in v]
    c = [(s * np.arange(len(s))).sum() / s.sum() for s in f]
    print(f"{k:11s} {min(map(len, v)) / SR:.2f}-{max(map(len, v)) / SR:.2f} s, peak {max(np.abs(x).max() for x in v):.2f}, middle {min(c):5.0f}-{max(c):5.0f} Hz, loud {20 * np.log10(np.mean([loudness(x) for x in v])):.1f} dB")
