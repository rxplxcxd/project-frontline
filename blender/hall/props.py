"""
What stands in the hall. Models come from slim.mjs (real size, foot on the floor, front towards +z);
`dress` decides where they stand. Yaw 0 looks into the hall (+z), 180 towards the title camera.
"""
import json
import math
import os
import random

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.abspath(os.path.join(HERE, '..', '..', '.asset-cache', 'hall'))
TABLE = json.load(open(os.path.join(HERE, 'models.json')))
PUT = []            # model, x, y, z, yaw, pitch, roll, scale, zone
_zone = ['far']


def size(name):
    return json.load(open(os.path.join(CACHE, name + '.json')))['size']


def put(name, x, z, yaw=0., y=0., pitch=0., roll=0., s=1.):
    assert name in TABLE, name
    PUT.append((name, float(x), float(y), float(z), float(yaw), float(pitch), float(roll), float(s), _zone[0]))


def zone(name):
    _zone[0] = name


def stack(rnd, names, x, z, yaw, y=0., n=3, wobble=6., gap=.004):
    """Boxes on top of each other."""
    for i in range(n):
        k = rnd.choice(names)
        put(k, x + rnd.uniform(-.02, .02), z + rnd.uniform(-.02, .02), yaw + rnd.uniform(-wobble, wobble), y)
        y += size(k)[1] + gap
    return y


def shelf(rnd, names, x, y, z0, z1, yaw, fill=.86, wobble=5., depth=.0):
    """Things side by side along z."""
    z = z0
    last = None
    while z < z1 - .15:
        k = rnd.choice([n for n in names if n != last] or names)
        last = k
        w, h, d = size(k)
        along = w if abs(abs(yaw) - 90) < 45 else d
        if z + along > z1:
            break
        if rnd.random() < fill:
            put(k, x + rnd.uniform(-depth, depth), z + along / 2, yaw + rnd.uniform(-wobble, wobble), y)
            if h < .36 and rnd.random() < .4:
                put(k, x + rnd.uniform(-depth, depth), z + along / 2 + rnd.uniform(-.03, .03), yaw + rnd.uniform(-wobble, wobble), y + h + .003)
        z += along + rnd.uniform(.03, .12)


def operations():
    zone('play')
    # on the plan table (x -11..-8.2, z -2.2..0.2, top at .902)
    t = .925
    put('radio', -10.62, -1.78, -160, .902)
    put('laptop', -10.55, .0, 60, .902)
    put('binoculars', -8.62, -.22, -60, .905)
    put('clipboard', -8.52, -1.86, -76, .904)
    put('walkie', -9.55, -1.97, -170, .905)
    put('walkie', -9.42, -1.95, -196, .905)
    put('pens', -8.75, .02, 20, .904)
    put('mug', -8.34, -.08, 60, .904)
    for x, z, yaw in ((-7.72, -1.6, -80), (-7.66, -.35, -100), (-9.7, .85, 176), (-10.6, .95, 200)):
        put('stool_b' if x > -8 else 'folding', x, z, yaw)
    # desk with the radio watch, by the wall
    put('desk', -13.1, 3.55, 90)
    put('monitor', -13.3, 3.1, 96, .785)
    put('monitor', -13.3, 3.85, 78, .785)
    put('keyboard', -12.84, 3.45, 91, .785)
    put('mouse', -12.83, 3.72, 98, .785)
    put('phone', -12.95, 4.2, 74, .785)
    put('mug', -12.78, 3.05, 150, .785)
    put('lamp', -13.3, 2.75, 110, .785)
    put('chair', -12.05, 3.5, -76)
    put('whiteboard', -12.6, -5.6, 52)
    put('server', -13.75, -5.75, 90)
    put('cabinet', -13.8, 4.45 + .25, 90)
    put('binder', -13.7, 4.62, 70, 1.05)
    put('binder', -13.7, 4.64, 82, 1.08)
    put('safe', -14.0, 5.65, 90)
    put('chest_a', -11.9, -6.05, 12)
    put('chest_open', -10.9, -6.1, -6)
    put('ammo', -10.0, -6.15, 30)
    put('ammo', -9.83, -6.02, 12)
    put('duffel', -9.1, -5.95, 200)
    put('backpack', -8.3, -6.0, 150)


