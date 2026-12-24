"""
The hall in December: what the staff put up, and where. Nothing of the hall itself moves (props.py), and nothing
stands in a lane, in front of a sign or in the way of the menu camera.

`dress` adds to props.PUT; `strings` and `edges` are asked by festive_own.py, which makes cables and boughs that
follow the hall's own edges.
"""
import json
import math
import os
import random

import numpy as np

import props

HERE = os.path.dirname(os.path.abspath(__file__))
TABLE = json.load(open(os.path.join(HERE, 'festive.json')))
TREE = (4.55, 15.2)


def strings(s):
    # along the beam with the signs: it goes up with them
    s((-9.35, 5.10, -9.175), (9.35, 5.10, -9.175), 13, .17, .235, on='load', size=.025)
    # roof of the control room and its stairs
    s((5.62, 5.93, 22.0), (14.0, 5.93, 22.0), 7, .2, .3, size=.024)
    s((5.51, 5.93, 22.05), (5.51, 5.93, 29.8), 6, .2, .3, size=.024)
    s((4.47, 1.0, 34.5), (4.47, 4.17, 29.95), 5, .06, .3)
    # racks of the stores
    for y in (2.47, 3.62):
        s((-13.05, y, 8.05), (-13.05, y, 15.75), 6, .13, .22)
    # over the gear of the ready line
    s((5.2, 3.10, 13.27), (13.12, 3.10, 13.27), 8, .17, .24)
    # above the tools
    s((13.93, 2.64, -7.0), (13.93, 2.64, -.45), 6, .1, .2, size=.018)
    # over the screens, and between the two lamps of the table
    s((-13.6, 3.44, -5.05), (-13.6, 3.44, 3.05), 6, .16, .24)
    s((-9.6, 2.98, -1.7), (-9.6, 2.98, -.3), 1, .15, .16, size=.017)
    # along the lockers
    s((-13.94, 1.97, 20.95), (-13.94, 1.97, 27.1), 5, .12, .2, size=.018)
    # the big window, from inside
    s((13.9, 5.74, 22.36), (6.0, 5.74, 22.36), 6, .14, .2, size=.018)


def edges(e):
    e((5.2, 3.17, 13.33), (13.12, 3.17, 13.33), face=(0, .3, -1), every=.07)
    e((-9.665, 1.06, 9.0), (-9.665, 1.06, 15.0), sag=.05, loops=6, face=(1, .2, 0), size=.24, every=.055)
    e((13.9, 5.79, 22.33), (6.0, 5.79, 22.33), sag=.05, loops=6, face=(0, -.2, 1), size=.24, every=.055)
    e((4.5, .97, 34.55), (4.5, 4.15, 29.95), face=(-1, .5, 0), size=.24, every=.09)
    e((4.5, 4.15, 29.9), (4.5, 4.15, 28.3), face=(-1, .5, 0), size=.24, every=.09)


#         where, looking to, size, which of the four, turned
FLAKES = [((-13.958, y, 21.2 + i * .625 + dz), (1, 0, 0), r, k, a) for i, y, dz, r, k, a in (
    (0, 1.42, .03, .13, 0, .1), (1, 1.02, -.05, .10, 1, .4), (3, 1.36, -.04, .15, 2, .2), (4, 1.05, .06, .11, 3, .5), (6, 1.45, .02, .14, 1, .3), (7, 1.08, -.03, .12, 0, .7), (9, 1.4, .0, .13, 2, .0))]
FLAKES += [((x, y, 22.262), (0, 0, 1), r, k, a) for x, y, r, k, a in (
    (12.95, 5.32, .15, 0, .1), (12.45, 5.02, .11, 1, .5), (13.35, 4.86, .13, 2, .3), (10.55, 5.42, .12, 3, .2), (9.55, 5.38, .13, 2, .7), (8.05, 5.36, .15, 1, .1), (7.55, 4.98, .12, 0, .4), (6.45, 5.30, .16, 3, .0), (6.15, 4.85, .10, 2, .6))]


def small(kind, x, z, y=0., yaw=0., s=1.):
    props.put(kind, x, z, yaw, y, s=s)
    props.put(kind + '_fir', x, z, yaw, y, s=s)
    SMALL.append((kind, x, y, z, yaw, s))


SMALL = []


def ring(kind, x, y, z, yaw, s=1.):
    props.put(kind, x, z, yaw, y, s=s)
    props.put(kind + '_fir', x, z, yaw, y, s=s)


