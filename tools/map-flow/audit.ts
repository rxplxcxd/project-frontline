/**
 * Map flow audit: runs auditFlow() on the arena maps, a bots-only match for stuck statistics,
 * and draws an overhead route diagram per map (SVG) into documentation/maps/flow/.
 *
 *   npx tsx tools/map-flow/audit.ts [mapId ...] [--out dir] [--bots seconds] [--suffix name]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BoxFlag, Match, NavGrid, auditFlow, botName, buildCollision, getMap, selectScenario,
  type FlowReport, type MapDef, type Vec3,
} from '../../packages/game-core/src/index.js';
import '../world/given.js';

const args = process.argv.slice(2);
const opt = (k: string, d: string) => {
  const i = args.indexOf(k);
  if (i < 0) return d;
  const v = args[i + 1] ?? d;
  args.splice(i, 2);
  return v;
};
const outDir = opt('--out', 'documentation/maps/flow');
const botSeconds = Number(opt('--bots', '90'));
const suffix = opt('--suffix', '');
const ids = args.length ? args : ['blackwater', 'dead_freight'];
mkdirSync(outDir, { recursive: true });

const f1 = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : '∞');

function botStats(map: MapDef, seconds: number): { stuck: Vec3[]; kills: number; perBotMin: number } {
  if (seconds <= 0) return { stuck: [], kills: 0, perBotMin: 0 };
  const m = new Match(map, { mapId: map.id, mode: 'tdm', botDifficulty: 'veteran', seed: 11, scenario: selectScenario(map.id, 'tdm', 1), scoreLimit: 999, timeLimit: 9999 });
  const n = 8;
  for (let i = 0; i < n; i++) m.addPlayer({ id: 'b' + i, name: botName(i, 1), isBot: true, team: i % 2, primary: ['kv7', 'vx9', 'm12', 'sr3'][i % 4] });
  let kills = 0;
  for (let i = 0; i < 60 * seconds; i++) {
    m.step(1 / 60);
    for (const e of m.drainEvents()) if (e.t === 'kill') kills++;
  }
  const stuck: Vec3[] = [];
  for (const b of m.bots.values()) stuck.push(...b.stuckAt);
  return { stuck, kills, perBotMin: stuck.length / n / (seconds / 60) };
}

const TIER_COLOR = { primary: '#ff7a1a', secondary: '#2aa8ff', tertiary: '#5fd16f' } as const;
const TIER_W = { primary: 1.5, secondary: 0.85, tertiary: 0.55 } as const;
const CONT: Record<string, string> = { red: '#8e3b33', blue: '#34527a', teal: '#2f6c6c', grey: '#5d6166', orange: '#a05a2a', yellow: '#a08a2e', green: '#3f6a3a', white: '#8d9196' };

/** Terrain backdrop of a large map: 16 m cells by surface and height, merged into row runs. */
function ground(map: MapDef, X: (x: number) => string, Y: (z: number) => string, k: number): string[] {
  const t = map.terrain!, out: string[] = [], S = 16;
  const color = (x: number, z: number): string => {
    const h = t.heightAt(x, z);
    if (h < t.waterAt(x, z)) return '#16405a';
    const m = t.m[Math.round((z - t.z0) / t.cell) * t.nx + Math.round((x - t.x0) / t.cell)] ?? 1;
    const base = [[44, 32, 46], [98, 20, 26], [30, 8, 34], [30, 20, 28], [210, 6, 38], [210, 5, 34], [15, 10, 20], [14, 45, 30], [130, 24, 19], [38, 26, 30], [62, 30, 32], [30, 8, 32], [32, 24, 32]][m] ?? [98, 20, 26];
    return `hsl(${base[0]},${base[1]}%,${Math.round(base[2]! + Math.min(14, Math.floor(h / 25) * 2))}%)`;
  };
  for (let z = map.bounds.min.z; z < map.bounds.max.z; z += S) {
    let run = '', x0 = map.bounds.min.x;
    for (let x = map.bounds.min.x; x <= map.bounds.max.x; x += S) {
      const c = x < map.bounds.max.x ? color(x + S / 2, z + S / 2) : '';
      if (c === run) continue;
      if (run && run !== '#16405a') out.push(`<rect x="${X(x0)}" y="${Y(z + S)}" width="${((x - x0) * k + 0.3).toFixed(1)}" height="${(S * k + 0.3).toFixed(1)}" fill="${run}"/>`);
      run = c;
      x0 = x;
    }
  }
  return [`<rect x="${X(map.bounds.min.x)}" y="${Y(map.bounds.max.z)}" width="${((map.bounds.max.x - map.bounds.min.x) * k).toFixed(0)}" height="${((map.bounds.max.z - map.bounds.min.z) * k).toFixed(0)}" fill="#16405a"/>`, ...out];
}

