/**
 * A comrade in the night (horde.ts): stays with whoever leads, shoots what comes, steps back from what is close, helps up whoever is down
 * and nails boards when it is quiet. No aim nobody could have: it turns as fast as a person and misses like one.
 */
import { clamp, rng, vdist, vdist2d, wrapAngle, type Vec3 } from './math.js';
import type { Horde, Infected } from './horde.js';
import type { Match, PlayerState } from './match.js';
import { Stance } from './movement.js';

const angDiff = (from: number, to: number): number => wrapAngle(to - from);

export class Mate {
  private path: number[] = [];
  private k = 0;
  private goal: Vec3 | null = null;
  private planned = 0;
  private foe = '';
  private looked = 0;
  private burst = 0;
  private rest = 0;
  private wobble = { x: 0, y: 0, at: 0 };
  private readonly rnd: () => number;
  private from: Vec3 = { x: 0, y: 0, z: 0 };
  private moved = 0;
  constructor(p: PlayerState, seed: number) {
    this.rnd = rng(seed >>> 0);
    this.from = { ...p.move.pos };
  }

  update(m: Match, h: Horde, p: PlayerState, dt: number): void {
    const inp = p.input, now = m.time, eye = m.eyePos(p), w = p.weapons[p.current]!, me = h.of.get(p.id)!;
    inp.fire = inp.ads = inp.sprint = inp.jump = inp.reload = inp.take = inp.melee = inp.crouch = false;
    inp.fwd = inp.right = 0;
    inp.lamp = true;
    // ---- who is a danger
    if (now >= this.looked) {
      this.looked = now + 0.22 + this.rnd() * 0.1;
      let best: Infected | null = null, top = Infinity;
      for (const i of h.all) {
        const d = vdist(i.move.pos, p.move.pos);
        if (d > 34 || i.state === 'rise' && d > 12) continue;
        const q = d * (i.id === this.foe ? 0.75 : 1) * (i.kind === 'bell' ? 0.6 : i.kind === 'swollen' && d < 4 ? 3 : 1);
        if (q < top && m.sight(eye, this.mark(i))) (top = q), (best = i);
      }
      this.foe = best?.id ?? '';
    }
    const foe = this.foe ? h.get(this.foe) : undefined, near = foe ? vdist2d(foe.move.pos, p.move.pos) : Infinity;
    if (me.down) {
      if (foe) this.shoot(m, p, foe, eye, dt, near);
      if (!h.up().length && me.alone > 0) inp.take = true;
      return;
    }
    // ---- where to
    const lead = [...m.players.values()].find((o) => o.alive && !o.isBot) ?? null, hurt = [...m.players.values()].find((o) => o !== p && o.alive && h.downed(o.id));
    let to: Vec3 | null = null, close = 1.2, work = false;
    if (hurt && (near > 2.2 || h.of.get(hurt.id)!.down - now < 14)) (to = hurt.move.pos), (close = 1.1), (work = true);
    else if (lead && vdist2d(lead.move.pos, p.move.pos) > 9) to = lead.move.pos;
    else if (!foe && h.phase === 'pause') {
      const o = h.openings.find((q) => q.boards < 5 && q.inner >= 0 && (!lead || vdist2d(q.def.at, lead.move.pos) < 16) && ![...h.work.values()].some((j) => j.k === 'board' && h.openings[j.i] === q));
      if (o) (to = m.nav.pos(o.inner)), (close = 0.5), (work = true);
    }
    const back = foe && near < 3.4;
    if (work && to && vdist2d(to, p.move.pos) < close + 0.4) {
      const at = hurt ? hurt.move.pos : h.openings.find((q) => vdist2d(m.nav.pos(q.inner), p.move.pos) < 1)?.def.at;
      if (at) this.turn(p, Math.atan2(at.x - p.move.pos.x, at.z - p.move.pos.z), 0.3, dt, 9);
      inp.take = true;
      return;
    }
    const dir = back ? this.away(m, h, p) : to && vdist2d(to, p.move.pos) > close ? this.along(m, p, to) : null;
    if (foe) this.shoot(m, p, foe, eye, dt, near);
    else if (dir) this.turn(p, Math.atan2(dir.x, dir.z), 0, dt, 6);
    if (dir) {
      const s = Math.sin(p.input.yaw), c = Math.cos(p.input.yaw);
      inp.fwd = clamp(dir.x * s + dir.z * c, -1, 1);
      inp.right = clamp(dir.x * c - dir.z * s, -1, 1);
      inp.sprint = !foe && inp.fwd > 0.8 && !!to && vdist2d(to, p.move.pos) > 6;
      if (vdist2d(p.move.pos, this.from) > 0.6) (this.from = { ...p.move.pos }), (this.moved = now);
      else if (now - this.moved > 1) (inp.jump = (now - this.moved) % 0.8 < 0.1), now - this.moved > 2.5 && (this.planned = 0);
    } else this.moved = now;
    if (!foe && w.mag < w.def.magSize * 0.6 && w.reserve > 0) inp.reload = true;
    // ---- what they earn goes into a better weapon
    if (h.phase === 'pause') {
      const g = h.def.guns.filter((q) => q.cost <= me.marks && !p.weapons.some((x) => x.id === q.id)).sort((a, b) => b.cost - a.cost)[0], own = p.weapons.length < 2;
      if (g && own) (me.marks -= g.cost), h.give(p, g.id, 0);
      const cur = p.weapons.find((x) => x.def.class !== 'PISTOL');
      if (cur && cur.reserve < cur.def.magSize && me.marks >= 500) (me.marks -= 500), (cur.reserve = cur.def.reserve);
    }
    const better = p.weapons.findIndex((x) => x.def.class !== 'PISTOL' && x.mag + x.reserve > 0), any = better >= 0 ? better : p.weapons.findIndex((x) => x.mag + x.reserve > 0);
    inp.slot = any >= 0 ? any : p.current;
  }

