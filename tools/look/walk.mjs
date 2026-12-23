/**
 * A walk through every place of a map a player can get to, looking for what is wrong with the picture.
 *
 *   node tools/look/walk.mjs <map> [--variant id] [--step 6] [--max 220] [--quality pc-high]
 *                            [--size 384x216] [--port 4171] [--out dir] [--app dir] [--walkers 2]
 *
 * Places are spread over the bots' navigation grid (everything reachable from the spawns, all
 * floors). In each one the camera looks four ways and measures how much of the picture is black or
 * burnt out and how much of it is plain (no texture, no detail). Then an opponent is put in view a
 * few metres away and drawn with and without: the difference is how well one can make them out.
 * Several walkers (browsers, each on its own port from --port on) share the places between them.
 *
 * Writes report.json, a picture of every view, and lists.json (the worst views per kind, for a
 * contact sheet). Exit code 1 when more than 2 % of the views fail a limit.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { openMap } from './boot.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const variant = opt('variant'), step = +opt('step', 6), max = +opt('max', 220), quality = opt('quality', 'pc-high'), port = +opt('port', 4171), app = opt('app'), walkers = +opt('walkers', 2);
const [w, h] = opt('size', '384x216').split('x').map(Number);
const out0 = opt('out');
const map = args.shift(), out = resolve(out0 ?? `tests/browser/out/walk/${map}`);
mkdirSync(out, { recursive: true });

/** What counts as a fault. Shares are of the picture, `seen` is the mean difference in 0..255. */
export const LIMITS = { black: 0.3, burnt: 0.3, plain: 0.55, seen: 7 };

