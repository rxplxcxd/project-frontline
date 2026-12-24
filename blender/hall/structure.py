"""
The hall itself: Hall 04 of Port Meridian's logistics quarter, 30 m wide, 72 m long, 10 m to the eaves.

  z -30            the wall behind the camera of the title view
  z  -9            the travelling crane with the FRONTLINE plate; six direction signs hang from its hooks
  left, z -6..4    operations room      right, z -8..3    workshop
  left, z  7..17   stores               right, z  6..13   ready line (operators)
  left, z 20..28   lockers              right, z 22..30   control room, up on its steel legs
  z  42            the gate to the quay, half open
"""
import json
import math
import os

import numpy as np

from geo import bsec, csec, isec, lin, lsec
from prints import AT, SIGNS

HW, Z0, Z1, BAY = 15., -30., 42., 6.
FRAMES = [Z0 + BAY * i for i in range(13)]
CRANE_Z = -9.
C = {k: lin(v) for k, v in dict(frame='#4a5157', truss='#565e64', girt='#4f565b', sheet='#6f787d', roof='#8d959a', crane='#e05c14', dark='#1f2225', black='#101113', white='#e6e9ea',
                                 grey='#878e93', yellow='#d99a17', red='#a8231b', olive='#3f4636', blue='#2c3f55', brass='#a8803a', rail='#2b2e31').items()}
METAL = (.52, .53, .54, 0.)      # alpha 0: bare metal instead of paint
WORD = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib', 'wordmark.json')))
LAMPS = []        # kind, place, direction, power, colour, layer, size: build.py makes lights of them
SPOTS = {}        # places the game needs to know


def lamp(kind, at, to, watt, kelvin, layer, **k):
    LAMPS.append(dict(kind=kind, at=tuple(at), to=tuple(to), watt=watt, kelvin=kelvin, layer=layer, **k))


def stick(g, name, at, w, h, yaw=0., mat='print', turn=False, repeat=1., pitch=0.):
    """A print, facing -z at yaw 0. turn: lies sideways."""
    x0, y0, x1, y1 = AT[name]
    x1 = x0 + (x1 - x0) * repeat
    uv = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)] if not turn else [(x0, y1), (x0, y0), (x1, y0), (x1, y1)]
    with g.at(*at, yaw=yaw, pitch=pitch):
        return g.rect(mat, (-w / 2, -h / 2, 0), (w, 0, 0), (0, h, 0), (0, 0, -1), uv=uv)


# ---------------------------------------------------------------- shell
def shell(g):
    g.rect('floor', (-HW, 0, Z0), (2 * HW, 0, 0), (0, 0, Z1 - Z0), (0, 1, 0), dens=22)
    SPOTS['floor'] = [-HW, Z0, 2 * HW, Z1 - Z0]
    for s in (-1, 1):
        # precast slabs, two rows between the columns, a dark joint around each
        g.rect('steel', (s * (HW + .10), 0, Z0), (0, 0, Z1 - Z0), (0, 3, 0), (-s, 0, 0), col=C['black'])
        for a, b in zip(FRAMES, FRAMES[1:]):
            for y0, y1 in ((0, 1.5), (1.5, 3.)):
                g.box('wall', (s * HW, y0 + .008, a + .008), (s * (HW + .12), y1 - .008, b - .008), ch=.014, skip='Xy' if s > 0 else 'xy', dens=14)
        g.box('steel', (s * (HW - .02), 3.0, Z0), (s * (HW + .15), 3.05, Z1), ch=.004, skip='yX' if s > 0 else 'yx', col=C['girt'], dens=2.5)
        band = (6.55, 7.95) if s < 0 else None
        o, u = (s * (HW + .06), 0, Z0), (0, 0, Z1 - Z0)
        for y0, y1 in (((3.05, band[0]), (band[1], 10.44)) if band else ((3.05, 10.44),)):
            g.sheet('steel', (o[0], y0, Z0), u, (0, y1 - y0, 0), (-s, 0, 0), .3, .045, col=C['sheet'], dens=2.2)
        for y in (4.4, 6.35, 8.15, 9.7):
            g.beam('steel', csec(.18, .065), (s * (HW - .03), y, Z0), (s * (HW - .03), y, Z1), (1, 0, 0), col=C['girt'], dens=2.5)
        if band:
            g.rect('window', (o[0], band[0], Z0), u, (0, band[1] - band[0], 0), (-s, 0, 0), dens=2)
            for y in band:
                g.box('steel', (o[0] - .02, y - .03, Z0), (o[0] + .07, y + .03, Z1), skip='xzZ', col=C['frame'], dens=2.5)
            n = 48
            for i in range(n + 1):
                z = Z0 + (Z1 - Z0) * i / n
                g.box('steel', (o[0] - .02, band[0], z - .022), (o[0] + .055, band[1], z + .022), skip='xyY', col=C['frame'], dens=2.5)
            for z in FRAMES[:-1]:
                lamp('area', (-HW + .12, 7.25, z + 3), (0, 6.2, z + 3), 24, 8800, 0, size=(5.4, 1.2))
    # gable walls
    for z, s in ((Z0, 1), (Z1, -1)):
        gate = (-4.3, 4.3, 6.2) if s < 0 else (-3.4, 3.4, 5.0)
        for i in range(10):
            a, b = -HW + 3 * i, -HW + 3 * (i + 1)
            for y0, y1 in ((0, 1.5), (1.5, 3.)):
                for q0, q1 in ((a, min(b, gate[0])), (max(a, gate[1]), b)):
                    if q1 - q0 > .1:
                        g.box('wall', (q0 + .008, y0 + .008, z), (q1 - .008, y1 - .008, z - s * .12), ch=.014, skip='yz' if s > 0 else 'yZ', dens=12)
        g.sheet('steel', (-HW, 3.05, z - s * .06), (HW + gate[0], 0, 0), (0, gate[2] + .7 - 3.05, 0), (0, 0, s), .3, .045, col=C['sheet'], dens=2.2)
        g.sheet('steel', (gate[1], 3.05, z - s * .06), (HW - gate[1], 0, 0), (0, gate[2] + .7 - 3.05, 0), (0, 0, s), .3, .045, col=C['sheet'], dens=2.2)
        g.sheet('steel', (-HW, gate[2] + .7, z - s * .06), (2 * HW, 0, 0), (0, 12.5 - gate[2] - .7, 0), (0, 0, s), .3, .045, col=C['sheet'], dens=2.2)
        for y in (4.4, 6.0 if s > 0 else 7.2, 8.6, 10.2):
            for q0, q1 in (((-HW, HW),) if y > gate[2] else ((-HW, gate[0]), (gate[1], HW))):
                g.beam('steel', csec(.18, .065), (q0, y, z + s * .03), (q1, y, z + s * .03), (0, 0, 1), col=C['girt'], dens=2.5)
        for x in (-10, -5, 5, 10):
            g.beam('steel', isec(.28, .2, .01, .015), (x, 0, z + s * .22), (x, 11.6, z + s * .22), (0, 0, 1), col=C['frame'], dens=2.5)


