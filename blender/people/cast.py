"""
Who plays whom: three looks for each faction, what each figure is put together from, and what is done to its clothes.

parts: (figure of the library, {page: pieces that stay, None for all of them}); the first one brings the body and its joints.
work(b, f): b is the figure on the bench (build.py: Look), f the faction. Places on pages in 1/1024 of their width, from the
top left; the backs of jackets lie upside down on their pages, so what is sewn on there is turned by 180 degrees.
"""
import numpy as np

import patches as P
from cloth import box, camo, clean, key, plain, rgb, tint

FACTIONS = {
    "pmpd": dict(shape="shield", short="SRD", ground="#16243c", ink="#d8e2f0", rim="#0d1626"),
    "dockside": dict(shape="crown", short="DOCK 9", ground="#2b2622", ink="#f0a23a", rim="#120f0d"),
    "fcig": dict(shape="star", short="FCIG", ground="#2b3024", ink="#e7e3cf", rim="#171a13"),
    "aegis": dict(shape="hex", short="AEGIS", ground="#17191d", ink="#36c5d6", rim="#0c0d0f"),
    "mis": dict(shape="anchor", short="MIS", ground="#17303c", ink="#f2d34a", rim="#0b1a21"),
    "blackwake": dict(shape="wave", short="BW", ground="#14191b", ink="#8fd1b0", rim="#090c0d"),
    "atlas": dict(shape="chevron", short="ATLAS", ground="#3a3220", ink="#f0c040", rim="#1d190f"),
    "northstar": dict(shape="compass", short="NSI", ground="#24303c", ink="#e6ecf2", rim="#121a22"),
    "hct": dict(shape="diamond", short="HCT", ground="#1f2935", ink="#ffb000", rim="#10161d"),
}


def sew_all(b):
    """Last of all: surfaces, then the badges on them."""
    b.surfaces()
    for pg in b.pages.values():
        for art, x, y, wide, turn in getattr(pg, "badges", []):
            P.sew(pg, art, x, y, turn, wide / art.w)


def dye(pg, pieces, colour, contrast=0.95, **k):
    tint(pg, pg.on(pieces), colour, contrast, **k)


def below(pg, y):
    """Everything further down on the page than y."""
    return np.arange(pg.lab.shape[0])[:, None] >= pg.px(y)


# ------------------------------------------------------------------------------------------------------ soldiers' uniforms
#: the library's soldiers share their pattern: printed cloth, packs (cloth and lining in one), boots, soles, gloves, flat fields
MAN = dict(cloth=[1, 2, 3, 4, 5, 6, 11, 17, 18, 24, 41, 42, 50], packs=[9, 10], boots=[12, 13, 15, 16], soles=[19, 20, 21], gloves=[7, 8])
WOMAN = dict(cloth=[1, 2, 3, 4, 5, 6, 11, 16, 17, 24, 41, 42, 49], packs=[9, 10], boots=[12, 13, 15, 18], soles=[19, 20], gloves=[7, 8])
FIELDS = dict(flag=(178, 562), rank=(171, 600), name=(168, 621), turn=13, up=(848, 564), low=(855, 604), back=(510, 375), chest=(584, 962), helmet=(652, 582))


def fields(b, f, at, word, number):
    """Takes flags, ranks, names and units off a uniform and puts the faction's own badges into the same fields."""
    pg = b.page("body")
    t = at["turn"]
    marks = [box(*at["flag"], 56, 36, t), box(at["rank"][0], at["rank"][1] - 1, 50, 32, t), box(*at["name"], 52, 19, t), box(*at["up"], 38, 32, -t), box(*at["low"], 50, 52, -t)]
    pg.badges = [
        (P.flag(f, 220, 136), *at["flag"], 46, t), (P.bars(2, 110, 88, f["ground"], f["ink"]), *at["rank"], 27, t), (P.strip(word, 230, 62, f["ground"], f["ink"]), *at["name"], 45, t),
        (P.bars(3, 120, 96, f["ground"], f["ink"]), *at["up"], 28, -t), (P.crest(f, 180, 206), *at["low"], 40, -t)]
    if "back" in at:
        marks.append(box(*at["back"], 58, 17))
        pg.badges.append((P.strip(word, 260, 74, f["ground"], f["ink"]), *at["back"], 54, 180))
    if "chest" in at:
        marks.append(box(*at["chest"], 36, 36))
        pg.badges.append((P.bars(2, 120, 120, f["ground"], f["ink"]), *at["chest"], 28, 0))
    if "name2" in at:
        marks.append(box(*at["name2"], 58, 17))
        pg.badges.append((P.strip(word, 260, 66, f["ground"], f["ink"]), *at["name2"], 54, 0))
        pg.badges.append((P.strip(number, 260, 56, f["ground"], f["ink"]), 588, 571, 56, -3))
    clean(pg, marks)
    if b.has("helmet") and "helmet" in at:
        h = b.page("helmet")
        clean(h, [box(*at["helmet"], 66, 34, -14)])
        h.badges = [(P.strip(number, 260, 92, f["ground"], f["ink"]), *at["helmet"], 58, -14)]