const t0 = Date.now();
const open = await Promise.all(Array.from({ length: walkers }, (_, i) => openMap({ map, variant, quality, port: port + i, app, size: [w, h] })));
let code = 0;
try {
  const start = ({ page }) => page.evaluate(([step, max]) => {
    const g = window.__frontline.game, m = g.session.match, nav = m.nav, n = nav.gridCount;
    const seen = new Uint8Array(nav.size), queue = [];
    for (const s of m.map.spawns) {
      const i = nav.nearest({ x: s.pos.x, y: s.pos.y + 0.3, z: s.pos.z });
      if (i >= 0 && !seen[i]) (seen[i] = 1), queue.push(i);
    }
    for (let q = 0; q < queue.length; q++) for (let k = nav.adjStart[queue[q]]; k < nav.adjStart[queue[q] + 1]; k++) if (!seen[nav.adjTo[k]]) (seen[nav.adjTo[k]] = 1), queue.push(nav.adjTo[k]);
    // spread out: every place at least `step` from the others (floors count twice)
    const cell = new Map(), pick = [], key = (x, y, z) => `${Math.floor(x / step)}_${Math.floor((y * 2) / step)}_${Math.floor(z / step)}`;
    // a fixed shuffle, so that a second walk visits the same places
    let r = 7;
    const list = queue.filter((i) => i < n);
    for (let i = list.length - 1; i > 0; i--) { r = (r * 9301 + 49297) % 233280; const j = Math.floor((r / 233280) * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    for (const i of list) {
      const x = nav.px[i], y = nav.py[i], z = nav.pz[i];
      let near = false;
      for (let a = -1; a <= 1 && !near; a++) for (let b = -1; b <= 1 && !near; b++) for (let c = -1; c <= 1 && !near; c++)
        for (const p of cell.get(key(x + a * step, y + (b * step) / 2, z + c * step)) ?? []) if (Math.hypot(p.x - x, (p.y - y) * 2, p.z - z) < step) near = true;
      if (near) continue;
      const p = { x, y, z, i }, k = key(x, y, z);
      cell.get(k)?.push(p) ?? cell.set(k, [p]);
      pick.push(p);
      if (pick.length >= max) break;
    }
    pick.sort((a, b) => Math.round(a.x / 12) - Math.round(b.x / 12) || a.z - b.z);
    window.__walk = { pick, list };
    window.__run(false);
    return pick.map((p) => ({ x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) }));
  }, [step, max]);
  const places = (await Promise.all(open.map(start)))[0];
  console.log(`${map}: ${places.length} places, ready after ${Math.round((Date.now() - t0) / 1000)} s`);
  const views = [];
  let done = 0;
  const visit = async (page, i) => {
    const res = await page.evaluate(async (i) => {
      const F = window.__frontline, g = F.game, s = F.stage, e = s.scene.getEngine(), W = e.getRenderWidth(), H = e.getRenderHeight(), m = g.session.match;
      const p = window.__walk.pick[i], zone = (() => { let b = null, v = Infinity; for (const z of m.map.zones) if (p.x >= z.min.x && p.x <= z.max.x && p.y + 1 >= z.min.y && p.y + 1 <= z.max.y && p.z >= z.min.z && p.z <= z.max.z) { const q = (z.max.x - z.min.x) * (z.max.z - z.min.z) * (z.max.y - z.min.y); if (q < v) (v = q), (b = z.name); } return b; })();
      const cv = (window.__cv ??= Object.assign(document.createElement('canvas'), { width: W, height: H })), ctx = cv.getContext('2d');
      const shot = async (jpg) => {
        window.__frame();
        const d = await e.readPixels(0, 0, W, H), px = new Uint8ClampedArray(d.buffer, d.byteOffset, W * H * 4);
        let url = null;
        if (jpg) {
          const im = ctx.createImageData(W, H);
          for (let y = 0; y < H; y++) im.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
          for (let k = 3; k < im.data.length; k += 4) im.data[k] = 255;
          ctx.putImageData(im, 0, 0);
          url = cv.toDataURL('image/jpeg', 0.8);
        }
        return { px: px.slice(), url };
      };
      const lum = (a, k) => 0.2126 * a[k] + 0.7152 * a[k + 1] + 0.0722 * a[k + 2];
      const eye = s.renderer.camera.globalPosition.clone().set(p.x, p.y + 1.64, p.z);
      const lib = s.mapRenderer.library;
      const out = [];
      window.__enemy = null;
      for (let k = 0; k < 4; k++) {
        const yaw = 0.35 + (k * Math.PI) / 2;
        window.__view = { x: p.x, y: p.y + 0.02, z: p.z, yaw, pitch: 0.03 };
        if (k === 0) {
          // here: the furniture around it stands, the camera has arrived and the eye is used to it
          await lib?.prime(eye, 20000);
          window.__frame();
          s.atmosphere.settleEye(eye);
        }
        // straight at a wall there is nothing to judge
        const hit = m.world.raycast({ x: p.x, y: p.y + 1.62, z: p.z }, { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) }, 60, 2);
        const { px, url } = await shot(true);
        let black = 0, burnt = 0, sum = 0, tiles = 0, plain = 0;
        for (let q = 0; q < px.length; q += 4) {
          const hi = Math.max(px[q], px[q + 1], px[q + 2]), lo = Math.min(px[q], px[q + 1], px[q + 2]);
          if (hi < 11) black++;
          if (lo > 249) burnt++;
          sum += lum(px, q);
        }
        for (let y = 0; y + 8 <= H; y += 8) for (let x = 0; x + 8 <= W; x += 8) {
          let a = 1e9, b = -1e9, mean = 0;
          for (let yy = 0; yy < 8; yy++) for (let xx = 0; xx < 8; xx++) { const l = lum(px, ((y + yy) * W + x + xx) * 4); a = Math.min(a, l); b = Math.max(b, l); mean += l / 64; }
          tiles++;
          if (b - a < 2.2 && mean > 11 && mean < 249) plain++;
        }
        const n = W * H;
        out.push({ k, yaw: +yaw.toFixed(2), free: +(hit?.t ?? 60).toFixed(1), black: +(black / n).toFixed(3), burnt: +(burnt / n).toFixed(3), mean: Math.round(sum / n), plain: +(plain / tiles).toFixed(3), url });
      }
      // an opponent a few metres off
      let foe = null, bd = 1e9;
      for (const j of window.__walk.list) {
        const nav = m.nav, x = nav.px[j], y = nav.py[j], z = nav.pz[j], d = Math.hypot(x - p.x, z - p.z);
        if (d < 5 || d > 10 || Math.abs(y - p.y) > 1.2 || Math.abs(d - 7) > bd) continue;
        if (!m.los({ x: p.x, y: p.y + 1.62, z: p.z }, { x, y: y + 1.2, z }) || !m.los({ x: p.x, y: p.y + 1.62, z: p.z }, { x, y: y + 0.4, z })) continue;
        bd = Math.abs(d - 7);
        foe = { x, y, z, d };
        if (bd < 0.4) break;
      }
      let enemy = null;
      if (foe) {
        const yaw = Math.atan2(foe.x - p.x, foe.z - p.z);
        foe.yaw = yaw + Math.PI;
        window.__view = { x: p.x, y: p.y + 0.02, z: p.z, yaw, pitch: 0.06 };
        const a = await shot(false);
        window.__enemy = foe;
        window.__frame();
        const b = await shot(true);
        window.__enemy = null;
        // where the figure stands in the picture
        const cam = s.scene.activeCamera, f = H / 2 / Math.tan(cam.fov / 2), up = (y) => H / 2 + f * Math.tan(Math.atan2(y - (p.y + 1.62), foe.d) + 0.06);
        const y0 = Math.max(0, Math.floor(up(foe.y))), y1 = Math.min(H - 1, Math.ceil(up(foe.y + 1.85))), x0 = Math.floor(W / 2 - (f * 0.45) / foe.d), x1 = Math.ceil(W / 2 + (f * 0.45) / foe.d);
        const diff = [];
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const q = (y * W + x) * 4; diff.push(Math.max(Math.abs(a.px[q] - b.px[q]), Math.abs(a.px[q + 1] - b.px[q + 1]), Math.abs(a.px[q + 2] - b.px[q + 2]))); }
        diff.sort((u, v) => v - u);
        // the figure fills about a third of its frame: the mean over the strongest third
        const top = diff.slice(0, Math.max(1, Math.floor(diff.length / 3)));
        enemy = { d: +foe.d.toFixed(1), seen: +(top.reduce((u, v) => u + v, 0) / top.length).toFixed(1), url: b.url };
      }
      return { zone, views: out, enemy };
    }, i);
    for (const v of res.views) {
      const name = `${String(i).padStart(3, '0')}_${v.k}.jpg`;
      writeFileSync(join(out, name), Buffer.from(v.url.split(',')[1], 'base64'));
      delete v.url;
      views.push({ name, at: places[i], zone: res.zone, ...v });
    }
    if (res.enemy) {
      const name = `${String(i).padStart(3, '0')}_e.jpg`;
      writeFileSync(join(out, name), Buffer.from(res.enemy.url.split(',')[1], 'base64'));
      delete res.enemy.url;
      views.push({ name, at: places[i], zone: res.zone, k: 'e', ...res.enemy });
    }
    if (++done % 10 === 0) console.log(`${done} places, ${Math.round((Date.now() - t0) / 1000)} s`);
  };
  // every walker takes the next place on the list
  let next = 0;
  await Promise.all(open.map(async ({ page }) => { while (next < places.length) await visit(page, next++); }));
  views.sort((a, b) => (a.name < b.name ? -1 : 1));
  const free = views.filter((v) => v.k !== 'e' && v.free > 1.2), foes = views.filter((v) => v.k === 'e');
  const worst = (l, key, n = 12, asc = false) => [...l].sort((a, b) => (asc ? a[key] - b[key] : b[key] - a[key])).slice(0, n);
  const lists = { black: worst(free, 'black'), burnt: worst(free, 'burnt'), plain: worst(free, 'plain'), unseen: worst(foes, 'seen', 12, true) };
  const share = (l, f) => +((l.filter(f).length / Math.max(1, l.length)) * 100).toFixed(1);
  const summary = {
    map, variant: variant ?? 'default', quality, places: places.length, views: free.length, opponents: foes.length,
    tooBlack: share(free, (v) => v.black > LIMITS.black), tooBurnt: share(free, (v) => v.burnt > LIMITS.burnt), tooPlain: share(free, (v) => v.plain > LIMITS.plain), unseen: share(foes, (v) => v.seen < LIMITS.seen),
    meanBrightness: Math.round(free.reduce((a, v) => a + v.mean, 0) / Math.max(1, free.length)), medianSeen: [...foes].sort((a, b) => a.seen - b.seen)[foes.length >> 1]?.seen,
  };
  writeFileSync(join(out, 'report.json'), JSON.stringify({ summary, limits: LIMITS, views }, null, 1));
  writeFileSync(join(out, 'lists.json'), JSON.stringify(Object.fromEntries(Object.entries(lists).map(([k, l]) => [k, l.map((v) => v.name)]))));
  console.log(`${Math.round((Date.now() - t0) / 1000)} s`, JSON.stringify(summary));
  for (const [k, l] of Object.entries(lists)) console.log(k, l.slice(0, 6).map((v) => `${v.name} ${v.zone ?? '-'} (${v.at.x}, ${v.at.y}, ${v.at.z}) ${k === 'unseen' ? v.seen : v[k]}`).join(' | '));
  if (summary.tooBlack > 2 || summary.tooBurnt > 2 || summary.unseen > 2) code = 1;
} catch (e) {
  console.log('FAILED', e.stack ?? e.message);
  code = 1;
}
await Promise.all(open.map((o) => o.close()));
process.exit(code);
