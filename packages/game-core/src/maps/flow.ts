import type { Vec3 } from '../math.js';
import { MoveEvent, PLAYER_RADIUS, STAND_HEIGHT, createMoveState, emptyInput, ladderPush, stepMovement } from '../movement.js';
import { ducks, LinkType, NavGrid } from '../nav.js';
import { BoxFlag, type CollisionWorld } from '../world.js';
import { buildCollision, stairEnds, type MapBox, type MapDef, type RouteDef, type RouteTier, type StairDef } from './types.js';

/**
 * Flow audit (documentation/MAP_FLOW_AUDIT.md). Checks what a level designer checks by playing:
 * can a player actually run every designed route, where do they snag, how wide is the lane they
 * ran through, what is standing in it, do the stairs and ladders work, where do spawns face and
 * how long until the first fight. Walkers use the real movement code (stepMovement at the server
 * tick) and follow the bots' nav grid, so a route only passes if a player body gets through it.
 */

/** Minimum clear width (wall to wall, metres) a route of each tier must keep. */
export const MIN_WIDTH: Record<RouteTier, number> = { primary: 2.4, secondary: 1.3, tertiary: 0.85 };
/** A snag: the walker is pushing but moved less than this in half a second. */
const SNAG_MOVE = 0.25;
const DT = 1 / 60;

export interface WalkResult {
  ok: boolean;
  reason?: 'no-path' | 'stuck' | 'fell' | 'timeout';
  /** Seconds of sprinting it took. */
  time: number;
  /** Metres travelled (3D). */
  dist: number;
  /** Positions every ~0.5 m along the way actually walked. */
  trail: Vec3[];
  /** Where the walker stalled although it was pushing (collision snags). */
  snags: Vec3[];
  jumps: number;
  mantles: number;
  ladders: number;
  end: Vec3;
  /** The nav grid had no path and the walker went straight at the target (opts.direct). */
  direct?: boolean;
}

export interface WalkOpts {
  sprint?: boolean;
  maxTime?: number;
  killY?: number;
  /**
   * Where the nav grid has no path, walk straight at the target like a player would. For maps
   * with open terrain, whose nav covers only built surfaces (the result says it was needed).
   */
  direct?: boolean;
  /** Ways one has to duck through. */
  map?: MapDef;
}

/**
 * Runs a simulated player from `from` to `to` along the nav grid with the real movement code.
 * Steering follows the bots' rules (advance at 0.6 m, jump on jump links and steps over 0.9 m,
 * walk into ladders). Returns where it went, how long it took and where it got stuck.
 */