function svg(map: MapDef, rep: FlowReport, stuck: Vec3[]): string {
  const large = !!map.terrain;
  const k = large ? 0.4 : 6; // px per metre
  const lw = large ? 9 : 1; // line widths in metres would vanish at island scale
  const b = map.bounds;
  const pad = 4;
  const x0 = b.min.x - pad, x1 = b.max.x + pad, z0 = b.min.z - pad, z1 = b.max.z + pad;
  const W = (x1 - x0) * k, H = (z1 - z0) * k + 120;
  const X = (x: number) => ((x - x0) * k).toFixed(1);
  const Y = (z: number) => ((z1 - z) * k).toFixed(1);
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W.toFixed(0)}" height="${H.toFixed(0)}" viewBox="0 0 ${W.toFixed(0)} ${H.toFixed(0)}" font-family="Inter, Arial, sans-serif">`);
  out.push(`<rect width="100%" height="100%" fill="#0f141a"/>`);
  out.push(`<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#151b22"/><line x1="0" y1="0" x2="0" y2="6" stroke="#22303c" stroke-width="2"/></pattern></defs>`);
  if (map.terrain) out.push(...ground(map, X, Y, k));
  // geometry, low to high
  const boxes = map.boxes.filter((bx) => !bx.far && !(bx.flags & BoxFlag.INVISIBLE) && (bx.vis !== 'invisible' || bx.role === 'stairs') && bx.max.y > -1.5 && !(bx.noCollide && bx.vis === 'rail'));
  const items: { y: number; s: string }[] = [];
  for (const bx of boxes) {
    const top = bx.max.y;
    const l = Math.max(10, Math.min(62, 22 + top * 4.5));
    let fill = `hsl(205, 10%, ${l}%)`;
    if (bx.role === 'stairs') fill = `hsl(48, 55%, ${Math.min(70, 40 + top * 3)}%)`;
    else if (bx.role === 'cover') fill = `hsl(28, 35%, ${l}%)`;
    else if (bx.vis === 'crate') fill = `hsl(30, 40%, ${l}%)`;
    else if (bx.vis === 'glass') fill = '#3b6f8f';
    const w = (bx.max.x - bx.min.x) * k, h = (bx.max.z - bx.min.z) * k;
    if (w < 0.6 || h < 0.6) continue;
    items.push({ y: top, s: `<rect x="${X(bx.min.x)}" y="${Y(bx.max.z)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${fill}" stroke="#0b0f13" stroke-width="0.4"/>` });
  }
  for (const c of map.containers) {
    if (c.y < -1.5) continue;
    const hx = c.length / 2, hz = 1.22;
    const l = 0.55 + Math.min(0.45, c.y / 12);
    items.push({ y: c.y + 2.59, s: `<rect x="${X(c.x - hx)}" y="${Y(c.z + hz)}" width="${(c.length * k).toFixed(1)}" height="${(2.44 * k).toFixed(1)}" fill="${CONT[c.color] ?? '#666'}" fill-opacity="${l.toFixed(2)}" stroke="#0b0f13" stroke-width="0.6"/>` + (c.y > 0.5 ? `<text x="${X(c.x)}" y="${(Number(Y(c.z)) + 3).toFixed(1)}" font-size="8" fill="#e8e2d6" fill-opacity="0.7" text-anchor="middle">${Math.round(c.y / 2.59) + 1}</text>` : '') });
  }
  items.sort((p, q) => p.y - q.y);
  out.push(...items.map((i) => i.s));
  // rails
  for (const bx of map.boxes) {
    if (bx.role !== 'rail' || bx.max.y < -1.5) continue;
    out.push(`<rect x="${X(bx.min.x)}" y="${Y(bx.max.z)}" width="${((bx.max.x - bx.min.x) * k).toFixed(1)}" height="${((bx.max.z - bx.min.z) * k).toFixed(1)}" fill="#c9d3dc" fill-opacity="0.55"/>`);
  }
  // routes (actual walked trails)
  const order = ['tertiary', 'secondary', 'primary'] as const;
  for (const tier of order) {
    for (const r of rep.routes.filter((q) => q.route.tier === tier)) {
      const tr = r.trail;
      // split into above-deck / below-deck runs
      let seg: Vec3[] = [];
      const flush = (below: boolean) => {
        if (seg.length > 1) {
          const d = seg.map((p, i) => `${i ? 'L' : 'M'}${X(p.x)} ${Y(p.z)}`).join(' ');
          out.push(`<path d="${d}" fill="none" stroke="${TIER_COLOR[tier]}" stroke-width="${(TIER_W[tier] * k * lw).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="${below ? 0.5 : 0.8}"${below || tier === 'tertiary' ? ' stroke-dasharray="6 5"' : ''}/>`);
        }
        seg = seg.slice(-1);
      };
      let below = (tr[0]?.y ?? 0) < -1;
      for (const p of tr) {
        const b2 = p.y < -1;
        if (b2 !== below) {
          seg.push(p);
          flush(below);
          below = b2;
        }
        seg.push(p);
      }
      flush(below);
      const lp = tr[Math.floor(tr.length * 0.3)];
      if (lp) out.push(`<text x="${X(lp.x)}" y="${(Number(Y(lp.z)) - 8).toFixed(1)}" font-size="11" font-weight="700" fill="${TIER_COLOR[tier]}" stroke="#0f141a" stroke-width="3" paint-order="stroke">${r.route.name}${r.ok ? '' : ' ✗'}</text>`);
    }
  }
  for (const p of map.pois ?? []) out.push(`<text x="${X(p.x)}" y="${Y(p.z)}" font-size="${p.minor ? 10 : 12}" font-weight="700" fill="#ffffff" fill-opacity="0.9" text-anchor="middle" stroke="#0f141a" stroke-width="3" paint-order="stroke">${p.name}</text>`);
  // capture points
  for (const c of map.capture) {
    out.push(`<circle cx="${X(c.pos.x)}" cy="${Y(c.pos.z)}" r="${(c.radius * k).toFixed(1)}" fill="#ffffff" fill-opacity="0.06" stroke="#ffffff" stroke-width="1.5" stroke-dasharray="4 3"/>`);
    out.push(`<text x="${X(c.pos.x)}" y="${(Number(Y(c.pos.z)) + 6).toFixed(1)}" font-size="18" font-weight="800" fill="#ffffff" text-anchor="middle" stroke="#0f141a" stroke-width="3" paint-order="stroke">${c.id}</text>`);
  }
  // spawns
  for (const s of rep.spawns) {
    const col = s.team === 0 ? '#4c8dff' : s.team === 1 ? '#ff5252' : '#d8d8d8';
    const sp = map.spawns[s.index]!;
    const ex = sp.pos.x + Math.sin(sp.yaw) * 1.6, ez = sp.pos.z + Math.cos(sp.yaw) * 1.6;
    out.push(`<line x1="${X(sp.pos.x)}" y1="${Y(sp.pos.z)}" x2="${X(ex)}" y2="${Y(ez)}" stroke="${col}" stroke-width="1.6"/><circle cx="${X(sp.pos.x)}" cy="${Y(sp.pos.z)}" r="3.2" fill="${col}" stroke="#0f141a" stroke-width="1"${sp.pos.y < -1 ? ' fill-opacity="0.45"' : ''}/>`);
  }
  // problems
  const cross = (p: Vec3, col: string) => `<path d="M${(Number(X(p.x)) - 5).toFixed(1)} ${(Number(Y(p.z)) - 5).toFixed(1)} l10 10 m0 -10 l-10 10" stroke="${col}" stroke-width="2.4"/>`;
  for (const r of rep.routes) {
    for (const s of r.snags) out.push(cross(s, '#ff2bd6'));
    for (const n of r.narrow) out.push(`<circle cx="${X(n.at.x)}" cy="${Y(n.at.z)}" r="6" fill="none" stroke="#ffe14d" stroke-width="2"/>`);
    for (const c of r.clutter) out.push(`<rect x="${(Number(X(c.at.x)) - 6).toFixed(1)}" y="${(Number(Y(c.at.z)) - 6).toFixed(1)}" width="12" height="12" fill="none" stroke="#ff2bd6" stroke-width="2"/>`);
  }
  for (const s of rep.stairs) if (s.issue) out.push(cross(s.bottom, '#ff3333'));
  for (const s of stuck) out.push(`<circle cx="${X(s.x)}" cy="${Y(s.z)}" r="2.6" fill="#ff2bd6" fill-opacity="0.7"/>`);
  // legend
  const ly = (z1 - z0) * k + 14;
  const leg: string[] = [];
  let lx = 14;
  const item = (svgEl: string, label: string, w = 150) => {
    leg.push(`<g transform="translate(${lx},${ly})">${svgEl}<text x="34" y="13" font-size="12" fill="#cfd8e0">${label}</text></g>`);
    lx += w;
  };
  item(`<line x1="0" y1="9" x2="28" y2="9" stroke="${TIER_COLOR.primary}" stroke-width="7" stroke-linecap="round"/>`, 'primary route');
  item(`<line x1="0" y1="9" x2="28" y2="9" stroke="${TIER_COLOR.secondary}" stroke-width="5" stroke-linecap="round"/>`, 'secondary route', 160);
  item(`<line x1="0" y1="9" x2="28" y2="9" stroke="${TIER_COLOR.tertiary}" stroke-width="3.4" stroke-dasharray="6 5"/>`, 'tertiary / secret', 160);
  item(`<line x1="0" y1="9" x2="28" y2="9" stroke="#ffffff" stroke-width="4" stroke-dasharray="6 5" stroke-opacity="0.5"/>`, 'dashed = below deck', 180);
  item(`<circle cx="8" cy="9" r="4" fill="#4c8dff"/><circle cx="20" cy="9" r="4" fill="#ff5252"/>`, 'team spawns', 130);
  item(cross({ x: x0 + 1.2, y: 0, z: z1 - 1.5 }, '#ff2bd6').replace(/M[\d.]+ [\d.]+/, 'M4 4'), 'snag', 90);
  item(`<circle cx="10" cy="9" r="6" fill="none" stroke="#ffe14d" stroke-width="2"/>`, 'too narrow', 120);
  item(`<circle cx="10" cy="9" r="3" fill="#ff2bd6"/>`, 'bot got stuck', 130);
  out.push(...leg);
  out.push(`<text x="14" y="${(ly + 52).toFixed(0)}" font-size="15" font-weight="800" fill="#f2f2f2">${map.name} — flow audit${suffix ? ' (' + suffix + ')' : ''}</text>`);
  out.push(`<text x="14" y="${(ly + 74).toFixed(0)}" font-size="12" fill="#9fb0bf">Routes are the paths simulated players actually ran (real movement code, 60 Hz). Errors: ${rep.errors.length} · warnings: ${rep.warnings.length} · spawn to spawn ${f1(rep.spawnToSpawn)} s · first contact ≈ ${f1(rep.firstContact)} s</text>`);
  out.push('</svg>');
  return out.join('\n');
}

