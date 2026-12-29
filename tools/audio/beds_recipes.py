# What each bed and each single sound is made of. Read by beds.py; the rules (level, seam, file) are there.


def mix(*parts):
    n = min(len(a) for a, _ in parts)
    return sum(a[:n] / heard(a[:n]) * 10 ** (db / 20) for a, db in parts)


def wide(a, ms=17):
    """Width for a recording made with one microphone: the second ear hears another stretch of the same."""
    if np.abs(a[:, 0] - a[:, 1]).max() > 1e-3:
        return a
    k = int(ms / 1000 * SR)
    b = np.roll(a[:, 0], k)
    return np.stack([a[:, 0], 0.55 * a[:, 0] + 0.6 * b], 1)


LOOPS = {
    # the same storm, once with its weight and once with only its breath
    "wind": lambda: loop(even(band(take("arwen/storm_arwen_2022", 20, 30, 4), 1800, 70), 0.7), 26, 4),
    "storm": lambda: loop(even(band(take("arwen/storm_arwen_2022", 80, 34, 4), 6000, 40), 0.35), 30, 4),
    "leaves": lambda: loop(band(take("austral/08_Autumn_Forest_Morasko", 104, 24, 3), None, 140), 24, 3),
    "rain": lambda: loop(wide(even(rec("rainloop/amb_rain_loop_1")[int(6 * SR) :], 0.8)), 24, 3),
    "roof": lambda: loop(wide(even(band(rec("gutter/rain-gutter-loop_0")[int(4 * SR) :], 7000, 60), 0.8)), 22, 3),
    # water against a quay wall; with the swell of the open sea under it when it is rough
    "sea": lambda: loop(even(band(take("austral/06_Cavern_Waves_Pico", 24, 32, 4), 3500, 60), 0.75), 30, 3),
    "sea_rough": lambda: loop(mix((even(band(take("austral/05_Ocean_Surf_Chuburna", 122, 32, 4), 4000, 50), 0.75), 0), (even(band(take("austral/06_Cavern_Waves_Pico", 180, 32, 4), None, 90), 0.8), -3)), 30, 3),
    "surf": lambda: loop(even(band(take("austral/05_Ocean_Surf_Chuburna", 62, 38, 4), None, 50), 0.3), 34, 4),
    "birds": lambda: loop(wide(band(rec("morning/amb_morning"), None, 350)), 36, 3),
    "crickets": lambda: loop(band(take("austral/09_Night_River_Crickets_Frogs", 60, 26, 3), 9000, 200), 24, 3),
    # one tree near by: what is below their song is the street the recording was made in
    "cicadas": lambda: loop(wide(even(band(take("cicadas/082526-cicadasounds2_0", 9, 21, 3), 9000, 3000), 0.6)), 20, 3),
    # frogs and crickets of a rain forest; the shrillest of them stays far off
    "jungle": lambda: loop(even(mix((band(take("austral/04_Rainforest_Night_Guatemala", 96, 30, 4), 5200, 180), 0), (band(take("austral/04_Rainforest_Night_Guatemala", 96, 30, 4), 12000, 5200), -9)), 0.4), 28, 3),
    "yard": lambda: loop(wide(even(band(rec("outside/amb_outdoor1_loop"), 5000, 50), 0.5)), 26, 3),
    "room": lambda: loop(wide(even(mix((band(np.tile(rec("loops/ambient_01"), (20, 1)), 900, 45), 0), (band(np.tile(rec("loops/machine_08"), (20, 1)), 420, 45), -7)), 0.8)), 20, 3),
}


def far(name, lo, hi=60, speed=1.0, at=0.0, dur=None, tail=0.0):
    """One sound from a distance: slowed, dulled, with the echo of the place behind it."""
    a = rec(name).mean(1)
    a = a[int(at * SR) : None if dur is None else int((at + dur) * SR)]
    if speed != 1:
        n = int(len(a) / speed)
        a = np.interp(np.arange(n) * speed, np.arange(len(a)), a)
    a = band(a[:, None], lo, hi)[:, 0]
    k = int(0.004 * SR)
    a[:k] *= np.linspace(0, 1, k)
    if tail:
        n = int(tail * SR)
        ir = rng2.standard_normal(n) * np.exp(-np.arange(n) / (n / 5.5))
        ir[: int(0.02 * SR)] = 0
        ir = band(ir[:, None], lo * 0.7, hi)[:, 0]
        wet = fftconvolve(a, ir)
        out = wet * (np.abs(a).max() / np.abs(wet).max() * 0.5)
        out[: len(a)] += a
        a = out
    return a


rng2 = np.random.default_rng(5)
FAR = {
    # a hull that works in the swell: old hinges, slowed to a quarter
    "creak": [(far("rpg/creak1", 900, 60, 0.24, tail=1.6), 0), (far("rpg/creak2", 900, 60, 0.27, tail=1.6), 0), (far("rpg/creak3", 800, 60, 0.2, tail=1.6), 0), (far("rpg/creak1", 700, 60, 0.18, tail=1.8), 0)],
    "clank": [(far(f"hits/{n}", lo, 90, s, tail=2.2), 0) for n, lo, s in [("bong1", 1400, 0.8), ("bong1", 1100, 0.62), ("clink3", 1600, 0.55), ("clink1_0", 1500, 0.5), ("thud3", 1300, 0.6), ("thud2", 1200, 0.7)]],
    "gull": [(far(f"gulls/{n}", 5200, 500, s, tail=0.8), 0) for n, s in [("Seagull_Ambient_3", 0.94), ("Seagull_Ambient_4", 0.92), ("Seagull_Ambient_5", 0.95), ("Seagull_Ambient_6", 1), ("Seagull_Ambient_7", 1), ("Seagull_Big_Ambient_2", 0.96)]],
    "thunder": [(far("thunder/rain-thunder", 420, 28, 1, 20.6, 21), 0), (far("thunder/rain-thunder", 260, 28, 0.86, 20.6, 19), 0), (far("sfx2/sfx100v2_thunder_01", 600, 30, 0.8, 0.3, 4.4, tail=3), 0)],
}