def dress():
    """What comes on top of the everyday hall."""
    put, zone, size = props.put, props.zone, props.size
    props.TABLE.update(TABLE)
    SMALL.clear()
    r = random.Random(6)
    # ---- the tree by the lane
    zone('tree')
    x, z = TREE
    put('x_fir', x, z)
    put('x_trim', x, z)
    put('drum_b', x, z, 20)
    for k, dx, dz, yaw, s in (('gift_red', -.95, -.75, 12, 1.05), ('gift_kraft', -.42, -1.12, -24, 1.), ('gift_tall', .35, -1.05, 8, 1.), ('gift_kraft', -1.25, .1, 60, .8), ('gift_red', 1.05, -.55, -30, .8),
                              ('gift_kraft', .9, .95, 15, 1.1), ('gift_red', -.55, 1.15, 40, .95), ('gift_tall', .1, 1.3, 190, .9)):
        put(k, x + dx, z + dz, yaw, s=s)
    put('sack', x + 1.35, z + .25, -40)
    put('sled', x - 1.15, z + 1.5, 35)
    put('gift_red', x - 1.2, z + 1.42, 48, .27, s=.72)
    put('gift_kraft', x - .92, z + 1.72, 30, .27, s=.72)
    # ---- start view: a hat on the first letter, colour on the freight in front
    zone('far')
    put('santa_hat', -3.62, -10.37, 196, 8.86, roll=-13, s=2.35)
    y = .205 + 2 * (size('chest_long')[1] + .004)
    put('gift_red', -6.12, -10.12, 14, y, s=.95)
    put('gift_kraft', -5.66, -10.06, -20, y, s=.85)
    w, h, d = size('crate_b')
    put('bow', 7.3, -11.6 - w / 2 - .03, 180, .205 + h * 2 - .5, s=1.1)
    put('gift_kraft', 7.3, -11.6, 25, .205 + 2 * (h + .004), s=1.1)
    # ---- the gate end
    a = math.radians(158)
    ring('x_wreath', -8.2 + math.sin(a) * 3.43, 1.42, 34.2 + math.cos(a) * 3.43, 158, 1.5)
    put('shovel', 5.35, 41.5, 172, .0, pitch=11)
    zone('shop')
    a = math.radians(152)
    put('antlers', -6.75 + math.sin(a) * .42, 14.75 + math.cos(a) * .42, 152, size('forklift')[1] - .16)
    # ---- operations room
    zone('play')
    ring('x_advent', -10.68, .925, -.9, 20)
    small('x_tin', -13.25, 4.45, .785, 30, .92)
    put('candy_cane', -8.34, -.075, 80, .915, pitch=14)
    # ---- workshop
    zone('weapons')
    small('x_case', 13.66, -3.95, .92, 0)
    put('santa_hat', 13.6, -.5, -110, .985, roll=-8, s=1.32)
    put('candy_cane', 13.42, -3.775, 30, .93, pitch=15)
    put('x_plate', 13.42, -2.95, 0, .92)
    for i, (dx, dz) in enumerate(((-.05, -.04), (.045, -.05), (.0, .05), (.01, -.01))):
        put('cookie', 13.42 + dx, -2.95 + dz, i * 77, .928 + (.02 if i == 3 else 0))
    # ---- ready line
    zone('operators')
    f = .28
    put('santa_hat', 7.3, 13.17, 170, 2.40, roll=6, s=1.12)
    put('santa_coat', 8.22, 13.12, 180, 1.21)
    put('santa_boot', 8.62, 12.98, 188, f)
    put('santa_boot', 8.86, 13.02, 172, f)
    ring('x_wreath', 10.62, 2.72, 13.3, 180)
    put('gift_red', 5.62, 12.35, 200, f, s=.95)
    put('gift_kraft', 6.08, 12.62, 160, f)
    put('gift_kraft', 11.5, 12.72, 170, f, s=.8)
    put('gift_red', 11.62, 12.32, 205, f, s=.62)
    # ---- stores
    zone('shop')
    c = 1.082
    put('nutcracker', -10.4, 9.98, 78, c)
    put('lantern', -10.38, 12.15, 100, c, s=.8)
    put('gift_red', -10.4, 10.36, 60, c, s=.36)
    put('gift_kraft', -10.42, 11.72, 100, c, s=.4)
    # ---- lockers
    zone('profile')
    for i, dz in ((2, 0), (5, .02), (8, -.02)):
        put('stocking', -13.9, 21.2 + i * .625 + dz, 180 if i != 5 else 0, .93)
    put('santa_hat', -13.45, 27.93, 150, 1.05 + size('trophy')[1] * 1.15 - .1, roll=10, s=.68)
    put('gift_kraft', -11.84, 24.25, 70, .468, s=.62)
    put('gift_red', -11.86, 24.62, 110, .468, s=.55)
    small('x_case', -11.5, 27.66, .785, 40, .8)
    # ---- control room
    zone('settings')
    d = 3.942
    small('x_tin', 9.22, 22.66, d, 15)
    put('advent_house', 12.95, 22.62, 200, d)
    put('candy_cane', 7.86, 22.685, 60, d + .012, pitch=14)
    put('x_plate', 8.62, 22.98, 0, d)
    for i, (k, dx, dz) in enumerate((('gingerbread', -.045, 0), ('cookie', .05, -.03), ('cookie', .03, .055))):
        put(k, 8.62 + dx, 22.98 + dz, 160 + i * 40, d + .012, pitch=88 if k == 'gingerbread' else 0)
    # ---- cables and boughs that follow the hall
    zone('wire')
    put('x_wire', 0, 0)
    zone('load')
    put('x_wire_load', 0, 0)
    zone('leaf')
    put('x_green', 0, 0)
    return props.PUT


def lamps():
    """All little lamps, in the hall's metres: strings, the big tree, the small ones."""
    J = json.load(open(os.path.join(props.CACHE, 'x_lamps.json')))
    out = []
    for l in J['lamps']:
        p = np.array(l['at'])
        if l['on'] == 'tree':
            p = p + (TREE[0], 0, TREE[1])
        out.append(dict(l, at=p.tolist()))
    for kind, x, y, z, yaw, s in SMALL:
        a = math.radians(yaw)
        for l in J['small'][kind]:
            p = np.array(l['p']) * s
            q = (x + p[0] * math.cos(a) + p[2] * math.sin(a), y + p[1], z - p[0] * math.sin(a) + p[2] * math.cos(a))
            out.append(dict(at=list(q), size=.0052, colour=[1., .62, .27], on='hall', watt=.012))
    # flames of the lights in the wreath, and in the lantern
    return out