def workshop():
    zone('weapons')
    b = .92
    # the bench in front (x 10.55..11.5, z -3.7..-.7): what lies around the weapon
    put('vice', 11.2, -.98, -90, b)
    put('toolchest', 11.1, -3.95, -96, b - .0)
    put('driver_a', 10.80, -3.02, 0, b + .016, roll=90)
    put('driver_b', 10.86, -2.94, 12, b + .016, roll=90)
    put('oil', 11.28, -1.32, -60, b)
    put('gloves', 10.80, -1.02, -120, b + .045, pitch=88)
    put('tape', 11.33, -1.55, 25, b)
    put('stool_a', 10.05, -3.55, 40)
    put('ammo', 10.75, -3.32, 4, .24)
    put('ammo', 10.92, -3.30, -3, .24)
    put('chest_a', 11.05, -2.45, 90, .24)
    put('can_b', 11.0, -1.4, 82, .24)
    put('can_b', 11.0, -1.15, 96, .24)
    # rear bench along the wall (x 13.1..13.95, z -7.2..-.3)
    put('drillpress', 13.55, -6.55, -90, b)
    put('meter', 13.55, -5.75, -70, b)
    put('toolbox', 13.6, -5.2, -96, b)
    put('torch', 13.7, -4.65, 0, b)
    put('cans', 13.72, -4.35, -80, b)
    put('spray', 13.62, -4.12, -40, b)
    put('drill', 13.5, -3.35, -30, b)
    put('toolbox', 13.6, -1.05, -84, b)
    # nothing bright behind the middle: the weapon is held up in front of it
    put('hardhat', 13.6, -.5, -110, b)
    put('ammo', 13.62, -2.35, 80, b)
    put('ammo', 13.6, -2.55, 95, b)
    put('mug', 13.42, -3.78, 20, b)
    # flat tools lie on their back in the model, so they are stood up against the board
    for k, y, z, r, up in (('cutters', 1.98, -4.35, 0, 0), ('hacksaw', 2.36, -3.35, 0, 0), ('hammer', 1.97, -3.42, 0, 0), ('hammer', 1.97, -3.2, 4, 0), ('wrench_c', 1.98, -2.85, 0, 0), ('wrench_b', 2.06, -2.62, 0, 0),
                           ('ratchet', 2.06, -2.42, 0, 0), ('wrench_a', 2.04, -2.22, 0, 1), ('wrench_a', 2.04, -2.05, 0, 1), ('tongs', 2.06, -1.86, 0, 1), ('pliers', 2.08, -1.68, 0, 0), ('driver_a', 2.08, -1.5, 180, 0), ('driver_b', 2.06, -1.4, 180, 0),
                           ('driver_a', 2.08, -1.3, 180, 0), ('sledge', 1.98, -.75, 0, 0)):
        w, h, d = size(k)
        if up:
            put(k, 13.965, z, -90, y - d / 2, pitch=-90)
        else:
            put(k, 13.94, z, -90, y - h / 2 if not r else y - (-h if r == 180 else 0) / 2, roll=r)
    put('handsaw', 13.95, -4.02, 0, 1.9)
    put('rope', 13.84, -.98, -90, 2.12)
    put('chest_long', 13.5, -6.3, 90, .24)
    put('crate_a', 13.5, -4.7, 88, .24)
    put('ammo', 13.4, -3.8, 90, .24)
    put('ammo', 13.42, -3.62, 94, .24)
    put('tub', 13.5, -2.9, 90, .24)
    put('toolcart', 8.55, -5.0, 14)
    put('lathe', 13.55, 1.35, -90)
    put('press', 12.0, 2.95, 180)
    put('gas', 13.9, 2.95, -90)
    put('gas', 13.5, 3.1, -60)
    put('stool_a', 12.35, .9, 10)
    put('bucket', 14.1, .1, 0)
    put('broom', 14.55, 3.1, -90, 0, roll=0)
    put('crate_b', 8.2, -7.6, 88)
    put('drum_c', 6.9, -7.7, 0)
    put('drum_b', 6.35, -7.35, 40)
    put('compressor', 10.7, -7.55, 90)
    put('extinguisher', 13.95, -8.5, -90)