def frames(g):
    eave, ridge = 10.28, 12.12
    top = lambda x: ridge - (ridge - eave) * abs(x) / 14.1
    for k, z in enumerate(FRAMES):
        for s in (-1, 1):
            x = s * 14.4
            g.beam('steel', isec(.5, .28, .014, .022), (x, .035, z), (x, 9.72, z), (1, 0, 0), col=C['frame'], dens=3)
            g.box('steel', (x - .37, 0, z - .25), (x + .37, .035, z + .25), ch=.004, skip='y', col=C['frame'])
            for dx in (-.3, .3):
                for dz in (-.18, .18):
                    g.drum('steel', (x + dx, .035, z + dz), (x + dx, .075, z + dz), .024, 6, METAL)
                    g.drum('steel', (x + dx, .075, z + dz), (x + dx, .10, z + dz), .012, 6, METAL)
            # hazard plates where trucks turn
            for yaw, at, w in ((90 * s, (x - s * .262, .72, z), .30), (0, (x, .72, z - .152), .50), (180, (x, .72, z + .152), .50)):
                stick(g, 'hazard', at, w, 1.3, yaw, turn=True, repeat=min(1., 1.3 / (w * 5.333)))
            for y in (7.0, 7.45):
                for dz in (-.075, .075):
                    g.box('steel', (x - .226, y - .008, z + dz - .064), (x + .226, y + .008, z + dz + .064), skip='xX', col=C['frame'])
            stick(g, f'bay{min(12, k + 1)}', (x - s * .254, 3.3, z), .27, .27, 90 * s)
        # lattice girder: chords and rods of paired angles, plates at the knots
        pair = lambda a, b, w=.075: [g.beam('steel', [(p, q + e) if e > 0 else (p, -q + e) for p, q in lsec(w, w, .008)], a, b, up, col=C['truss'], dens=2.2) for e in (.006, -.006)]
        up = (0, 1, 0)
        pair((-14.15, 9.55, z), (14.15, 9.55, z), .10)
        for s in (-1, 1):
            pair((s * 14.15, eave, z), (0, ridge, z), .10)
        up = (1, 0, 0)
        n = 6
        xs = [14.1 * i / n for i in range(n + 1)]
        for s in (-1, 1):
            for i, x in enumerate(xs):
                if i or s > 0:
                    pair((s * x, 9.56, z), (s * x, top(x) + .02, z), .06)
                if i < n:
                    a, b = (x, top(x)), (xs[i + 1], 9.6)
                    pair((s * a[0], a[1], z), (s * b[0], b[1], z), .06)
                for y, h in ((9.60, .26), (top(x) - .04, .24)):
                    if y > 9.7 and i == n:
                        continue
                    w = .34
                    g.box('steel', (s * x - w / 2, y - h / 2, z - .005), (s * x + w / 2, y + h / 2, z + .005), skip='xXyY', col=C['truss'])
    # purlins, and rods that keep the frames from leaning
    for s in (-1, 1):
        for i in range(10):
            x = .35 + i * 1.53
            y = top(x) + .16
            with g.at(s * x, y, 0, roll=-s * math.degrees(math.atan2(ridge - eave, 14.1))):
                g.beam('steel', csec(.2, .07), (0, 0, Z0), (0, 0, Z1), (0, 1, 0), col=C['truss'], dens=2.2)
        for z in (Z0, 6, Z1 - 6):
            for x0, x1 in ((.35, 7), (7, 14.1)):
                g.tube('steel', [(s * x0, top(x0) + .02, z), (s * x1, top(x1) + .02, z + 6)], .012, 6, C['truss'])
                g.tube('steel', [(s * x1, top(x1) + .02, z), (s * x0, top(x0) + .02, z + 6)], .012, 6, C['truss'])
            g.tube('steel', [(s * 14.55, .4, z + .2), (s * 14.55, 9.4, z + 5.8)], .016, 6, C['frame'])
            g.tube('steel', [(s * 14.55, 9.4, z + .2), (s * 14.55, .4, z + 5.8)], .016, 6, C['frame'])
        for x in (4.7, 9.4):
            g.beam('steel', bsec(.07, .07), (s * x, 9.5, Z0), (s * x, 9.5, Z1), (0, 1, 0), col=C['truss'], dens=2.2)


def roof(g):
    eave, ridge, rise = 10.42, 12.4, 12.4 - 10.42
    L = math.hypot(HW, rise)
    for s in (-1, 1):
        out = (-s * rise / L * -1, -HW / L, 0)
        out = (s * -rise / L, -HW / L, 0)
        e = np.array((s * HW, eave, Z0))
        w = np.array((-s * HW, rise, 0))
        gaps = [(BAY * i + 3 - .75, BAY * i + 3 + .75) for i in range(12)]
        g.sheet('steel', e, (0, 0, Z1 - Z0), w * .13, out, .3, .045, col=C['roof'], dens=1.6)
        g.sheet('steel', e + w * .13, (0, 0, Z1 - Z0), w * .75, out, .3, .045, col=C['roof'], dens=1.6, gaps=gaps)
        g.sheet('steel', e + w * .88, (0, 0, Z1 - Z0), w * .12, out, .3, .045, col=C['roof'], dens=1.6)
        for a, b in gaps:
            g.sheet('skylight', e + w * .13 + np.array((0, 0, a)), (0, 0, b - a), w * .75, out, .3, .045, dens=1.6)
            m = e + w * .5 + np.array((0, 0, (a + b) / 2))
            lamp('area', m + np.array(out) * .16, m + np.array(out) * 3, 19, 9200, 0, size=(1.4, L * .74), along=(0, 0, 1))
    g.box('steel', (-.3, ridge - .1, Z0), (.3, ridge, Z1), skip='YzZ', col=C['roof'], dens=1.6)


def runway(g):
    for s in (-1, 1):
        x = s * 13.55
        for z in FRAMES:
            g.beam('steel', isec(.36, .2, .012, .018), (s * 14.16, 7.16, z), (s * 13.25, 7.16, z), (0, 1, 0), col=C['frame'], caps=False)
            g.box('steel', (s * 13.25, 6.98, z - .1), (s * 13.24, 7.34, z + .1), col=C['frame'])
            g.beam('steel', bsec(.09, .06, .004), (s * 14.2, 6.45, z), (s * 13.5, 7.0, z), (0, 1, 0), col=C['frame'])
        g.beam('steel', isec(.58, .3, .012, .022), (x, 7.64, Z0), (x, 7.64, Z1), (0, 1, 0), col=C['frame'], dens=3)
        for z in np.arange(Z0 + 1.5, Z1, 1.5):
            for d in (-1, 1):
                g.box('steel', (x + d * .008, 7.375, z - .006), (x + d * .145, 7.905, z + .006), skip='yY', col=C['frame'])
        g.beam('steel', [(-.035, 0), (.035, 0), (.035, .012), (.012, .02), (.012, .055), (.03, .06), (.03, .08), (-.03, .08), (-.03, .06), (-.012, .055), (-.012, .02), (-.035, .012)], (x, 7.93, Z0), (x, 7.93, Z1), (1, 0, 0) if False else (-1, 0, 0), col=(.36, .33, .31, 0.), dens=2)
        for z in (Z0 + .5, Z1 - .5):
            g.box('steel', (x - .12, 7.93, z - .15), (x + .12, 8.45, z + .15), ch=.01, skip='y', col=C['crane'])
    # the power rail with its yellow cover
    g.box('steel', (13.05, 7.75, Z0), (13.12, 7.83, Z1), ch=.006, skip='zZ', col=C['yellow'], dens=2)


