/**
 * What destruction costs: frame times and draw calls before, during and after heavy shelling.
 *
 *   node tools/look/load.mjs <map> [--variant id] [--quality mobile-balanced] [--size 640x360]
 *                            [--port 4170] [--app dir] [--view x,z,yaw,pitch[,eyeY]] [--rockets 12] [--diff]
 *                            [--profile [ms]]  what the script did in every frame longer than that (80);
 *                            names are readable with a build made with `vite build --minify false`
 *
 * Times are the script's share of a frame (simulation, effects, sending the scene to the graphics
 * driver). The picture itself is drawn in software on a machine without a graphics card, so its time
 * says nothing about a real device; draw calls and triangles do. Frames in which a shader had to be
 * built are listed with the mesh that asked for it: it should have been ready when the map had loaded
 * (see stalls.mjs, which looks for those in all of a match).
 */
import { openMap } from './boot.mjs';
import { watchShaders } from './shaders.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const quality = opt('quality', 'mobile-balanced'), variant = opt('variant'), port = +opt('port', 4170), app = opt('app'), view = opt('view'), rockets = +opt('rockets', 12);
const diff = args.includes('--diff') && !!args.splice(args.indexOf('--diff'), 1);
const at = args.indexOf('--profile'), profile = at < 0 ? 0 : +args.splice(at, /^\d+$/.test(args[at + 1] ?? '') ? 2 : 1)[1] || 80;
const size = opt('size', '640x360').split('x').map(Number), [map] = args;
const { page, close } = await openMap({ map, variant, quality, port, app, size });
let code = 0;
try {
  await watchShaders(page);
  const cdp = profile && (await page.context().newCDPSession(page));
  if (cdp) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 400 });
    await cdp.send('Profiler.start');
  }
  const r = await page.evaluate(async ([view, rockets, diff, limit]) => {
    const F = window.__frontline, S = F.stage, sc = S.scene, e = sc.getEngine(), M = F.game.session.match, D = M.destruction;
    window.__run(false);
    e.getDeltaTime = () => window.__dt ?? 33;
    const rest = () => new Promise((r) => setTimeout(r, 0));
    const v = view ? view.split(',').map(Number) : [M.map.spawns[0].pos.x, M.map.spawns[0].pos.z, M.map.spawns[0].yaw, 0, M.map.spawns[0].pos.y + 1.62];
    const y = v[4] !== undefined ? v[4] - 1.62 : S.map.terrain ? S.map.terrain.floorAt(v[0], v[1]) + 0.02 : 0.02;
    window.__view = { x: v[0], z: v[1], yaw: v[2], pitch: v[3] ?? 0, y };
    F.game.me.hp = 1e9;
    const px = new Uint8Array(4), slow = [], long = [];
    // seen by the profiler as well: ties its clock to the page's
    const markTime = () => { const t = performance.now(); while (performance.now() - t < 40); return t; };
    const mark = markTime();
    const frame = (dt = 33) => {
      window.__dt = dt;
      e._drawCalls?.fetchNewFrame?.();
      const a = performance.now();
      window.__frame();
      const b = performance.now();
      e._gl.readPixels(0, 0, 1, 1, e._gl.RGBA, e._gl.UNSIGNED_BYTE, px);
      const fresh = window.__fresh(diff);
      if (b - a > limit) long.push([a, b]);
      if (fresh.length || b - a > 80) slow.push(`${(b - a).toFixed(0)} ms${fresh.length ? `, new shaders: ${fresh.join(' | ')}` : ''}`);
      return { js: b - a, all: performance.now() - a, calls: e._drawCalls?.current ?? 0, tris: Math.round(sc.getActiveIndices() / 3), meshes: sc.getActiveMeshes().length };
    };
    for (let i = 0; i < 6; i++) { frame(); await rest(); }
    const lib = S.mapRenderer.library;
    if (lib) await lib.prime(sc.activeCamera.globalPosition, 90000);
    for (let i = 0; i < 24; i++) { frame(); await rest(); }
    slow.length = 0;
    const sum = (name, l) => {
      const js = l.map((f) => f.js).sort((a, b) => a - b), q = (k) => js[Math.min(js.length - 1, Math.floor(js.length * k))].toFixed(1), last = l[l.length - 1], most = (k) => Math.max(...l.map((f) => f[k]));
      return { name, frames: l.length, jsMedian: q(0.5), js90: q(0.9), jsMax: q(1), calls: last.calls, callsMax: most('calls'), triangles: most('tris'), meshes: last.meshes };
    };
    const run = async (n) => { const l = []; for (let i = 0; i < n; i++) { l.push(frame()); if (i % 4 === 3) await rest(); } return l; };
    const out = [sum('before', await run(30))];
    // rockets into whatever stands in the field of view, spread over half of it
    const o = { x: v[0], y: y + 1.62, z: v[1] }, hits = [];
    for (let i = 0; i < rockets; i++) {
      const yaw = v[2] + (((i * 0.618) % 1) - 0.5) * 1.1, p = (v[3] ?? 0) + (((i * 0.381) % 1) - 0.5) * 0.25, c = Math.cos(p);
      const h = D.world.raycast(o, { x: Math.sin(yaw) * c, y: -Math.sin(p), z: Math.cos(yaw) * c }, 90, 2);
      if (h && h.t > 4) hits.push({ x: h.point.x + h.normal.x * 0.3, y: h.point.y + h.normal.y * 0.3, z: h.point.z + h.normal.z * 0.3 });
    }
    const l = [];
    for (const h of hits) {
      D.burst('rocket', h, '');
      l.push(...(await run(7)));
    }
    out.push(sum(`${hits.length} rockets, one every 0.23 s`, l), sum('the 3 s after', await run(90)));
    for (let i = 0; i < 200; i++) { window.__dt = 100; const draw = sc.render; sc.render = () => {}; window.__frame(); sc.render = draw; if (i % 20 === 19) await rest(); }
    out.push(sum('20 s later', await run(30)));
    out.push({ name: 'state', broken: D.states.size, heaps: D.rubble.size, debris: S.debris.count, worstPanelMs: +S.wreck.cost.most.toFixed(1), memoryMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : 0 });
    return { out, slow, long, mark };
  }, [view, rockets, diff, profile || 80]);
  console.log(`${map} ${variant ?? ''} ${quality} ${size.join('x')}`);
  for (const l of r.out) console.log(Object.entries(l).map(([k, v]) => (k === 'name' ? String(v).padEnd(32) : `${k} ${v}`)).join('  '));
  if (cdp) {
    const { profile: p } = await cdp.send('Profiler.stop'), nodes = new Map(p.nodes.map((n) => [n.id, n])), up = new Map();
    for (const n of p.nodes) for (const c of n.children ?? []) up.set(c, n.id);
    const times = [];
    p.timeDeltas.reduce((t, d, i) => ((times[i] = t + d), t + d), p.startTime);
    const name = (n) => `${n.callFrame.functionName || 'anonymous'}:${n.callFrame.lineNumber + 1}`;
    const zero = times[p.samples.findIndex((id) => nodes.get(id).callFrame.functionName === 'markTime')] / 1000 - r.mark;
    for (const [a, b] of r.long.slice(0, 12)) {
      const own = new Map(), all = new Map(), add = (m, k, v) => m.set(k, (m.get(k) ?? 0) + v);
      p.samples.forEach((id, i) => {
        const t = times[i] / 1000 - zero;
        if (t < a || t > b) return;
        const d = (p.timeDeltas[i + 1] ?? 0) / 1000, seen = new Set();
        add(own, name(nodes.get(id)), d);
        for (let k = id; k; k = up.get(k)) seen.add(name(nodes.get(k)));
        for (const k of seen) add(all, k, d);
      });
      const top = (m, n, less) => [...m].filter(([, v]) => v < less).sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, v]) => `${k} ${v.toFixed(0)}`).join('  ');
      console.log(`\nframe of ${(b - a).toFixed(0)} ms\n  with what it calls: ${top(all, 26, (b - a) * 0.93)}\n  itself: ${top(own, 12, 1e9)}`);
    }
  }
  if (r.slow.length) console.log('frames over 80 ms or with new shaders:\n  ' + r.slow.slice(0, 40).join('\n  '));
} catch (e) {
  console.log('FAILED', e.message);
  code = 1;
}
await close();
process.exit(code);
