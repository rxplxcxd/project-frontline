"""
Builds the sounds of what drives on a map: a goods train (engine, wheels, rail joints, couplings, bell) and a crane (hoist, warning, the load
set down). Everything is cut and layered from CC0 recordings (tools/audio/works.json); most of them are slowed down, which makes small
machines big ones.

  python -I tools/audio/works.py .asset-cache apps/game-client/public/audio/works apps/game-client/src/content/workSounds.json
  python -I tools/audio/works.py .asset-cache apps/game-client/public/audio/storm apps/game-client/src/content/stormSounds.json storm
  python -I tools/audio/works.py .asset-cache apps/game-client/public/audio/rig apps/game-client/src/content/rigSounds.json rig
  python -I tools/audio/works.py .asset-cache apps/game-client/public/audio/house apps/game-client/src/content/houseSounds.json house
  python -I tools/audio/works.py .asset-cache apps/game-client/public/audio/cold apps/game-client/src/content/coldSounds.json cold
  python -I tools/audio/works.py .asset-cache apps/game-client/public/audio/metro apps/game-client/src/content/metroSounds.json metro
  python -I tools/audio/works.py .asset-cache apps/game-client/public/audio/desert apps/game-client/src/content/desertSounds.json desert
  python -I tools/audio/works.py .asset-cache apps/game-client/public/audio/facade apps/game-client/src/content/facadeSounds.json facade
  python -I tools/audio/works.py .asset-cache apps/game-client/public/audio/royale apps/game-client/src/content/royaleSounds.json royale
  python -I tools/audio/works.py .asset-cache apps/game-client/public/audio/night apps/game-client/src/content/nightSounds.json night
  python -I tools/audio/works.py .asset-cache apps/game-client/public/audio/hunt apps/game-client/src/content/huntSounds.json hunt
  python -I tools/audio/works.py .asset-cache apps/game-client/public/audio/salvage apps/game-client/src/content/salvageSounds.json salvage

The fourth builds a casino that locks down: shutters, the vault, the alarm, slot machines and the piano. The third builds a drilling platform: the horn, the flare, the generator, the bridge that is blown, steam and the raft. The second builds a ship in a storm: the bell, the hull that groans, the wave, cargo that slides, water in the hold, the pumps.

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
SET = sys.argv[4] if len(sys.argv) > 4 else "works"
HERE = os.path.dirname(os.path.abspath(__file__))
SR = 44100
SRC = json.load(open(f"{HERE}/{SET}.json"))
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


CLIPS = {} if SET != "works" else {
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

if SET == "storm":
    WAVE = [f"ow/wave_0{i}_cc0-18363__jasinski__alkaibeach" for i in (1, 2, 3, 4)]
    STORM_CLIPS = {
        "bell": [[L("c1/bell_01", 0.9, 0, 0.4, None, 5200, 260), L("c1/bell_01", 0.3, 0.003, 0.8, None, 7000, 600)]],
        # long steel plates that bend, somewhere below
        "groan": [
            [L("rp/creak1", 0.8, 0, 0.2, None, 1500, 60), L("mw/metal_sheet_01", 0.4, 0.15, 0.2, 2.6, 900), L("mi/bong1", 0.35, 0.1, 0.22, 3, 700)],
            [L("rp/creak3", 0.8, 0, 0.17, None, 1300, 60), L("mw/metal_sheet_03", 0.4, 0.3, 0.18, 2.6, 800), L("mi/bong1", 0.3, 0.4, 0.18, 3, 600)],
            [L("rp/creak2", 0.8, 0, 0.18, None, 1700, 60), L("mw/metal_sheet_06", 0.4, 0.1, 0.22, 2.6, 1000), L("wm/metal7", 0.25, 0.6, 0.3, 1.6, 1500)],
        ],
        # the wave breaks over the bow: the blow, then all of its water
        "break": [[L("mi/thud3", 1.1, 0, 0.22, 2, 420), L("s2/sfx100v2_thunder_01", 0.8, 0, 0.8, 2.6, 900), L(WAVE[0], 1.0, 0.05, 0.55, 5.5, 4200), L(WAVE[3], 0.9, 0.3, 0.7, 5, 6500, 150),
                   L("wa/splash_09", 0.6, 0.1, 0.5, None, 6000), L("wa/splash_12", 0.6, 0.45, 0.45, None, 6000), L("wa/splash_05", 0.4, 1.0, 0.5, None, 6000)]],
        # something heavy slides over wet steel and stops against its lashing
        "drag": [[L("mw/metal_sheet_02", 0.7, 0, 0.45, 1.2, 3000, 90), L("lo/rolling", 0.8, 0, 0.5, 1.2, 1600, 70), L("rp/creak2", 0.4, 0.2, 0.5, 1, 3000), L("mw/metal_slam_01", 0.9, 1.15, 0.5, 1.2, 3500), L("mi/thud2", 0.8, 1.15, 0.45, 0.9, 900)]],
        "valve": [[L("mw/metal_open_01", 0.6, 0, 0.7, 0.9, 6000), L("mw/metal_spring_02", 0.35, 0.15, 0.7, 0.8, 5000, 200), L("mw/lock_open_01", 0.6, 0.6, 0.7, 0.7), L("mi/thud2", 0.4, 0.62, 0.7, 0.5, 900)]],
    }
    STORM_LEVEL = {"bell": -1, "groan": 0, "break": 7, "drag": 1, "valve": -3}
    STORM_LOOPS = {
        # the front as it runs over the deck
        "loop_rush": (lambda: strewn(WAVE, 8, 0.8, 0.9, (0.6, 0.85), 3.2, 5200) + strewn(["wa/loop_water_01", "wa/loop_water_03"], 8, 0.5, 0.5, (0.6, 0.9), None, 3600), 3.4, 5),
        # water that goes to and fro in a steel room
        "loop_slosh": (lambda: strewn(["wa/loop_water_02", "s2/sfx100v2_loop_water_02"], 10, 0.9, 0.8, (0.6, 0.85), None, 2600) + strewn([f"wa/splash_0{i}" for i in (1, 3, 6)], 10, 1.7, 0.35, (0.45, 0.65), None, 2600), 6, -6),
        "loop_pump": (lambda: strewn(["lo/pump_01"], 8, 0.7, 0.8, (0.7, 0.74), None, 2600) + strewn(["lo/machine_02"], 8, 1.1, 0.4, (0.6, 0.66), None, 900), 4, -4),
    }
    CLIPS, LEVEL, LOOPS = STORM_CLIPS, STORM_LEVEL, STORM_LOOPS

if SET == "rig":
    HISS = [f"sr/steam hisses - Marker #{i}" for i in (1, 2, 3, 4, 5)]
    SPARK = "el/continuousspark"
    # the horn is a real steam whistle with several pipes, slowed down until it has the pipes of an air horn
    horn = lambda n: [L("st/steamwhistle_0", 1.0, 0, n, None, 2600, 90), L("st/steam_whistle", 0.45, 0.01, n * 0.62, 1.9 / n * 0.62, 2200, 90), L("mi/thud2", 0.12, 0, 0.5, 0.5, 500)]
    RIG_CLIPS = {
        "horn": [horn(0.52)],
        "tone": [[L("st/steamwhistle_0", 1.0, 0, 0.86, 0.36, 4200, 200, 0.5)]],
        # the flare: out of its tube, up, and the light catches
        "launch": [[L("fw/fw_01", 1.0, 0, 0.8, None, 5200, 60), L("mi/thud3", 0.6, 0, 0.7, 0.6, 900), L(HISS[0], 0.8, 0.03, 0.9, None, 9000, 500), L("fw/fw_02", 0.5, 0.1, 0.6, None, 8000, 400)]],
        "catch": [[L("fw/fw_01", 0.9, 0, 0.62, None, 2600, 50), L("fi/ignition", 0.7, 0.02, 0.8, None, 9000, 300), L("fw/fw_04", 0.35, 0.1, 0.9, None, 7000, 500)]],
        # the breaker of the generator, and the relays as the light comes back
        "breaker": [[L("mw/metal_close_01", 0.9, 0, 0.6, 0.7, 5000), L("mi/thud3", 0.9, 0.01, 0.5, 0.7, 700), L(SPARK, 0.35, 0.02, 1, 0.12, 9000, 900), L("mw/lock_open_01", 0.5, 0.18, 0.7, 0.5)]],
        "relay": [[L("mw/lock_open_01", 0.8, 0, 0.8, 0.5), L(SPARK, 0.28, 0.03, 1, 0.1, 9000, 1200)], [L("mw/metal_hit_02", 0.5, 0, 0.8, 0.3, 5000), L(SPARK, 0.3, 0.01, 0.9, 0.16, 9000, 1200)]],
        "spool": [[L("sb/steamboat_engine", 0.8, 0, 0.42, 2.6, 900, 40), L("sb/steamboat_engine", 0.8, 1.3, 0.62, 2.2, 1300, 40), L("mi/thud2", 0.6, 0, 0.5, 0.6, 700)]],
        # bolts that are blown out, steel that gives way, and what falls into the sea
        "bolts": [[L("mi/thud3", 1, 0, 0.6, 0.6, 1200), L("fw/fw_01", 0.6, 0, 1.0, 0.5, 6000, 200), L(f"mw/metal_hit_0{i}", 0.7, 0.01, 0.8, 0.8, 7000, 300)] for i in (1, 3, 5)],
        "tear": [[L("rp/creak1", 0.9, 0, 0.3, None, 2600, 60), L("mw/metal_sheet_01", 0.8, 0.2, 0.3, 2.6, 2600), L("mw/metal_sheet_03", 0.7, 0.6, 0.36, 2, 3000), L("mw/metal_slam_01", 1, 1.5, 0.4, 1.8, 3500), L("mi/thud3", 1, 1.5, 0.3, 1.6, 600), L("mi/bong1", 0.5, 1.52, 0.35, 2.4, 1400)]],
        "plunge": [[L("s2/sfx100v2_thunder_01", 0.7, 0, 0.9, 2, 700), L("mi/thud3", 0.9, 0, 0.28, 1.6, 500), L("wa/splash_09", 1.0, 0.02, 0.42, None, 5200), L("wa/splash_12", 0.9, 0.3, 0.4, None, 5200), L("ow/wave_01_cc0-18363__jasinski__alkaibeach", 0.7, 0.3, 0.8, 4, 4200)]],
        # the red mushroom of the emergency stop, the wheel of the steam valve
        "stop": [[L("mw/metal_hit_01", 0.6, 0, 0.7, 0.3, 4000), L("mw/lock_open_01", 0.8, 0.02, 0.7, 0.5), L("mi/thud2", 0.5, 0, 0.8, 0.4, 900)]],
        "wheel": [[L("mw/metal_open_01", 0.6, 0, 0.7, 0.9, 6000), L("rp/creak2", 0.4, 0.1, 0.8, 0.9, 5000), L(HISS[2], 0.7, 0.55, 0.8, None, 9000, 400)]],
    }
    RIG_LEVEL = {"horn": 3, "tone": -3, "launch": 3, "catch": 2, "breaker": 2, "relay": -9, "spool": -1, "bolts": 5, "tear": 6, "plunge": 5, "stop": -4, "wheel": -3}
    RIG_LOOPS = {
        # a large diesel in a steel room
        "loop_diesel": (lambda: strewn(["sb/steamboat_engine"], 9, 0.9, 1.0, (0.60, 0.63), 2.6, 1500, 40) + strewn(["lo/machine_02"], 9, 1.0, 0.45, (0.62, 0.66), None, 1300) + strewn(["lo/pump_01"], 9, 0.8, 0.3, (0.8, 0.84), None, 2600, 300), 5, -2),
        "loop_steam": (lambda: strewn(HISS, 7, 0.3, 0.8, (0.6, 0.85), None, 8500, 350), 4, -1),
        "loop_burn": (lambda: strewn(["fi/ignition"], 7, 0.24, 0.8, (0.4, 0.7), None, 6500, 300), 4, -6),
        "loop_raft": (lambda: strewn([f"wi/winch - Marker #{i}" for i in (3, 5, 6, 7)], 8, 0.75, 0.8, (0.5, 0.65), None, 3600, 90) + strewn(["wa/loop_water_02"], 8, 0.9, 0.6, (0.7, 0.9), None, 2600), 5, -6),
    }
    CLIPS, LEVEL, LOOPS = RIG_CLIPS, RIG_LEVEL, RIG_LOOPS

if SET == "house":
    SPARK = "el/continuousspark"
    SHEET = [f"mw/metal_sheet_0{i}" for i in (1, 2, 3, 4, 5, 6)]
    stroke = lambda at, g: L("c1/bell_01", g, at, 0.8, 0.7, 7500, 500)
    CLIPS = {
        # two soft notes of the house; the second one is played higher or lower
        "chime": [[L("bd/bell_ding1", 0.8, 0, 0.5, None, 5200, 200), L("bd/bell_ding2", 0.35, 0.01, 0.25, None, 3800, 150)]],
        # an electric bell: a clapper that strikes eleven times a second
        "alarm": [[stroke(n / 11, 0.8 + 0.2 * (n % 2)) for n in range(13)]],
        "desk": [[L("mw/metal_hit_01", 0.5, 0, 0.8, 0.3, 4500), L("mw/lock_open_01", 0.8, 0.02, 0.8, 0.5), L("mi/thud2", 0.4, 0, 0.9, 0.4, 900)]],
        # a shutter of steel slats strikes the floor and shivers
        "slam": [[L("mw/metal_slam_01", 1, 0, 0.62 + 0.06 * i, 1.2, 5200), L("mi/thud3", 1, 0.004, 0.5 + 0.05 * i, 0.9, 800), L(SHEET[i], 0.6, 0.02, 0.6, 1.3, 6500, 200), L(f"wm/metal{1 + i * 2}", 0.35, 0.08, 0.8, 0.6, 7000, 400)] for i in range(3)],
        "stopper": [[L("mw/metal_hit_03", 0.6, 0, 0.7, 0.4, 5000), L("mi/thud2", 0.5, 0, 0.7, 0.4, 900), L(SHEET[2], 0.25, 0.01, 0.8, 0.5, 6000, 300)]],
        # eight bolts as thick as an arm draw back; tons of steel come to rest
        "unbolt": [[L("mw/metal_open_01", 0.8, 0, 0.5, 1.2, 4500)] + [L("mw/lock_open_01", 0.7, 0.35 + 0.11 * i, 0.5 + 0.02 * i, 0.5, 5000) for i in range(6)] + [L("mi/thud3", 0.9, 1.05, 0.42, 1, 900), L("mw/metal_close_01", 0.7, 1.05, 0.5, 0.9, 4200)]],
        "dock": [[L("mi/thud3", 1, 0, 0.34, 1.6, 650), L("mw/metal_slam_01", 0.8, 0.01, 0.42, 1.8, 3200), L("rp/creak1", 0.3, 0.3, 0.4, 1.4, 2600, 80)]],
        # it pays out: a run of bells, and coins into the tray for as long as it lasts
        "payout": [[L("bd/bell_ding" + str(1 + i % 4), 0.7, 0.09 * i, [0.75, 0.94, 1.12, 1.5][i % 4], 0.45, 8000, 300) for i in range(58)] + [L("co/coinsplash_0", 0.7 + 0.2 * (i % 2), 0.25 + 0.31 * i, 0.85 + 0.05 * (i % 6), None, 10000, 400) for i in range(17)] + [L("mw/metal_hit_02", 0.4, 0, 0.9, 0.3, 5000)]],
        "latch": [[L("mw/lock_open_01", 0.9, 0, 0.8, 0.5, 7000), L("mw/metal_open_01", 0.5, 0.1, 0.9, 0.7, 6000)]],
        "breaker": [[L("mw/metal_close_01", 0.9, 0, 0.6, 0.7, 5000), L("mi/thud3", 0.9, 0.01, 0.5, 0.7, 700), L(SPARK, 0.35, 0.02, 1, 0.12, 9000, 900), L("mw/lock_open_01", 0.5, 0.18, 0.7, 0.5)]],
    }
    LEVEL = {"chime": -8, "alarm": -1, "desk": -5, "slam": 6, "stopper": -3, "unbolt": 2, "dock": 5, "latch": -4, "breaker": 2, "payout": 0}
    WINCH = [f"wi/winch - Marker #{i}" for i in (3, 5, 6, 7)]
    # slot machines call for players in the chords the piano plays, and now and then somebody's coins fall
    NOTES = [2 ** (n / 12) * 0.5 for n in (0, 4, 7, 12, 16, 19, 12, 7)]
    calls = [L("bd/bell_ding" + str(1 + i % 4), 0.4 + 0.3 * rng.random(), 0.6 + i * 0.1364 + (i // 8) * 1.1, NOTES[i % 8] * (1.0 if (i // 8) % 2 else 1.335), 0.5, 6000, 300) for i in range(56)]
    LOOPS = {
        "loop_shutter": (lambda: strewn(WINCH, 7, 0.4, 0.9, (0.8, 1.05), None, 5200, 120) + strewn(SHEET, 7, 0.16, 0.45, (0.8, 1.2), 0.3, 7000, 500) + strewn(["lo/machine_02"], 7, 0.8, 0.5, (0.9, 1.0), None, 1800), 4, -4),
        "loop_vault": (lambda: strewn(["rp/creak1", "rp/creak2"], 8, 0.6, 0.35, (0.28, 0.4), None, 2200, 60) + strewn(["lo/machine_02"], 8, 0.9, 0.9, (0.38, 0.45), None, 900, 40) + strewn(SHEET, 8, 0.5, 0.3, (0.25, 0.35), None, 1800), 5, 0),
        "loop_slots": (lambda: calls + strewn([f"ca/chips-stack-{i}" for i in range(1, 7)], 15, 0.42, 0.35, (0.9, 1.3), None, 9000, 400) + [L("co/coinsplash_0", 0.6, 4.1 + 6.3 * i, 0.9 + 0.1 * i, None, 9000, 300) for i in range(2)], 12, -11),
        # twenty bars at 110 beats a minute, cut where the piece repeats itself to the sample
        "loop_band": (lambda: [L("rh/Red_Heels_piano_ver_0", 1, 0, 1, None, 7200, 70, 1.2)], 43.63635, -5, 0.06),
    }

if SET == "cold":
    HISS = [f"sr/steam hisses - Marker #{i}" for i in (1, 2, 3, 4, 5)]
    ICE = ["ic/LedasLuzta", "ic/LedasLuzta2", "ic/LedasLuzta33", "ic/LedasLuzta4", "ic/LedasLuzta5"]
    SHEET = [f"mw/metal_sheet_0{i}" for i in (1, 2, 3, 4, 5, 6)]
    WINCH = [f"wi/winch - Marker #{i}" for i in (3, 5, 6, 7)]
    CLIPS = {
        # a hand wheel that has not been turned for long, then water in the pipe behind it
        "valve": [[L("rp/creak2", 0.7, 0, 0.8, 0.9, 5000), L("rp/creak1", 0.5, 0.75, 0.9, 0.8, 5000), L("mw/metal_open_01", 0.5, 1.4, 0.7, 0.8, 5000), L(HISS[2], 0.6, 1.5, 0.6, None, 5200, 250)]],
        # hot water comes into cold pipes: they knock, somewhere along the wall
        "knock": [[L("ws/workshop - dull ping", 0.9, 0, 0.6, 0.8, 3600, 90), L("mi/thud2", 0.4, 0, 0.9, 0.3, 800)], [L("ws/workshop - ping", 0.8, 0, 0.55, 0.9, 3800, 90), L("ws/workshop - dull ping", 0.6, 0.19, 0.66, 0.7, 3400, 90)],
                  [L("ws/workshop - ping2", 0.8, 0, 0.5, 0.9, 3600, 90), L("mi/thud2", 0.4, 0.01, 0.8, 0.3, 800)]],
        # ice under strain: one short crack with a low note after it
        "ice_crack": [[L(ICE[i], 0.8, 0, 0.7 + 0.1 * i, 0.5, 9000, 200), L("rp/creak3", 0.22, 0.02, 0.3 + 0.03 * i, 0.9, 1800, 80)] for i in range(4)],
        # it grows across a way: a run of cracks that comes to rest
        "ice_grow": [[L(ICE[i % 5], 0.35 + 0.05 * i, 0.16 * i + 0.05 * (i % 3), 0.95 - 0.06 * i, 0.5, 9000, 260) for i in range(9)] + [L("rp/creak1", 0.5, 0.2, 0.26, 2, 1500, 60)]],
        # it comes down
        "ice_fall": [[L(ICE[0], 1, 0, 0.62, None, 9000, 120), L(ICE[2], 0.9, 0.1, 0.5, None, 7000, 100), L("mi/thud3", 1, 0.32, 0.4, 1.2, 800), L(ICE[3], 0.8, 0.36, 0.8, None, 9500, 200), L(ICE[1], 0.6, 0.62, 0.9, None, 9500, 260), L(ICE[4], 0.45, 0.95, 1.05, None, 9500, 300)]],
        # the horn over the doors
        "store_horn": [[L("st/steamwhistle_0", 1, 0, 0.42, 0.6, 2400, 90), L("st/steamwhistle_0", 0.6, 0, 0.315, 0.6, 1900, 80)]],
        "gate_lever": [[L("mw/metal_open_01", 0.8, 0, 0.62, 0.9, 5500), L("mw/lock_open_01", 0.8, 0.3, 0.6, 0.6), L("mi/thud3", 0.7, 0.42, 0.6, 0.7, 900), L(HISS[0], 0.5, 0.45, 0.9, 1.2, 7000, 400)]],
        # half a ton of insulated steel comes to rest in its rubber; it breaks loose from the frost
        "gate_shut": [[L("mi/thud3", 1, 0, 0.36, 1.4, 700), L("mw/metal_slam_01", 0.7, 0.01, 0.42, 1.5, 2600), L("mw/lock_open_01", 0.6, 0.35, 0.55, 0.6, 5000), L(HISS[3], 0.35, 0.1, 0.8, 0.9, 5000, 300)]],
        "gate_open": [[L("mw/lock_open_01", 0.8, 0, 0.55, 0.6, 5000), L(ICE[1], 0.6, 0.08, 0.7, 0.6, 8000, 200), L("rp/creak1", 0.5, 0.1, 0.6, 0.9, 3600), L(HISS[1], 0.5, 0.05, 0.8, 1.2, 6000, 300)]],
        # the store lets its cold out
        "vent_out": [[L(HISS[4], 1, 0, 0.5, None, 6000, 160), L(HISS[1], 0.8, 0.2, 0.42, None, 4200, 120), L("mi/thud3", 0.7, 0, 0.4, 1, 700), L(SHEET[0], 0.35, 0.05, 0.4, 1.6, 3000, 90)]],
    }
    LEVEL = {"valve": 1, "knock": -4, "ice_crack": -5, "ice_grow": 2, "ice_fall": 5, "store_horn": 1, "gate_lever": 0, "gate_shut": 5, "gate_open": 1, "vent_out": 4}
    LOOPS = {
        # nitrogen and fans: a roar without a note, with ice in it
        "loop_freeze": (lambda: strewn(HISS, 8, 0.22, 0.8, (0.38, 0.55), None, 5200, 120) + strewn(["lo/noise_03"], 8, 0.8, 0.5, (0.5, 0.6), None, 1800, 60) + strewn(ICE, 8, 1.1, 0.16, (0.8, 1.2), 0.4, 9000, 700), 5, 2),
        # the machines that keep it at eighteen below
        "loop_compressor": (lambda: strewn(["lo/pump_01"], 8, 0.7, 0.7, (0.56, 0.6), None, 1700, 45) + strewn(["lo/machine_02"], 8, 0.9, 0.6, (0.5, 0.54), None, 900, 40), 5, -6),
        "loop_boiler": (lambda: strewn(["fi/ignition"], 9, 0.3, 0.7, (0.3, 0.42), None, 1900, 60) + strewn(["sb/steamboat_engine"], 9, 1.0, 0.35, (0.4, 0.43), 2.4, 700, 40) + strewn(HISS, 9, 1.8, 0.14, (0.8, 1), None, 6000, 700), 6, -2),
        "loop_gate": (lambda: strewn(WINCH, 6, 0.4, 0.9, (0.55, 0.7), None, 3600, 90) + strewn(["lo/rolling"], 6, 0.4, 0.6, (0.4, 0.5), None, 1200, 60), 3, -3),
        # a bit as long as an arm in old ice
        "loop_drill": (lambda: strewn(["ws/workshop - drill long"], 7, 0.9, 0.9, (0.6, 0.66), 2.2, 6000, 120) + strewn(ICE, 7, 0.28, 0.5, (0.9, 1.4), 0.4, 9000, 500) + strewn(["lo/machine_02"], 7, 0.8, 0.4, (0.9, 1), None, 1400), 4, 1),
    }

if SET == "metro":
    HISS = [f"sr/steam hisses - Marker #{i}" for i in (1, 2, 3, 4, 5)]
    WINCH = [f"wi/winch - Marker #{i}" for i in (3, 5, 6, 7)]
    SHEET = [f"mw/metal_sheet_0{i}" for i in (1, 2, 3, 4, 5, 6)]
    CLIPS = {
        "metro_joint": [joint(i)[:1] + [L(THUD[i], 0.6, 0.004, 0.55 + 0.03 * i, 0.25, 1200), L("mi/thud2", 0.9, 0.001, 0.62 + 0.04 * i, 0.3, 600)] for i in range(6)],
        # air is let in, two leaves run on rollers and meet their stops
        "metro_open": [[L(HISS[1], 0.7, 0, 0.95, 0.5, 7500, 350), L(WINCH[i], 0.5, 0.12, 1.15, 0.8, 4200, 160), L(SHEET[i], 0.28, 0.1, 0.8, 0.8, 3800, 200), L("mi/thud2", 0.9, 0.98, 0.7, 0.35, 1100), L("mw/metal_close_01", 0.4, 0.97, 0.8, 0.5, 4200)] for i in range(2)],
        "metro_shut": [[L(WINCH[2 + i], 0.5, 0, 1.2, 0.8, 4200, 160), L(SHEET[2 + i], 0.25, 0, 0.85, 0.8, 3800, 200), L("mi/thud3", 1, 0.9, 0.75, 0.5, 1100), L("mw/metal_close_01", 0.55, 0.9, 0.7, 0.6, 4600), L(HISS[3], 0.75, 0.98, 0.85, 0.9, 7000, 320)] for i in range(2)],
        # three tones, falling, before the doors shut; two rising ones when a train comes in
        "metro_tones": [[L("bd/bell_ding1", 0.8, 0.42 * i, s, 0.7, 5200, 250) for i, s in enumerate((0.94, 0.84, 0.75, 0.94, 0.84, 0.75))]],
        "metro_gong": [[L("bd/bell_ding1", 0.8, 0, 0.42, None, 4200, 150), L("bd/bell_ding2", 0.3, 0.01, 0.21, None, 3000, 110), L("bd/bell_ding1", 0.8, 0.75, 0.56, None, 4200, 150), L("bd/bell_ding2", 0.3, 0.76, 0.28, None, 3000, 110)]],
        # brakes let go; the last push as it stands
        "metro_release": [[L(HISS[0], 1, 0, 0.7, 1.4, 6500, 250), L(HISS[4], 0.5, 0.2, 0.6, 1.2, 5000, 200), L("rp/creak2", 0.3, 0.1, 0.5, 0.9, 2600, 90)]],
        "metro_stand": [[L("mi/thud3", 0.8, 0, 0.45, 0.9, 800), L("rp/creak1", 0.45, 0.05, 0.45, 1.1, 2600, 80), L(HISS[2], 0.6, 0.25, 0.8, 1.1, 6500, 300)]],
        "metro_spark": [[L("el/spark", 0.9, 0, 0.8, None, 9000, 500)], [L("el/spark", 0.9, 0, 0.62, None, 8000, 400)]],
        "metro_lever": [[L("mw/metal_open_01", 0.7, 0, 0.75, 0.9, 7000), L("mw/lock_open_01", 0.6, 0.12, 0.7, 0.7), L("mw/metal_slam_01", 0.5, 0.5, 0.8, 0.8, 4500)]],
    }
    LEVEL = {"metro_joint": -1, "metro_open": 0, "metro_shut": 2, "metro_tones": -3, "metro_gong": -2, "metro_release": 0, "metro_stand": 1, "metro_spark": -4, "metro_lever": -3}
    LOOPS = {
        "loop_wheels": (lambda: strewn(["lo/rolling"], 8, 0.24, 0.8, (0.42, 0.55), None, 1300, 45) + strewn(["lo/rolling"], 8, 0.3, 0.6, (0.9, 1.2), None, 3600, 260) + strewn(["lo/noise_03"], 8, 0.9, 0.3, (0.6, 0.8), None, 2400, 200), 5, 2),
        # the motors: a note that climbs with the speed (metroWorks.ts turns it up)
        "loop_traction": (lambda: strewn(["lo/machine_06"], 8, 0.9, 0.8, (0.99, 1.01), None, 3600, 120) + strewn(["lo/machine_10"], 8, 0.8, 0.35, (0.5, 0.505), None, 4200, 300), 4, -3),
        "loop_squeal": (lambda: strewn(["lo/machine_10"], 7, 0.5, 0.6, (0.96, 1.06), None, 7000, 1500) + strewn(WINCH, 7, 0.6, 0.35, (1.6, 1.9), None, 8000, 2200), 4, -6),
        # inside, at speed in the tunnel: the walls throw it back
        "loop_tunnel": (lambda: strewn(["lo/noise_03"], 9, 0.8, 0.8, (0.4, 0.5), None, 1500, 50) + strewn(["lo/rolling"], 9, 0.26, 0.6, (0.5, 0.65), None, 1700, 60) + strewn(SHEET, 9, 1.3, 0.12, (0.6, 0.9), 0.4, 4500, 500), 6, 1),
        "loop_current": (lambda: strewn(["lo/machine_02"], 8, 0.9, 0.9, (0.5, 0.505), None, 900, 60) + strewn(["lo/machine_02"], 8, 0.7, 0.4, (1.0, 1.01), None, 1600, 200), 5, -10),
    }

if SET == "studio":
    HISS = [f"sr/steam hisses - Marker #{i}" for i in (1, 2, 3, 4, 5)]
    WINCH = [f"wi/winch - Marker #{i}" for i in (3, 5, 6, 7)]
    BOARD = [f"mw/wood_squeak_0{i}" for i in (1, 2)] + ["rp/creak1", "rp/creak2"]
    ring = lambda n, s: [L("bd/bell_ding1", 0.8 * (0.85 + 0.3 * rng.random()), 0.075 * i, s * (1 + 0.004 * (i % 2)), 0.5, 7500, 300) for i in range(n)]
    CLIPS = {
        # a hammer on a gong, twice: quiet, please
        "studio_bell": [ring(16, 1.35) + [(a, t + 1.75) for a, t in ring(16, 1.35)]],
        # two slats meet
        "studio_clap": [[L(f"mw/wood_hit_0{i}", 1, 0, 1.5, 0.3, None, 260), L(f"mw/wood_slam_0{j}", 0.5, 0.002, 1.5, 0.25, 9000, 200)] for i, j in ((1, 1), (3, 2))],
        "studio_go": [[L(WINCH[0], 0.6, 0, 0.7, 1.4, 3200, 90), L("mi/thud3", 0.9, 0.05, 0.5, 0.8, 900), L(BOARD[2], 0.5, 0.4, 0.55, 1.2, 2600, 90)]],
        "studio_lock": [[L("mi/thud3", 1, 0, 0.42, 1.1, 800), L("mw/metal_slam_01", 0.6, 0.02, 0.55, 1, 3600), L(BOARD[3], 0.4, 0.16, 0.5, 1, 2600, 90), L("mw/wood_falling_01", 0.25, 0.3, 0.9, 0.6, 5000)]],
        "studio_creak": [[L(b, 0.9, 0, 0.6 + 0.08 * i, 1.4, 3600, 110)] for i, b in enumerate(BOARD)],
        "studio_fog": [[L(HISS[1], 0.9, 0, 0.8, 1.2, 7000, 300), L("mw/metal_open_01", 0.5, 0, 0.9, 0.5, 6000)]],
        "studio_lever": [[L("mw/metal_open_01", 0.7, 0, 0.9, 0.8, 7000), L("mw/wood_hit_02", 0.5, 0.35, 0.9, 0.3, 5000)]],
    }
    LEVEL = {"studio_bell": -2, "studio_clap": 0, "studio_go": 0, "studio_lock": 2, "studio_creak": -5, "studio_fog": -1, "studio_lever": -4}
    LOOPS = {
        # 60 t on forty wheels, right under one's feet
        "loop_table": (lambda: strewn(["lo/rolling"], 9, 0.3, 0.9, (0.38, 0.48), None, 1100, 45) + strewn(["lo/machine_06"], 9, 0.9, 0.45, (0.6, 0.605), None, 1800, 80) + strewn(BOARD, 9, 0.9, 0.16, (0.5, 0.75), 1.1, 3000, 100), 5, 1),
        "loop_fog": (lambda: strewn(HISS, 8, 0.4, 0.8, (0.7, 0.95), None, 8000, 400), 4, -4),
    }

if SET == "desert":
    HISS = [f"sr/steam hisses - Marker #{i}" for i in (1, 2, 3, 4, 5)]
    SAND = [f"sa/Fantozzi-Sand{s}{i}" for s in "LR" for i in (1, 2, 3)]
    FAN, STORM = "fa/sfx_zonec_largefanloop", "aw/storm_arwen_2022"
    CLIPS = {
        # three strokes of a horn: whoever stands in the lane has six seconds
        "jet_horn": [[L("st/steamwhistle_0", g, 0.62 * i, s, 0.42, 3000, 110) for i in range(3) for g, s in ((1, 0.5), (0.6, 0.375))]],
        "jet_light": [[L("fi/ignition", 1, 0, 0.34, 2.2, 2600, 45), L("mi/thud3", 1, 0.12, 0.34, 1.4, 500), L(HISS[2], 0.7, 0.1, 0.45, 2, 5000, 90)]],
        "jet_lever": [[L("mw/metal_open_01", 0.8, 0, 0.72, 0.9, 5500), L("mw/lock_open_01", 0.8, 0.28, 0.7, 0.6), L("mi/thud3", 0.5, 0.4, 0.8, 0.6, 1200)]],
        # sand that is swept off a hatch, or that slides down where it has piled up
        "sand_blown": [[L(SAND[i % 6], 0.5 * (1 - i / 26), 0.1 * i * (0.7 + 0.6 * rng.random()), 0.42 + 0.3 * rng.random(), 0.6, 7000, 250) for i in range(24)] + [L(HISS[3], 0.6, 0.05, 0.6, 2, 4200, 160)]],
        # a gust gets hold of loose sheet metal
        "sheet_rattle": [[L("mw/metal_slam_01", 0.35 * (1 - 0.12 * i), t, 0.75 + 0.1 * (i % 3), 0.4, 4200, 160) for i, t in enumerate(ts)] + [L(STORM, 0.5, 0, 1, 1.8, 2400, 160, skip=k)] for ts, k in (((0.2, 0.34, 0.43, 0.7, 0.81), 20), ((0.1, 0.42, 0.5, 0.62, 1.1, 1.18), 47))],
    }
    LEVEL = {"jet_horn": 1, "jet_light": 5, "jet_lever": -3, "sand_blown": -2, "sheet_rattle": -6}
    LOOPS = {
        # the exhaust: steam and flame, slowed until they are as big as an engine
        "loop_jet_roar": (lambda: strewn(HISS, 9, 0.16, 0.8, (0.3, 0.42), None, 3600, 45) + strewn(["fi/ignition"], 9, 0.3, 0.8, (0.26, 0.36), None, 1500, 40) + strewn(["lo/noise_03"], 9, 0.6, 0.7, (0.55, 0.7), None, 900, 40), 6, 5),
        # its fan and what turns behind it; the player raises its pitch with the revolutions
        "loop_jet_whine": (lambda: strewn([FAN], 9, 1.6, 0.8, (1.55, 1.56), 3.2, 9000, 350) + strewn([FAN], 9, 1.7, 0.45, (3.1, 3.12), 1.6, 12000, 1400) + strewn(["lo/machine_02"], 9, 0.9, 0.35, (1.9, 1.92), None, 6000, 500), 5, -1),
        # inside the dust: the storm, with grains against cloth and metal in it
        "loop_dust": (lambda: [L(STORM, 1, 0, 1, 12, 5200, 60, skip=30)] + strewn(SAND, 11, 0.09, 0.2, (0.8, 1.5), 0.3, 11000, 1600) + strewn(HISS, 11, 0.8, 0.14, (0.9, 1.2), None, 9000, 1800), 9, 2),
        # far off, while one only sees it come: hardly more than a rumble
        "loop_front": (lambda: [L(STORM, 1, 0, 0.62, 12, 420, 40, skip=60)] + strewn(["lo/noise_03"], 11, 0.8, 0.5, (0.4, 0.5), None, 300, 40), 8, 0),
    }

if SET == "facade":
    WINCH = [f"wi/winch - Marker #{i}" for i in (2, 3, 5, 6, 7, 8, 9)]
    FAN, STORM, CLOTH = "fa/sfx_zonec_largefanloop", "aw/storm_arwen_2022", "fr/rustling"
    PAPER = ["pa/Paper Sound - 1", "pa/Paper Sound - 2", "pa/Paper Sound - 3"]
    CLIPS = {
        # a sheet that cracks: what one hears first of a gust that comes
        "sheet_crack": [[L(CLOTH, 0.9 * (1 - 0.13 * i), t, 0.85 + 0.12 * (i % 3), 0.22, 6500, 140, skip=k + 1.7 * i) for i, t in enumerate(ts)] + [L(PAPER[j], 0.35, ts[1], 0.55, 0.5, 5000, 200)]
                        for j, (ts, k) in enumerate((((0, 0.13, 0.31, 0.4, 0.62), 1), ((0, 0.19, 0.27, 0.5, 0.58), 5), ((0, 0.1, 0.24, 0.45, 0.7), 9)))],
        "gate": [[L("mw/metal_open_01", 0.7, 0, 0.9, 0.6, 6500), L("mw/metal_hit_02", 0.5, 0.42 + 0.05 * i, 0.85 + 0.1 * i, 0.4, 5000)] for i in range(2)],
        "button": [[L("mw/lock_open_01", 0.9, 0, 1.15, 0.3), L("mi/thud2", 0.3, 0.02, 1.2, 0.2, 2000)]],
        "hoist_bell": [[L("c1/bell_01", 0.8, 0, 0.94, None, 9000, 500)]],
        # it sets down in its stop
        "hoist_stop": [[L("mi/thud3", 0.8, 0, 0.6, 0.7, 900), L("mw/metal_slam_01", 0.45, 0.02, 0.8, 0.6, 4000), L("mw/metal_hit_02", 0.3, 0.25, 0.7, 0.4, 5000)]],
        # a flock goes up: wings against air, faster and faster and away
        "pigeons": [[L(PAPER[(i + j) % 3], 0.7 * (1 - i / 26), 0.055 * i + 0.05 * rng.random(), 1.1 + 0.5 * rng.random(), 0.09, 7000, 350, skip=0.05 + 0.07 * (i % 5)) for i in range(24)] for j in range(2)],
    }
    LEVEL = {"sheet_crack": -3, "gate": -4, "button": -8, "hoist_bell": -7, "hoist_stop": -2, "pigeons": -5}
    LOOPS = {
        # a gust round bare edges: the storm where it howls, and its weight below
        "loop_gust": (lambda: [L(STORM, 1, 0, 1.12, 12, 2600, 260, skip=52), L(STORM, 0.8, 0, 0.8, 12, 420, 50, skip=20)] + strewn([CLOTH], 11, 0.35, 0.18, (0.8, 1.2), 0.5, 5000, 300), 8, 4),
        "loop_flap": (lambda: strewn([CLOTH], 9, 0.17, 0.9, (0.75, 1.15), 0.32, 6000, 130) + strewn(PAPER, 9, 0.6, 0.2, (0.5, 0.7), 0.5, 4500, 200), 6, 0),
        # the hoist: a motor and the teeth of its rack; the player raises its pitch with the speed
        "loop_rack": (lambda: strewn([FAN], 8, 1.5, 0.7, (1.25, 1.26), 3, 3800, 120) + [L("mw/metal_hit_02", 0.3, i * 0.125, 1.5 + 0.2 * (i % 3), 0.06, 5000, 500) for i in range(64)], 5, 0),
        "loop_winch": (lambda: strewn(WINCH, 9, 0.5, 0.8, (0.85, 1.0), 1.2, 6500, 180) + strewn([FAN], 9, 1.6, 0.3, (1.7, 1.71), 2.4, 5000, 400), 6, -2),
    }

if SET == "royale":
    HISS = [f"sr/steam hisses - Marker #{i}" for i in (1, 2, 3, 4, 5)]
    FAN, STORM, CLOTH = "fa/sfx_zonec_largefanloop", "aw/storm_arwen_2022", "fr/rustling"
    PAPER = ["pa/Paper Sound - 1", "pa/Paper Sound - 2", "pa/Paper Sound - 3"]
    CLIPS = {
        # out of the door into the wind
        "leap": [[L(STORM, 1, 0, 1.5, 1.3, 5000, 180, skip=33), L(CLOTH, 0.5, 0.05, 0.9, 0.5, 6000, 200, skip=2), L("mw/metal_hit_02", 0.3, 0, 0.6, 0.3, 2500)]],
        # the cloth streams out, cracks as it fills, and the lines take the weight
        "canopy_open": [[L(CLOTH, 0.8, 0.0, 1.5, 0.4, 8000, 300, skip=1), *[L(CLOTH, 0.7, 0.1 + 0.06 * i, 0.9 + 0.1 * i, 0.2, 7000, 180, skip=3 + i) for i in range(5)], L("mi/thud3", 1, 0.42, 0.42, 0.9, 700), L(PAPER[0], 0.9, 0.4, 0.42, 0.5, 4500, 90), L("mw/lock_open_01", 0.3, 0.5, 1.1, 0.3)]],
        "canopy_cut": [[L("mw/lock_open_01", 0.8, 0, 1.2, 0.3), L(CLOTH, 0.7, 0.06, 0.8, 0.8, 6000, 160, skip=6), L(STORM, 0.5, 0.1, 1.4, 1, 4000, 220, skip=41)]],
        # two low strokes: it is set; three: it moves soon; one long: it moves
        "ring_set": [[L("st/steamwhistle_0", 0.7, 0, 0.36, 0.5, 1800, 90), L("st/steamwhistle_0", 0.8, 0.42, 0.48, 0.9, 1900, 90)]],
        "ring_warn": [[L("st/steamwhistle_0", 0.8, 0.34 * i, 0.5, 0.26, 2200, 110) for i in range(3)]],
        "ring_close": [[L("st/steamwhistle_0", 1, 0, 0.3, 2.4, 1700, 70), L("fi/ignition", 0.8, 0.1, 0.4, 2.4, 1800, 45), L(STORM, 0.6, 0.2, 0.7, 2.6, 900, 50, skip=22)]],
        "crate_down": [[L("mi/thud3", 1, 0, 0.36, 1.4, 700), L("mw/metal_slam_01", 0.6, 0.02, 0.6, 1, 3500), L("mw/metal_hit_02", 0.35, 0.22, 0.7, 0.5, 5000), L("mw/metal_open_01", 0.5, 0.75, 0.8, 0.8, 5500)]],
        "take_gun": [[L("mw/metal_hit_02", 0.6, 0, 1.25 + 0.1 * i, 0.16, 7000, 250), L("mw/lock_open_01", 0.7, 0.11, 1.0 + 0.1 * i, 0.3), L(CLOTH, 0.35, 0.02, 1.1, 0.35, 6000, 200, skip=4 + i)] for i in range(2)],
        "take_ammo": [[L(PAPER[i % 3], 0.6, 0, 1.2, 0.25, 7000, 250)] + [L("mw/metal_hit_02", 0.16 + 0.05 * (j % 2), 0.05 + 0.035 * j, 2.3 + 0.25 * ((i + j) % 3), 0.05, 11000, 1500) for j in range(6)] for i in range(3)],
        "take_part": [[L("mw/lock_open_01", 0.8, 0, 1.4 + 0.1 * i, 0.22, 9000, 300), L("mw/metal_hit_02", 0.35, 0.13, 1.9, 0.09, 9000, 900)] for i in range(2)],
        "take_soft": [[L(CLOTH, 0.8, 0, 1.0 + 0.1 * i, 0.4, 7000, 180, skip=5 + 2 * i), L("mw/lock_open_01", 0.25, 0.22, 1.7, 0.15, 9000, 700)] for i in range(3)],
    }
    LEVEL = {"leap": 0, "canopy_open": 3, "canopy_cut": -2, "ring_set": -4, "ring_warn": -3, "ring_close": 0, "crate_down": 3, "take_gun": -5, "take_ammo": -7, "take_part": -8, "take_soft": -7}
    LOOPS = {
        # four engines: fans slowed down until they drone, their blades beating against each other
        "loop_plane": (lambda: strewn([FAN], 11, 1.5, 0.9, (0.5, 0.505), 3.5, 1500, 40) + strewn([FAN], 11, 1.7, 0.6, (0.512, 0.516), 3.5, 1300, 40) + strewn(["lo/noise_03"], 11, 0.7, 0.4, (0.35, 0.45), None, 700, 40) + strewn(["lo/machine_02"], 11, 1.1, 0.3, (0.6, 0.62), 2.2, 1400, 60), 8, 2),
        # the fall: wind that tears at everything; the player raises its pitch with the speed
        "loop_fall": (lambda: [L(STORM, 1, 0, 1.3, 12, 5200, 160, skip=30), L(STORM, 0.7, 0, 0.9, 12, 500, 50, skip=60)] + strewn(HISS, 11, 0.5, 0.3, (0.7, 0.95), None, 6500, 500) + strewn([CLOTH], 11, 0.13, 0.2, (1.1, 1.5), 0.16, 7000, 350), 8, 3),
        # under it: slack cloth and lines
        "loop_sail": (lambda: strewn([CLOTH], 9, 0.24, 0.8, (0.6, 0.95), 0.4, 4200, 110) + [L(STORM, 0.5, 0, 1.0, 11, 1600, 120, skip=20)], 6, -1),
        # the wall of the ring: a storm behind glass, and a deep hum
        "loop_edge": (lambda: [L(STORM, 0.9, 0, 0.5, 14, 800, 60, skip=50)] + strewn([FAN], 11, 1.4, 0.7, (0.3, 0.303), 3.5, 420, 40) + strewn(HISS, 11, 0.6, 0.18, (0.4, 0.55), None, 3000, 700), 8, 1),
    }

if SET == "night":
    Z = lambda n: f"zp/zombie-{n}"
    BELL = "c1/bell_01"
    SLIME = [f"sl/slimy_monster_or_murderd_sound_{i}" for i in range(1, 9)]
    CLIPS = {
        # those that walk: slowed down, so that no throat sounds young any more
        "inf_moan": [[L("um/undead-1", 1, 0, 0.86)], [L("um/undead-2", 1, 0, 0.8)], [L("um/undead-3", 1, 0, 0.9)], [L("um/undead-4", 1, 0, 0.78)], [L("zt/ZombieMoans - Track 5 - ZombieMoan1", 1, 0, 0.88)],
                     [L("zt/ZombieMoans - Track 6 - ZombieMoan2", 1, 0, 0.84)], [L("zt/ZombieMoans - Track 7 - ZombieMoan3", 1, 0, 0.8)], [L("zn/zombienoise1", 1, 0, 0.85)], [L("zn/zombienoise2", 1, 0, 0.9)]]
                    + [[L("zm/darsycho__zombie-moans_0", 1, 0, 0.9, 2.1, skip=s)] for s in (0.0, 4.2, 9.0)],
        # those that run
        "inf_growl": [[L(f"mg/monster.{n}", 1, 0, 0.9), L(Z(z), 0.6, 0.05, 0.85)] for n, z in ((9, 21), (6, 18), (7, 17), (11, 16), (16, 20))],
        "inf_swing": [[L(Z(n), 1, 0, 0.95), L("fr/rustling", 0.5, 0.04, 1.6, 0.25, 6000, 250, skip=1 + i)] for i, n in enumerate((2, 7, 14, 10, 13, 8))],
        "inf_die": [[L(Z(n), 1, 0, 0.72), L("mi/thud3", 0.55, 0.75, 0.6, 0.5, 900)] for n in (9, 15, 19, 1, 23)] + [[L(f"ze/0{n}_zombey", 1, 0, 0.75), L("mi/thud3", 0.55, 0.9, 0.55, 0.5, 900)] for n in (1, 3)],
        "inf_hit": [[L(s, 1, 0, 0.8 + 0.1 * (i % 3), 0.3, 7000), L("mi/thud3", 0.5, 0, 1.3, 0.12, 1500)] for i, s in enumerate(SLIME[:5])],
        "inf_rise": [[L("fr/rustling", 0.9, 0.1 * i, 0.5 + 0.1 * i, 0.7, 2600, 90, skip=2 + 3 * i) for i in range(3)] + [L(Z(k), 0.5, 0.7, 0.6)] for k in (4, 12)],
        "inf_bell": [[L("dr/monster_roar", 1, 0, 1.15, 3.2, 5000, 90), L(BELL, 0.8, 0.1, 0.8, 0.9), L(BELL, 0.8, 0.62, 0.8, 0.9), L(BELL, 0.8, 1.1, 0.8, 1.5)]],
        "inf_burst": [[L("hg/hungry-ghoul_0", 0.7, 0, 0.8, 0.5), *[L(s, 1, 0.35 + 0.04 * i, 0.6, 0.5, 6000) for i, s in enumerate(SLIME[4:])], L("mi/thud3", 1, 0.36, 0.4, 0.9, 700)]],
        "board_off": [[L("cx/crack12.mp3", 1, 0, 0.9, 0.55, 9000, 120, skip=0.3 + 1.1 * i), L(f"rp/creak{1 + i % 3}", 0.35, 0, 1.3, 0.3), L("mi/thud3", 0.6, 0.05, 0.8, 0.3, 1200), L("mi/thud3", 0.4, 0.55, 0.9, 0.3, 1500)] for i in range(4)],
        # two strokes of the hammer, and the board sits
        "board_on": [[L("mi/thud3", 0.7, 0.02, 1.5 + 0.1 * i, 0.12, 4000, 200), L("mw/metal_hit_02", 0.45, 0.02, 1.9, 0.08, 8000, 700), L("mi/thud3", 0.9, 0.3, 1.7 + 0.1 * i, 0.14, 4000, 200), L("mw/metal_hit_02", 0.55, 0.3, 2.1, 0.08, 8000, 700)] for i in range(3)],
        "door_clear": [[L("cx/crack11.mp3", 1, 0, 0.8, 1.4, 8000, 90, skip=0.5), L("mw/metal_slam_01", 1, 0.5, 0.6, 1.4, 4000), L("mi/thud3", 0.9, 0.55, 0.5, 0.8, 700)]],
        "pay": [[L("co/coinsplash_0", 0.7, 0, 1.2 + 0.1 * i, 0.35, 10000, 500), L("mw/lock_open_01", 0.6, 0.12, 1.1, 0.3)] for i in range(2)],
        "perk_out": [[L("co/coinsplash_0", 0.6, 0, 1.3, 0.3, 10000, 500), L("mw/metal_open_01", 0.8, 0.35, 1.1, 0.5), L("mi/thud3", 0.8, 0.95, 1.1, 0.2, 2500), L("mw/metal_hit_02", 0.4, 1.02, 1.5, 0.1, 8000)]],
        "chest_open": [[L("mw/lock_open_01", 0.9, 0, 0.8, 0.4), L("mw/metal_open_01", 0.7, 0.18, 0.55, 1.3, 5000), L("mi/thud3", 0.5, 0.9, 0.9, 0.3, 1500)]],
        "chest_shut": [[L("mw/metal_slam_01", 0.8, 0.25, 0.8, 0.8, 4500), L("mi/thud3", 1, 0.25, 0.7, 0.5, 1200), L("mw/lock_open_01", 0.5, 0.6, 1.2, 0.3)]],
        "bench_work": [[L("mw/metal_hit_02", 0.7, 0.45 * i, 1.0 + 0.15 * (i % 3), 0.2, 9000, 250) for i in range(6)] + [L("mw/lock_open_01", 0.8, 2.75, 1.0, 0.35)]],
        # the bell of the watch: twice for a round that begins, once and long for one that is over
        "watch_on": [[L(BELL, 1, 0, 0.5, 2.2, 5000), L(BELL, 1, 0.8, 0.5, 2.6, 5000), L("dr/monster_roar", 0.6, 1.2, 0.7, 3.4, 1300, 50)]],
        "watch_off": [[L(BELL, 1, 0, 0.72, 3.4, 6000)]],
    }
    LEVEL = {"inf_moan": -5, "inf_growl": -2, "inf_swing": -2, "inf_die": -2, "inf_hit": -5, "inf_rise": -4, "inf_bell": 2, "inf_burst": 2, "board_off": 0, "board_on": -2, "door_clear": 2, "pay": -7, "perk_out": -4, "chest_open": -3, "chest_shut": -2, "bench_work": -5, "watch_on": 1, "watch_off": -1}
    LOOPS = {"loop_power": (lambda: [L("sb/steamboat_engine", 1, 0, 1.5, None, 2600, 60)] + strewn(["lo/noise_03"], 9, 0.7, 0.35, (0.8, 0.85), None, 1400, 60), 5, -2)}

if SET == "salvage":
    CLIPS = {
        # the ferry far out: a deep note, and its echo from the hills
        "boat_horn": [[L("st/steam_whistle", 1, 0, 0.3, 4.2, 900, 60), L("st/steamwhistle_0", 0.7, 0.05, 0.24, 4.4, 700, 60), L("st/steam_whistle", 0.25, 1.3, 0.3, 4.0, 500, 60)]],
        "boat_off": [[L("wa/splash_09", 0.7, 0, 0.6, None, 5000), L("sb/steamboat_engine", 1, 0.2, 2.4, 2.4, 3200, 70), L("mi/thud3", 0.6, 0, 0.7, 0.5, 900)]],
        # the dial: clicks of the discs, then the bolts and the heavy door
        "safe_dial": [[L("dl/DoorLock", 0.8, 0.13 * i, 1.7 + 0.12 * (i % 3), 0.09, 9000, 500) for i in range(n)] + [L("mt/metal_interaction2", 0.35, 0.13 * n, 1.5, 0.2, 8000, 300)] for n in (5, 7, 4)],
        "safe_open": [[L("mw/lock_open_01", 1, 0, 0.7, 0.5, 6000), L("dl/UnlockDoor", 0.8, 0.12, 0.7, 0.7, 5000), L("mi/thud3", 0.7, 0.45, 0.6, 0.6, 900), L("mw/metal_open_01", 0.6, 0.6, 0.42, 1.7, 3200, 80), L("mi/thud3", 0.5, 2.0, 0.8, 0.4, 1200)]],
        "good_take": [[L("mt/metal_interaction1", 0.5, 0, 1.1, 0.35, 9000, 300), L("co/coinsplash_0", 0.35, 0.05, 1.15, 0.3, 9000, 600)], [L("mt/metal_interaction2", 0.5, 0, 1.0, 0.35, 9000, 300), L("co/coinsplash_0", 0.35, 0.06, 1.3, 0.3, 9000, 600)]],
        "till": [[L("co/coinsplash_0", 0.9, 0, 1.0, 0.35, 11000, 400), L("co/coinsplash_0", 0.7, 0.11, 1.25, 0.3, 11000, 500), L("mw/lock_open_01", 0.5, 0.24, 1.2, 0.3)]],
    }
    LEVEL = {"boat_horn": 1, "boat_off": 0, "safe_dial": -8, "safe_open": 0, "good_take": -8, "till": -7}
    LOOPS = {"loop_boat": (lambda: strewn(["sb/steamboat_engine"], 9, 1.0, 1, (2.3, 2.5), None, 2600, 60) + strewn(["wa/loop_water_02"], 9, 0.9, 0.6, (0.8, 1.0), None, 3000), 4, -4)}

if SET == "hunt":
    ST, S0 = "st/steam_whistle", "st/steamwhistle_0"
    # a bosun's pipe: a real steam whistle several times as fast, two or three notes to a call
    pipe = lambda *notes: [L(n, 1 if i == 0 else 0.9, at, sp, ln, 11000, 700, skip=sk) for i, (n, at, sp, ln, sk) in enumerate(notes)]
    CLIPS = {
        "prop_whistle": [
            pipe((ST, 0, 3.0, 0.3, 0.3), (ST, 0.27, 4.0, 0.42, 0.4)),
            pipe((S0, 0, 3.4, 0.22, 0.4), (S0, 0.2, 4.3, 0.2, 0.5), (S0, 0.38, 3.4, 0.4, 0.4)),
            pipe((ST, 0, 4.2, 0.34, 0.5), (ST, 0.3, 3.2, 0.4, 0.3)),
            pipe((S0, 0, 3.0, 0.16, 0.4), (S0, 0.2, 3.0, 0.16, 0.5), (S0, 0.4, 4.0, 0.44, 0.5)),
            pipe((ST, 0, 3.6, 0.6, 0.4)),
        ],
        # hit, a thing squeaks as only a toy does; found, it bursts
        "prop_hit": [[L(f"sq/squeak toy - squeak{n}", 1, 0, sp, 0.3), L("mi/thud3", 0.5, 0, 1.4, 0.12, 2500)] for n, sp in ((1, 1.1), (2, 1.0), (3, 1.2), (5, 1.05))],
        "prop_found": [[L(f"sq/squeak toy - squeak{n}", 1, 0.03, 0.72, 0.8), L("cx/crack12.mp3", 0.9, 0, 0.9, 0.55, 9000, 120, skip=0.3 + 1.1 * i), L("mi/thud3", 0.9, 0.02, 0.6, 0.5, 1200)] for i, n in enumerate((3, 1))],
        "prop_turn": [[L("fr/rustling", 0.9, 0, 1.5, 0.35, 7000, 200, skip=1 + 2 * i), L("mi/thud3", 0.7, 0.2, 1.0 + 0.1 * i, 0.25, 1800)] for i in range(3)],
        "prop_hop": [[L("mi/thud3", 1, 0, 1.0 + 0.12 * i, 0.2, 1600)] for i in range(4)],
        "prop_shuffle": [[L("mi/thud3", 0.9, 0, 0.7 + 0.06 * i, 0.3, 900), L(f"rp/creak{1 + i % 3}", 0.25, 0, 1.1, 0.25)] for i in range(4)],
        "prop_slide": [[L(f"rp/creak{1 + i}", 0.6, 0, 1.5, 0.2), L("fr/rustling", 0.6, 0, 0.9, 0.3, 2200, 120, skip=3 + i)] for i in range(3)],
        "prop_roll": [[L("mw/metal_hit_02", 0.35, 0, 0.62 + 0.05 * i, 0.3, 1800, 120), L("fr/rustling", 0.8, 0, 0.6, 0.42, 1200, 80, skip=2 + i)] for i in range(4)],
    }
    LEVEL = {"prop_whistle": -2, "prop_hit": -4, "prop_found": 0, "prop_turn": -6, "prop_hop": -9, "prop_shuffle": -7, "prop_slide": -9, "prop_roll": -9}
    LOOPS = {}

ready = {k: [finish(mix(l), LEVEL[k]) for l in v] for k, v in CLIPS.items()}
ready |= {k: [loop(make(), secs, *db)] for k, (make, secs, *db) in LOOPS.items()}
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