def crane(g):
    """Double girder crane. Its hoists stand over the direction signs."""
    z = CRANE_Z
    o = C['crane']
    with g.within('crane'):
        for z0, z1 in ((z - 1.0, z - .5), (z + .5, z + 1.0)):
            g.box('steel', (-13.1, 7.72, z0), (13.1, 8.82, z1), ch=.012, col=o, dens=9)
            for y in (7.72, 8.82):
                g.box('steel', (-13.1, y - .012, z0 - .03), (13.1, y + .012, z1 + .03), col=o, dens=4)
            for i in range(25):
                x = -12.6 + i * 1.05
                g.box('steel', (x - .005, 7.735, z0 - .016), (x + .005, 8.805, z0), skip='Z', col=o)
        for s in (-1, 1):
            x = s * 13.55
            g.box('steel', (x - .19, 8.05, z - 2.1), (x + .19, 8.55, z + 2.1), ch=.02, col=o, dens=8)
            g.box('steel', (s * 13.0, 7.78, z - 1.15), (s * 13.5, 8.75, z + 1.15), ch=.02, col=o)
            for d in (-1.6, 1.6):
                g.drum('steel', (x - .06, 8.19, z + d), (x + .06, 8.19, z + d), .18, 20, METAL)
                g.drum('steel', (x - s * .2, 8.25, z + d), (x - s * .56, 8.25, z + d), .13, 16, C['grey'])
                g.box('steel', (x - s * .2, 8.12, z + d - .16), (x - s * .3, 8.42, z + d + .16), ch=.02, col=C['grey'])
            for d in (-1, 1):
                g.drum('rubber', (x, 8.3, z + d * 2.1), (x, 8.3, z + d * 2.26), .09, 14, C['black'])
            stick(g, 'hazard', (x - s * .192, 8.3, z), 1.4, .30, 90 * s, repeat=.9)
        # rail on the girders, two hoists
        for d in (-.75, .75):
            g.box('steel', (-12.6, 8.832, z + d - .03), (12.6, 8.89, z + d + .03), ch=.008, skip='y', col=METAL, dens=3)
        for x in (-5., 5.):
            for d in (-.75, .75):
                g.box('steel', (x - .95, 8.93, z + d - .09), (x + .95, 9.12, z + d + .09), ch=.01, col=o)
                for e in (-.7, .7):
                    g.drum('steel', (x + e, 8.99, z + d - .05), (x + e, 8.99, z + d + .05), .1, 16, METAL)
            for e in (-.8, .8):
                g.box('steel', (x + e - .07, 8.96, z - .8), (x + e + .07, 9.1, z + .8), ch=.008, col=o)
            g.drum('steel', (x - .62, 9.24, z), (x + .42, 9.24, z), .23, 24, C['grey'])
            for i in range(9):
                g.drum('steel', (x - .56 + i * .11, 9.24, z), (x - .53 + i * .11, 9.24, z), .245, 24, METAL)
            g.box('steel', (x + .42, 8.98, z - .3), (x + .86, 9.5, z + .3), ch=.03, col=o)
            g.drum('steel', (x + .86, 9.22, z), (x + 1.24, 9.22, z), .17, 18, C['grey'])
            g.box('steel', (x - .9, 9.02, z - .26), (x - .64, 9.44, z + .26), ch=.02, col=C['grey'])
        # cables in loops along the girder
        for i in range(14):
            x0, x1 = -12.4 + i * .52, -12.4 + (i + 1) * .52
            pts = [(x0 + (x1 - x0) * t, 7.62 - .34 * math.sin(math.pi * t), z + 1.12) for t in np.linspace(0, 1, 7)]
            g.tube('rubber', pts, .012, 6, C['black'])
            g.box('steel', (x0 - .03, 7.62, z + 1.08), (x0 + .03, 7.72, z + 1.16), col=C['grey'])
        g.tube('steel', [(-13, 7.74, z + 1.12), (13, 7.74, z + 1.12)], .02, 6, C['grey'])
        for x in (-10.6, 10.6):
            stick(g, 'swl', (x, 8.27, z - 1.018), 1.7, .425)
    SPOTS['crane'] = [0, 8.2, z]


def plate(g):
    """FRONTLINE: letters of enamelled steel on a dark plate with cut corners, lit from behind and by four sign lamps."""
    z = CRANE_Z - 1.18
    h, y0 = .79, 8.19           # height of the letters, their foot
    with g.within('plate'):
        w, lo, hi, c = 5.62, 7.66, 9.34, .34
        out = [(-w, lo), (w - c, lo), (w, lo + c), (w, hi), (-w + c, hi), (-w, hi - c)]
        g.solid('steel', out, z, z + .05, col=(*lin('#17191c'), .9), back=True, dens=16)
        # its rim
        for a, b in zip(out, out[1:] + out[:1]):
            g.beam('steel', bsec(.05, .07, .006), (*a, z + .01), (*b, z + .01), (0, 0, 1), col=C['dark'], dens=4)
        for x in (-4.6, -1.6, 1.6, 4.6):
            for y in (7.95, 8.65):
                g.box('steel', (x - .05, y - .03, z + .05), (x + .05, y + .03, z + .2), col=C['dark'])
        f = lambda lp: [(x * h + .1, y * h + y0) for x, y in lp]
        for i, lp in enumerate(WORD['letters']):
            holes = [f(q) for q in WORD['holes'] if min(a for a, _ in lp) < min(a for a, _ in q) and max(a for a, _ in lp) > max(a for a, _ in q)]
            g.solid('steel', f(lp), z - .10, z - .035, col=(*C['white'], .97), edge=C['white'], holes=holes, dens=14)
        for lp in WORD['accents']:
            g.solid('steel', f(lp), z - .09, z - .035, col=(*lin('#ff6a10'), .97), dens=14)
        SPOTS['plate'] = [-w, lo, w, hi, z - .1]
        # sign lamps on arms
        for x in (-4.5, -1.5, 1.5, 4.5):
            g.tube('steel', [(x, hi - .02, z), (x, hi + .16, z - .12), (x, hi + .2, z - .5), (x, hi + .14, z - .78)], .016, 8, C['dark'])
            with g.at(x, hi + .1, z - .82, pitch=38):
                g.lathe('steel', [(.03, .12), (.05, .1), (.13, -.03), (.135, -.05)][::-1], 16, C['dark'])
                g.lathe('glow', [(.0, -.03), (.12, -.032)], 16, (1., .86, .66))
            lamp('spot', (x, hi + .06, z - .86), (x * 1.0, 7.9, z), 46, 3900, 1, angle=112, blend=.8, size=.06)