def uniform(b, ids, print_, web, boots, gloves, gear, skin=()):
    """Dyes a uniform. print_: its three tones (dark, middle, light); web: straps and carriers; gear: hard black things."""
    pg = b.page("body")
    c = pg.on(ids["cloth"])
    hand = pg.on(skin)
    if ids.get("bare"):  # sleeve and hand hang together on the page
        c = c & ~(pg.on([ids["bare"]]) & below(pg, 881))
        hand = hand | (pg.on([ids["bare"]]) & below(pg, 881))
    packs = pg.on(ids["packs"])
    shell = key(pg, val=(0.27, 1)) * packs
    hard = pg.on(ids["boots"]) | pg.on(ids["gloves"]) | pg.on(ids["soles"]) | hand
    for m in (c.astype(np.float32), shell):
        if m.max() > 0:
            camo(pg, m, print_)
    tint(pg, packs * (1 - shell), web, 0.9)
    tint(pg, ~(c | packs | hard), web, 0.95)
    dye(pg, ids["boots"] + ids["soles"], boots)
    if ids["gloves"]:
        dye(pg, ids["gloves"], gloves)
    b.stuff("body", "nylon")
    b.stuff("body", "cloth", ids["cloth"] + ids["packs"])
    b.stuff("body", "leather", ids["boots"] + ids["gloves"])
    b.stuff("body", "rubber", ids["soles"])
    b.stuff("body", "skin", skin)
    if ids.get("bare"):
        b.area("body", "skin", pg.on([ids["bare"]]) & below(pg, 881))
    b.worth("body", 0.35, ids["soles"])
    b.worth("body", 1.25, list(ids["gloves"]) + list(skin))
    if b.has("equipment"):
        e = b.page("equipment")
        pr = key(e, val=(0.3, 1))
        camo(e, pr, print_)
        tint(e, 1 - pr, gear, 0.95)
    if b.has("helmet"):
        h = b.page("helmet")
        camo(h, h.on([0]), print_)
        tint(h, h.on(range(1, 90)), gear, 0.95, chroma=0.3)
        b.stuff("helmet", "plastic")
        b.stuff("helmet", "cloth", [0])
        b.worth("helmet", 0.3, [1])


def patrol_cap(b, f, print_, word, web):
    h = b.page("head")
    clean(h, [box(912, 606, 100, 30)])
    camo(h, h.on([1, 2, 3, 4, 9, 10]), print_)
    dye(h, [7], web)
    for i in (1, 2, 3, 4, 7, 9, 10):
        if h.stuff[i] != "eye":
            b.stuff("head", "cloth", [i])
    h.badges = [(P.strip(word, 300, 90, f["ground"], f["ink"]), 912, 606, 84, 0)]


# --------------------------------------------------------------------------------------------- SRD: police, navy and white
NAVY, NAVY_DARK = "#1e293c", "#151c2a"


def pane(pg, target, k):
    """Glass one can see somebody through: a tone of its own, and `k` times as dense as the library has it."""
    pg.colour[:] = rgb(target)
    pg.alpha *= k


def srd_shield(b, f):
    pg = b.page("body")
    clean(pg, [box(487, 456, 86, 34), box(153, 548, 62, 26), box(877, 546, 62, 26), box(554, 923, 136, 62, 93)])
    cloth = [0, 1, 2, 3, 6, 11, 35, 36, 44, 49]
    dye(pg, cloth, NAVY)
    tint(pg, ~pg.on(cloth), NAVY_DARK, 0.95)
    q = b.page("equipment")
    white = key(q, val=(0.55, 1), sat=(0, 0.25), blur=0.6)  # cuffs of white plastic: far too bright on this one
    tint(q, 1 - white, NAVY_DARK, 0.95, chroma=0.4)
    tint(q, white, "#343a41", 0.9)
    dye(b.page("helmet"), None, NAVY_DARK, chroma=0.4)
    h = b.page("head")
    dye(h, [0, 4, 5], NAVY_DARK, 0.9, chroma=0.05)
    b.stuff("body", "nylon")
    b.stuff("body", "cloth", cloth)
    b.stuff("body", "leather", [8, 9, 13, 14, 18, 19])
    b.stuff("body", "rubber", [24, 25])
    b.worth("body", 0.35, [24, 25])
    b.stuff("head", "cloth", [0, 4, 5])
    b.stuff("helmet", "shell")
    b.worth("helmet", 0.4, [6, 7, 9, 10, 11, 12, 13, 14])
    b.stuff("opacity", "glass")
    pane(b.page("opacity"), "#2a3138", 0.4)
    pg.badges = [(P.foil("POLICE", 640), 487, 456, 78, 0), (P.foil("SRD", 340), 153, 546, 44, 0), (P.crest(f, 180, 206), 153, 592, 44, 0), (P.foil("SRD", 340), 877, 545, 44, 0),
                 (P.flag(f, 220, 136), 884, 616, 50, 5), (P.foil("POLICE", 900), 554, 923, 122, 93)]
    sew_all(b)