export function walk(world: CollisionWorld, nav: NavGrid, from: Vec3, to: Vec3, o: WalkOpts = {}): WalkResult {
  const s = createMoveState({ x: from.x, y: from.y + 0.02, z: from.z });
  const inp = emptyInput();
  for (let i = 0; i < 6; i++) stepMovement(s, inp, DT, world);
  const res: WalkResult = { ok: false, time: 0, dist: 0, trail: [{ ...s.pos }], snags: [], jumps: 0, mantles: 0, ladders: 0, end: s.pos };
  const a = nav.nearest(s.pos, 4), b = nav.nearest(to, 4);
  const raw = a >= 0 && b >= 0 ? nav.findPath(a, b) : null;
  if (!raw && !o.direct) return { ...res, reason: 'no-path' };
  if (!raw) res.direct = true;
  let path = raw ? nav.smooth(raw) : [];
  let navLen = 0;
  for (let i = 1; i < path.length; i++) {
    const p = nav.pos(path[i - 1]!), q = nav.pos(path[i]!);
    navLen += Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
  }
  if (!raw) navLen = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  const maxTime = o.maxTime ?? 6 + navLen / 2.5;
  const killY = o.killY ?? -1e9;
  let idx = 1, t = 0, jumpWas = false, wasLadder = false;
  let winT = 0, winPos = { ...s.pos }, stall = 0;
  const last = { ...s.pos };
  while (t < maxTime) {
    // pick the target: the next nav node, then the exact goal
    let target: Vec3, link = LinkType.Walk;
    for (;;) {
      if (idx >= path.length) {
        target = to;
        break;
      }
      const np = nav.pos(path[idx]!);
      // on a ladder a node only counts once we are level with it (it is right below or above)
      const nd = Math.hypot(np.x - s.pos.x, np.z - s.pos.z);
      if (nd < 0.6 && Math.abs(np.y - s.pos.y) < (s.ladder ? 0.4 : 1.4)) {
        // like the bots: cut to the next leg early only when it is clear from here
        const after = path[idx + 1];
        if (nd < 0.25 || s.ladder || after === undefined || nav.clearLine(s.pos, nav.pos(after))) {
          idx++;
          continue;
        }
      }
      target = np;
      link = idx > 0 ? nav.linkType(path[idx - 1]!, path[idx]!) : LinkType.Walk;
      break;
    }
    const dx = target.x - s.pos.x, dz = target.z - s.pos.z, dy = target.y - s.pos.y;
    const d = Math.hypot(dx, dz);
    if (idx >= path.length && d < 0.7 && Math.abs(dy) < 1.2) {
      res.ok = true;
      break;
    }
    const lp = ladderPush(world, s, dy);
    inp.yaw = lp ? Math.atan2(lp.x, lp.z) : Math.atan2(dx, dz);
    inp.fwd = lp || d > 0.05 ? 1 : 0;
    inp.right = 0;
    inp.crouch = !!o.map && ducks(o.map, s.pos);
    inp.sprint = o.sprint !== false && !s.ladder && !inp.crouch;
    let jump = false;
    if (s.onGround && !s.ladder && link !== LinkType.Ladder) {
      if ((link === LinkType.Jump && d < 1.6) || (dy > 0.9 && d < 1.4)) jump = true;
    }
    if (stall >= 0.5 && s.onGround && !s.ladder) jump = true; // unstick: hop like a player would
    inp.jump = jump && !jumpWas;
    jumpWas = jump;
    const ev = stepMovement(s, inp, DT, world);
    if (ev & MoveEvent.Jump) res.jumps++;
    if (ev & (MoveEvent.Mantle | MoveEvent.Vault)) res.mantles++;
    if (s.ladder && !wasLadder) res.ladders++;
    wasLadder = s.ladder;
    t += DT;
    res.dist += Math.hypot(s.pos.x - last.x, s.pos.y - last.y, s.pos.z - last.z);
    last.x = s.pos.x; last.y = s.pos.y; last.z = s.pos.z;
    const tl = res.trail[res.trail.length - 1]!;
    if (Math.hypot(s.pos.x - tl.x, s.pos.z - tl.z) >= 0.5 || Math.abs(s.pos.y - tl.y) > 0.5) res.trail.push({ ...s.pos });
    if (s.pos.y < killY) return { ...res, reason: 'fell', time: t, end: { ...s.pos } };
    // stall detection in half-second windows (climbing and mantling move vertically: fine)
    winT += DT;
    if (winT >= 0.5) {
      const moved = Math.hypot(s.pos.x - winPos.x, s.pos.z - winPos.z) + Math.abs(s.pos.y - winPos.y);
      if (moved < SNAG_MOVE && !s.mantle) {
        stall += winT;
        // run past a sharp turn at full speed and now against the corner: plan anew from here, as
        // bots do. Whoever is still stuck after that is held by the map itself.
        if (raw && stall < 0.75) {
          const again = nav.findPath(nav.nearest(s.pos, 4), b);
          if (again) {
            path = nav.smooth(again);
            idx = path[1] !== undefined && nav.clearLine(s.pos, nav.pos(path[1])) ? 1 : 0;
          }
        } else if (!res.snags.some((p) => Math.hypot(p.x - s.pos.x, p.z - s.pos.z) < 1.5)) res.snags.push({ ...s.pos });
        if (stall >= 3) return { ...res, reason: 'stuck', time: t, end: { ...s.pos } };
      } else stall = 0;
      winT = 0;
      winPos = { ...s.pos };
    }
  }
  res.time = t;
  res.end = { ...s.pos };
  if (!res.ok) res.reason = 'timeout';
  res.trail.push({ ...s.pos });
  return res;
}

/**
 * Clear width across a walking direction at a floor point: wall-to-wall distance measured at
 * knee (just above step height), chest and head height, the narrowest of the three. Capped at
 * 2 × `cap` (open deck). `low`: a way one ducks through has no head height.
 */