  private mark(i: Infected): Vec3 {
    return { x: i.move.pos.x, y: i.move.pos.y + (i.move.stance === Stance.Prone ? 0.3 : i.move.height * 0.72), z: i.move.pos.z };
  }
  private turn(p: PlayerState, yaw: number, pitch: number, dt: number, k: number): void {
    const i = p.input, s = 1 - Math.exp(-k * dt), most = 6.5 * dt;
    i.yaw = p.yaw + clamp(angDiff(p.yaw, yaw) * s, -most, most);
    i.pitch = p.pitch + (pitch - p.pitch) * s;
  }
  private shoot(m: Match, p: PlayerState, i: Infected, eye: Vec3, dt: number, near: number): void {
    const now = m.time, w = p.weapons[p.current]!, inp = p.input;
    if (now >= this.wobble.at) this.wobble = { x: (this.rnd() - 0.5) * 0.05, y: (this.rnd() - 0.5) * 0.045, at: now + 0.35 };
    const t = this.mark(i), dx = t.x - eye.x, dz = t.z - eye.z, d = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz) + this.wobble.x, pitch = -Math.atan2(t.y - eye.y, d) + this.wobble.y;
    this.turn(p, yaw, pitch, dt, 8);
    inp.ads = d > 9;
    if (near < 1.7 && Math.abs(angDiff(p.yaw, yaw)) < 0.7) inp.melee = Math.floor(now * 4) % 2 === 0;
    else if (Math.abs(angDiff(p.yaw, yaw)) * d < 0.5 + d * 0.012 && d < w.def.range) {
      if (now > this.rest) {
        inp.fire = w.def.fireMode === 'auto' || Math.floor(now * 6) % 2 === 0;
        if (now > this.burst) (this.burst = now + 0.5 + this.rnd() * 0.6), (this.rest = now + 0.18 + this.rnd() * 0.25);
      }
    }
  }
  private away(m: Match, h: Horde, p: PlayerState): Vec3 {
    let x = 0, z = 0;
    for (const i of h.around(p.move.pos, 5)) {
      const dx = p.move.pos.x - i.move.pos.x, dz = p.move.pos.z - i.move.pos.z, d = Math.hypot(dx, dz) || 0.1;
      x += dx / (d * d);
      z += dz / (d * d);
    }
    const a = Math.atan2(x, z);
    for (const k of [0, 0.7, -0.7, 1.4, -1.4]) {
      const q = { x: Math.sin(a + k), y: 0, z: Math.cos(a + k) };
      if (m.nav.clearLine(p.move.pos, { x: p.move.pos.x + q.x * 1.6, y: p.move.pos.y, z: p.move.pos.z + q.z * 1.6 })) return q;
    }
    return { x: 0, y: 0, z: 0 };
  }
  private along(m: Match, p: PlayerState, to: Vec3): Vec3 | null {
    const { nav } = m;
    if (m.time >= this.planned || !this.goal || vdist(this.goal, to) > 3) {
      this.planned = m.time + 2;
      this.goal = { ...to };
      const a = nav.nearest(p.move.pos), b = nav.nearest(to), way = a >= 0 && b >= 0 ? nav.findPath(a, b) : null;
      this.path = way ? nav.smooth(way) : [];
      this.k = 0;
    }
    while (this.k < this.path.length && vdist2d(nav.pos(this.path[this.k]!), p.move.pos) < 0.5) this.k++;
    const n = this.path[this.k], q = n === undefined ? to : nav.pos(n), d = vdist2d(q, p.move.pos) || 1;
    return { x: (q.x - p.move.pos.x) / d, y: 0, z: (q.z - p.move.pos.z) / d };
  }
}