def load(g):
    """What hangs on the hooks: a beam and the six signs. It can be lifted out of the picture."""
    z = CRANE_Z
    beam = 4.98
    with g.within('load'):
        for x in (-5., 5.):
            for dx in (-.09, .09):
                for dz in (-.06, .06):
                    g.tube('steel', [(x + dx, 9.1, z + dz), (x + dx, 6.62, z + dz)], .0085, 6, (.3, .3, .31, 0.))
            g.box('steel', (x - .2, 6.2, z - .13), (x + .2, 6.66, z + .13), ch=.03, col=C['crane'])
            stick(g, 'hazard', (x, 6.43, z - .132), .34, .3, repeat=.25)
            g.drum('steel', (x - .235, 6.5, z), (x + .235, 6.5, z), .05, 12, METAL)
            hook = [(x, 6.2, z)] + [(x + .11 * math.sin(a), 6.02 - .11 * math.cos(a) + .0, z) for a in np.linspace(math.pi, math.pi * 2.65, 9)]
            g.tube('steel', hook, .032, 8, (.32, .3, .28, 0.))
            for d in (-1.55, 1.55):
                g.tube('steel', [(x, 5.93, z), (x + d, beam + .19, z)], .013, 6, METAL)
                g.box('steel', (x + d - .05, beam + .12, z - .014), (x + d + .05, beam + .24, z + .014), ch=.01, col=C['crane'])
        g.box('steel', (-9.75, beam - .13, z - .13), (9.75, beam + .13, z + .13), ch=.012, col=C['crane'], dens=6)
        for x in (-9.3, 9.3):
            stick(g, 'hazard', (x, beam, z - .132), .86, .25, repeat=.62)
        stick(g, 'swl', (0, beam, z - .132), .92, .23)
        w, hh, step = 2.98, .908, 3.24
        for i, (key, *_rest) in enumerate(SIGNS):
            x = (i - 2.5) * step
            y1 = beam - .42
            y0 = y1 - hh
            SPOTS.setdefault('signs', {})[key] = [x - w / 2, y0, x + w / 2, y1, z - .042]
            g.box('steel', (x - w / 2, y0, z - .035), (x + w / 2, y1, z + .035), ch=.006, skip='z', col=C['dark'], dens=8)
            stick(g, 'sign_' + key, (x, (y0 + y1) / 2, z - .036), w - .05, hh - .05)
            for a, b, c_, d in ((x - w / 2, y0, x + w / 2, y0 + .025), (x - w / 2, y1 - .025, x + w / 2, y1), (x - w / 2, y0, x - w / 2 + .025, y1), (x + w / 2 - .025, y0, x + w / 2, y1)):
                g.box('steel', (a, b, z - .05), (c_, d, z - .03), ch=.003, col=(.42, .43, .44, 0.))
            for d in (-1.2, 1.2):
                g.tube('steel', [(x + d, y1, z), (x + d, beam - .12, z)], .011, 8, METAL)
                g.box('steel', (x + d - .04, y1 - .02, z - .05), (x + d + .04, y1 + .05, z + .05), ch=.005, col=C['dark'])
            # a slim lamp bar in front of the upper edge
            for d in (-1.1, 1.1):
                g.box('steel', (x + d - .012, y1 + .01, z - .34), (x + d + .012, y1 + .03, z - .03), col=C['dark'])
            with g.at(x, y1 + .02, z - .34, pitch=-28):
                g.box('steel', (-1.3, -.022, -.04), (1.3, .022, .04), ch=.005, col=C['dark'])
                g.rect('glow', (-1.26, -.024, -.026), (2.52, 0, 0), (0, 0, .052), (0, -1, 0), col=(1., .9, .76))
            lamp('area', (x, y1 - .015, z - .33), (x, y0 + .25, z + .16), 11, 4000, 1, size=(2.5, .05), flat=True)


def gate(g):
    """The gate to the quay, open by two and a half metres, and what lies in front of it."""
    x0, x1, h, up = -4.3, 4.3, 6.2, 2.55
    z = Z1 - .02
    for s in (-1, 1):
        g.beam('steel', csec(.2, .12, .01, .03), (s * 4.42, 0, z - .1), (s * 4.42, h + .1, z - .1), (0, 0, 1), col=C['frame'], dens=4)
        stick(g, 'hazard', (s * 4.42, .75, z - .235), .2, 1.4, turn=True, repeat=1.)
    g.sheet('shutter', (x0 - .06, up, z - .1), (0, h - up, 0), (x1 - x0 + .12, 0, 0), (0, 0, -1), .1, .018, col=lin('#7d8589'), dens=3)
    g.box('steel', (x0, up - .1, z - .14), (x1, up + .02, z - .07), ch=.006, col=C['yellow'])
    stick(g, 'hazard', (-2.15, up - .04, z - .142), 4.2, .1, repeat=1.)
    stick(g, 'hazard', (2.15, up - .04, z - .142), 4.2, .1, repeat=1.)
    g.box('rubber', (x0, up - .16, z - .12), (x1, up - .1, z - .09), col=C['black'])
    g.box('steel', (x0 - .3, h, z - .75), (x1 + .3, h + .72, z), ch=.03, col=C['frame'], dens=4)
    g.drum('steel', (x1 + .3, h + .36, z - .4), (x1 + .8, h + .36, z - .4), .16, 16, C['grey'])
    stick(g, 'stencil', (0, h + .36, z - .755), 1.9, .62)
    # the quay outside: wet asphalt into the mist
    g.rect('asphalt', (-26, -.02, Z1 - .1), (52, 0, 0), (0, 0, 40), (0, 1, 0), dens=1.5)
    g.rect('mist', (-30, -.1, Z1 + 38), (60, 0, 0), (0, 16, 0), (0, 0, -1), uv=[(0, 0), (1, 0), (1, 1), (0, 1)])
    lamp('area', (0, 7.5, Z1 + 9), (0, .5, Z1 - 3), 900, 8800, 0, size=(12, 5))
    # a small door beside it
    g.box('steel', (6.1, 0, z - .06), (7.2, 2.15, z), ch=.006, col=lin('#39424a'))
    g.box('steel', (6.0, 0, z - .1), (6.1, 2.25, z), col=C['dark'])
    g.box('steel', (7.2, 0, z - .1), (7.3, 2.25, z), col=C['dark'])
    g.box('steel', (6.0, 2.15, z - .1), (7.3, 2.25, z), col=C['dark'])
    stick(g, 'exit', (6.65, 2.5, z - .13), .5, .25, mat='lit')
    # the closed gate in the other gable
    zz = Z0 + .02
    g.sheet('shutter', (-3.45, 0, zz + .1), (0, 5.0, 0), (6.9, 0, 0), (0, 0, 1), .1, .018, col=lin('#7d8589'), dens=3)
    for s in (-1, 1):
        g.beam('steel', csec(.2, .12, .01, .03), (s * 3.5, 0, zz + .1), (s * 3.5, 5.1, zz + .1), (0, 0, 1), col=C['frame'], dens=4)
    g.box('steel', (-3.7, 5.0, zz), (3.7, 5.65, zz + .7), ch=.03, col=C['frame'], dens=4)


def highbay(g, x, z, y=8.75, watt=230, kelvin=4300, layer=1):
    """A lamp under the roof."""
    with g.at(x, y, z):
        g.lathe('steel', [(.27, 0), (.262, .02), (.20, .13), (.11, .24), (.085, .26), (.085, .42), (.06, .45), (.02, .46)], 20, lin('#30353a'))
        g.lathe('steel', [(.02, .235), (.10, .225), (.19, .125), (.258, .012), (.27, 0)], 20, (*lin('#d9dcdc'), .5))
        g.lathe('glow' if watt else 'steel', [(.0, .10), (.175, .10)], 20, (1., .93, .82) if watt else (.5, .5, .48))
        g.tube('rubber', [(0, .45, 0), (0, 9.5 - y, 0)], .008, 6, C['black'])
        g.tube('steel', [(.0, .44, 0), (.05, .55, 0), (.0, .66, 0)], .006, 6, METAL)
    if watt:
        lamp('spot', (x, y + .06, z), (x, 0, z), watt, kelvin, layer, angle=104, blend=.6, size=.17)


def lamps(g):
    # every second pair is lit: pools of light with dusk between them
    for z, w in ((-21, 0), (-15, 60), (-3, 130), (3, 150), (9, 150), (15, 150), (21, 130), (27, 140), (33, 240), (39, 200)):
        for x in (-4.7, 4.7):
            highbay(g, x, z, watt=w)