export function widthAt(world: CollisionWorld, p: Vec3, dirX: number, dirZ: number, cap = 6, low = false): number {
  const l = Math.hypot(dirX, dirZ) || 1;
  const nx = -dirZ / l, nz = dirX / l;
  let w = Infinity;
  for (const h of low ? [0.62, 1.15] : [0.62, 1.15, 1.7]) {
    const o = { x: p.x, y: p.y + h, z: p.z };
    const a = world.raycast(o, { x: nx, y: 0, z: nz }, cap)?.t ?? cap;
    const b = world.raycast(o, { x: -nx, y: 0, z: -nz }, cap)?.t ?? cap;
    w = Math.min(w, a + b);
  }
  return w;
}

export interface NarrowSpot {
  at: Vec3;
  width: number;
  /** Metres of route below the tier's minimum width. */
  length: number;
}

export interface Clutter {
  at: Vec3;
  /** Box size (x, y, z) in metres. */
  size: Vec3;
  vis: string;
}

export interface RouteResult {
  route: RouteDef;
  ok: boolean;
  time: number;
  dist: number;
  /** Walked length ÷ straight-line length through the points (1 = straight). */
  detour: number;
  minWidth: number;
  medianWidth: number;
  narrow: NarrowSpot[];
  snags: Vec3[];
  clutter: Clutter[];
  jumps: number;
  mantles: number;
  ladders: number;
  failures: { leg: number; reason: string; at: Vec3 }[];
  trail: Vec3[];
}

/** Obstacles a primary lane should not contain: small, collidable, not designed as cover. */
function isClutter(b: MapBox, floorY: number): boolean {
  if (b.noCollide || b.role) return false;
  if (b.flags & (BoxFlag.INVISIBLE | BoxFlag.NO_WALK)) return false;
  const top = b.max.y - floorY;
  // steppable, or not standing on the lane's floor (a crate on a flatcar is the car's load,
  // not something in the lane; overhangs are caught by the width probes)
  if (top < 0.56 || b.min.y - floorY > 0.45) return false;
  const sx = b.max.x - b.min.x, sz = b.max.z - b.min.z;
  // walls, hull plates and container stacks are architecture, not clutter
  if (sx * sz > 6 || Math.max(sx, sz) > 4.5 || b.max.y - b.min.y > 2.4) return false;
  return true;
}

export function auditRoute(map: MapDef, world: CollisionWorld, nav: NavGrid, r: RouteDef): RouteResult {
  const out: RouteResult = { route: r, ok: true, time: 0, dist: 0, detour: 1, minWidth: Infinity, medianWidth: 0, narrow: [], snags: [], clutter: [], jumps: 0, mantles: 0, ladders: 0, failures: [], trail: [] };
  let straight = 0;
  for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1]!, b = r.pts[i]!;
    straight += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const w = walk(world, nav, a, b, { killY: map.killY, map });
    out.time += w.time;
    out.dist += w.dist;
    out.jumps += w.jumps;
    out.mantles += w.mantles;
    out.ladders += w.ladders;
    out.snags.push(...w.snags);
    out.trail.push(...w.trail);
    if (!w.ok) {
      out.ok = false;
      out.failures.push({ leg: i, reason: w.reason ?? 'unknown', at: w.end });
    }
  }
  out.detour = straight > 0 ? out.dist / straight : 1;
  // widths along the walked trail (skip ladder climbs: vertical moves)
  const tr = out.trail;
  const widths: number[] = [];
  const min = MIN_WIDTH[r.tier];
  let run: NarrowSpot | null = null;
  const seen = new Set<MapBox>();
  for (let i = 1; i < tr.length - 1; i++) {
    const p = tr[i]!, a = tr[i - 1]!, b = tr[i + 1]!;
    const dx = b.x - a.x, dz = b.z - a.z;
    if (Math.hypot(dx, dz) < 0.3) continue;
    const w = widthAt(world, p, dx, dz, 6, map.low?.some((q) => p.x > q.min.x - 0.4 && p.x < q.max.x + 0.4 && p.z > q.min.z && p.z < q.max.z && Math.abs(p.y - q.min.y) < 0.5));
    widths.push(w);
    if (w < out.minWidth) out.minWidth = w;
    if (w < min - 0.02) {
      if (run && Math.hypot(run.at.x - p.x, run.at.z - p.z) < run.length + 1.2) {
        run.length += 0.5;
        if (w < run.width) run.width = w;
      } else {
        run = { at: { ...p }, width: w, length: 0.5 };
        out.narrow.push(run);
      }
    }
    if (r.tier === 'primary') {
      for (const bx of world.query(p.x - 1.3, p.y, p.z - 1.3, p.x + 1.3, p.y + 1.8, p.z + 1.3) as MapBox[]) {
        if (seen.has(bx) || !isClutter(bx, p.y)) continue;
        seen.add(bx);
        out.clutter.push({ at: { x: (bx.min.x + bx.max.x) / 2, y: bx.min.y, z: (bx.min.z + bx.max.z) / 2 }, size: { x: bx.max.x - bx.min.x, y: bx.max.y - bx.min.y, z: bx.max.z - bx.min.z }, vis: bx.vis });
      }
    }
  }
  widths.sort((p, q) => p - q);
  out.medianWidth = widths.length ? widths[widths.length >> 1]! : 0;
  if (!Number.isFinite(out.minWidth)) out.minWidth = 0;
  return out;
}