def ready():
    zone('operators')
    f, z = .28, 13.18
    for x, k, y in ((5.75, 'vest', 1.60), (6.62, 'vest', 1.60), (9.6, 'vest', 1.60), (10.6, 'backpack', 1.72), (11.5, 'vest', 1.60)):
        put(k, x, z, 180 + (x * 37 % 9) - 4, y)
    for x, k in ((7.3, 'helmet'), (7.75, 'helmet'), (8.7, 'gasmask'), (12.4, 'helmet')):
        put(k, x, z + .0, 180 + (x * 53 % 20) - 10, 2.30)
    # boots and boxes along the wall
    for x, k, yaw in ((5.7, 'boots', 170), (6.15, 'boots', 184), (6.6, 'boots', 178), (9.4, 'boots', 186), (9.85, 'boots', 175)):
        put(k, x, 13.05, yaw, f)
    put('chest_long', 7.9, 12.95, 180, f)
    put('chest_a', 7.7, 12.95, 176, f + .465)
    put('duffel', 10.9, 12.85, 192, f)
    put('chest_a', 12.3, 12.95, 180, f)
    put('ammo', 12.05, 12.9, 85, f + .305)
    put('ammo', 12.05, 13.05, 92, f + .305)
    put('cooler', 12.5, 12.98, 184, f + .305)
    for i in range(6):
        put('locker', 13.75, 7.4 + i * .64, -90)
    put('stool_a', 12.6, 8.2, 60, f)
    put('extinguisher', 4.75, 13.7, 180)


def stores():
    zone('shop')
    # counter with the glass case: x -10.6..-9.7, z 9..15, cloth at .642
    c = .645
    for z, k, yaw, x, y, kw in ((9.45, 'helmet', 110, -10.1, 0, {}), (10.05, 'gasmask', 80, -10.15, 0, {}), (10.6, 'knife', 90, -10.05, .03, dict(roll=84)), (10.95, 'walkie', 96, -10.1, 0, {}), (11.25, 'walkie', 80, -10.15, 0, {}),
                                (11.8, 'balaclava', 84, -10.1, 0, {}), (12.4, 'gloves', 70, -10.05, .05, dict(pitch=-80)), (13.0, 'binoculars', 60, -10.1, 0, {}), (13.6, 'helmet', 74, -10.12, 0, {}), (14.25, 'gasmask', 100, -10.14, 0, {})):
        put(k, x, z, yaw, c + y, **kw)
    put('laptop', -10.2, 14.2, 100, 1.085)
    put('phone', -10.2, 9.6, 80, 1.085)
    put('clipboard', -9.95, 10.6, 100, 1.086)
    r = random.Random(41)
    levels = (.255, 1.425, 2.575, 3.725)
    for bay, (a, b) in enumerate(((8.1, 10.5), (10.7, 13.1), (13.3, 15.7))):
        shelf(r, ['chest_a', 'chest_long', 'crate_a', 'tub'], -13.5, levels[0], a, b, 90, .95)
        shelf(r, [['bin_b', 'bin_a', 'ammo', 'helmet'], ['backpack', 'duffel', 'vest', 'boots'], ['ammo', 'bin_c', 'can', 'bin_b']][bay], -13.45, levels[1], a, b, 90, 1.)
        shelf(r, [['duffel', 'backpack', 'cooler'], ['box_b', 'box_a', 'bin_b'], ['chest_a', 'crate_a', 'ammo']][bay], -13.5, levels[2], a, b, 90, .95)
        shelf(r, ['box_a', 'box_b', 'tub', 'crate_a'], -13.5, levels[3], a, b, 90, .9)
    put('pallet', -7.4, 8.4, 6)
    stack(r, ['chest_a'], -7.68, 8.3, 6, .205, 3, 3)
    stack(r, ['crate_a'], -7.05, 8.45, 96, .205, 2, 4)
    put('handtruck', -9.0, 7.6, 40)
    put('tub', -9.3, 16.1, 20)
    put('tub', -8.75, 16.2, -8)
    put('forklift', -6.75, 14.75, 152)


