"""
Bakes the light of a map for one weather with Cycles: sky, lamps and every bounce, the sun's bounce
included. The sun's own light stays out of the picture (the game adds it with real shadows); where it
reaches is written beside it for devices that draw no shadows.

  python -I tools/light/bake.py <dir from export.ts> <sky id | lamps | floods | battery | work> <sky dir> <textures dir> [samples] [probes only]

The lamps are their own bake, the same for every weather: how strong they are beside the sky is decided
later, in look.json. `floods` is the floodlights once more by themselves, for the nights (look.json `floods`).
`battery` is what burns on when the current of the whole map is gone (LightDef.battery), or in a house that locks down
(LightDef.alarm) all lamps with those of the alarm in red, for look.json `out`.
Writes <dir>/<sky id>_raw.npz (light, sun, probes) for tools/light/pack.py.
"""
import json, os, sys, time
import numpy as np
import bpy

lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
hexlin = lambda h: lin(np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255)
CONTAINER = dict(red='#8e2b22', blue='#1f4c84', teal='#1f6f6c', grey='#6d7378', orange='#c45a1c', yellow='#c99a1c', green='#2f5f3a', white='#c9ccc8')
here = os.path.dirname(os.path.abspath(__file__))


def albedo(vis, tint, table, textures):
    """Mean colour of a surface, for the light it sends on."""
    if vis == 'container': return hexlin(CONTAINER.get(tint, '#777777')) * 0.9
    m = table.get(vis)
    if not m: return np.array([0.2, 0.2, 0.2])
    d = os.path.join(textures, m['tex'], '512')
    f = next((os.path.join(d, n) for n in ('albedo.webp', 'albedo.jpg') if os.path.exists(os.path.join(d, n))), None)
    im = bpy.data.images.load(os.path.abspath(f)); im.colorspace_settings.name = 'Non-Color'
    px = np.empty(len(im.pixels), np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im)
    c = lin(px.reshape(-1, 4)[:, :3]).mean(0)
    if m.get('paint'): c = c / 0.4 * hexlin(m['paint'])
    if m.get('tone'): c = c * np.array(m['tone'])
    if tint and vis in ('plaster', 'floor_lino', 'floor_carpet'): c = c * hexlin(tint)
    return np.clip(c, 0.01, 0.9)


def mesh(name, verts, quads, uv=None, col=None):
    me = bpy.data.meshes.new(name)
    n = len(quads)
    me.vertices.add(len(verts)); me.vertices.foreach_set('co', verts.astype(np.float32).ravel())
    k = quads.shape[1]
    me.loops.add(n * k); me.loops.foreach_set('vertex_index', quads.astype(np.int32).ravel())
    me.polygons.add(n); me.polygons.foreach_set('loop_start', np.arange(0, n * k, k, dtype=np.int32))
    if uv is not None:
        l = me.uv_layers.new(name='uv'); l.data.foreach_set('uv', uv.astype(np.float32).ravel())
    me.update(calc_edges=True)
    if col is not None:
        a = me.attributes.new('alb', 'FLOAT_COLOR', 'FACE'); a.data.foreach_set('color', np.hstack([col, np.ones((n, 1))]).astype(np.float32).ravel())
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    return ob