for (const id of ids) {
  const map = getMap(id);
  const world = buildCollision(map, true);
  const t0 = Date.now();
  const nav = new NavGrid(world, map);
  const rep = auditFlow(map, world, nav);
  const bots = botStats(map, botSeconds);
  console.log(`\n=== ${map.name} (${id}) — audit ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  console.log('route | tier | ok | time s | detour | min w | median w | snags | narrow | clutter | jumps/mantles/ladders');
  for (const r of rep.routes) console.log(`${r.route.name} | ${r.route.tier} | ${r.ok ? 'yes' : 'NO'} | ${f1(r.time)} | ${r.detour.toFixed(2)} | ${f1(r.minWidth)} | ${f1(r.medianWidth)} | ${r.snags.length} | ${r.narrow.length} | ${r.clutter.length} | ${r.jumps}/${r.mantles}/${r.ladders}`);
  const st = rep.stairs;
  console.log(`stairs: ${st.filter((s) => !s.issue).length}/${st.length} pass · ladders: ${rep.ladders.filter((l) => l.up && l.down).length}/${rep.ladders.length} pass`);
  const sp = rep.spawns;
  const team = (t: number) => sp.filter((s) => s.team === t);
  for (const t of [0, 1, -1]) {
    const g = team(t);
    if (!g.length) continue;
    const ta = g.map((s) => s.toAction).sort((a, b) => a - b);
    console.log(`spawns team ${t}: ${g.length} · to action median ${f1(ta[ta.length >> 1]!)} s, max ${f1(ta[ta.length - 1]!)} s · min ways out ${Math.min(...g.map((s) => s.ways))} (corridor spawns ${g.filter((s) => s.ways === 2 && s.exits === 2).length}) · seen by enemy spawns ${g.filter((s) => s.seenByEnemySpawns > 0).length}`);
  }
  console.log(`spawn to spawn ${f1(rep.spawnToSpawn)} s · first contact ≈ ${f1(rep.firstContact)} s`);
  if (botSeconds > 0) console.log(`bots (${botSeconds} s, 8 bots): ${bots.kills} kills · stuck ${bots.stuck.length}× (${bots.perBotMin.toFixed(2)} per bot-minute)`);
  console.log(`errors ${rep.errors.length}:`);
  for (const e of rep.errors) console.log('  E ' + e);
  console.log(`warnings ${rep.warnings.length}:`);
  for (const w of rep.warnings) console.log('  W ' + w);
  if (bots.stuck.length) console.log('  bot stuck at: ' + bots.stuck.map((p) => `(${f1(p.x)}, ${f1(p.y)}, ${f1(p.z)})`).join(' '));
  writeFileSync(join(outDir, `${id}${suffix ? '-' + suffix : ''}.svg`), svg(map, rep, bots.stuck));
}