def lockers():
    zone('profile')
    for i in range(10):
        put('locker', -14.4, 21.2 + i * .625, 90)
    put('boots', -11.85, 21.9, 100, .468)
    put('duffel', -11.84, 23.0, 86, .468)
    put('boots', -12.35, 25.4, 80)
    put('helmet', -11.84, 26.2, 60, .468)
    # the corner with the desk: cork board on the screen wall, cups on the cabinets
    put('desk', -12.0, 27.75, 180)
    put('lamp', -12.75, 27.85, 165, .785)
    put('laptop', -11.9, 27.75, 186, .785)
    put('mug', -12.36, 27.62, 30, .785)
    put('trophy', -11.2, 27.95, 180, .785)
    put('trophy', -11.35 + .55, 27.9, 172, 1.05, s=.8)
    put('cabinet', -10.8, 27.95, 180)
    put('cabinet', -13.5, 27.95, 180)
    put('trophy', -13.45, 27.95, 186, 1.05, s=1.15)
    put('helmet', -13.7 + .5, 27.9, 170, 1.05)
    put('cork', -12.0, 28.17, 180, 1.45)
    put('chair', -11.9, 26.85, 14)
    put('water', -14.3, 20.75, 90)


def booth():
    zone('settings')
    f = 3.202
    d = f + .74
    for x, turn in ((7.3, 2), (8.5, -4), (11.0, 1), (12.2, 5)):
        put('keyboard', x, 22.86, turn, d)
        put('mouse', x - .27, 22.88, turn * 3, d)
    put('phone', 9.72, 22.88, -12, d)
    put('mug', 7.86, 22.68, 40, d)
    put('mug', 11.66, 22.95, 200, d)
    put('radio', 9.75, 22.52, 0, d)
    put('clipboard', 6.95, 22.95, 160, d)
    put('chair', 7.9, 23.75, 186, f)
    put('chair', 11.6, 23.8, 168, f)
    for i in range(4):
        put('server', 13.6, 25.2 + i * .82, -90, f)
    put('cabinet', 6.3, 29.4, 180, f)
    put('powerbox', 12.0, 29.72, 180, f + 1.2)
    put('powerbox', 11.4, 29.72, 180, f + 1.2)
    put('clock', 9.6, 29.72, 180, f + 1.9)
    # under it
    zone('far')
    r = random.Random(5)
    for x, z in ((7.2, 24.2), (8.7, 24.4), (7.1, 27.6)):
        put('pallet', x, z, r.uniform(-5, 5))
        stack(r, ['crate_b'] if z < 24.3 else ['chest_a', 'chest_long'], x, z, r.uniform(84, 96), .205, 2 if z < 24.3 else 3, 3)
    put('generator', 10.4, 23.4, 170)
    put('spool', 12.3, 24.2, 30)
    put('spool', 12.7, 26.4, 80)
    put('gas', 9.9, 29.2, 0)
    put('gas', 10.35, 29.25, 0)
    put('gas', 10.8, 29.2, 0)


