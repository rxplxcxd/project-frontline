import { COLLISION_PROFILES } from '../collisionProfiles.js';
import { PLAYER_RADIUS, STAND_HEIGHT } from '../movement.js';
import type { Vec3 } from '../math.js';
import { BoxFlag, type CollisionWorld } from '../world.js';
import { buildCollision, CONTAINER_H, CONTAINER_W, type MapBox, type MapDef } from './types.js';

/**
 * Geometry validation (directive v1.1 A3). Runs over a built map and reports what a level
 * designer would otherwise find by walking it: degenerate or out-of-bounds boxes, floating or
 * intersecting containers, spawns inside geometry or without ground, props hanging in the air,
 * ladders that do not reach a floor, coplanar faces that z-fight, and boxes whose flags contradict
 * their collision profile. Errors make the map unplayable or visibly broken; warnings are worth a
 * look. Unit tests require zero errors on every playable map.
 */
export interface MapIssue {
  code: string;
  msg: string;
  at?: { x: number; y: number; z: number };
}

export interface MapReport {
  map: string;
  errors: MapIssue[];
  warnings: MapIssue[];
  stats: { boxes: number; collidable: number; containers: number; props: number; spawns: number; volumes: number; zFightPairs: number };
}

/** Props that are meant to hang from ceilings or walls (no ground needed). */
const HANGING_PROPS = new Set(['lifeboat', 'polar_rope', 'polar_lever', 'polar_oil_lamp', 'polar_lamp', 'metro_name', 'metro_vault', 'metro_vault_end', 'metro_map', 'metro_clock', 'metro_board_a', 'metro_board_b', 'metro_board_c', 'metro_board_d', 'metro_lever', 'fx_hanging', 'fx_bulkhead', 'fx_nav', 'fx_flood', 'winch', 'jackpot', 'painting0', 'painting1', 'painting2', 'painting3', 'beacon', 'crane_jib', 'crane_base', 'lifebuoy', 'signal']);

const EPS = 1e-3;