def srd_assault(b, f, cloth="#1e293c", gear="#151c2a", mask="#151c2a", big="POLICE", small="SRD", ink=None, lift=0.0, boots=None):
    pg = b.page("body")
    clean(pg, [box(510, 291, 128, 52), box(447, 457, 86, 42, 4)])
    skin = [49, 50, 56, 57, 58, 59, 61, 62, 63, 64, 67, 68, 69, 70, 71, 72, 73, 74]
    cl = [1, 2, 3, 4, 5, 9, 13, 18, 22]
    dye(pg, cl, cloth, lift=lift)
    tint(pg, ~(pg.on(cl) | pg.on(skin)), gear, 0.95, lift=lift * 0.5)
    if boots:
        dye(pg, [10, 11, 15, 16, 20, 21], boots)
    dye(b.page("equipment"), None, gear, chroma=0.4)
    h = b.page("helmet")
    dye(h, None, gear, chroma=0.4)
    dye(h, [0], cloth if lift else gear, lift=lift)
    h = b.page("head")
    dye(h, [0, 4, 5], mask, 0.9, chroma=0.05)
    b.stuff("body", "nylon")
    b.stuff("body", "cloth", cl)
    b.stuff("body", "skin", skin)
    b.stuff("body", "leather", [6, 7, 10, 11, 15, 16])
    b.stuff("body", "rubber", [20, 21])
    b.worth("body", 0.35, [20, 21])
    b.stuff("head", "cloth", [0, 4, 5])
    b.stuff("helmet", "nylon")
    b.stuff("helmet", "paint", [0])
    b.stuff("helmet", "plastic", [3, 7])
    ink = ink or f["ink"]
    pg.badges = [(P.foil(big, 700, ink), 510, 291, 118, 180), (P.strip(small, 330, 140, f["ground"], ink, ink), 447, 457, 74, 4),
                 (P.crest(f, 180, 206), 143, 574, 42, 0), (P.strip(small + " 04", 240, 90, f["ground"], f["ink"]), 144, 533, 58, 0),
                 (P.flag(f, 220, 150), 872, 574, 50, 0), (P.bars(3, 150, 80, f["ground"], f["ink"]), 872, 533, 56, 0)]
    sew_all(b)


def srd_detective(b, f):
    pg = b.page("body")
    clean(pg, [box(513, 343, 118, 36), box(511, 615, 118, 38)])
    vest = [2, 5, 11, 12, 17, 18]
    dark = 1 - key(pg, val=(0.62, 1), sat=(0, 0.2))
    tint(pg, pg.on(vest) * dark, "#19212f", 0.95)
    white = np.maximum(pg.on([6, 7, 8, 13, 14, 19]), pg.on(vest) * (1 - dark))
    tint(pg, white, "#66768c", 1.0)
    dye(pg, [0, 1], "#27303f", chroma=0.8)
    b.stuff("body", "nylon", vest)
    b.stuff("body", "skin", [3, 4])
    b.stuff("body", "leather", [9, 10])
    b.stuff("body", "rubber", [15, 16])
    b.worth("body", 0.35, [15, 16])
    gold = dict(f, ground="#a9823a", ink="#3a2a10", rim="#5e4519")
    pg.badges = [(P.foil("POLICE", 700), 513, 343, 106, 180), (P.foil("POLICE", 700), 511, 614, 106, 0), (P.strip("SRD", 300, 90, f["ground"], f["ink"]), 512, 654, 70, 0),
                 (P.crest(gold, 150, 180), 178, 33, 34, 0), (P.crest(f, 180, 206), 143, 535, 46, 0), (P.flag(f, 220, 136), 877, 535, 50, 0)]
    sew_all(b)


# ------------------------------------------------------------------------------------------- Dockside: working clothes, rust
def dock_foreman(b, f):
    pg = b.page("body")
    red = pg.on([0, 3, 4, 7, 15, 16]) * key(pg, hue=(-25, 25), sat=(0.3, 1))
    tint(pg, red, "#6b2a14", 1.0, chroma=0.5)
    dye(pg, [1, 2], "#3e4a55", chroma=0.9)
    b.stuff("body", "skin", [5, 6])
    b.stuff("body", "leather", [8, 9, 10, 11])
    b.stuff("body", "rubber", [12, 13])
    b.worth("body", 0.35, [12, 13])
    h = b.page("head")
    knit = h.polygon([(0, 0), (1024, 0), (1024, 388), (870, 372), (742, 326), (690, 262), (610, 206), (508, 184), (410, 206), (330, 262), (282, 326), (150, 372), (0, 388)]) * key(h, sat=(0, 0.33), blur=2.5) * h.on([0])
    tint(h, knit, "#2a211b", 0.95)
    b.area("head", "cloth", knit)
    h.badges = [(P.strip("DOCK 9", 260, 104, f["ground"], f["ink"]), 508, 146, 66, 0)]
    pg.badges = [(P.crest(f, 180, 206), 143, 556, 44, 0)]
    sew_all(b)


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def flat_boots(f):
    """
    Boots for somebody who drives a forklift: the library's have a thin heel of five centimetres. The sole comes down to a heel
    as a work boot has it, what is above it stretches as far as the ankle, and the toes are no longer pointed.
    """
    def corners():
        n = np.zeros_like(f.co)
        a, b, c = (f.co[f.tri[:, k]] for k in range(3))
        flat = np.cross(b - a, c - a)
        for k in range(3):
            np.add.at(n, f.tri[:, k], flat)
        return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

    was = corners()
    x, y, z = f.co.T.copy()
    # how high the sole is above the ground along the foot, and where it is to be
    sole = np.interp(z, [-0.14, -0.12, -0.08, -0.06, -0.04, -0.018], [0.055, 0.047, 0.034, 0.025, 0.019, 0.0])
    goal = np.interp(z, [-0.075, -0.06, -0.018], [0.017, 0.009, 0.0])
    foot, back = y < 0.2, z < -0.018
    heel = foot & (y < sole - 0.002) & (z < -0.06)
    above = foot & back & ~heel
    f.co[above, 1] = y[above] - (sole - goal)[above] * (1 - smooth(y[above], sole[above] + 0.012, 0.185))
    f.co[heel, 1] = y[heel] * goal[heel] / sole[heel]
    for side in (1, -1):
        s = x * side > 0
        # the block under the heel is as wide as the boot above it
        at = s & above & (y < sole + 0.03) & (z < -0.072)
        k = s & heel
        for ax, v in ((0, x), (2, z)):
            lo, hi, a, b = v[at].min() + 0.004, v[at].max() - 0.002, v[k].min(), v[k].max()
            f.co[k, ax] = lo + (v[k] - a) / (b - a) * (hi - lo)
        t = s & foot & (z > 0.03)
        mid = np.interp(z[t], [0.03, 0.13], [0.142 * side, 0.146 * side] if side > 0 else [-0.142, -0.146])
        f.co[t, 0] = mid + (x[t] - mid) * (1 + 0.42 * smooth(z[t], 0.03, 0.11))
        f.co[t, 1] = y[t] * (1 + 0.35 * smooth(z[t], 0.03, 0.11))
    # the normals turn with the surface
    now, moved = corners(), np.abs(f.co - np.stack([x, y, z], 1)).sum(1) > 1e-6
    for t, k in np.argwhere(moved[f.tri]):
        a, b = was[f.tri[t, k]], now[f.tri[t, k]]
        v, c = np.cross(a, b), a @ b
        n = f.nor[t, k]
        if c > -0.9:
            f.nor[t, k] = n * c + np.cross(v, n) + v * (v @ n) / (1 + c)