def booth(g):
    """The control room."""
    x0, x1, z0, z1, f, r = 5.7, 14.1, 22.2, 29.8, 3.2, 5.95
    fr, pan = C['frame'], lin('#59626a')
    for x in (x0 + .1, x1 - .1):
        for z in (z0 + .1, (z0 + z1) / 2, z1 - .1):
            g.beam('steel', bsec(.16, .16, .01), (x, .02, z), (x, f - .3, z), (1, 0, 0), col=fr, dens=5)
            g.box('steel', (x - .16, 0, z - .16), (x + .16, .02, z + .16), col=fr)
    for z in (z0 + .1, (z0 + z1) / 2, z1 - .1):
        g.beam('steel', isec(.28, .15, .01, .014), (x0, f - .16, z), (x1, f - .16, z), (0, 1, 0), col=fr, dens=5, caps=True)
    for x in (x0 + .1, x1 - .1):
        g.beam('steel', isec(.28, .15, .01, .014), (x, f - .16, z0), (x, f - .16, z1), (0, 1, 0), col=fr, dens=5)
    g.box('steel', (x0, f - .02, z0), (x1, f, z1), skip='Y', col=C['dark'], dens=4)
    g.rect('deck', (x0, f + .001, z0), (x1 - x0, 0, 0), (0, 0, z1 - z0), (0, 1, 0), dens=16)
    # parapet, posts, panes
    for a, b in (((x0, z0), (x1, z0)), ((x0, z0), (x0, z1 - 1.5))):
        dx, dz = b[0] - a[0], b[1] - a[1]
        n = 6 if dx else 4
        if dx:
            g.box('steel', (x0, f, z0), (x1, f + .78, z0 + .06), ch=.006, col=pan, dens=10)
            g.box('steel', (x0, f + .78, z0 - .03), (x1, f + .84, z0 + .1), ch=.008, col=fr, dens=6)
        else:
            g.box('steel', (x0, f, z0), (x0 + .06, f + .78, z1 - 1.5), ch=.006, col=pan, dens=10)
            g.box('steel', (x0 - .03, f + .78, z0), (x0 + .1, f + .84, z1 - 1.5), ch=.008, col=fr, dens=6)
        for i in range(n + 1):
            if dz and i in (2, 3):
                continue
            x, z = a[0] + dx * i / n, a[1] + dz * i / n
            g.box('steel', (x - (.03 if dx else 0), f + .84, z - (0 if dx else .03)), (x + (.03 if dx else .06), r - .12, z + (.06 if dx else .03)), ch=.004, col=fr, dens=6)
    g.rect('glass', (x0, f + .84, z0 + .03), (x1 - x0, 0, 0), (0, r - .96 - f, 0), (0, 0, -1))
    # the side windows are slid open, one leaf behind the other: that is where the menu camera comes in
    w = (z1 - 1.5 - z0) / 4
    for x, z in ((x0 + .03, z0), (x0 + .07, z0 + .08)):
        g.rect('glass', (x, f + .84, z), (0, 0, w), (0, r - .96 - f, 0), (-1, 0, 0))
    for z in (z0 + .1, z0 + .06 + w):
        g.box('steel', (x0 + .055, f + .86, z - .02), (x0 + .085, r - .14, z + .02), ch=.004, col=fr, dens=6)
    # back and roof
    g.box('steel', (x0, f, z1 - .06), (x1, r - .1, z1), ch=.006, col=pan, dens=10)
    g.box('steel', (x1 - .06, f, z0), (x1, r - .1, z1), ch=.006, col=pan, dens=10)
    g.box('steel', (x0 - .15, r - .12, z0 - .15), (x1, r + .06, z1 + .1), ch=.02, col=C['dark'], dens=5)
    for x in (7.6, 10., 12.4):
        g.box('steel', (x - .08, r - .17, z0 + 1.2), (x + .08, r - .12, z1 - 1.2), ch=.006, col=lin('#c9cdce'))
        g.rect('glow', (x - .06, r - .172, z0 + 1.25), (.12, 0, 0), (0, 0, z1 - z0 - 2.5), (0, -1, 0), col=(1., .84, .62))
        lamp('area', (x, r - .2, (z0 + z1) / 2), (x, 0, (z0 + z1) / 2), 46, 3900, 1, size=(.12, 5.0))
    # stairs
    n, zf, zb = 16, 34.6, 29.9
    for i in range(n):
        y, z = f * (i + 1) / n, zf - (zf - zb) * i / n
        g.box('deck', (4.55, y - .03, z - .3), (5.55, y, z), col=None, dens=6)
    for x in (4.52, 5.58):
        g.beam('steel', csec(.22, .06), (x, -.02, zf + .1), (x, f - .05, zb - .12), (0, 1, 0), col=C['frame'], dens=4)
    g.box('deck', (4.5, f - .04, z1 - 1.55), (5.72, f, zb + .02), dens=8)
    for x in (4.5,):
        pts = [(x, .95, zf), (x, f + .95, zb), (x, f + .95, z1 - 1.5)]
        g.tube('steel', pts, .021, 10, C['yellow'])
        for i in range(0, n + 1, 4):
            y, z = f * i / n, zf - (zf - zb) * i / n
            g.tube('steel', [(x, y, z), (x, y + .95, z)], .018, 8, C['yellow'])
        g.tube('steel', [(x, f, z1 - 1.5), (x, f + .95, z1 - 1.5)], .018, 8, C['yellow'])
    # the desk along the front pane
    g.box('steel', (6.6, f + .70, z0 + .16), (13.4, f + .74, z0 + 1.0), ch=.006, col=lin('#33383d'), dens=24)
    for x in (6.65, 9.0, 11.2, 13.35):
        g.box('steel', (x - .02, f, z0 + .2), (x + .02, f + .70, z0 + .95), col=C['dark'], dens=8)
    with g.at(0, f + .74, z0 + .2, pitch=0):
        for i, x in enumerate((7.3, 8.5, 11.0, 12.2)):
            with g.at(x, .0, .12, pitch=-12):
                g.box('steel', (-.5, .06, -.03), (.5, .66, .01), ch=.008, col=C['black'], dens=16)
                g.rect('screen', (.48, .08, .0105), (-.96, 0, 0), (0, .56, 0), (0, 0, 1), uv=[(AT['screen_b' if i % 2 else 'screen_a'][k], AT['screen_b' if i % 2 else 'screen_a'][j]) for k, j in ((0, 1), (2, 1), (2, 3), (0, 3))])
            g.box('steel', (x - .12, 0, .02), (x + .12, .02, .24), ch=.004, col=C['black'])
            g.box('steel', (x - .03, .02, .1), (x + .03, .2, .13), col=C['black'])
    SPOTS['booth'] = [x0, f, z0, x1, r, z1]