def around():
    zone('far')
    r = random.Random(12)
    # the gate end
    put('truck', -8.2, 34.2, 158)
    put('car', 9.0, 36.4, 196)
    put('cone', -3.9, 38.6)
    put('cone', 3.9, 38.4)
    put('cone', 4.2, 33.0)
    put('barrier', -7.4, 47.5, 8)
    put('barrier', 7.8, 48.5, -10)
    put('floods', 9.2, 52, 205)
    for z in (31.4, 38.4):
        put('rack', -13.9, z, 90)
    put('scaffold', 13.2, 32.6, 90)
    put('lumber', 12.9, 38.9, 90)
    put('covered', 7.6, 18.0, 172)
    put('tyres', 12.0, 17.2, 0)
    put('tyres', 12.9, 17.4, 50)
    put('tyres', 12.5, 18.1, 20)
    for i, (x, z) in enumerate(((13.6, 19.4), (13.0, 19.9), (13.7, 20.2), (12.9, 20.7))):
        put('drum_a' if i % 3 else 'drum_b', x, z, i * 70)
    put('scaffold', -13.0, 18.6, 0)
    # between title camera and stations: racks on both sides, pallets in the foreground
    for z in (-22.6, -19.4, -13.0, -9.8):
        put('rack', -13.9, z, 90)
        put('rack', 13.9, z, -90)
    for x, z, k, n in ((-7.2, -10.3, 'chest_a', 3), (-5.9, -10.1, 'chest_long', 2), (7.3, -11.6, 'crate_b', 2), (9.0, -11.3, 'box_b', 3), (-10.6, -11.9, 'tub', 2), (11.0, -14.2, 'crate_a', 3)):
        put('pallet', x, z, r.uniform(-4, 4))
        if k in ('chest_a', 'crate_a'):
            stack(r, [k], x - .27, z, 90 + r.uniform(-3, 3), .205, n, 2)
            stack(r, [k], x + .27, z, 90 + r.uniform(-3, 3), .205, n - 1, 2)
        elif k == 'box_b':
            for dx in (-.4, 0, .4):
                for dz in (-.26, .27):
                    stack(r, [k], x + dx, z + dz, r.choice((0, 180)), .205, r.choice((2, 3, 4)), 2)
        elif k == 'tub':
            for dx in (-.3, .25):
                stack(r, [k], x + dx, z, 0, .205, n, 2)
        else:
            stack(r, [k], x, z, 90 if k == 'crate_b' else 0, .205, n, 2)
    put('palletjack', -5.3, -7.7, 30)
    put('cart', 6.2, -14.5, 70)
    put('spool', -11.6, -8.4, 20)
    for i, (x, z) in enumerate(((11.2, -9.6), (11.9, -9.75), (11.5, -10.3))):
        put('drum_a', x, z, i * 50)
    for i in range(3):
        put('can', -8.6 + i * .24, -8.6 + i * .04, 90 + i * 4)
    put('cone', -4.2, -12.0)
    put('cone', 4.2, -8.9)
    put('cone', 4.15, 5.1)
    # on the columns
    for z, s in ((-12, -1), (-12, 1), (6, -1), (18, 1), (30, -1), (36, 1)):
        put('extinguisher', s * 13.98, z, 90 * -s, .9)
    for z, s in ((-6, -1), (0, 1), (12, -1), (24, 1), (-18, 1), (-18, -1)):
        put('powerbox', s * 14.08, z, 90 * -s, 1.35)
    for x, z, yaw in ((-14.0, -11.6, 60), (13.9, 5.6, -120), (-13.9, 29.4, 130)):
        put('camera', x, z, yaw, 5.2)
    put('utility_a', 14.6, -2 + 6.2, -90)
    put('utility_b', -14.55, 6.05, 90)
    put('utility_b', 14.55, 15.2, -90)
    put('clock', 14.75, 5.0, -90, 2.4)
    put('medical', -14.7, 19.4, 90, 1.5)
    put('alarm', 14.0, -6.0, -90, 2.2)


def dress(g=None):
    PUT.clear()
    for f in (operations, workshop, ready, stores, lockers, booth, around):
        f()
    return PUT


# ---------------------------------------------------------------- for Blender
def data(name):
    J = json.load(open(os.path.join(CACHE, name + '.json')))
    raw = open(os.path.join(CACHE, name + '.bin'), 'rb').read()
    n = J['corners']
    V = np.frombuffer(raw, np.float32, n * 8).reshape(n, 8)
    I = np.frombuffer(raw, np.uint32, J['tris'] * 3, n * 32).reshape(-1, 3)
    return J, V, I


def matrix(p):
    """Game matrix of a placement: yaw as in the game, then pitch and roll; model space is the game's with x mirrored."""
    name, x, y, z, yaw, pitch, roll, s, _ = p
    a, b, c = math.radians(yaw), math.radians(pitch), math.radians(roll)
    Y = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])
    X = np.array([[1, 0, 0], [0, math.cos(b), -math.sin(b)], [0, math.sin(b), math.cos(b)]])
    Z = np.array([[math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1]])
    M = np.eye(4)
    M[:3, :3] = Y @ X @ Z * s
    M[:3, 3] = (x, y, z)
    return M