def dock_driver(b, f):
    pg = b.page("body")
    clean(pg, [box(899, 641, 52, 20, -4)])
    skin = [3, 4, 17, 18, 21]
    jacket = [0, 6, 10, 13, 14]
    dye(pg, jacket, "#472a1d", 1.05, chroma=0.5)
    dye(pg, [1, 2], "#4d4636")
    b.stuff("body", "leather", jacket + [8, 9, 11, 12])
    b.stuff("body", "skin", skin)
    b.stuff("body", "rubber", [15, 16])
    b.stuff("body", "metal", range(22, 33))
    b.worth("body", 0.35, [15, 16])
    pg.badges = [(P.crest(f, 420, 420, "disc"), 512, 190, 96, 180)]
    sew_all(b)


def dock_clerk(b, f):
    pg = b.page("body")
    vest = [0, 5, 6]
    dye(pg, vest, "#7a5226", 1.05, chroma=0.3)
    dye(pg, [3, 4, 7, 19, 20], "#2c2824")
    dye(pg, [1, 2, 13, 14, 15, 16], "#352c25")
    b.stuff("body", "skin", [8, 9])
    b.stuff("body", "leather", [11, 12])
    b.stuff("body", "rubber", [17, 18])
    b.stuff("body", "metal", [25, 26])
    b.worth("body", 0.35, [17, 18])
    pg.badges = [(P.print_(f, 520, "#e8d9b8"), 511, 262, 150, 180), (P.flag(f, 220, 136), 626, 640, 42, 0)]
    sew_all(b)


# ------------------------------------------------------------------------------------------------ FCIG: federal, quiet olive
OLIVE = ("#25271f", "#3d4036", "#565849")
OLIVE_K = dict(web="#383b30", boots="#2b251d", gloves="#2a2d24", gear="#22251d")


def federal(b, f, ids, at, number):
    fields(b, f, at, "FCIG", number)
    uniform(b, ids, OLIVE, **OLIVE_K)
    sew_all(b)


def fcig_goggles(b, f):
    b.stuff("head", "nylon", [1, 6, 8])
    h = b.page("head")
    for i in range(1, 60):
        if i < len(h.stuff) and h.stuff[i] == "skin":
            b.stuff("head", "plastic", [i])
    k = b.page("combat_knife")
    dye(k, None, "#25281f", chroma=0.3)
    b.stuff("combat_knife", "plastic")
    b.worth("combat_knife", 0.6)
    federal(b, f, MAN, FIELDS, "FCIG 1")


def fcig_night(b, f):
    federal(b, f, MAN, FIELDS, "FCIG 2")


def fcig_woman(b, f):
    federal(b, f, WOMAN, dict(FIELDS, low=(857, 604)), "FCIG 3")


# ---------------------------------------------------------------------------------------- Aegis: private, charcoal and cyan
CYAN = "#36c5d6"


def aegis_guard(b, f):
    pg = b.page("body")
    clean(pg, [box(150, 480, 46, 20, 4), box(880, 474, 46, 20, 1), box(431, 527, 74, 26, -8), box(594, 598, 46, 50)])
    cl = [0, 1, 2, 5, 6, 9, 14, 16, 18, 21, 22]
    dye(pg, cl, "#24282e")
    dye(pg, [15, 17, 19, 20], "#1b1e23", chroma=0.1)
    b.stuff("body", "cloth", cl)
    b.stuff("body", "skin", [3, 4])
    b.stuff("body", "leather", [7, 8, 10, 11])
    b.stuff("body", "rubber", [12, 13])
    b.worth("body", 0.35, [12, 13])
    e = b.page("equipment")
    clean(e, [box(782, 930, 92, 66)])
    tint(e, key(e, hue=(-20, 18), sat=(0.45, 1)), "#137080", 1.0)
    h = b.page("head")
    dye(h, [1, 2, 6], "#0f4650", 1.0, chroma=0.1)
    b.stuff("head", "cloth", [1, 2, 6])
    h.badges = [(P.crest(f, 200, 200, "disc", word=""), 760, 770, 50, 0)]
    e.badges = [(P.card(f), 782, 930, 94, 0)]
    pg.badges = [(P.strip("AEGIS", 260, 84, f["ground"], f["ink"]), 150, 480, 46, 4), (P.crest(f, 180, 206), 150, 528, 44, 2), (P.strip("AEGIS", 260, 84, f["ground"], f["ink"]), 880, 474, 46, 1),
                 (P.strip("AEGIS", 280, 80, f["ground"], f["ink"]), 431, 527, 66, -8), (P.crest(f, 180, 206), 594, 597, 42, 0)]
    sew_all(b)