export interface StairResult {
  stair: StairDef;
  up: boolean;
  down: boolean;
  upTime: number;
  downTime: number;
  /** Bottom and top landing points used. */
  bottom: Vec3;
  top: Vec3;
  issue?: string;
  /** False when a player can use it but the nav grid has no path over it (bots cannot). */
  navLinked: boolean;
}

export function auditStairs(map: MapDef, world: CollisionWorld, nav: NavGrid): StairResult[] {
  const out: StairResult[] = [];
  for (const st of map.stairs ?? []) {
    const { bottom, top } = stairEnds(st);
    // steps down into deep water (a pool) end where the player floats: swimming starts there
    if (world.terrain) bottom.y = Math.max(bottom.y, world.terrain.floorAt(bottom.x, bottom.z));
    const free = (p: Vec3) => !world.overlaps(p.x - PLAYER_RADIUS, p.y + 0.05, p.z - PLAYER_RADIUS, p.x + PLAYER_RADIUS, p.y + STAND_HEIGHT, p.z + PLAYER_RADIUS);
    const r: StairResult = { stair: st, up: false, down: false, upTime: 0, downTime: 0, bottom, top, navLinked: true };
    if (!free(bottom) || !free(top)) {
      r.issue = !free(bottom) ? 'bottom landing blocked' : 'top landing blocked';
      out.push(r);
      continue;
    }
    // a flight works if a player gets from one end to the other in about the time the flight
    // takes on foot (no detour through another staircase)
    const budget = 3 + (st.run + 1.8) / 3;
    const direct = !!world.terrain;
    const u = walk(world, nav, bottom, top, { maxTime: budget, killY: map.killY, direct });
    const dn = walk(world, nav, top, bottom, { maxTime: budget, killY: map.killY, direct });
    r.navLinked = !u.direct && !dn.direct;
    r.up = u.ok && u.snags.length === 0;
    r.down = dn.ok && dn.snags.length === 0;
    r.upTime = u.time;
    r.downTime = dn.time;
    if (!r.up || !r.down) r.issue = `${!r.up ? 'up ' + (u.reason ?? 'snag') : ''}${!r.up && !r.down ? ', ' : ''}${!r.down ? 'down ' + (dn.reason ?? 'snag') : ''}`;
    out.push(r);
  }
  return out;
}

export interface LadderResult {
  at: Vec3;
  up: boolean;
  down: boolean;
  navLinked: boolean;
}

export function auditLadders(map: MapDef, world: CollisionWorld, nav: NavGrid): LadderResult[] {
  const out: LadderResult[] = [];
  for (const v of map.volumes ?? []) {
    if (v.kind !== 'ladder' || !v.normal) continue;
    const n = v.normal;
    const cx = (v.min.x + v.max.x) / 2, cz = (v.min.z + v.max.z) / 2;
    const wx = n.x > 0 ? v.min.x : n.x < 0 ? v.max.x : cx, wz = n.z > 0 ? v.min.z : n.z < 0 ? v.max.z : cz;
    const lo = { x: wx + n.x * 0.95, y: v.min.y, z: wz + n.z * 0.95 };
    const hi = { x: wx - n.x * 0.95, y: v.max.y - 0.05, z: wz - n.z * 0.95 };
    const budget = 4 + (v.max.y - v.min.y) / 3;
    // on terrain maps the nav covers built surfaces only: there the walker may go straight at
    // the ladder like a player (the result records that bots have no link)
    const direct = !!world.terrain;
    const u = walk(world, nav, lo, hi, { maxTime: budget, direct });
    const d = walk(world, nav, hi, lo, { maxTime: budget, direct });
    out.push({ at: { x: wx, y: v.min.y, z: wz }, up: u.ok && u.ladders > 0, down: d.ok, navLinked: !u.direct && !d.direct });
  }
  return out;
}

