/**
 * A bot that hides (hunt.ts): runs to a place that suits what it is, turns itself straight, and sits still. It knows of the hunters what somebody
 * there could see or hear, moves on only when it was shot at, and plays its tricks to get away.
 */
import type { Hunt } from './hunt.js';
import { thingSize } from './hunt.js';
import type { Match, PlayerState } from './match.js';
import { clamp, rng, vdist, vdist2d, wrapAngle, type Vec3 } from './math.js';

export class Hider {
  private readonly rnd: () => number;
  private round = -1;
  private goal: Vec3 | null = null;
  private path: number[] = [];
  private k = 0;
  private from: Vec3 = { x: 0, y: 0, z: 0 };
  private moved = 0;
  private hurt = 0;
  private bold = 0;
  private press = '';
  private wallYaw = 0;
  private turned = false;
  constructor(seed: number) {
    this.rnd = rng(seed >>> 0);
  }

  update(m: Match, h: Hunt, p: PlayerState, dt: number): void {
    const inp = p.input, now = m.time, s = h.shape(p.id), at = p.move.pos;
    Object.assign(inp, { fwd: 0, right: 0, jump: false, ads: false, fire: false, reload: false, melee: false, throwing: false, heal: false, equip: false, crouch: false, sprint: false, prone: false });
    if (!s || h.state.phase === 'over') return;
    if (this.round !== h.state.n) {
      this.round = h.state.n;
      this.bold = now + 45 + this.rnd() * 60;
      this.hurt = p.lastDamageTime;
      this.go(m, h, p, null);
    }
    // (a button is let go before it is pressed again)
    if (this.press) this.press = '';
    if (p.lastDamageTime > this.hurt + 0.5) {
      // found: away from here, and something to look at instead
      this.hurt = p.lastDamageTime;
      const foe = m.players.get(p.lastFoe);
      if (s.tricks > 0 && this.rnd() < 0.75) this.press = this.rnd() < 0.5 ? 'throwing' : 'equip';
      this.go(m, h, p, foe?.alive ? foe.move.pos : null);
    } else if (!this.goal && h.state.phase === 'hunt' && now > this.bold && now - p.lastDamageTime > 10) {
      // now and then somebody whistles for the fun of it, or sends the others elsewhere
      this.bold = now + 40 + this.rnd() * 50;
      this.press = s.tricks > 1 && this.rnd() < 0.5 ? 'heal' : 'melee';
    }
    if (this.press) (inp as unknown as Record<string, boolean>)[this.press] = true;

    if (!this.goal) {
      // straight along the wall, once: like somebody has put it there
      if (!this.turned && p.move.onGround && Math.hypot(p.move.vel.x, p.move.vel.z) < 0.3) (inp.yaw = this.wallYaw), (inp.ads = true), (this.turned = s.set && Math.abs(wrapAngle(s.yaw - this.wallYaw)) < 0.02);
      return;
    }
    const { nav } = m;
    while (this.k < this.path.length && vdist2d(nav.pos(this.path[this.k]!), at) < 0.45) this.k++;
    const n = this.path[this.k], q = n === undefined ? this.goal : nav.pos(n), d = vdist2d(q, at);
    if (n === undefined && (d < 0.3 || now - this.moved > 1.2)) {
      this.goal = null;
      this.turned = false;
      return;
    }
    const yaw = Math.atan2(q.x - at.x, q.z - at.z), to = wrapAngle(yaw - p.yaw);
    inp.yaw = p.yaw + clamp(to, -7 * dt, 7 * dt);
    inp.pitch = 0;
    const off = wrapAngle(yaw - inp.yaw);
    inp.fwd = Math.cos(off);
    inp.right = Math.sin(off);
    if (vdist2d(at, this.from) > 0.5) (this.from = { ...at }), (this.moved = now);
    else if (now - this.moved > 0.9) {
      inp.jump = (now - this.moved) % 0.7 < 0.1;
      if (now - this.moved > 3) this.go(m, h, p, null);
    }
  }

  /** A place for this thing: beside others of its kind if there are any, else in a corner; far from `foe`, and near enough to get there in time. */
  private go(m: Match, h: Hunt, p: PlayerState, foe: Vec3 | null): void {
    const { nav } = m, s = h.shape(p.id)!, at = p.move.pos, size = thingSize(h.what(s)), r = Math.max(size.x, size.z);
    this.moved = m.time;
    this.from = { ...at };
    const start = nav.nearest(at), kin = h.places().filter((q) => q.as === s.as);
    let best: Vec3 | null = null, top = -Infinity, way: number[] | null = null;
    const far = foe ? 40 : 70;
    if (start >= 0) for (let i = 0; i < 14; i++) {
      const by = kin.length && this.rnd() < 0.6 ? kin[Math.floor(this.rnd() * kin.length)]!.at : null, n = by ? nav.randomNear(by, 3, this.rnd) : nav.randomNear(at, far, this.rnd);
      if (n < 0) continue;
      const q = nav.pos(n), d = vdist(q, at);
      if (d > far + 15 || (foe && vdist(q, foe) < 14) || (foe && m.los({ x: foe.x, y: foe.y + 1.6, z: foe.z }, { x: q.x, y: q.y + 0.5, z: q.z }))) continue;
      // walls at its back count, open floor does not; and not where another one sits already
      let walls = 0;
      for (let a = 0; a < 8; a++) if (m.world.raycast({ x: q.x, y: q.y + 0.4, z: q.z }, { x: Math.sin((a * Math.PI) / 4), y: 0, z: Math.cos((a * Math.PI) / 4) }, r + 0.9)) walls++;
      let mates = 0;
      for (const o of m.players.values()) if (o !== p && o.alive && h.hides(o) && vdist(o.move.pos, q) < 6) mates++;
      const k = Math.min(walls, 4) * 1.2 + (by ? 3 : 0) - mates * 3 - d / 40 + this.rnd() * 2;
      if (k <= top) continue;
      const w = nav.findPath(start, n, 20000);
      if (!w) continue;
      (top = k), (best = q), (way = w);
    }
    this.goal = best;
    this.path = way ? nav.smooth(way) : [];
    this.k = 0;
    this.wallYaw = Math.round(this.rnd() * 4) * (Math.PI / 2);
    if (best) {
      // up against the wall that is nearest, facing away from it
      let near = r + 1.2;
      for (let a = 0; a < 4; a++) {
        const x = Math.round(Math.sin((a * Math.PI) / 2)), z = Math.round(Math.cos((a * Math.PI) / 2)), hit = m.world.raycast({ x: best.x, y: best.y + 0.4, z: best.z }, { x, y: 0, z }, r + 1.2);
        if (!hit || hit.t >= near) continue;
        near = hit.t;
        this.wallYaw = wrapAngle((a * Math.PI) / 2 + Math.PI);
        const go = Math.max(0, hit.t - Math.max(0.36, (a % 2 ? size.x : size.z) + 0.04));
        this.goal = { x: best.x + x * go, y: best.y, z: best.z + z * go };
      }
    }
  }
}