def aegis_patrol(b, f, cloth="#24282e", yoke="#101f24", legs="#22252a", ink="#36c5d6", word="AEGIS", lift=0.0):
    pg = b.page("body")
    clean(pg, [box(511, 258, 146, 42), box(416, 495, 54, 24, 8)])
    jacket = [2, 3, 4, 5, 6, 12, 13, 16, 17, 18, 19, 22, 23, 30, 31]
    dark = np.maximum(pg.on([5, 6]) & ~below(pg, 482), pg.on([2]) & below(pg, 286) & ~below(pg, 380)) | pg.on([22, 23])
    dye(pg, jacket, cloth, lift=lift)
    tint(pg, dark, yoke, 0.95)
    dye(pg, [0, 1], legs, lift=lift * 0.6)
    skin = [7, 8]
    b.stuff("body", "shell", jacket)
    b.stuff("body", "skin", skin)
    b.stuff("body", "leather", [9, 10, 11, 20, 26, 27])
    b.stuff("body", "rubber", [14, 15])
    b.worth("body", 0.35, [14, 15])
    b.worth("body", 1.2, skin)
    if b.has("hat"):
        c = b.page("hat")
        clean(c, [box(614, 406, 146, 42)])
        dye(c, None, cloth)
        b.stuff("hat", "cloth")
        c.badges = [(P.foil(word, 700, ink), 614, 408, 128, 0)]
    b.stuff("head", "hair", [1, 2])
    pg.badges = [(P.foil(word, 800, ink), 511, 258, 140, 180), (P.strip(word, 280, 90, f["ground"], f["ink"]), 416, 495, 54, 8), (P.crest(f, 180, 206), 146, 560, 46, 0), (P.flag(f, 220, 136), 876, 556, 52, 0)]
    sew_all(b)


def aegis_senior(b, f):
    pg = b.page("body")
    clean(pg, [box(158, 535, 62, 62), box(879, 535, 62, 62), box(572, 471, 46, 20)])
    shirt = [0, 3, 4, 8]
    tint(pg, pg.on(shirt) * key(pg, val=(0.3, 1), blur=1.2), "#4c5661", 1.0)
    dye(pg, [1, 2], "#23272c")
    dye(pg, [11, 15, 14], "#0e4650")
    b.stuff("body", "skin", [6, 7, 16, 17])
    b.stuff("body", "leather", [5, 9, 10])
    b.stuff("body", "rubber", [12, 13])
    b.worth("body", 0.35, [12, 13])
    h = b.page("head")
    dye(h, [1, 2, 3, 9], "#24282e")
    dye(h, [4], "#0f4650")
    b.stuff("head", "cloth", [1, 2, 3])
    b.stuff("head", "leather", [4, 7, 9])
    e = b.page("equipment")
    e.badges = [(P.crest(f, 220, 220, "disc", word=""), 530, 221, 78, 0)]
    pg.badges = [(P.crest(f, 240, 240, "disc"), 158, 535, 58, 0), (P.crest(f, 240, 240, "disc"), 879, 535, 58, 0), (P.strip("AEGIS", 260, 90, f["ground"], f["ink"]), 572, 471, 46, 0)]
    sew_all(b)


# ------------------------------------------------------------------------------------------ MIS: coast guard, teal and orange
TEAL, ORANGE = "#1b3742", "#a0431a"


def mis_boarding(b, f):
    pg = b.page("body")
    clean(pg, [box(508, 316, 214, 60, -2), box(587, 527, 46, 60), box(874, 554, 46, 60)])
    blue = key(pg, hue=(200, 235), sat=(0.35, 1), blur=1.0)
    suit = [0, 1, 2, 3, 4, 7, 10, 11, 12]
    tint(pg, pg.on(suit) * blue, TEAL, 0.9)
    grey = pg.on([0]) & below(pg, 345) & ~below(pg, 500)
    tint(pg, grey * key(pg, val=(0, 0.55), sat=(0, 0.3), blur=1.0), ORANGE, 1.0, chroma=0.05)
    b.stuff("body", "shell", suit)
    b.stuff("body", "skin", [5, 6])
    b.stuff("body", "leather", [8, 9])
    b.stuff("body", "rubber", [13, 14])
    b.worth("body", 0.35, [13, 14])
    b.area("body", "band", pg.on(suit) * key(pg, val=(0.72, 1), sat=(0, 0.14), blur=1.0))
    pg.badges = [(P.foil("MARITIME", 900, "#17303c", under="#dfe4e6"), 508, 316, 204, 178), (P.crest(f, 180, 206), 587, 527, 44, 0), (P.crest(f, 180, 206), 874, 556, 46, 0), (P.flag(f, 220, 136), 137, 545, 50, 0)]
    sew_all(b)