export interface SpawnResult {
  index: number;
  team: number;
  pos: Vec3;
  /** Eye-level clear distance in the spawn's facing direction. */
  facing: number;
  /** Open directions out of 8 (3.5 m free at knee and chest height). */
  exits: number;
  /** Separate ways out: runs of neighbouring open directions (a corridor has two). */
  ways: number;
  /** Sprint seconds to the nearest objective (capture point, else hotspot). */
  toAction: number;
  /** Enemy spawns with a direct line of sight to this one. */
  seenByEnemySpawns: number;
}

function los(world: CollisionWorld, a: Vec3, b: Vec3): boolean {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const d = Math.hypot(dx, dy, dz);
  if (d < 0.01) return true;
  return !world.raycast(a, { x: dx / d, y: dy / d, z: dz / d }, d - 0.05, BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE);
}

export function auditSpawns(map: MapDef, world: CollisionWorld, nav: NavGrid): SpawnResult[] {
  const goals = map.capture.length ? map.capture.map((c) => c.pos) : map.hotspots;
  return map.spawns.map((s, index) => {
    const p = s.pos;
    const ray = (yaw: number, h: number, cap: number) => world.raycast({ x: p.x, y: p.y + h, z: p.z }, { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) }, cap, BoxFlag.SHOOT_THROUGH)?.t ?? cap;
    let exits = 0;
    const open: boolean[] = [];
    for (let k = 0; k < 8; k++) {
      const yaw = (k / 8) * Math.PI * 2;
      open.push(ray(yaw, 0.7, 3.5) >= 3.5 && ray(yaw, 1.5, 3.5) >= 3.5);
      if (open[k]) exits++;
    }
    let ways = 0;
    for (let k = 0; k < 8; k++) if (open[k] && !open[(k + 7) % 8]) ways++;
    if (exits === 8) ways = 1;
    const facing = ray(s.yaw, 1.6, 60);
    // nearest objective by straight distance, then walked
    const g = [...goals].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    const toAction = g ? walk(world, nav, p, g, { maxTime: 40 }).time : 0;
    const eye = { x: p.x, y: p.y + 1.6, z: p.z };
    const seen = s.team < 0 ? 0 : map.spawns.filter((o) => o.team >= 0 && o.team !== s.team && Math.hypot(o.pos.x - p.x, o.pos.z - p.z) < 140 && los(world, { x: o.pos.x, y: o.pos.y + 1.6, z: o.pos.z }, eye)).length;
    return { index, team: s.team, pos: p, facing, exits, ways, toAction, seenByEnemySpawns: seen };
  });
}

export interface FlowReport {
  map: string;
  routes: RouteResult[];
  stairs: StairResult[];
  ladders: LadderResult[];
  spawns: SpawnResult[];
  /** Sprint seconds between the two team spawn areas, and the estimated time to first contact
   *  when both teams run at each other (half of it). */
  spawnToSpawn: number;
  firstContact: number;
  errors: string[];
  warnings: string[];
}