export function validateMap(map: MapDef, world: CollisionWorld = buildCollision(map)): MapReport {
  const errors: MapIssue[] = [];
  const warnings: MapIssue[] = [];
  const err = (code: string, msg: string, at?: MapIssue['at']) => errors.push({ code, msg, at });
  const warn = (code: string, msg: string, at?: MapIssue['at']) => warnings.push({ code, msg, at });
  const b0 = map.bounds;
  const center = (b: MapBox) => ({ x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: (b.min.z + b.max.z) / 2 });

  // ---- boxes ----
  let collidable = 0;
  map.boxes.forEach((b, i) => {
    const vals = [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z];
    if (vals.some((v) => !Number.isFinite(v))) return err('box-nan', `box ${i} has a non-finite coordinate`);
    const sx = b.max.x - b.min.x, sy = b.max.y - b.min.y, sz = b.max.z - b.min.z;
    if (sx < 0.004 || sy < 0.004 || sz < 0.004) err('box-degenerate', `box ${i} (${b.vis}) is thinner than 4 mm (${sx.toFixed(3)}×${sy.toFixed(3)}×${sz.toFixed(3)})`, center(b));
    if (!b.noCollide) {
      collidable++;
      if (!b.far) {
        const out = b.min.x < b0.min.x - 40 || b.max.x > b0.max.x + 40 || b.min.z < b0.min.z - 40 || b.max.z > b0.max.z + 40;
        if (out) warn('box-outside', `collidable box ${i} (${b.vis}) reaches more than 40 m past the map bounds`, center(b));
      }
    }
    const prof = COLLISION_PROFILES[b.profile ?? 'static'];
    if ((b.flags & prof.requiredFlags) !== prof.requiredFlags) err('profile-flags', `box ${i} has profile ${prof.id} but lacks its required flags`, center(b));
    if (b.flags & prof.forbiddenFlags) err('profile-flags', `box ${i} has profile ${prof.id} with a flag that profile forbids`, center(b));
    if (b.profile === 'destructible' && !(b.hp && b.hp > 0)) err('destructible-hp', `destructible box ${i} has no hit points`, center(b));
    if (prof.store !== 'box') err('profile-store', `box ${i} uses profile ${prof.id}, which is not stored as a map box`, center(b));
  });

  // ---- containers: grid alignment, support, overlaps ----
  const cs = map.containers;
  cs.forEach((c, i) => {
    if (Math.abs(c.length - 6.06) > 0.01 && Math.abs(c.length - 12.19) > 0.01) err('container-length', `container ${i} has a non-ISO length ${c.length}`, c);
    // support: ground (any collidable surface) under its footprint within 5 cm
    const hx = c.length / 2 - 0.3, hz = CONTAINER_W / 2 - 0.3;
    const g = world.groundHeight(c.x, c.z, c.y + (map.ground ? 0.25 : 0.02), 0.45, Math.min(hx, hz)); // (on natural ground it may have sunk in a little)
    const supported = g !== null && c.y - g < 0.06;
    if (!supported) {
      // a container on top of another one is supported by that one's roof (which is at c.y)
      const below = cs.some((o) => o !== c && Math.abs(o.y + CONTAINER_H - c.y) < 0.06 && Math.abs(o.x - c.x) < (o.length + c.length) / 2 - 0.5 && Math.abs(o.z - c.z) < CONTAINER_W - 0.5);
      if (!below) err('container-floating', `container ${i} floats (${g === null ? 'nothing' : (c.y - g).toFixed(2) + ' m gap'} below)`, c);
    }
    for (let j = i + 1; j < cs.length; j++) {
      const o = cs[j]!;
      const ox = Math.min(c.x + c.length / 2, o.x + o.length / 2) - Math.max(c.x - c.length / 2, o.x - o.length / 2);
      const oy = Math.min(c.y + CONTAINER_H, o.y + CONTAINER_H) - Math.max(c.y, o.y);
      const oz = Math.min(c.z + CONTAINER_W / 2, o.z + CONTAINER_W / 2) - Math.max(c.z - CONTAINER_W / 2, o.z - CONTAINER_W / 2);
      if (ox > 0.05 && oy > 0.05 && oz > 0.05) err('container-overlap', `containers ${i} and ${j} intersect (${ox.toFixed(2)}×${oy.toFixed(2)}×${oz.toFixed(2)} m)`, c);
    }
  });

  // ---- spawns: free, grounded ----
  map.spawns.forEach((s, i) => {
    const p = s.pos;
    if (world.overlaps(p.x - PLAYER_RADIUS, p.y + 0.05, p.z - PLAYER_RADIUS, p.x + PLAYER_RADIUS, p.y + STAND_HEIGHT, p.z + PLAYER_RADIUS)) err('spawn-blocked', `spawn ${i} (team ${s.team}) is inside geometry`, p);
    const g = world.groundHeight(p.x, p.z, p.y + 0.3, 3, 0.1);
    if (g === null || p.y - g > 0.35) err('spawn-no-ground', `spawn ${i} has no ground within 0.35 m`, p);
  });

  // ---- props: grounded, not buried ----
  map.props.forEach((pr, i) => {
    if (HANGING_PROPS.has(pr.type) || pr.type.startsWith('fx_')) return;
    const p = pr.pos;
    const g = world.groundHeight(p.x, p.z, p.y + 0.05, 4, 0.05);
    if (g === null || p.y - g > 0.12) warn('prop-floating', `prop ${i} (${pr.type}) floats ${g === null ? 'over nothing' : (p.y - g).toFixed(2) + ' m'} above the surface`, p);
    else if (g - p.y > 0.12) warn('prop-buried', `prop ${i} (${pr.type}) is ${(g - p.y).toFixed(2)} m inside the surface`, p);
  });

  // ---- volumes ----
  for (const v of map.volumes ?? []) {
    if (v.kind === 'ladder') {
      const cx = (v.min.x + v.max.x) / 2, cz = (v.min.z + v.max.z) / 2;
      const g = world.groundHeight(cx, cz, v.min.y + 0.2, 1, 0.1);
      if (g === null || Math.abs(g - v.min.y) > 0.25) err('ladder-no-floor', 'ladder bottom is not on a floor', { x: cx, y: v.min.y, z: cz });
      const n = v.normal!;
      // a climber hugs the wall: centre one radius out from it; the whole climb must be free
      const wx = n.x > 0 ? v.min.x : n.x < 0 ? v.max.x : cx, wz = n.z > 0 ? v.min.z : n.z < 0 ? v.max.z : cz;
      const px = wx + n.x * (PLAYER_RADIUS + 0.01), pz = wz + n.z * (PLAYER_RADIUS + 0.01);
      for (let y = v.min.y + 0.05; y < v.max.y - STAND_HEIGHT * 0.5; y += 0.5) {
        if (world.overlaps(px - PLAYER_RADIUS, y, pz - PLAYER_RADIUS, px + PLAYER_RADIUS, y + STAND_HEIGHT, pz + PLAYER_RADIUS)) {
          err('ladder-blocked', `ladder climb blocked ${(y - v.min.y).toFixed(1)} m up`, { x: px, y, z: pz });
          break;
        }
      }
      const tx = cx - n.x * 0.9, tz = cz - n.z * 0.9;
      const top = world.groundHeight(tx, tz, v.max.y + 0.3, 0.6, 0.1);
      if (top === null) err('ladder-no-top', 'ladder top does not lead onto a platform', { x: tx, y: v.max.y, z: tz });
    } else if (v.kind === 'zipline') {
      const a = v.a!, b = v.b!;
      const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      if (len < 5) err('zip-short', `zipline only ${len.toFixed(1)} m long`, a);
      // the rider's body must be clear along the cable
      const steps = Math.ceil(len / 2);
      for (let k = 1; k < steps; k++) {
        const t = k / steps;
        const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t - 2.05, z = a.z + (b.z - a.z) * t;
        if (world.overlaps(x - 0.3, y, z - 0.3, x + 0.3, y + 1.8, z + 0.3)) {
          err('zip-blocked', `zipline rider path blocked at ${Math.round(t * 100)} %`, { x, y, z });
          break;
        }
      }
    } else if (v.kind === 'trigger' && !v.id) err('trigger-unnamed', 'trigger volume without an id', v.min);
  }

  // ---- coplanar overlapping faces of visible boxes (z-fighting) ----
  const vis = map.boxes.filter((b) => b.vis !== 'invisible' && !b.far);
  let zf = 0;
  const axes = ['x', 'y', 'z'] as const;
  /** Is any of what the two have in common open to the eye? What a ceiling or a wall lies against is seen by nobody. */
  const open = (a: MapBox, b: MapBox, ax: 'x' | 'y' | 'z', u: 'x' | 'y' | 'z', w: 'x' | 'y' | 'z', at: number): boolean => {
    const u0 = Math.max(a.min[u], b.min[u]), u1 = Math.min(a.max[u], b.max[u]), w0 = Math.max(a.min[w], b.min[w]), w1 = Math.min(a.max[w], b.max[w]);
    return [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]].some(([k, l]) => {
      const p = { x: 0, y: 0, z: 0 };
      p[ax] = at;
      p[u] = u0 + (u1 - u0) * k!;
      p[w] = w0 + (w1 - w0) * l!;
      return !vis.some((q) => axes.every((n) => q.min[n] < p[n] && q.max[n] > p[n]));
    });
  };
  for (let i = 0; i < vis.length; i++) {
    const a = vis[i]!;
    for (let j = i + 1; j < vis.length; j++) {
      const b = vis[j]!;
      if (a.max.x < b.min.x - EPS || b.max.x < a.min.x - EPS || a.max.y < b.min.y - EPS || b.max.y < a.min.y - EPS || a.max.z < b.min.z - EPS || b.max.z < a.min.z - EPS) continue;
      for (const ax of axes) {
        const [u, w] = axes.filter((k) => k !== ax) as [typeof ax, typeof ax];
        const ou = Math.min(a.max[u], b.max[u]) - Math.max(a.min[u], b.min[u]);
        const ow = Math.min(a.max[w], b.max[w]) - Math.max(a.min[w], b.min[w]);
        if (ou < 0.05 || ow < 0.05) continue;
        // same-facing faces on one plane: max/max or min/min. Bottom faces (y min) are skipped:
        // walls and floors that start at the same ground level are never seen from below.
        if (Math.abs(a.max[ax] - b.max[ax]) < EPS || (ax !== 'y' && Math.abs(a.min[ax] - b.min[ax]) < EPS)) {
          if (a.vis !== b.vis && [Math.abs(a.max[ax] - b.max[ax]) < EPS ? a.max[ax] + 0.01 : null, ax !== 'y' && Math.abs(a.min[ax] - b.min[ax]) < EPS ? a.min[ax] - 0.01 : null].some((at) => at !== null && open(a, b, ax, u, w, at))) zf++;
          break;
        }
      }
    }
  }
  // ---- what moves: nothing stands in its way, and one gets to every lever ----
  for (const d of map.machines ?? []) {
    /** One solid part on its way from here to there (straight along one axis): does it go through something that stands? */
    const way = (h: MapBox, turn: 1 | -1, from: Vec3, to: Vec3, what: string) => {
      const e = 0.04, x0 = turn > 0 ? h.min.x : -h.max.x, x1 = turn > 0 ? h.max.x : -h.min.x, z0 = turn > 0 ? h.min.z : -h.max.z, z1 = turn > 0 ? h.max.z : -h.min.z;
      const hit = world.query(
        Math.min(from.x, to.x) + x0 + e, Math.min(from.y, to.y) + h.min.y + e, Math.min(from.z, to.z) + z0 + e,
        Math.max(from.x, to.x) + x1 - e, Math.max(from.y, to.y) + h.max.y - e, Math.max(from.z, to.z) + z1 - e, []).find((b) => b.mover === undefined && !(b.flags & BoxFlag.INVISIBLE));
      if (hit) err('machine-blocked', `${d.id}: ${what} goes through something solid`, { x: (hit.min.x + hit.max.x) / 2, y: (hit.min.y + hit.max.y) / 2, z: (hit.min.z + hit.max.z) / 2 });
      return !hit;
    };
    const solid = (p: { boxes: MapBox[] }) => p.boxes.filter((b) => !b.noCollide);
    if (d.kind === 'train') {
      for (const t of d.tracks) for (const [k, c] of d.cars.entries()) for (const turn of [1, -1] as const)
        solid(c.part).every((h) => way(h, turn, { x: b0.min.x, y: t.y, z: t.z }, { x: b0.max.x, y: t.y, z: t.z }, `car ${k} on the ${t.name}`));
    } else if (d.kind === 'shuttle') {
      const lift = d.up?.by ?? 0;
      for (const [i, a] of d.stops.entries()) {
        const b = d.stops[(i + 1) % d.stops.length]!, up = (p: Vec3) => ({ x: p.x, y: p.y + lift, z: p.z });
        for (const h of solid(d.part)) if (!way(h, 1, a.at, up(a.at), `the way up from ${a.name}`) || !way(h, 1, up(a.at), up(b.at), `the way from ${a.name} to ${b.name}`)) break;
      }
    }
    d.controls.forEach((c, i) => {
      // (one that rides along is reached from the floor it rides with)
      if (c.aboard && d.kind === 'platform') {
        if (!d.part.boxes.some((b) => !b.noCollide && b.max.y < c.at.y - 0.2 && b.max.y > c.at.y - 2.1 && b.min.x < c.at.x + 1 && b.max.x > c.at.x - 1 && b.min.z < c.at.z + 1 && b.max.z > c.at.z - 1)) err('machine-control', `${d.id}: no floor before control ${i}`, c.at);
        return;
      }
      const reach = (c.reach ?? 1.5) - 0.15;
      for (let k = 0; k < 48; k++) {
        const r = reach * (k < 24 ? 1 : 0.6), x = c.at.x + Math.sin((k / 12) * Math.PI) * r, z = c.at.z + Math.cos((k / 12) * Math.PI) * r, y = world.groundHeight(x, z, c.at.y, 2.1);
        if (y !== null && c.at.y - y > 0.2 && !world.overlaps(x - PLAYER_RADIUS, y + 0.05, z - PLAYER_RADIUS, x + PLAYER_RADIUS, y + STAND_HEIGHT, z + PLAYER_RADIUS)) return;
      }
      err('machine-control', `${d.id}: nobody can stand at control ${i}`, c.at);
    });
  }

  if (zf) warn('z-fight', `${zf} pairs of differently textured coplanar faces (possible z-fighting)`);

  return {
    map: map.id,
    errors,
    warnings,
    stats: { boxes: map.boxes.length, collidable, containers: cs.length, props: map.props.length, spawns: map.spawns.length, volumes: (map.volumes ?? []).length, zFightPairs: zf },
  };
}

/** Bullet-blocking check helper for tests: true when a box stops rounds (not shoot-through). */
export function blocksBullets(b: MapBox): boolean {
  return !b.noCollide && (b.flags & (BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE)) === 0;
}