def mis_rescue(b, f):
    """The two in heavy weather gear share jacket and helmet."""
    pg = b.page("body")
    marks = [box(141, 628, 56, 72), box(880, 628, 56, 72)]
    alone = not b.has("mask")
    if alone:
        marks += [box(513, 247, 110, 32), box(579, 504, 44, 18, 3)]
    else:
        marks += [box(713, 300, 28, 56, -4), box(360, 320, 34, 44)]
    clean(pg, marks)
    jacket = [0, 1, 2, 3, 4] + ([9, 10, 11] if alone else [11, 12, 13, 14, 24])
    tint(pg, pg.on(jacket) * key(pg, hue=(195, 245), sat=(0.12, 1), blur=1.6), TEAL, 0.95, chroma=0.15)
    pale = pg.on([3, 4]) & below(pg, 792)
    tint(pg, pale * key(pg, val=(0.4, 1), blur=1.2), ORANGE, 1.0, chroma=0.2)
    b.area("body", "band", pg.on(jacket) * key(pg, val=(0.6, 1), blur=1.0) * ~pale)
    gloves, boots, soles = ([5, 6], [7, 8], [12, 13]) if alone else ([6, 7], [9, 10], [18, 19])
    b.stuff("body", "leather", gloves + boots)
    b.stuff("body", "rubber", soles)
    b.worth("body", 0.35, soles)
    h = b.page("helmet")
    clean(h, [box(446, 911, 72, 90)])
    tint(h, h.on([0]) * key(h, val=(0.45, 1), sat=(0, 0.3), blur=1.0), ORANGE, 1.0, chroma=0.3)
    b.stuff("helmet", "leather")
    b.stuff("helmet", "paint", [0])
    b.worth("helmet", 0.35, [2, 3, 4, 5, 6, 7])
    b.stuff("opacity", "glass")
    pane(b.page("opacity"), "#2b3236", 0.4)
    h.badges = [(P.crest(f, 200, 236), 446, 910, 60, 0)]
    pg.badges = [(P.crest(f, 220, 250), 141, 628, 52, 0), (P.crest(f, 220, 250), 880, 628, 52, 0)]
    if alone:
        pg.badges += [(P.foil("MARITIME", 800), 513, 247, 112, 180), (P.foil("MIS", 300), 579, 504, 34, 3)]
    else:
        fl = b.page("flashlight")
        clean(fl, [box(244, 590, 34, 316)])
        b.stuff("flashlight", "plastic")
        b.worth("flashlight", 0.5)
        b.stuff("mask", "rubber")
        cyl = pg.on([5, 8])
        b.area("body", "paint", cyl)
    sew_all(b)


# --------------------------------------------------------------------------------- Blackwake: ship's crews, black and green
def wake_stoker(b, f):
    pg = b.page("body")
    clean(pg, [box(868, 140, 16, 26), box(662, 588, 16, 26)])
    suit = [0, 1, 2, 3, 4, 5, 6, 9, 10, 17, 18, 21, 22, 23, 24]
    dye(pg, suit, "#26302d", 1.0, chroma=0.15)
    dye(pg, [13, 16, 19, 20], "#77766c")
    b.stuff("body", "skin", [7, 8])
    b.stuff("body", "leather", [11, 12])
    b.stuff("body", "rubber", [14, 15])
    b.worth("body", 0.35, [14, 15])
    h = b.page("helmet")
    dye(h, [0, 2], "#4c7564", 1.0)
    b.stuff("helmet", "paint", [0, 2])
    b.stuff("helmet", "plastic", range(3, 12))
    b.worth("helmet", 0.3, [1])
    pg.badges = [(P.print_(f, 520, "#7fbf9f", "BLACKWAKE"), 511, 236, 150, 180), (P.crest(f, 180, 206), 142, 570, 46, 0)]
    sew_all(b)


def wake_lookout(b, f):
    pg = b.page("body")
    hood = [0, 3, 4, 5, 10, 13, 14, 15, 16, 17]
    dye(pg, hood, "#232b29", 1.05)
    dye(pg, [1, 2, 22], "#2a2c2d", chroma=0.3)
    b.stuff("body", "skin", [6, 7])
    b.stuff("body", "leather", [8, 9, 18, 19, 20, 21])
    b.stuff("body", "rubber", [11, 12])
    b.worth("body", 0.35, [11, 12])
    pg.badges = [(P.print_(f, 520, "#7fbf9f", "BLACKWAKE"), 511, 205, 150, 180)]
    sew_all(b)


def wake_deckhand(b, f):
    pg = b.page("body")
    clean(pg, [box(868, 141, 16, 26), box(655, 589, 16, 26)])
    suit = [0, 1, 2, 3, 4, 5, 6, 13, 18, 19]
    dye(pg, suit, "#2c3732", 1.0)
    dye(pg, [9, 10], "#8a6c2a")
    boots = pg.on([11, 12]) * key(pg, hue=(25, 65), sat=(0.35, 1), blur=1.2)
    tint(pg, boots, "#8a6c2a", 1.0, chroma=0.3)
    dye(pg, [7, 8], "#5c5a47", chroma=0.3)
    dye(pg, [14, 17, 20], "#3c403d")
    b.stuff("body", "leather", [7, 8])
    b.stuff("body", "rubber", [9, 10, 11, 12, 15, 16])
    b.worth("body", 0.35, [15, 16])
    h = b.page("head")
    plain(h, h.on([1, 2, 3, 14]), "#28322e", 0.3)  # pinstripes of the original
    b.stuff("head", "cloth", [1, 2, 3, 14])
    pg.badges = [(P.print_(f, 520, "#7fbf9f", "BLACKWAKE"), 511, 236, 150, 180), (P.flag(f, 220, 136), 876, 575, 50, 0)]
    sew_all(b)


