"""
Builds the beds of sound: loops without a seam, each a file of its own, so a map loads only what it needs; and the single sounds from
far off that are strewn over them. All from CC0 recordings (tools/audio/beds.json).

  python -I tools/audio/beds.py .asset-cache apps/game-client/public/audio/beds apps/game-client/src/content/bedSounds.json

The end of a loop is crossfaded into its beginning. Before and after it the file goes on with the loop itself: wherever a decoder moves
it, what plays between the two marks closes.
"""
import json
import os
import subprocess
import sys

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt, sosfiltfilt

CACHE, OUT, INDEX = sys.argv[1:4]
HERE = os.path.dirname(os.path.abspath(__file__))
SR, PAD = 44100, 0.25
SRC = json.load(open(f"{HERE}/beds.json"))
_loaded = {}


def rec(name):
    """A recording by '<pack>/<file without ending>', two channels."""
    if name not in _loaded:
        pack, n = name.split("/")
        d = f"{CACHE}/{SRC[pack]['cache']}"
        hits = sorted(os.path.join(r, f) for r, _, fs in os.walk(d) for f in fs if os.path.splitext(f)[0] == n and f.lower().endswith((".wav", ".ogg", ".flac", ".mp3")) and "__MACOSX" not in r)
        if not hits:
            raise SystemExit(f"{name}: no such recording in {d}")
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", hits[0], "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
        _loaded[name] = np.frombuffer(raw, np.float32).astype(np.float64).reshape(-1, 2)
    return _loaded[name]


def band(a, lo=None, hi=None):
    if lo:
        a = sosfiltfilt(butter(2, min(lo, SR * 0.45), "low", fs=SR, output="sos"), a, axis=0)
    if hi:
        a = sosfiltfilt(butter(2, hi, "high", fs=SR, output="sos"), a, axis=0)
    return a


def heard(a):
    """Level as the ear takes it: without rumble and hiss."""
    w = sosfilt(butter(2, [200, 8000], "band", fs=SR, output="sos"), a, axis=0)
    return float(np.sqrt((w * w).mean()) + 1e-9)


def even(a, k=0.5, secs=3.0):
    """Holds a recording together that swells too much for a bed: `k` of the way to an even level."""
    n = int(secs * SR)
    e = np.sqrt(np.maximum(fftconvolve((a * a).mean(1), np.hanning(n) / np.hanning(n).sum(), "same"), 0)) + 1e-6
    return a * (np.median(e) / e)[:, None] ** k


def loop(a, secs, fade=2.5):
    n, f = int(secs * SR), int(fade * SR)
    a = a[: n + f].copy()
    if len(a) < n + f:
        raise SystemExit(f"too short: {len(a) / SR:.1f} s for {secs} + {fade}")
    t = np.linspace(0, np.pi / 2, f)[:, None]
    head = a[:f] * np.sin(t) + a[n:] * np.cos(t)
    return np.concatenate([head, a[f:n]])


def take(name, at, secs, fade=2.5):
    return rec(name)[int(at * SR) : int((at + secs + fade) * SR) + 1]


def write(path, a, rate):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", str(a.shape[1]), "-i", "-", "-codec:a", "libmp3lame", "-b:a", rate, "-map_metadata", "-1", path], input=a.astype(np.float32).tobytes(), check=True)


exec(open(f"{HERE}/beds_recipes.py").read())

os.makedirs(OUT, exist_ok=True)
index = {"rate": SR, "loops": {}, "clips": {}}
for name, make in LOOPS.items():
    a = make()
    a = a * (0.1 / heard(a))
    # single drops and calls may stand out, but never so far that the whole has to be turned down for them
    top = 0.85
    over = np.abs(a) > top * 0.5
    a[over] = np.sign(a[over]) * (top * 0.5 + top * 0.5 * np.tanh((np.abs(a[over]) - top * 0.5) / (top * 0.5)))
    p = int(PAD * SR)
    write(f"{OUT}/{name}.mp3", np.concatenate([a[-p:], a, a[:p]]), "80k")
    index["loops"][name] = [PAD, round(len(a) / SR, 4)]
    m = a.mean(1)
    seam = np.abs(m[0] - m[-1]) / (np.abs(np.diff(m)).max() + 1e-9)
    n = SR // 2
    e = np.sqrt(np.add.reduceat(m * m, range(0, len(m) - n + 1, n)) / n)
    print(f"{name:10s} {len(a) / SR:5.1f} s {os.path.getsize(f'{OUT}/{name}.mp3') // 1024:4d} KB  peak {np.abs(a).max():.2f}  swells {20 * np.log10(np.percentile(e, 95) / np.percentile(e, 5)):4.1f} dB  seam {seam:.2f}")

# from far off: dulled by the air, and the place answers
rng = np.random.default_rng(12)
pcm, at = [np.zeros(int(0.1 * SR))], 0.1
for key, list_ in FAR.items():
    for a, db in list_:
        a = a / np.abs(a).max() * 0.8 * 10 ** (db / 20)
        k = int(0.08 * SR)
        a[-k:] *= np.linspace(1, 0, k)
        index["clips"].setdefault(key, []).append([round(at, 4), round(len(a) / SR, 4)])
        pcm += [a, np.zeros(int(0.05 * SR))]
        at += (len(a) + int(0.05 * SR)) / SR
whole = np.concatenate(pcm)
whole[0] = 0.95
write(f"{OUT}/far.mp3", whole[:, None], "80k")
json.dump(index, open(INDEX, "w"), separators=(",", ":"))
print(f"{len(LOOPS)} loops, {sum(map(len, FAR.values()))} single sounds, {sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT)) // 1024} KB in all")