def ready(g):
    """The ready line: where the operators stand."""
    x0, x1, z0, z1, h, c = 5.0, 13.2, 6.8, 13.4, .28, .9
    out = [(x0 + c, z0), (x1, z0), (x1, z1), (x0, z1), (x0, z0 + c)]
    g.patch('deck', [(x0 + c, h, z0), (x1, h, z0), (x1, h, z0 + c), (x0, h, z0 + c)], (0, 1, 0), dens=24)
    g.patch('deck', [(x0, h, z0 + c), (x1, h, z0 + c), (x1, h, z1), (x0, h, z1)], (0, 1, 0), dens=24)
    for (a, b), (p, q) in zip(out, out[1:] + out[:1]):
        L = math.hypot(p - a, q - b)
        yaw = math.degrees(math.atan2(-(q - b), p - a))
        with g.at((a + p) / 2, 0, (b + q) / 2, yaw=yaw):
            g.box('steel', (-L / 2, .04, -.02), (L / 2, h + .012, .03), ch=.006, col=C['dark'], dens=10)
            for i in range(max(1, int(L / 1.4))):
                w = L / max(1, int(L / 1.4))
                stick(g, 'hazard', (-L / 2 + w * (i + .5), h - .07, -.022), w - .02, .1, repeat=min(1, w / .54 * .5))
            g.rect('glow', (-L / 2, .035, -.0), (L, 0, 0), (0, 0, .012), (0, -1, 0), col=(1., .62, .3))
    # the wall behind them: steel frames with sheet, a rail for gear
    for i in range(4):
        a = 5.2 + i * 2.0
        g.box('steel', (a, h, z1 - .03), (a + 1.96, 3.1, z1), ch=.006, col=(*lin('#2b3035'), .86), dens=16)
        for x in (a, a + 1.96):
            g.box('steel', (x - .03, h, z1 - .09), (x + .03, 3.16, z1 + .03), ch=.005, col=C['frame'], dens=8)
        g.box('steel', (a, 3.1, z1 - .09), (a + 1.96, 3.16, z1 + .03), ch=.005, col=C['frame'], dens=8)
        g.tube('steel', [(a + .08, 2.28, z1 - .16), (a + 1.88, 2.28, z1 - .16)], .014, 8, METAL)
        for x in (a + .1, a + 1.86):
            g.box('steel', (x - .012, 2.26, z1 - .17), (x + .012, 2.30, z1 - .03), col=METAL)
    # a lamp truss above the front edge
    for y, z in ((4.45, 7.2), (4.45, 7.5), (4.71, 7.35)):
        g.tube('steel', [(4.6, y, z), (13.6, y, z)], .024, 8, (.45, .46, .47, 0.))
    for i in range(20):
        x = 4.6 + i * .45
        for a, b in (((4.45, 7.2), (4.71, 7.35)), ((4.45, 7.5), (4.71, 7.35)), ((4.45, 7.2), (4.45, 7.5))):
            g.tube('steel', [(x, *a), (x + .45, *b)], .009, 6, (.45, .46, .47, 0.))
    for x in (5.4, 12.8):
        g.tube('rubber', [(x, 4.7, 7.35), (x, 9.5, 7.35)], .007, 6, C['black'])
    for i, x in enumerate((6.2, 8.2, 10.2, 12.2)):
        with g.at(x, 4.28, 7.35, pitch=-58):
            g.drum('steel', (0, 0, -.16), (0, 0, .13), .1, 16, C['black'])
            g.lathe('steel', [(.1, 0), (.1, .01)], 12, C['black'])
            g.solid('glow', [(.085 * math.cos(a), .085 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 17)[:-1]], .131, .132, col=(1., .87, .7), back=True)
        g.box('steel', (x - .02, 4.3, 7.3), (x + .02, 4.46, 7.34), col=C['black'])
        lamp('spot', (x, 4.22, 7.43), (9.2 + (x - 9.2) * .55, .9, 9.9), 64, 4300, 1, angle=50, blend=.8, size=.09)
    for x in (6.6, 11.8):
        lamp('area', (x, 3.6, 13.0), (x, .6, 11.2), 30, 5600, 1, size=(1.6, .08))
        g.box('steel', (x - .82, 3.52, 13.02), (x + .82, 3.6, 13.1), ch=.006, col=C['dark'])
        g.rect('glow', (x - .78, 3.519, 13.03), (1.56, 0, 0), (0, 0, .05), (0, -1, 0), col=(.86, .93, 1.))
    SPOTS['ready'] = [9.1, h, 9.9]


def bench(g, x0, z0, x1, z1, h=.92, top='wood', shelf=True, drawers=0):
    """A work bench of square tube with a thick top."""
    g.box(top, (x0, h - .05, z0), (x1, h, z1), ch=.006, dens=60 if top == 'wood' else 24, uvturn=(z1 - z0) > (x1 - x0))
    for x in (x0 + .06, x1 - .06):
        for z in (z0 + .08, z1 - .08):
            g.beam('steel', bsec(.06, .06, .005), (x, .01, z), (x, h - .05, z), (1, 0, 0), col=C['blue'], dens=10)
            g.box('steel', (x - .05, 0, z - .05), (x + .05, .012, z + .05), col=C['blue'])
    for x in (x0 + .06, x1 - .06):
        g.beam('steel', bsec(.05, .04, .004), (x, h - .1, z0 + .08), (x, h - .1, z1 - .08), (0, 1, 0), col=C['blue'], dens=8)
        g.beam('steel', bsec(.05, .04, .004), (x, .2, z0 + .08), (x, .2, z1 - .08), (0, 1, 0), col=C['blue'], dens=8)
    for z in (z0 + .08, z1 - .08):
        g.beam('steel', bsec(.05, .04, .004), (x0 + .06, h - .1, z), (x1 - .06, h - .1, z), (0, 1, 0), col=C['blue'], dens=8)
        g.beam('steel', bsec(.05, .04, .004), (x0 + .06, .2, z), (x1 - .06, .2, z), (0, 1, 0), col=C['blue'], dens=8)
    if shelf:
        g.box('steel', (x0 + .04, .225, z0 + .06), (x1 - .04, .24, z1 - .06), ch=.003, col=C['grey'], dens=20)


def workshop(g):
    # the bench the weapon lies on
    bench(g, 10.55, -4.35, 11.5, -.3)
    # rests with soft forks
    for z in (-2.56, -1.84):
        g.box('steel', (10.86, .92, z - .05), (11.06, .932, z + .05), ch=.003, col=C['dark'], dens=60)
        g.box('steel', (10.95, .932, z - .012), (10.97, 1.11, z + .012), ch=.003, col=C['dark'], dens=60)
        g.beam('rubber', [(-.035, 0), (.035, 0), (.035, .045), (.022, .045), (.013, .014), (-.013, .014), (-.022, .045), (-.035, .045)][::-1], (10.96, 1.105, z - .014), (10.96, 1.105, z + .014), (1, 0, 0), col=C['black'], caps=False, dens=60)
    # bench and pegboard along the wall
    bench(g, 13.1, -7.2, 13.95, -.3)
    x = 13.98
    g.box('steel', (x, 1.12, -7.1), (x + .03, 2.62, -.4), ch=.004, col=(*lin('#46525b'), .8), dens=24)
    g.box('steel', (x - .02, 2.62, -7.14), (x + .05, 2.66, -.36), ch=.004, col=C['dark'])
    g.box('steel', (13.5, 2.86, -6.9), (13.62, 2.92, -.6), ch=.006, col=C['dark'])
    g.rect('glow', (13.51, 2.858, -6.85), (.1, 0, 0), (0, 0, 6.2), (0, -1, 0), col=(1., .93, .8))
    lamp('area', (13.56, 2.83, -3.75), (13.7, 0, -3.75), 34, 4700, 1, size=(.1, 6.2), along=(1, 0, 0))
    for z in (-6.4, -1.1):
        g.tube('steel', [(13.56, 2.92, z), (13.56, 3.3, z), (14.9, 3.3, z)], .014, 8, C['dark'])
    # a lamp over the bench
    with g.at(10.9, 2.75, -2.2):
        g.lathe('steel', [(.30, 0), (.29, .03), (.20, .13), (.08, .2), (.05, .22), (.045, .3), (.01, .31)], 24, lin('#26343a'))
        g.lathe('steel', [(.045, .195), (.19, .122), (.286, .026), (.30, 0)], 24, (*lin('#e4e6e4'), .6))
        g.lathe('glow', [(0, .06), (.06, .075), (.07, .12)], 16, (1., .85, .62))
        g.tube('rubber', [(0, .3, 0), (0, 6.75, 0)], .006, 6, C['black'])
    lamp('spot', (10.9, 2.78, -2.2), (10.9, 0, -2.2), 22, 4300, 1, angle=126, blend=.5, size=.07)
    SPOTS['weapon'] = [10.96, 1.16, -2.2]