# ------------------------------------------------------------------------------------------------- Atlas: contractors in tan
SAND = ("#43382a", "#6f6048", "#95866a")
SAND_K = dict(web="#6d5c3d", boots="#4d3b26", gloves="#4a4232", gear="#3a3428")


def atlas_point(b, f):
    ids = dict(cloth=[1, 2, 3, 4, 7, 8, 13, 20, 21, 27, 50, 58], packs=[11, 12, 16], boots=[14, 15, 18, 19], soles=[23, 24], gloves=[9, 10])
    fields(b, f, dict(flag=(189, 534), rank=(180, 570), name=(171, 592), turn=24, up=(837, 537), low=(849, 575), back=(510, 372), chest=(585, 970), helmet=(652, 582)), "ATLAS", "ATLAS 1")
    uniform(b, ids, SAND, **SAND_K, skin=[5, 6])
    b.stuff("body", "plastic", [28, 37, 38, 39])
    h = b.page("head")
    for i in range(5, len(h.stuff)):
        if h.stuff[i] != "eye":
            b.stuff("head", "plastic", [i])
    sew_all(b)


def atlas_scout(b, f):
    ids = dict(cloth=[0, 1, 2, 3, 4, 6, 13, 15, 16], packs=[], boots=[7, 8, 9, 10], soles=[11, 12], gloves=[], bare=1)
    fields(b, f, dict(flag=(178, 564), rank=(172, 602), name=(170, 623), turn=13, up=(846, 564), low=(855, 607), chest=(515, 617), name2=(439, 568)), "ATLAS", "ATLAS 2")
    uniform(b, ids, SAND, **SAND_K, skin=[5])
    patrol_cap(b, f, SAND, "ATLAS", SAND_K["web"])
    sew_all(b)


def atlas_gunner(b, f):
    fields(b, f, dict(FIELDS, low=(857, 604)), "ATLAS", "ATLAS 3")
    uniform(b, WOMAN, SAND, **SAND_K)
    b.stuff("head", "hair", range(1, 7))
    sew_all(b)


# ----------------------------------------------------------------------------- Northstar: cold weather, white, grey and blue
FROST = ("#59646c", "#9aa5ac", "#d3d9dc")
FROST_K = dict(web="#59656f", boots="#3a4046", gloves="#38414a", gear="#3c464f")


def north_ghost(b, f):
    srd_assault(b, f, cloth="#87929a", gear="#46515b", mask="#39434c", big="NORTHSTAR", small="NSI", ink="#e6ecf2", lift=0.18, boots="#262b30")


def north_ranger(b, f):
    fields(b, f, FIELDS, "NSI", "NSI 7")
    uniform(b, MAN, FROST, **FROST_K)
    sew_all(b)


def north_medic(b, f):
    aegis_patrol(b, f, cloth="#8a959d", yoke="#34414d", legs="#4a555f", ink="#1d5fb0", word="NORTHSTAR", lift=0.15)


# ----------------------------------------------------------------------------------- HCT: harbour customs, steel blue, amber
def hct_officer(b, f):
    pg = b.page("body")
    clean(pg, [box(149, 536, 66, 44), box(871, 540, 64, 64)])
    shirt = [0, 3, 4, 8]
    slides = key(pg, hue=(205, 235), sat=(0.55, 1), blur=1.0) * (below(pg, 365) & ~below(pg, 412))
    tint(pg, pg.on(shirt) * (1 - slides), "#4b5e70", 1.0)
    tint(pg, slides * pg.on([0]), "#9a6a08", 1.0)
    legs = pg.on([1, 2]) * key(pg, hue=(190, 230), sat=(0.14, 1), blur=1.6)
    tint(pg, legs, "#29323c", 1.0)
    b.stuff("body", "skin", [6, 7, 15, 16])
    b.stuff("body", "leather", [5, 9, 10, 11, 12])
    b.stuff("body", "rubber", [13, 14])
    b.worth("body", 0.35, [13, 14])
    h = b.page("head")
    cap = [1, 2, 3, 4, 5, 8, 15]
    dye(h, cap, "#2a3643", 1.0)
    for i in cap:
        if i < len(h.stuff) and h.stuff[i] != "eye":
            b.stuff("head", "cloth", [i])
    h.badges = [(P.crest(f, 200, 200, "disc", word=""), 690, 806, 60, 0)]
    pg.badges = [(P.flag(f, 220, 136), 149, 536, 60, 0), (P.crest(f, 240, 240, "disc"), 871, 540, 58, 0), (P.strip("CUSTOMS", 300, 80, f["ground"], f["ink"]), 572, 478, 62, 0)]
    sew_all(b)


def hct_inspector(b, f):
    pg = b.page("body")
    clean(pg, [box(514, 298, 118, 50), box(556, 595, 60, 28)])
    vest = [4, 5, 21, 22]
    dark = key(pg, val=(0, 0.55), blur=1.2)
    tint(pg, pg.on(vest) * dark, "#2a3a4a", 1.0)
    dye(pg, [0, 1], "#262b31")
    tint(pg, pg.on([2, 3, 8, 11, 12, 13, 16, 17, 18, 23, 24]), "#a7b0b8", 1.0)
    dye(pg, [19, 20, 25], "#8a5c0c", chroma=0.3)
    b.stuff("body", "nylon", vest)
    b.stuff("body", "skin", [6, 7])
    b.stuff("body", "leather", [9, 10])
    b.stuff("body", "rubber", [14, 15])
    b.worth("body", 0.35, [14, 15])
    gold = dict(f, ground="#a9823a", ink="#3a2a10", rim="#5e4519")
    pg.badges = [(P.foil("CUSTOMS", 800, f["ink"]), 514, 298, 128, 180), (P.strip("CUSTOMS", 300, 96, f["ground"], f["ink"]), 556, 595, 58, 0), (P.crest(gold, 150, 180), 202, 33, 34, 0)]
    sew_all(b)