def material(name, grey=None, image=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial'); d = nt.nodes.new('ShaderNodeBsdfDiffuse'); nt.links.new(d.outputs[0], o.inputs[0])
    if grey is None:
        a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'alb'; nt.links.new(a.outputs['Color'], d.inputs[0])
    else: d.inputs[0].default_value = (grey, grey, grey, 1)
    if image:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = image; nt.nodes.active = t; t.select = True
    return m


GROUND = [(0.42, 0.35, 0.22), (0.075, 0.1, 0.035), (0.16, 0.14, 0.12), (0.1, 0.075, 0.05), (0.09, 0.09, 0.09), (0.3, 0.3, 0.28), (0.05, 0.045, 0.045), (0.06, 0.03, 0.02), (0.05, 0.065, 0.025), (0.14, 0.095, 0.06), (0.24, 0.19, 0.08), (0.17, 0.155, 0.135), (0.2, 0.155, 0.1), (0.71, 0.77, 0.82), (0.46, 0.48, 0.5), (0.13, 0.26, 0.34)]


def main():
    d, sky, skydir, textures = sys.argv[1:5]
    spp = int(sys.argv[5]) if len(sys.argv) > 5 else 64
    only_probes = len(sys.argv) > 6
    J = json.load(open(os.path.join(d, 'scene.json')))
    lit = sky in ('lamps', 'floods', 'battery', 'work'); S = J['skies'][next(iter(J['skies'])) if lit else sky]; TR = J.get('terrain'); W, H = J['width'], J['height']
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; c = sc.cycles
    c.device = 'CPU'; c.samples = spp; c.use_adaptive_sampling = False; c.use_denoising = False
    c.max_bounces = 6; c.diffuse_bounces = 5; c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect = 8; c.sampling_pattern = 'TABULATED_SOBOL' if 'TABULATED_SOBOL' in [e.identifier for e in c.bl_rna.properties['sampling_pattern'].enum_items] else c.sampling_pattern

    Q = np.fromfile(os.path.join(d, 'scene.bin'), np.float32).reshape(-1, 21)
    P = Q[:, :12].reshape(-1, 4, 3)[..., [0, 2, 1]]   # game (x, y up, z) -> Blender (x, z, y up)
    N = Q[:, 18:21][:, [0, 2, 1]]
    uv = np.stack([np.stack([Q[:, 12] + Q[:, 14] * a, Q[:, 13] + Q[:, 15] * b], -1) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))], 1) / np.array([W, H])
    n = np.cross(P[:, 1] - P[:, 0], P[:, 3] - P[:, 0]); back = (n * N).sum(-1) < 0
    order = np.where(back[:, None], np.array([[0, 3, 2, 1]]), np.array([[0, 1, 2, 3]]))
    P = np.take_along_axis(P, order[..., None], 1); uv = np.take_along_axis(uv, order[..., None], 1)
    colours = np.array([albedo(v, t, J['surfaces'], textures) for v, t in zip(J['mats'], J['tints'])])
    col = colours[Q[:, 16].astype(int)]
    img = bpy.data.images.new('bake', W, H, alpha=False, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    mat = material('surface', None, img)
    obs = []
    for name, sel in (('solid', Q[:, 17] == 0), ('open', Q[:, 17] == 1)):
        if not sel.any(): continue
        p = P[sel]; ob = mesh(name, p.reshape(-1, 3), np.arange(len(p) * 4).reshape(-1, 4), uv[sel].reshape(-1, 2), col[sel])
        ob.data.materials.append(mat); obs.append(ob)
        if name == 'open': ob.visible_diffuse = ob.visible_glossy = ob.visible_transmission = ob.visible_shadow = False
    T = np.fromfile(os.path.join(d, 'solids.bin'), np.float32).reshape(-1, 3)[:, [0, 2, 1]]
    if len(T):
        ob = mesh('blocks', T, np.arange(len(T)).reshape(-1, 3)); ob.data.materials.append(material('grey', 0.22))

    V = np.fromfile(os.path.join(d, 'leaves.bin'), np.float32).reshape(-1, 3)[:, [0, 2, 1]]
    if len(V):
        ob = mesh('leaves', V, np.arange(len(V)).reshape(-1, 3)); m = material('leaf', 0.06); nt = m.node_tree
        o = nt.nodes['Material Output']; dif = nt.nodes['Diffuse BSDF']; dif.inputs[0].default_value = (0.045, 0.07, 0.025, 1)
        mx = nt.nodes.new('ShaderNodeMixShader'); tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx.inputs[0].default_value = 0.35
        nt.links.new(dif.outputs[0], mx.inputs[1]); nt.links.new(tr.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o.inputs[0]); ob.data.materials.append(m)
        c.transparent_max_bounces = 12
    gob = None
    if J.get('shore'):
        G = J['shore']; nx, nz = G['nx'], G['nz']; raw = open(os.path.join(d, 'shore.bin'), 'rb').read()
        h = np.frombuffer(raw, np.float32, nx * nz).reshape(nz, nx); tm = np.frombuffer(raw, np.uint8, nx * nz, nx * nz * 4).reshape(nz, nx)
        gx, gz = np.meshgrid(np.arange(nx), np.arange(nz)); i = (gz * nx + gx)[:-1, :-1].ravel(); q = np.stack([i, i + 1, i + 1 + nx, i + nx], -1)
        tone = np.array(GROUND)[tm.ravel()[q[:, 0]]]; tone[tm.ravel()[q[:, 0]] == 0] = (0.62, 0.52, 0.36)
        # under water the sand sends back green
        low = h.ravel()[q].mean(1) < -0.6; tone[low] *= (0.3, 0.72, 0.76)
        s = mesh('shore', np.stack([G['x0'] + gx * G['cell'], G['z0'] + gz * G['cell'], h], -1).reshape(-1, 3), q, None, tone); s.data.materials.append(material('shore'))
        s.data.polygons.foreach_set('use_smooth', np.ones(len(q), bool)); s.data.update()
    if TR:
        nx, nz = TR['nx'], TR['nz']; raw = open(os.path.join(d, 'terrain.bin'), 'rb').read()
        h = np.frombuffer(raw, np.float32, nx * nz).reshape(nz, nx); tm = np.frombuffer(raw, np.uint8, nx * nz, nx * nz * 4).reshape(nz, nx)
        gx, gz = np.meshgrid(np.arange(nx), np.arange(nz)); co = np.stack([TR['x0'] + gx * TR['cell'], TR['z0'] + gz * TR['cell'], h], -1).reshape(-1, 3)
        i = (gz * nx + gx)[:-1, :-1].ravel(); q = np.stack([i, i + 1, i + 1 + nx, i + nx], -1)
        q = q[h.ravel()[q].max(1) > TR['sea'] - 1.5]
        GW, GH = TR['size']; gimg = bpy.data.images.new('ground', GW, GH, alpha=False, float_buffer=True); gimg.colorspace_settings.name = 'Non-Color'
        guv = np.stack([gx / (nx - 1), gz / (nz - 1)], -1).reshape(-1, 2)[q]
        gob = mesh('terrain', co, q, guv.reshape(-1, 2), np.array(GROUND)[tm.ravel()[q[:, 0]]]); gob.data.materials.append(material('ground', None, gimg))
        gob.data.polygons.foreach_set('use_smooth', np.ones(len(q), bool)); gob.data.update()
        # the sea sends light back too
        s0 = np.array([[TR['x0'], TR['z0'], TR['sea'] - 0.05], [TR['x0'] + (nx - 1) * TR['cell'], TR['z0'], TR['sea'] - 0.05], [TR['x0'] + (nx - 1) * TR['cell'], TR['z0'] + (nz - 1) * TR['cell'], TR['sea'] - 0.05], [TR['x0'], TR['z0'] + (nz - 1) * TR['cell'], TR['sea'] - 0.05]])
        mesh('sea', s0, np.array([[0, 1, 2, 3]])).data.materials.append(material('water', 0.05))

    # probes: tiny cubes, one texel per side (two, so that the picture's edge cases stay away)
    free = np.fromfile(os.path.join(d, 'probe.bin'), np.uint8).astype(bool)
    idx = np.flatnonzero(free); C = np.fromfile(os.path.join(d, 'points.bin'), np.float32).reshape(-1, 3)[:, [0, 2, 1]]
    PW = 512; cells = len(idx) * 6; PH = int(np.ceil(cells / (PW // 2))) * 2
    r = 0.02; dirs = np.array([[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]], float)  # +x -x +y(up) -y +z -z in game order
    vs, us = [], []
    for k, dn in enumerate(dirs):
        a = np.roll(dn, 1); b = np.cross(dn, a)
        q = np.stack([dn - a - b, dn + a - b, dn + a + b, dn - a + b]) * r
        vs.append(C[:, None] + q[None])
        i = np.arange(len(idx)) * 6 + k; x = i % (PW // 2) * 2; y = i // (PW // 2) * 2
        us.append(np.stack([np.stack([x + sx, y + sy], -1) for sx, sy in ((0, 0), (2, 0), (2, 2), (0, 2))], 1) / np.array([PW, PH]))
    pv = np.stack(vs, 1).reshape(-1, 3); pu = np.stack(us, 1).reshape(-1, 2)
    pim = bpy.data.images.new('probes', PW, PH, alpha=False, float_buffer=True); pim.colorspace_settings.name = 'Non-Color'
    pob = mesh('probes', pv, np.arange(len(pv)).reshape(-1, 4), pu); pob.data.materials.append(material('probe', 0.8, pim))
    pob.visible_diffuse = pob.visible_glossy = pob.visible_transmission = pob.visible_shadow = False

    # ---- light, in units of "open white ground under this sky = 1"
    w = bpy.data.worlds.new('sky'); sc.world = w; w.use_nodes = True; nt = w.node_tree
    env = nt.nodes.new('ShaderNodeTexEnvironment'); im = bpy.data.images.load(os.path.abspath(os.path.join(skydir, (next(k for k in J['skies'] if os.path.exists(os.path.join(skydir, k + '_ibl.hdr'))) if lit else sky) + '_ibl.hdr')))
    a = np.empty(len(im.pixels), np.float32); im.pixels.foreach_get(a); a = a.reshape(im.size[1], im.size[0], 4)
    a = np.roll(a, im.size[0] // 4, 1); e2 = bpy.data.images.new('env', im.size[0], im.size[1], float_buffer=True); e2.colorspace_settings.name = im.colorspace_settings.name if im.colorspace_settings.name else 'Non-Color'
    e2.pixels.foreach_set(a.ravel()); e2.update(); env.image = e2
    bg = nt.nodes['Background'] if 'Background' in nt.nodes else nt.nodes.new('ShaderNodeBackground')
    nt.links.new(env.outputs[0], bg.inputs[0]); sky_on = 0 if lit else 1 / S['level']; bg.inputs[1].default_value = sky_on
    w.cycles.sampling_method = 'MANUAL'; w.cycles.sample_map_resolution = 512
    sun = bpy.data.lights.new('sun', 'SUN'); so = bpy.data.objects.new('sun', sun); sc.collection.objects.link(so)
    s = np.array(S['sun']) / S['level']; sun.color = tuple(s / s.max()); sun.energy = float(s.max() * np.pi); sun.angle = np.radians(0.6)
    from mathutils import Vector
    f = S['sunFrom']; so.rotation_euler = Vector((f[0], f[2], f[1])).to_track_quat('Z', 'Y').to_euler()
    lamps = []
    so.hide_render = lit
    for l in J['lamps'] if lit else []:
        if l.get('flicker') or (sky == 'floods' and l.get('fixture') != 'flood') or (sky == 'battery' and not J.get('alarm') and not l.get('battery')) or (sky == 'work' and not l.get('work')): continue
        how = J.get('alarm') if l.get('alarm') else None if J.get('alarm') else J['emergency']
        if sky == 'battery' and how: l = {**l, 'color': how['color'], 'intensity': l['intensity'] * how['share']}
        spot = l['kind'] == 'spot' and l.get('dir'); fix = l.get('fixture'); tube = fix == 'tube'; shade = fix == 'hanging'
        la = bpy.data.lights.new('l', 'AREA' if tube else 'SPOT' if spot or shade else 'POINT'); lo = bpy.data.objects.new('l', la); sc.collection.objects.link(lo)
        co = hexlin(l['color']); la.color = tuple(co / co.max()); la.shadow_soft_size = 0.12
        la.energy = 173.6 * l['intensity']
        la.cycles.use_multiple_importance_sampling = False  # otherwise every ray is tested against every lamp of the island
        lo.location = (l['pos']['x'], l['pos']['z'], l['pos']['y'] - (0.1 if tube or shade else 0))
        if tube:
            # a batten under the ceiling: light goes down and to the sides
            la.shape = 'RECTANGLE'; la.size = 1.2; la.size_y = 0.12; la.energy *= 0.5
            lo.rotation_euler = (0, 0, np.pi / 2 if l.get('along') == 'z' else 0)
        if fix == 'bulb': la.shadow_soft_size = 0.16
        if shade: la.spot_size = 2.75; la.spot_blend = 0.5; la.shadow_soft_size = 0.16
        if spot:
            la.spot_size = min(3.0, l.get('angle', 1) * 1.15); la.spot_blend = 0.6
            v = l['dir']; lo.rotation_euler = Vector((-v['x'], -v['z'], -v['y'])).to_track_quat('Z', 'Y').to_euler()
        lamps.append(lo)

    def bake(ob, passes, clear):
        for o in bpy.context.selected_objects: o.select_set(False)
        ob.select_set(True); bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type='DIFFUSE', pass_filter=passes, margin=0, use_clear=clear)

    def read(i):
        a = np.empty(i.size[0] * i.size[1] * 4, np.float32); i.pixels.foreach_get(a)
        return a.reshape(i.size[1], i.size[0], 4)[..., :3].copy()

    out = {}
    t = time.time()
    c.samples = spp * 3; bake(pob, {'DIRECT', 'INDIRECT'}, True); probe_all = read(pim)
    def night(on): bg.inputs[1].default_value = 0 if on else sky_on
    probe_sun = np.zeros_like(probe_all)
    if not lit: night(True); c.samples = 32; bake(pob, {'DIRECT'}, True); probe_sun = read(pim); night(False)
    print('probes', round(time.time() - t), 's', flush=True); t = time.time()
    v = lambda a: a.reshape(PH // 2, 2, PW // 2, 2, 3).mean((1, 3)).reshape(-1, 3)[:cells].reshape(-1, 6, 3)
    out['probe'] = np.maximum(v(probe_all) - v(probe_sun), 0); out['probe_sun'] = v(probe_sun) / np.maximum(s, 1e-6); out['probe_idx'] = idx
    if not only_probes:
        c.samples = spp
        for i, ob in enumerate(obs): bake(ob, {'DIRECT', 'INDIRECT'}, i == 0)
        allc = read(img); print('light', round(time.time() - t), 's', flush=True); t = time.time()
        sunc = np.zeros_like(allc)
        if not lit:
            night(True); c.samples = 16
            for i, ob in enumerate(obs): bake(ob, {'DIRECT'}, i == 0)
            sunc = read(img); print('sun', round(time.time() - t), 's', flush=True)
        if gob:
            c.samples = max(8, spp // 2); night(False); bake(gob, {'DIRECT', 'INDIRECT'}, True); ga = read(gimg); gs = np.zeros_like(ga)
            if not lit: night(True); c.samples = 16; bake(gob, {'DIRECT'}, True); gs = read(gimg)
            out['ground'] = (ga - gs).astype(np.float16); out['ground_sun'] = (gs.max(-1) / s.max()).astype(np.float16)
            print('ground', round(time.time() - t), 's', flush=True)
        out['light'] = (allc - sunc).astype(np.float16); out['sun'] = (sunc.max(-1) / s.max()).astype(np.float16)
    np.savez(os.path.join(d, sky + '_raw.npz'), **out)


main()