def operations(g):
    """The operations room: a table with the plan of the chosen map, screens behind it."""
    x0, x1, z0, z1 = -11.0, -8.2, -2.2, .2
    g.box('steel', (x0, .84, z0), (x1, .9, z1), ch=.008, col=lin('#2f3439'), dens=40)
    m = .16
    g.rect('plan', (x0 + m, .902, z0 + m), (x1 - x0 - 2 * m, 0, 0), (0, 0, z1 - z0 - 2 * m), (0, 1, 0), dens=60, uv=[(0, 0), (1, 0), (1, 1), (0, 1)])
    for a, b in (((x0 + .02, z0 + .02), (x1 - .02, z0 + .05)), ((x0 + .02, z1 - .05), (x1 - .02, z1 - .02)), ((x0 + .02, z0 + .05), (x0 + .05, z1 - .05)), ((x1 - .05, z0 + .05), (x1 - .02, z1 - .05))):
        g.box('steel', (a[0], .9, a[1]), (b[0], .925, b[1]), ch=.004, col=(.45, .46, .47, 0.), dens=30)
    for x in (x0 + .1, x1 - .1):
        for z in (z0 + .1, z1 - .1):
            g.beam('steel', bsec(.09, .09, .008), (x, 0, z), (x, .84, z), (1, 0, 0), col=C['frame'], dens=10)
    g.box('steel', (x0 + .1, .16, z0 + .1), (x1 - .1, .19, z1 - .1), ch=.004, col=C['dark'], dens=12)
    SPOTS['plan'] = [x0 + m, .902, z0 + m, x1 - m, z1 - m]
    # what is left of the last planning session, on the rolling board
    stick(g, 'board', (-12.6 + .046 * math.sin(math.radians(52)), 1.43, -5.6 + .046 * math.cos(math.radians(52))), 1.56, .78, yaw=232)
    # screens on a frame along the wall
    x = -13.7
    for z in (-4.9, -2.9, .9, 2.9):
        g.beam('steel', bsec(.08, .08, .006), (x, 0, z), (x, 3.7, z), (1, 0, 0), col=C['dark'], dens=6)
        g.box('steel', (x - .3, 0, z - .06), (x + .5, .05, z + .06), ch=.005, col=C['dark'])
    for y in (1.05, 3.5):
        g.beam('steel', bsec(.08, .08, .006), (x, y, -5.1), (x, y, 3.1), (0, 1, 0), col=C['dark'], dens=6)

    def screen(z, y, w, h, uv, name):
        X = x + .1
        g.box('steel', (X, y, z - w / 2), (X + .07, y + h, z + w / 2), ch=.01, col=C['black'], dens=20)
        b = .025
        q = AT.get(uv)
        g.rect(name, (X + .071, y + b, z - w / 2 + b), (0, 0, w - 2 * b), (0, h - 2 * b, 0), (1, 0, 0), uv=[(0, 0), (1, 0), (1, 1), (0, 1)] if q is None else [(q[0], q[1]), (q[2], q[1]), (q[2], q[3]), (q[0], q[3])])
        SPOTS.setdefault('screens', {})[uv or name] = [X + .071, y + b, z - w / 2 + b, z + w / 2 - b, y + h - b]
        lamp('area', (X + .12, y + h / 2, z), (X + 3, y + h / 2 - .3, z), 3.4 * w * h, 8800, 1, size=(w * .9, h * .9))
    screen(-1.0, 1.35, 3.5, 1.97, None, 'display')
    screen(-4.0, 1.75, 1.7, 1.27, 'screen_b', 'screen')
    screen(1.95, 1.75, 1.7, 1.27, 'screen_b', 'screen')
    # two lamps over the table
    for z in (-1.7, -.3):
        with g.at(-9.6, 2.7, z):
            g.lathe('steel', [(.24, 0), (.235, .03), (.17, .12), (.07, .18), (.04, .2), (.035, .27), (.01, .28)], 24, C['black'])
            g.lathe('steel', [(.035, .175), (.16, .112), (.23, .026), (.24, 0)], 24, (*lin('#d9a45a'), .6))
            g.lathe('glow', [(0, .05), (.05, .062), (.06, .1)], 16, (1., .78, .5))
            g.tube('rubber', [(0, .27, 0), (0, 6.8, 0)], .006, 6, C['black'])
        lamp('spot', (-9.6, 2.73, z), (-9.6, 0, z), 9, 3700, 1, angle=118, blend=.5, size=.06)


def stores(g):
    """The stores: a counter with a glass case, racks behind it."""
    x0, x1, z0, z1 = -10.6, -9.7, 9.0, 15.0
    g.box('steel', (x0 + .06, .0, z0 + .03), (x1 - .06, .1, z1 - .03), skip='yY', col=C['black'])
    g.box('steel', (x0, .1, z0), (x1, .62, z1), ch=.008, skip='yY', col=(*lin('#3a4249'), .8), dens=16)
    g.box('wood', (x0 - .02, .60, z0 - .02), (x1 + .02, .64, z1 + .02), ch=.005, dens=30, uvturn=True)
    for z in (z0 + .02, 11.0, 13.0, z1 - .02):
        for x in (x0 + .02, x1 - .02):
            g.box('steel', (x - .015, .64, z - .015), (x + .015, 1.06, z + .015), ch=.003, col=METAL, dens=12)
    for x in (x0 + .02, x1 - .02):
        g.box('steel', (x - .015, 1.05, z0), (x + .015, 1.08, z1), ch=.003, col=METAL, dens=12)
    for z in (z0 + .02, z1 - .02):
        g.box('steel', (x0, 1.05, z - .015), (x1, 1.08, z + .015), ch=.003, col=METAL, dens=12)
    g.rect('glass', (x0 + .01, 1.078, z0 + .01), (x1 - x0 - .02, 0, 0), (0, 0, z1 - z0 - .02), (0, 1, 0))
    g.rect('glass', (x1 - .012, .64, z0 + .02), (0, 0, z1 - z0 - .04), (0, .42, 0), (1, 0, 0))
    g.rect('cloth', (x0 + .05, .642, z0 + .05), (x1 - x0 - .1, 0, 0), (0, 0, z1 - z0 - .1), (0, 1, 0), col=lin('#1c1f24'), dens=30)
    g.rect('glow', (x1 - .05, 1.049, z0 + .06), (.02, 0, 0), (0, 0, z1 - z0 - .12), (0, -1, 0), col=(1., .92, .8))
    lamp('area', (x1 - .06, 1.04, (z0 + z1) / 2), (x0 + .4, .64, (z0 + z1) / 2), 8, 4300, 1, size=(.03, 5.7), along=(1, 0, 0))
    # racks along the wall: uprights with holes are too fine to matter, beams in orange
    for zz in (8.0, 10.6, 13.2, 15.8):
        for x in (-14.0, -13.1):
            g.beam('steel', csec(.09, .07, .004, .014), (x, 0, zz), (x, 4.6, zz), (1, 0, 0), col=C['blue'], dens=6)
        for i in range(5):
            y0 = .3 + i * .85
            a, b = (-14.0, -13.1) if i % 2 else (-13.1, -14.0)
            g.tube('steel', [(a, y0, zz), (b, y0 + .8, zz)], .011, 6, C['blue'])
    for y in (.18, 1.35, 2.5, 3.65):
        for x in (-14.0, -13.1):
            for a, b in ((8.0, 10.6), (10.6, 13.2), (13.2, 15.8)):
                g.beam('steel', bsec(.1, .045, .005), (x, y, a + .05), (x, y, b - .05), (0, 1, 0), col=C['crane'], dens=6)
        g.box('wood', (-14.02, y + .05, 8.06), (-13.08, y + .075, 15.74), ch=.003, dens=16, uvturn=True)
    SPOTS['shelf'] = [-13.55, (.255, 1.425, 2.575, 3.725), 8.1, 15.7]
    for z in (9.3, 11.9, 14.5):
        # high enough that the top shelf is not much brighter than the ones below
        g.box('steel', (-12.42, 5.3, z - .75), (-12.3, 5.36, z + .75), ch=.005, col=C['dark'])
        g.rect('glow', (-12.4, 5.298, z - .7), (.08, 0, 0), (0, 0, 1.4), (0, -1, 0), col=(1., .92, .8))
        g.tube('steel', [(-12.36, 5.36, z), (-12.36, 5.7, z), (-14.9, 5.7, z)], .012, 8, C['dark'])
        lamp('area', (-12.36, 5.27, z), (-13.4, 1.6, z), 44, 4200, 1, size=(.08, 1.4), along=(1, 0, 0))