def hct_quay(b, f):
    pg = b.page("body")
    clean(pg, [box(872, 137, 16, 28), box(526, 913, 24, 12)])
    amber = pg.on([2, 5, 6]) * key(pg, hue=(35, 70), sat=(0.25, 1), blur=1.0)
    tint(pg, amber, "#d98a08", 1.0, chroma=0.2)
    suit = [0, 1, 3, 4, 12, 13, 17, 18, 20]
    dye(pg, suit, "#33434f", 1.0, chroma=0.1)
    glove = pg.on([7, 8]) * key(pg, hue=(35, 70), sat=(0.35, 1), blur=1.0)
    tint(pg, glove, "#b8780c", 1.0)
    b.area("body", "band", pg.on([2, 5, 6]) * (1 - key(pg, hue=(25, 70), sat=(0.25, 1), blur=1.0)))
    b.stuff("body", "leather", [7, 8, 10, 11])
    b.stuff("body", "rubber", [14, 15])
    b.stuff("body", "plastic", [16, 19, 21, 22, 24, 27, 30, 31, 32])
    b.worth("body", 0.35, [14, 15])
    b.stuff("head", "hair", [1])
    h = b.page("helmet")
    b.stuff("helmet", "paint", [0, 2])
    b.stuff("helmet", "plastic", range(3, 12))
    b.worth("helmet", 0.3, [1])
    pg.badges = [(P.foil("CUSTOMS", 800, "#1d2730"), 510, 300, 160, 180), (P.crest(f, 180, 206), 876, 545, 46, 0)]
    sew_all(b)


A = dict(body=None, equipment=None, head=None, helmet=None, opacity=None, hat=None)
OWN_HEAD = dict(body=None, equipment=None, helmet=None, hat=None)  # a body whose head somebody else brings
LOOKS = {
    "pmpd": [dict(parts=[("Professions/Police_Female_01", A)], work=srd_shield, through=["opacity"]), dict(parts=[("Professions/Police_Male_02", dict(A, opacity=[]))], work=srd_assault), dict(parts=[("Professions/Police_Male_06", A)], work=srd_detective)],
    "dockside": [dict(parts=[("Professions/Delivery_Male_01", A)], work=dock_foreman), dict(parts=[("Adults/Female_Adult_04", A)], work=dock_driver, shape=flat_boots), dict(parts=[("Adults/Male_Adult_05", A)], work=dock_clerk, hair=(0.03, 0.5))],
    "fcig": [dict(parts=[("Professions/Military_Male_01", dict(A, combat_knife=None))], work=fcig_goggles), dict(parts=[("Professions/Military_Male_04", A)], work=fcig_night), dict(parts=[("Professions/Military_Female_01", OWN_HEAD), ("Adults/Female_Adult_11", dict(head={"not": [1, 2, 3, 4, 8, 11, 14]}, opacity={"not": range(18)}))], work=fcig_woman)],
    "aegis": [dict(parts=[("Professions/Police_Male_04", A)], work=aegis_guard), dict(parts=[("Professions/Security_Female_01", A)], work=aegis_patrol), dict(parts=[("Professions/Security_Male_01", A)], work=aegis_senior)],
    "mis": [dict(parts=[("Professions/Medical_Male_02", OWN_HEAD), ("Adults/Male_Adult_09", dict(head=None, opacity=None))], work=mis_boarding, hair=0.016), dict(parts=[("Professions/Fire_Male_05", A)], work=mis_rescue, through=["opacity"]), dict(parts=[("Professions/Fire_Female_03", dict(A, mask=None, flashlight=None))], work=mis_rescue, through=["opacity"])],
    "blackwake": [dict(parts=[("Professions/Construction_Male_02", A)], work=wake_stoker), dict(parts=[("Adults/Male_Adult_18", A)], work=wake_lookout),
                  dict(parts=[("Professions/Gardener_Male_01", OWN_HEAD), ("Adults/Male_Adult_17", dict(head=None))], work=wake_deckhand)],
    "atlas": [dict(parts=[("Professions/Military_Male_03", A)], work=atlas_point), dict(parts=[("Professions/Military_Male_06", A)], work=atlas_scout), dict(parts=[("Professions/Military_Female_02", A)], work=atlas_gunner)],
    "northstar": [dict(parts=[("Professions/Police_Male_02", dict(A, opacity=[]))], work=north_ghost),
                  dict(parts=[("Professions/Military_Male_04", OWN_HEAD), ("Professions/Military_Male_05", dict(head={"not": [1, 2, 3, 4, 7, 9, 10]}))], work=north_ranger),
                  dict(parts=[("Professions/Security_Female_01", dict(OWN_HEAD, hat=[])), ("Adults/Female_Adult_07", dict(head=None, opacity=None))], work=north_medic, hair=0.02)],
    "hct": [dict(parts=[("Professions/Police_Male_01", A)], work=hct_officer), dict(parts=[("Professions/Police_Male_07", A)], work=hct_inspector, plain=True), dict(parts=[("Professions/Construction_Female_01", A)], work=hct_quay)],
}