def tone(name):
    """Saturation and brightness that bring a model into the hall's colours."""
    return TABLE[name].get('tone', [.85, .8])


def load(put_list=None, only=None):
    """Blender objects for all placements; copies share their mesh."""
    import bpy
    from mathutils import Matrix
    from geo import P
    from scene import Nodes
    B = np.array([[-1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1.]])     # game -> Blender
    G = np.diag([-1., 1, 1, 1])                                                  # model (glTF) -> game
    meshes = {}
    for p in put_list or PUT:
        name = p[0]
        if only and not only(p):
            continue
        if name not in meshes:
            J, V, I = data(name)
            co = V[:, :3] * (-1, 1, 1)
            no = V[:, 3:6] * (-1, 1, 1)
            me = bpy.data.meshes.new('m_' + name)
            me.vertices.add(len(V))
            me.vertices.foreach_set('co', P(co).astype(np.float32).ravel())
            me.loops.add(len(I) * 3)
            me.loops.foreach_set('vertex_index', I.astype(np.int32).ravel())
            me.polygons.add(len(I))
            me.polygons.foreach_set('loop_start', np.arange(0, len(I) * 3, 3, dtype=np.int32))
            mi = np.zeros(len(I), np.int32)
            for q in J['prims']:
                mi[q['from'] // 3:(q['from'] + q['count']) // 3] = q['mat']
            me.polygons.foreach_set('material_index', mi)
            uv = V[:, 6:8].copy()
            uv[:, 1] = 1 - uv[:, 1]
            me.uv_layers.new(name='uv').data.foreach_set('uv', uv[I.ravel()].astype(np.float32).ravel())
            me.update(calc_edges=True)
            me.normals_split_custom_set_from_vertices(P(no).tolist())
            sat, gain = tone(name)
            for k, m in enumerate(J['mats']):
                N = Nodes(f'p_{name}_{k}')
                u = N.n('UVMap', uv_map='uv').outputs[0]
                f = lambda t: os.path.join(CACHE, t)
                q = N.n('HueSaturation')
                q.inputs['Saturation'].default_value, q.inputs['Value'].default_value = sat, gain
                N.set(q.inputs['Color'], N.pic(f(m['col']), u) if m['col'] else (*m['factor'][:3], 1))
                o = N.split(N.pic(f(m['orm']), u, True)) if m['orm'] else None
                b = N.pbr(q.outputs[0], N.math('MULTIPLY', o[1], m['rough']) if o else m['rough'], N.math('MULTIPLY', o[2], m['metal']) if o else m['metal'], N.pic(f(m['nor']), u, True) if m['nor'] else None)
                if m['alpha'] != 'OPAQUE' and m['col']:
                    t = next(n for n in N.t.nodes if n.type == 'TEX_IMAGE' and n.image.filepath.endswith(m['col']))
                    N.t.links.new(t.outputs[1], b.inputs['Alpha'])
                me.materials.append(N.m)
            meshes[name] = me
        ob = bpy.data.objects.new(name, meshes[name])
        ob.matrix_world = Matrix((B @ matrix(p) @ np.linalg.inv(B)).tolist())
        bpy.context.scene.collection.objects.link(ob)
    return meshes


if __name__ == '__main__':
    dress()
    from collections import Counter
    n = Counter(p[0] for p in PUT)
    t = {k: json.load(open(os.path.join(CACHE, k + '.json')))['tris'] for k in n}
    z = Counter()
    for p in PUT:
        z[p[8]] += t[p[0]]
    print(len(PUT), 'things of', len(n), 'models,', sum(t[k] * c for k, c in n.items()), 'triangles', dict(z))
    print('heaviest', sorted(((t[k] * c, k, c) for k, c in n.items()), reverse=True)[:16])
    print('unused', [k for k in TABLE if k not in n])
