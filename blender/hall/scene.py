"""
Turns the hall's pieces into a Blender scene: meshes with their colours and pictures, lamps, cameras.
Used for previews and as the base of the light bake.
"""
import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Vector

from geo import P, lin, unit

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
TEX = os.path.join(ROOT, 'apps/game-client/public/assets/textures')
CACHE = os.path.join(ROOT, '.asset-cache')


def scan(name):
    d = os.path.join(CACHE, 'polyhaven__' + name, 'textures', name)
    orm = next(q for q in (d + '_arm_1k.jpg', d + '_rough_1k.jpg') if os.path.exists(q))
    return dict(col=d + '_diff_1k.jpg', nor=d + '_nor_gl_1k.jpg', orm=orm, grey='_rough_' in orm)


def own(name):
    d = os.path.join(TEX, name)
    return dict(col=d + '/albedo.webp', nor=d + '/normal.jpg', orm=d + '/orm.jpg')


# picture, metres it covers, how much relief, painted, brightness, roughness (scale, offset)
SURF = {
    'floor': dict(**scan('painted_concrete_02'), size=4., bump=.8, gain=.5, sat=.5, rough=(.95, -.2)),
    'wall': dict(**scan('concrete_layers_02'), size=2., bump=1., gain=.7, sat=.6),
    'steel': dict(**own('paint_smooth'), size=1.6, bump=.55, paint=True),
    'deck': dict(**own('hatch'), size=1.2, bump=1., gain=.34),
    'shutter': dict(**own('paint_smooth'), size=1.6, bump=.5, paint=True),
    'wood': dict(**scan('wood_table_worn'), size=1.4, bump=.7, gain=.8, sat=.55, rough=(.8, .08)),
    'asphalt': dict(**own('asphalt'), size=3., bump=1., gain=.7, rough=(.55, 0.)),
}
PLAIN = {'rubber': (.62, 0.), 'cloth': (.95, 0.)}


class Nodes:
    """A short way to write node trees."""

    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.t.nodes.clear()
        self.out = self.n('OutputMaterial')

    def n(self, kind, **k):
        q = self.t.nodes.new('ShaderNode' + kind)
        for a, b in k.items():
            setattr(q, a, b)
        return q

    def set(self, sock, v):
        if v is None:
            return
        if hasattr(v, 'links'):
            self.t.links.new(v, sock)
        else:
            sock.default_value = v

    def math(self, op, a, b=None, clamp=False):
        q = self.n('Math', operation=op, use_clamp=clamp)
        self.set(q.inputs[0], a)
        self.set(q.inputs[1], b)
        return q.outputs[0]

    def mix(self, a, b, f, how='MIX'):
        q = self.n('Mix', data_type='RGBA', blend_type=how)
        self.set(q.inputs[0], f)
        self.set(q.inputs[6], a)
        self.set(q.inputs[7], b)
        return q.outputs[2]

    def pic(self, path, uv, data=False):
        q = self.n('TexImage')
        q.image = bpy.data.images.load(path, check_existing=True)
        if data:
            q.image.colorspace_settings.name = 'Non-Color'
        self.set(q.inputs[0], uv)
        return q.outputs[0]

    def scaled(self, k):
        uv = self.n('UVMap', uv_map='uv')
        q = self.n('VectorMath', operation='SCALE')
        self.set(q.inputs[0], uv.outputs[0])
        q.inputs[3].default_value = k
        return q.outputs[0]

    def attr(self, name='col'):
        q = self.n('Attribute', attribute_name=name)
        return q.outputs['Color'], q.outputs['Alpha']

    def split(self, c):
        q = self.n('SeparateColor')
        self.set(q.inputs[0], c)
        return q.outputs

    def pbr(self, col, rough, metal=0., nor=None, bump=1., emit=None, power=1., coat=0.):
        b = self.n('BsdfPrincipled')
        self.set(b.inputs['Base Color'], col)
        self.set(b.inputs['Roughness'], rough)
        self.set(b.inputs['Metallic'], metal)
        if nor is not None:
            q = self.n('NormalMap', uv_map='uv')
            q.inputs[0].default_value = bump
            self.set(q.inputs[1], nor)
            self.set(b.inputs['Normal'], q.outputs[0])
        if emit is not None:
            self.set(b.inputs['Emission Color'], emit)
            self.set(b.inputs['Emission Strength'], power)
        if coat:
            b.inputs['Coat Weight'].default_value = coat
        self.t.links.new(b.outputs[0], self.out.inputs[0])
        return b


