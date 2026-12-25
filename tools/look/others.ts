/**
 * Somebody of the game as others see them, in motion, without a browser: the real rules, the real figure and its hands, drawn as plain shaded
 * shapes. For judging movement: a strip of pictures of one action takes seconds.
 *
 * Run: npx tsx tools/look/others.ts <out.jpg> <weapon[>other]>[,…] <action>[,…] [--at 0,0.1,…] [--cols n] [--size 190x250] [--who fcig_0]
 *   [--from 60] [--high 8] [--far 3.6] [--all <dir>]
 * --from: from where one looks (degrees from ahead of them, clockwise from above); --high: how far from above.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import type { InstancedMesh, Mesh } from '../../apps/game-client/src/engine/babylon.js';
import { ACTIONS, Actor, theatre } from '../../tests/unit/actor.js';

const DEG = Math.PI / 180, S = 2;
const args = process.argv.slice(2), opt = (k: string, d: string): string => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1]! : d);
const [out, guns, acts] = args;
if (!out || !guns || !acts) throw new Error('npx tsx tools/look/others.ts <out.jpg> <weapon…> <action…>');
const [W, H] = opt('size', '190x250').split('x').map(Number) as [number, number], w2 = W * S, h2 = H * S, FROM = Number(opt('from', '60')) * DEG, HIGH = Number(opt('high', '8')) * DEG, FAR = Number(opt('far', '3.6'));
const wanted = opt('at', '').split(',').filter(Boolean).map(Number), TAN = 0.36;
const T = await theatre(opt('who', 'fcig_0'));
const depth = new Float32Array(w2 * h2), tone = new Float32Array(w2 * h2 * 3);

function draw(a: Actor): Uint8Array {
  const p = a.pos, mid = { x: p.x, y: p.y + 0.86 * (W < H ? 1 : 0.9), z: p.z }, yaw = FROM + Math.PI, f = { x: Math.sin(yaw) * Math.cos(HIGH), y: -Math.sin(HIGH), z: Math.cos(yaw) * Math.cos(HIGH) };
  const r = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) }, u = { x: f.y * r.z - f.z * r.y, y: f.z * r.x - f.x * r.z, z: f.x * r.y - f.y * r.x }, e = { x: mid.x - f.x * FAR, y: mid.y - f.y * FAR, z: mid.z - f.z * FAR };
  const ty = TAN, tx = (TAN * W) / H, light = { x: r.x * -0.45 + u.x * 0.7 - f.x * 0.55, y: r.y * -0.45 + u.y * 0.7 - f.y * 0.55, z: r.z * -0.45 + u.z * 0.7 - f.z * 0.55 };
  depth.fill(0);
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
    const q = ((x + 0.5) / w2 * 2 - 1) * tx, v = (1 - (y + 0.5) / h2 * 2) * ty, d = { x: f.x + r.x * q + u.x * v, y: f.y + r.y * q + u.y * v, z: f.z + r.z * q + u.z * v }, n = Math.hypot(d.x, d.y, d.z);
    const hit = a.world.raycast(e, { x: d.x / n, y: d.y / n, z: d.z / n }, 40), i = y * w2 + x;
    let g = 205;
    if (hit) {
      const { point: c, normal: m } = hit, on = (k: number): boolean => Math.abs(k * 2 - Math.round(k * 2)) < 0.012 * hit.t;
      g = (Math.abs(m.y) > 0.5 ? 172 : Math.abs(m.x) > 0.5 ? 128 : 146) - ((Math.abs(m.x) < 0.5 && on(c.x)) || (Math.abs(m.y) < 0.5 && on(c.y)) || (Math.abs(m.z) < 0.5 && on(c.z)) ? 26 : 0);
      depth[i] = n / hit.t;
    }
    tone[i * 3] = g * 0.96;
    tone[i * 3 + 1] = g;
    tone[i * 3 + 2] = g * 1.04;
  }
  for (const m of a.rig.parts) {
    if (!m.isEnabled() || !m.layerMask) continue;
    const src = ((m as InstancedMesh).sourceMesh ?? m) as Mesh;
    m.skeleton?.prepare(true);
    const pos = m.skeleton ? (m as Mesh).getPositionData(true, false)! : src.getVerticesData('position')!, ix = src.getIndices()!, w = m.computeWorldMatrix(true).m, n = pos.length / 3, s = new Float32Array(n * 3), o = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const X = pos[i * 3]!, Y = pos[i * 3 + 1]!, Z = pos[i * 3 + 2]!, wx = X * w[0]! + Y * w[4]! + Z * w[8]! + w[12]! - e.x, wy = X * w[1]! + Y * w[5]! + Z * w[9]! + w[13]! - e.y, wz = X * w[2]! + Y * w[6]! + Z * w[10]! + w[14]! - e.z;
      o[i * 3] = wx; o[i * 3 + 1] = wy; o[i * 3 + 2] = wz;
      const z = wx * f.x + wy * f.y + wz * f.z;
      s[i * 3] = (((wx * r.x + wy * r.y + wz * r.z) / z / tx + 1) / 2) * w2 - 0.5;
      s[i * 3 + 1] = ((1 - (wx * u.x + wy * u.y + wz * u.z) / z / ty) / 2) * h2 - 0.5;
      s[i * 3 + 2] = z;
    }
    const base = m.skeleton ? [150, 156, 142] : /in_hand/.test(m.name) ? [226, 150, 74] : /_mag/.test(m.parent?.name ?? '') ? [96, 110, 150] : [74, 78, 86];
    for (let t = 0; t < ix.length; t += 3) {
      const A = ix[t]! * 3, B = ix[t + 1]! * 3, C = ix[t + 2]! * 3, az = s[A + 2]!, bz = s[B + 2]!, cz = s[C + 2]!;
      const ax = s[A]!, ay = s[A + 1]!, bx = s[B]!, by = s[B + 1]!, cx = s[C]!, cy = s[C + 1]!, area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-9 || az < 0.1) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(w2 - 1, Math.floor(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(h2 - 1, Math.floor(Math.max(ay, by, cy)));
      if (x0 > x1 || y0 > y1) continue;
      const e1x = o[B]! - o[A]!, e1y = o[B + 1]! - o[A + 1]!, e1z = o[B + 2]! - o[A + 2]!, e2x = o[C]! - o[A]!, e2y = o[C + 1]! - o[A + 1]!, e2z = o[C + 2]! - o[A + 2]!;
      let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      const l = Math.hypot(nx, ny, nz) || 1, flip = nx * o[A]! + ny * o[A + 1]! + nz * o[A + 2]! > 0 ? -1 : 1;
      nx *= flip / l; ny *= flip / l; nz *= flip / l;
      const lit = 0.34 + 0.8 * Math.max(0, nx * light.x + ny * light.y + nz * light.z);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const k = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area, v = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area, q = 1 - k - v;
        if (k < 0 || v < 0 || q < 0) continue;
        const z = k / az + v / bz + q / cz, i = y * w2 + x;
        if (z <= depth[i]!) continue;
        depth[i] = z;
        for (let c = 0; c < 3; c++) tone[i * 3 + c] = Math.min(255, base[c]! * lit);
      }
    }
  }
  const px = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) {
    let sum = 0;
    for (let b = 0; b < S; b++) for (let k = 0; k < S; k++) sum += tone[((y * S + b) * w2 + x * S + k) * 3 + c]!;
    px[(y * W + x) * 3 + c] = sum / (S * S);
  }
  return px;
}

const rows: { label: string; shots: { px: Uint8Array; t: number }[] }[] = [];
for (const act of acts.split(',')) for (const gun of guns.split(',')) {
  const A = ACTIONS[act];
  if (!A) throw new Error(`${act}? one of ${Object.keys(ACTIONS).join(' ')}`);
  const a = new Actor(T, 60, A, gun), due = [...(wanted.length ? wanted : A.at)], shots: { px: Uint8Array; t: number }[] = [];
  const dir = opt('all', '');
  if (dir) mkdirSync(dir, { recursive: true });
  a.run(dir ? A.time : due.at(-1)! + 0.02, (t) => {
    if (dir ? t < 0 : !due.length || t < due[0]! - 1e-6) return;
    due.shift();
    shots.push({ px: draw(a), t });
  });
  a.dispose();
  if (dir) await Promise.all(shots.map((s, i) => sharp(Buffer.from(s.px), { raw: { width: W, height: H, channels: 3 } }).png().toFile(`${dir}/${String(i).padStart(4, '0')}.png`)));
  else rows.push({ label: `${gun} ${act}`, shots });
}
if (rows.length) {
  const cols = Number(opt('cols', String(Math.max(...rows.map((r) => r.shots.length))))), parts: sharp.OverlayOptions[] = [];
  let y = 0;
  for (const r of rows) {
    r.shots.forEach((s, i) => {
      const left = (i % cols) * W, top = (y + Math.floor(i / cols)) * H, text = `${i ? '' : r.label + '  '}${s.t.toFixed(2)}`;
      parts.push({ input: Buffer.from(s.px), raw: { width: W, height: H, channels: 3 }, left, top });
      parts.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><text x="4" y="13" font-family="sans-serif" font-size="12" fill="#fff" stroke="#000" stroke-width="2.4" paint-order="stroke">${text.replace(/>/g, '&gt;')}</text></svg>`), left, top });
    });
    y += Math.ceil(r.shots.length / cols);
  }
  await sharp({ create: { width: cols * W, height: y * H, channels: 3, background: '#444' } }).composite(parts).jpeg({ quality: 84 }).toFile(out);
}
process.exit(0);