def lockers(g):
    """The locker room corner."""
    # a low bench in front of the lockers
    for z in (21.6, 24.2, 26.8):
        g.beam('steel', bsec(.05, .05, .004), (-11.75, 0, z), (-11.75, .4, z), (1, 0, 0), col=C['dark'], dens=10)
        g.box('steel', (-11.95, 0, z - .03), (-11.55, .02, z + .03), col=C['dark'])
        g.box('steel', (-11.93, .4, z - .03), (-11.57, .43, z + .03), col=C['dark'])
    for x in (-11.93, -11.74):
        g.box('wood', (x, .43, 21.3), (x + .17, .465, 27.1), ch=.006, dens=30, uvturn=True)
    # a screen wall that ends the corner
    g.box('steel', (-14.9, 0, 28.3), (-10.4, 3.0, 28.36), ch=.006, col=lin('#3a4349'), dens=10)
    for x in (-14.8, -12.6, -10.4):
        g.box('steel', (x - .04, 0, 28.24), (x + .04, 3.08, 28.32), ch=.005, col=C['frame'], dens=6)
    for z in (22.3, 26.1):
        g.box('steel', (-12.9, 3.2, z - .75), (-12.78, 3.26, z + .75), ch=.005, col=C['dark'])
        g.rect('glow', (-12.88, 3.198, z - .7), (.08, 0, 0), (0, 0, 1.4), (0, -1, 0), col=(1., .88, .7))
        g.tube('steel', [(-12.84, 3.26, z), (-12.84, 3.7, z), (-14.9, 3.7, z)], .012, 8, C['dark'])
        lamp('area', (-12.84, 3.17, z), (-13.6, .8, z), 22, 4100, 1, size=(.08, 1.4), along=(1, 0, 0))
    SPOTS['lockers'] = [-14.0, 20.9, 27.6]


def services(g):
    """Pipes, trays and ducts along walls and roof."""
    # sprinkler main with branches
    g.tube('steel', [(8.2, 9.32, Z0), (8.2, 9.32, Z1)], .055, 12, C['red'], dens=2.5)
    for z in np.arange(Z0 + 3, Z1, 6):
        g.tube('steel', [(-12.5, 9.36, z), (12.5, 9.36, z)], .021, 8, C['red'], dens=2)
        for x in (-10, -5, 0, 5, 10):
            g.tube('steel', [(x, 9.34, z), (x, 9.24, z)], .012, 6, C['brass'] + (.4,))
    # cable trays on both sides under the girders
    for x in (-7.4, 11.6):
        for d in (-.2, .2):
            g.box('steel', (x + d - .004, 9.2, Z0), (x + d + .004, 9.28, Z1), skip='zZ', col=METAL, dens=2)
        for z in np.arange(Z0 + .3, Z1, .6):
            g.box('steel', (x - .2, 9.2, z - .012), (x + .2, 9.21, z + .012), col=METAL)
        for i, (r, c) in enumerate(((.022, 'black'), (.016, 'black'), (.026, 'black'), (.014, 'grey'), (.02, 'black'))):
            g.tube('rubber', [(x - .14 + i * .062, 9.21 + r, Z0), (x - .14 + i * .062, 9.21 + r, Z1)], r, 6, C[c], dens=1.5)
    # pipes and conduits along the concrete, over the panels
    for y, r, c in ((3.32, .05, 'grey'), (3.5, .032, 'grey'), (3.62, .02, 'red')):
        for a, b in ((Z0, 5.0), (20.0, Z1)):
            g.tube('steel', [(14.86, y, a), (14.86, y, b)], r, 10, C[c], dens=2)
        g.tube('steel', [(-14.86, y, Z0), (-14.86, y, Z1)], r, 10, C[c], dens=2)
    # a round duct with outlets, left of the middle
    x, y, r = -9.6, 8.55, .36
    g.tube('steel', [(x, y, -24), (x, y, 38)], r, 20, (.5, .51, .52, .0), dens=2.5)
    for z in np.arange(-24, 38.1, 1.55):
        g.lathe  # rings
        g.tube('steel', [(x, y, z - .018), (x, y, z + .018)], r + .016, 20, (.5, .51, .52, .0))
    for z in np.arange(-21, 38, 6):
        g.box('steel', (x + r - .07, y - .30, z - .3), (x + r + .03, y - .02, z + .3), ch=.01, col=C['dark'])
        for d in (-.36, .36):
            g.tube('steel', [(x + d, y, z + 3), (x + d, 9.55, z + 3)], .006, 6, METAL)


def markings(g):
    """Painted on the floor."""
    y = .003

    def line(x0, z0, x1, z1, col='yellow'):
        g.rect('mark', (x0, y, z0), (x1 - x0, 0, 0), (0, 0, z1 - z0), (0, 1, 0), col=C[col], dens=None, uv=[(x0, z0), (x1, z0), (x1, z1), (x0, z1)])
    for s in (-1, 1):
        line(s * 3.6 - .05, Z0 + 1, s * 3.6 + .05, Z1 - .4)
    for a, b, c, d in ((-14.2, -6.4, -4.4, 4.6), (-14.2, 6.6, -4.4, 17.2), (-14.2, 20, -4.4, 28.8), (4.4, -8.4, 14.2, 3.6), (4.4, 5.6, 14.2, 14.2)):
        for q in ((a, b, c, b + .08), (a, d - .08, c, d), (a, b, a + .08, d), (c - .08, b, c, d)):
            line(*q, 'white')
    # a crossing for people
    for i in range(9):
        line(-3.2 + i * .75, 4.75, -2.85 + i * .75, 5.55, 'white')
    for z in np.arange(-24, 40, 8):
        # arrows of the traffic lane
        for a, b in (((-.06, 0), (.06, 1.1)),):
            line(1.8 + a[0], z, 1.8 + b[0], z + 1.1, 'yellow')
        g.patch('mark', [(1.8 - .28, y, z + 1.05), (1.8 + .28, y, z + 1.05), (1.8, y, z + 1.6), (1.8, y, z + 1.6)], (0, 1, 0), col=C['yellow'], uv=[(1.5, z), (2.1, z), (1.8, z + .5), (1.8, z + .5)])


def build(g):
    for f in (shell, frames, roof, runway, crane, plate, load, gate, lamps, booth, ready, workshop, operations, stores, lockers, services, markings):
        with g.within(f.__name__ if g.group == 'hall' and f.__name__ in ('crane', 'plate', 'load') else 'hall'):
            f(g)
    return g