def material(name, prints=None, glow=6.):
    if bpy.data.materials.get('hall_' + name):
        return bpy.data.materials['hall_' + name]
    N = Nodes('hall_' + name)
    if name in SURF:
        q = SURF[name]
        uv = N.scaled(1 / q['size'])
        a = N.pic(q['col'], uv)
        o = N.split(N.pic(q['orm'], uv, True))
        nor = N.pic(q['nor'], uv, True)
        col, al = N.attr()
        g = q.get('gain', 1.)
        if q.get('paint'):
            paint = N.mix(a, N.mix((0, 0, 0, 1), col, 1.), 1., 'MULTIPLY')
            s = N.n('VectorMath', operation='SCALE')
            N.set(s.inputs[0], paint)
            s.inputs[3].default_value = 2.5
            # what is kept clean shows less rust and chips
            clean = N.math('MULTIPLY', N.math('SUBTRACT', al, .5, True), 2.)
            painted = N.mix(a, s.outputs[0], N.math('MAXIMUM', o[0], clean))
            bare = N.math('LESS_THAN', al, .2)
            c = N.mix(painted, col, bare)
            metal = N.math('MAXIMUM', o[2], bare)
            rough = N.math('ADD', N.math('MULTIPLY', o[1], .75), .05)
            rough = N.math('SUBTRACT', rough, N.math('MULTIPLY', bare, .22), True)
            N.pbr(c, rough, metal, nor, q['bump'])
        else:
            if q.get('sat'):
                h = N.n('HueSaturation')
                h.inputs['Saturation'].default_value = q['sat']
                N.set(h.inputs['Color'], a)
                a = h.outputs[0]
            c = N.mix(a, col, 1., 'MULTIPLY')
            c = N.mix(c, (g, g, g, 1), 1., 'MULTIPLY')
            k, d = q.get('rough', (1., 0.))
            N.pbr(c, N.math('ADD', N.math('MULTIPLY', o[1], k), d, True), 0. if q.get('grey') else o[2], nor, q['bump'])
    elif name in PLAIN:
        col, _ = N.attr()
        N.pbr(col, *PLAIN[name])
    elif name == 'mark':
        col, _ = N.attr()
        uv = N.scaled(1.)
        w = N.pic(os.path.join(TEX, 'paint_smooth/orm.jpg'), N.scaled(.31), True)
        c = N.mix((.09, .09, .09, 1), col, N.math('MULTIPLY', N.split(w)[0], .72))
        N.pbr(c, .55)
    elif name in ('print', 'lit', 'screen', 'display', 'plan'):
        uv = N.n('UVMap', uv_map='uv').outputs[0]
        src = prints[name] if name in prints else prints['print']
        a = N.pic(src, uv)
        if name in ('print', 'plan'):
            N.pbr(N.mix(a, (.55, .55, .55, 1), 1., 'MULTIPLY') if name == 'plan' else a, .45)
        else:
            N.pbr((.01, .01, .012, 1), .2, emit=a, power=dict(lit=.8, display=.22).get(name, .5))
    elif name == 'glow':
        col, _ = N.attr()
        e = N.n('Emission')
        N.set(e.inputs[0], col)
        e.inputs[1].default_value = glow
        N.t.links.new(e.outputs[0], N.out.inputs[0])
    elif name in ('window', 'skylight', 'mist'):
        e = N.n('Emission')
        uv = N.scaled(.4 if name != 'mist' else 1.)
        if name == 'mist':
            z = N.n('SeparateXYZ')
            N.set(z.inputs[0], uv)
            N.set(e.inputs[0], N.mix((.30, .38, .47, 1), (.12, .17, .24, 1), z.outputs[1]))
            e.inputs[1].default_value = 1.2
        else:
            w = N.pic(os.path.join(TEX, 'plaster/albedo.webp'), uv)
            d = N.mix((.24, .33, .45, 1), w, .55, 'MULTIPLY')
            N.set(e.inputs[0], d)
            e.inputs[1].default_value = 1.1 if name == 'window' else .7
        N.t.links.new(e.outputs[0], N.out.inputs[0])
    elif name == 'glass':
        f = N.n('Fresnel')
        f.inputs[0].default_value = 1.45
        t, r, m = N.n('BsdfTransparent'), N.n('BsdfGlossy'), N.n('MixShader')
        t.inputs[0].default_value = (.93, .96, .95, 1)
        r.inputs['Roughness'].default_value = .03
        N.set(m.inputs[0], f.outputs[0])
        N.t.links.new(t.outputs[0], m.inputs[1])
        N.t.links.new(r.outputs[0], m.inputs[2])
        N.t.links.new(m.outputs[0], N.out.inputs[0])
    return N.m