/** Full flow audit of a map. `routes` defaults to the map's designed routes. */
export function auditFlow(map: MapDef, world: CollisionWorld = buildCollision(map, true), nav: NavGrid = new NavGrid(world, map)): FlowReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const f = (v: number) => v.toFixed(1);
  const routes = (map.routes ?? []).map((r) => auditRoute(map, world, nav, r));
  for (const r of routes) {
    const id = `${r.route.tier} route "${r.route.name}"`;
    for (const fl of r.failures) errors.push(`${id}: leg ${fl.leg} failed (${fl.reason}) at ${f(fl.at.x)}, ${f(fl.at.y)}, ${f(fl.at.z)}`);
    for (const s of r.snags) (r.route.tier === 'tertiary' ? warnings : errors).push(`${id}: snag at ${f(s.x)}, ${f(s.y)}, ${f(s.z)}`);
    for (const n of r.narrow) (r.route.tier === 'primary' ? errors : warnings).push(`${id}: ${f(n.width)} m wide for ${f(n.length)} m at ${f(n.at.x)}, ${f(n.at.y)}, ${f(n.at.z)} (min ${MIN_WIDTH[r.route.tier]})`);
    for (const c of r.clutter) errors.push(`${id}: untagged obstacle ${c.vis} ${f(c.size.x)}×${f(c.size.y)}×${f(c.size.z)} at ${f(c.at.x)}, ${f(c.at.z)}`);
    if (r.route.tier === 'primary' && r.mantles + r.jumps > 0) warnings.push(`${id}: needs ${r.jumps} jumps and ${r.mantles} mantles`);
    if (r.detour > 1.6) warnings.push(`${id}: walked ${f(r.detour)}× the straight distance`);
  }
  const stairs = auditStairs(map, world, nav);
  for (const s of stairs) if (s.issue) errors.push(`stairs at ${f(s.stair.x)}, ${f(s.stair.z)} (${f(s.stair.y0)}→${f(s.stair.y1)}): ${s.issue}`);
  const navGapStairs = stairs.filter((s) => !s.issue && !s.navLinked).length;
  if (navGapStairs) warnings.push(`${navGapStairs} flights walk fine but have no nav path over them (bots will not use them)`);
  const ladders = auditLadders(map, world, nav);
  const navGapLadders = ladders.filter((l) => l.up && l.down && !l.navLinked).length;
  if (navGapLadders) warnings.push(`${navGapLadders} ladders climb fine but have no nav link (bots will not use them)`);
  for (const l of ladders) if (!l.up || !l.down) errors.push(`ladder at ${f(l.at.x)}, ${f(l.at.z)}: ${!l.up ? 'cannot climb up' : ''}${!l.up && !l.down ? ', ' : ''}${!l.down ? 'cannot climb down' : ''}`);
  const spawns = auditSpawns(map, world, nav);
  for (const s of spawns) {
    const id = `spawn ${s.index} (team ${s.team}) at ${f(s.pos.x)}, ${f(s.pos.y)}, ${f(s.pos.z)}`;
    if (s.facing < 5) errors.push(`${id}: faces a surface ${f(s.facing)} m away`);
    // boxed in is an error; one narrow way out (a nook) is a warning. A corridor (two ways) or a
    // spawn against a wall facing open deck (one wide way) is fine.
    if (s.ways === 0) errors.push(`${id}: boxed in (no open direction)`);
    else if (s.ways === 1 && s.exits <= 2) warnings.push(`${id}: only one narrow way out`);
    if (s.seenByEnemySpawns > 0) errors.push(`${id}: in sight of ${s.seenByEnemySpawns} enemy spawns`);
    if (s.toAction > 22) warnings.push(`${id}: ${f(s.toAction)} s to the nearest objective`);
  }
  // spawn area to spawn area
  const team = (t: number) => map.spawns.filter((s) => s.team === t).map((s) => s.pos);
  const t0 = team(0), t1 = team(1);
  let spawnToSpawn = 0;
  if (t0.length && t1.length) {
    const c = (ps: Vec3[]) => ps.reduce((a, p) => ({ x: a.x + p.x / ps.length, y: 0, z: a.z + p.z / ps.length }), { x: 0, y: 0, z: 0 });
    const ca = c(t0), cb = c(t1);
    const pa = [...t0].sort((p, q) => Math.hypot(p.x - ca.x, p.z - ca.z) - Math.hypot(q.x - ca.x, q.z - ca.z))[0]!;
    const pb = [...t1].sort((p, q) => Math.hypot(p.x - cb.x, p.z - cb.z) - Math.hypot(q.x - cb.x, q.z - cb.z))[0]!;
    const w = walk(world, nav, pa, pb, { maxTime: 90 });
    spawnToSpawn = w.ok ? w.time : Infinity;
    if (!w.ok) errors.push('team spawns are not connected for a walking player');
  }
  return { map: map.id, routes, stairs, ladders, spawns, spawnToSpawn, firstContact: spawnToSpawn / 2, errors, warnings };
}