def meshes(patches, prints, only=None):
    """One object per material and group."""
    out = {}
    patches = [p for p in patches if p['m'] != 'ghost']
    keys = sorted({(p['m'], p['g']) for p in patches})
    for m, g in keys:
        if only and not only(m, g):
            continue
        ps = [p for p in patches if p['m'] == m and p['g'] == g]
        co = P(np.array([p['p'] for p in ps]))
        no = P(np.array([p['n'] for p in ps]))
        fo = P(np.array([p['out'] for p in ps]))
        uv = np.array([p['uv'] for p in ps])
        col = np.repeat(np.array([p['c'] for p in ps])[:, None], 4, 1)
        # corners run anticlockwise seen from outside
        c = np.cross(co[:, 1] - co[:, 0], co[:, 2] - co[:, 0]) + np.cross(co[:, 2] - co[:, 0], co[:, 3] - co[:, 0])
        back = (c * fo).sum(-1) < 0
        o = np.where(back[:, None], [[0, 3, 2, 1]], [[0, 1, 2, 3]])
        T = lambda a: np.take_along_axis(a, o[..., None], 1)
        co, no, uv = T(co), T(no), T(uv)
        # three-cornered pieces repeat their last corner
        tri = np.linalg.norm(co[:, 3] - co[:, 2], axis=1) < 1e-7
        tri2 = np.linalg.norm(co[:, 1] - co[:, 0], axis=1) < 1e-7
        ks = np.where(tri | tri2, 3, 4)
        keep = np.ones((len(ps), 4), bool)
        keep[tri, 3] = False
        keep[tri2 & ~tri, 1] = False
        n = int(ks.sum())
        me = bpy.data.meshes.new(f'{m}.{g}')
        me.vertices.add(n)
        me.vertices.foreach_set('co', co[keep].astype(np.float32).ravel())
        me.loops.add(n)
        me.loops.foreach_set('vertex_index', np.arange(n, dtype=np.int32))
        me.polygons.add(len(ps))
        me.polygons.foreach_set('loop_start', np.r_[0, np.cumsum(ks)[:-1]].astype(np.int32))
        l = me.uv_layers.new(name='uv')
        l.data.foreach_set('uv', uv[keep].astype(np.float32).ravel())
        a = me.attributes.new('col', 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', col[keep].astype(np.float32).ravel())
        me.update(calc_edges=True)
        me.normals_split_custom_set(no[keep].tolist())
        me.materials.append(material(m, prints))
        ob = bpy.data.objects.new(f'{m}.{g}', me)
        bpy.context.scene.collection.objects.link(ob)
        if m == 'glow':
            ob.visible_diffuse = ob.visible_shadow = False
        if m in ('window', 'skylight', 'mist', 'glass'):
            ob.visible_diffuse = ob.visible_shadow = False
        out[m, g] = ob
    return out


WHITE = 4900          # what the camera takes for white


def kelvin(k):
    """Colour of a glowing body as linear light, brightness kept at 1."""
    t = k / 100
    r = 255 if t <= 66 else 329.698727446 * (t - 60) ** -.1332047592
    g = 99.4708025861 * math.log(t) - 161.1195681661 if t <= 66 else 288.1221695283 * (t - 60) ** -.0755148492
    b = 255 if t >= 66 else 0 if t <= 19 else 138.5177312231 * math.log(t - 10) - 305.0447927307
    c = np.array(lin('#%02x%02x%02x' % tuple(int(max(0, min(255, q))) for q in (r, g, b))))
    c = c / (c @ [.2126, .7152, .0722])
    return c if k == WHITE else c / kelvin(WHITE)


def bulbs(lamps, gain=1.):
    """Little lamps on cables and in the tree: balls that shine, one mesh for each colour, size and strength."""
    ball = ([(0, 0, 1)] + [(math.cos(math.tau * k / 6) * .87, math.sin(math.tau * k / 6) * .87, z) for z in (.5, -.5) for k in range(6)] + [(0, 0, -1)],
            [(0, 1 + k, 1 + (k + 1) % 6) for k in range(6)] + [(1 + k, 7 + k, 7 + (k + 1) % 6, 1 + (k + 1) % 6) for k in range(6)] + [(13, 7 + (k + 1) % 6, 7 + k) for k in range(6)])
    kinds = {}
    for l in lamps:
        kinds.setdefault((tuple(l['colour']), l['size'], l['watt']), []).append(l['at'])
    for i, ((colour, r, watt), at) in enumerate(kinds.items()):
        N = Nodes(f'bulb{i}')
        e = N.n('Emission')
        e.inputs[0].default_value = (*colour, 1)
        # watts over the whole ball: a lamp's surface sends out pi times its brightness
        e.inputs[1].default_value = watt * gain / (4 * math.pi * r * r * math.pi)
        N.t.links.new(e.outputs[0], N.out.inputs[0])
        v = np.asarray(ball[0], float)
        q = P(np.asarray(at, float))
        co = (q[:, None] + v[None] * r).reshape(-1, 3)
        me = bpy.data.meshes.new(f'bulb{i}')
        me.from_pydata(co.tolist(), [], [tuple(j + k * len(v) for j in f) for k in range(len(at)) for f in ball[1]])
        me.materials.append(N.m)
        bpy.context.scene.collection.objects.link(bpy.data.objects.new(f'bulb{i}', me))


def lights(lamps, layers=(0, 1), gain=1.):
    out = []
    for i, L in enumerate(lamps):
        if L['layer'] not in layers:
            continue
        li = bpy.data.lights.new(f"{L['kind']}{i}", 'SPOT' if L['kind'] == 'spot' else 'AREA')
        li.energy = L['watt'] * gain * (4 if L['kind'] == 'spot' else 1)
        li.color = kelvin(L['kelvin'])
        at, to = np.asarray(L['at'], float), np.asarray(L['to'], float)
        d = unit(to - at)
        if L['kind'] == 'spot':
            li.spot_size = math.radians(L['angle'])
            li.spot_blend = L['blend']
            li.shadow_soft_size = L['size']
            e = np.array((1., 0, 0)) if abs(d[0]) < .9 else np.array((0, 0, 1.))
        else:
            li.shape = 'RECTANGLE'
            li.size, li.size_y = L['size']
            e = np.asarray(L['along'], float) if 'along' in L else (np.cross((0, 1, 0), d) if abs(d[1]) < .999 else np.array((1., 0, 0)))
            if 'spread' in L:
                li.spread = math.radians(L['spread'])
        e = unit(e - d * (e @ d))
        X, Z = Vector(P(e)), Vector(-P(d))
        Y = Z.cross(X)
        ob = bpy.data.objects.new(li.name, li)
        M = Matrix((X, Y, Z)).transposed().to_4x4()
        M.translation = Vector(P(at))
        ob.matrix_world = M
        ob.visible_camera = ob.visible_glossy = False
        bpy.context.scene.collection.objects.link(ob)
        out.append(ob)
    return out


def camera(pos, yaw, pitch, fov, roll=0.):
    """Game angles: yaw 0 looks along +z, positive pitch looks down; fov is the horizontal angle."""
    a, b = math.radians(yaw), math.radians(pitch)
    f = np.array((math.sin(a) * math.cos(b), -math.sin(b), math.cos(a) * math.cos(b)))
    cam = bpy.data.cameras.new('cam')
    cam.sensor_fit = 'HORIZONTAL'
    cam.angle = math.radians(fov)
    cam.clip_start, cam.clip_end = .05, 300
    ob = bpy.data.objects.new('cam', cam)
    F = Vector(P(f))
    R = F.cross(Vector((0, 0, 1))).normalized()
    M = Matrix((R, R.cross(F), -F)).transposed().to_4x4()
    M.translation = Vector(P(pos))
    ob.matrix_world = M
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.scene.camera = ob
    return ob


ACES_IN = np.array([[.59719, .35458, .04823], [.07600, .90834, .01566], [.02840, .13383, .83777]])
ACES_OUT = np.array([[1.60475, -.53108, -.07367], [-.10208, 1.10813, -.00605], [-.00327, -.07276, 1.07602]])


def tone(x, exposure=1., contrast=1.06):
    """The game's own way from light to picture (Babylon's ACES, then a soft contrast)."""
    v = np.maximum(x[..., :3], 0) * exposure @ ACES_IN.T
    v = (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081)
    v = np.clip(v @ ACES_OUT.T, 0, 1) ** (1 / 2.2)
    return np.clip(v + (v * v * (3 - 2 * v) - v) * (contrast - 1), 0, 1)


def setup(w, h, spp, threads=0):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    c = sc.cycles
    c.device = 'CPU'
    c.samples = spp
    c.use_adaptive_sampling = True
    c.adaptive_threshold = .03
    c.use_denoising = True
    try:
        c.denoiser = 'OPENIMAGEDENOISE'
    except TypeError:
        c.use_denoising = False
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces = 6, 4, 3, 8
    c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect = 6
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    sc.render.use_persistent_data = True
    if threads:
        sc.render.threads_mode, sc.render.threads = 'FIXED', threads
    sc.world = bpy.data.worlds.new('w')
    sc.world.use_nodes = True
    sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0, 0, 0, 1)
    return sc


def haze(density):
    """Dust in the air, for a look at how light should stand in the hall."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=P((0, 5.4, 6)), scale=(30.6, 74.4, 14.2))
    ob = bpy.context.object
    m = bpy.data.materials.new('haze')
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    v, o = t.nodes.new('ShaderNodeVolumeScatter'), t.nodes.new('ShaderNodeOutputMaterial')
    v.inputs['Density'].default_value = density
    v.inputs['Anisotropy'].default_value = .35
    t.links.new(v.outputs[0], o.inputs[1])
    ob.data.materials.append(m)
    bpy.context.scene.cycles.volume_bounces = 0
    bpy.context.scene.cycles.volume_step_rate = 4


def shoot(path):
    """Renders and gives back linear light, top row first."""
    sc = bpy.context.scene
    sc.render.image_settings.file_format = 'OPEN_EXR'
    sc.render.image_settings.color_depth = '16'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = 'Non-Color'
    a = np.empty(len(im.pixels), np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(im.size[1], im.size[0], -1)[::-1, :, :3].copy()
    bpy.data.images.remove(im)
    return a
