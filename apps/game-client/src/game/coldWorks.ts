import { drilled, freezeAt, gateAt, served, warmAt, type ColdDef, type DrillDef, type FreezeDef, type FreezePhase, type GateDef, type Loop, type Machines, type PlayerState, type ThermalDef, type Vec3 } from '@frontline/game-core';
import { audio } from '../audio/audio';
import type { Hud } from '../ui/hud';
import { Drone } from './drone';
import type { Session } from './session';

const LETTER = ['A', 'B', 'C'] as const;
/** The horn over the doors: strokes while the lamps are amber (s before they shut). */
const HORNS = [19.6, 18.7, 10, 5, 3.4, 1.8];
/** Whoever is still in the store is told so once more, so long before the doors shut (s). */
const LAST = 7;
/** Water that comes back into cold pipes knocks (s after the valve was turned, and how high). */
const KNOCKS = [[2.4, 1], [3.1, 0.92], [3.5, 1.06], [6.2, 0.86], [9.7, 1.02], [14.1, 0.9]] as const;
/** Ice speaks about so often while a loop goes cold or thaws (s). */
const CRACKS = 3.4;

/**
 * What a hand does in a station that cannot be warm everywhere, what is said about it, and what one hears: valves, water in the
 * pipes, ice that cracks and falls, the deep store as it shuts, freezes and lets go, and the drill in the tunnel.
 */
export class ColdWorks {
  private readonly heat: ThermalDef;
  private readonly hi: number;
  private readonly store: FreezeDef;
  private readonly gates: { d: GateDef; i: number; was: number; at: Vec3 }[] = [];
  private readonly drill: DrillDef;
  private readonly di: number;
  private readonly fans = new Drone('loop_freeze', 7);
  private readonly units = [new Drone('loop_compressor', 5), new Drone('loop_compressor', 5)];
  private readonly boiler = new Drone('loop_boiler', 5);
  private readonly rolls = [new Drone('loop_gate', 4), new Drone('loop_gate', 4)];
  private readonly bit = new Drone('loop_drill', 5);
  private phase: FreezePhase | null = null;
  private left = 0;
  private told = false;
  private turned = -1;
  private since = 0;
  private fallen = 0;
  private crack = CRACKS;
  /** Which plugs of ice stood a moment ago. */
  private stood: boolean[] = [];

  constructor(private readonly s: Session, private readonly m: Machines, private readonly hud: Hud) {
    this.hi = m.defs.findIndex((d) => d.kind === 'thermal');
    this.heat = m.defs[this.hi] as ThermalDef;
    this.store = m.defs.find((d) => d.kind === 'freeze') as FreezeDef;
    this.di = m.defs.findIndex((d) => d.kind === 'drill');
    this.drill = m.defs[this.di] as DrillDef;
    m.defs.forEach((d, i) => d.kind === 'gate' && this.gates.push({ d, i, was: -1, at: { x: d.at.x, y: d.at.y + 1.2, z: d.at.z } }));
    this.since = m.state[this.hi]!.t;
    audio.needCold();
  }

  /** What using it would do now, or why it cannot be used. */
  offer(i: number, c: number, free: boolean): { label: string; text: string } {
    const d = this.m.defs[i] as ColdDef;
    if (d.kind === 'thermal') {
      const s = this.m.state[i]!, l = c as Loop, now = this.s.time;
      if (s.a >= 3) return { label: 'Valves', text: 'The generator is off: no pump runs, every loop goes cold' };
      const air = `now ${Math.round(this.m.air(l))}°`;
      if (free) return { label: `Shut ${LETTER[l]}`, text: `Hold to shut loop ${LETTER[l]} (${d.loops[l]}, ${air}): loop ${LETTER[s.a as Loop]} is heated instead` };
      const wait = Math.ceil(d.rest - (now - s.h));
      return { label: `Loop ${LETTER[l]}`, text: s.a === l ? `Loop ${LETTER[l]} is shut (${d.loops[l]}, ${air})${wait > 0 && s.h >= 0 ? `: valves are stuck for ${wait} s` : ''}` : `The valves are stuck for another ${wait} s` };
    }
    if (d.kind === 'gate') return { label: 'Lever', text: free ? 'Hold to open the pressure door for a moment' : this.m.frozen()?.phase === 'shut' ? 'The door is moving' : 'The emergency lever: it opens the door while the store is frozen' };
    return { label: 'Ice drill', text: free ? 'Hold to drill through the wall of ice: loud, and once in a match' : 'The ice has been drilled through' };
  }

  doing(i: number): string {
    const k = this.m.defs[i]!.kind;
    return k === 'thermal' ? 'Turning the valves' : k === 'gate' ? 'Pulling the lever' : 'Drilling';
  }

  used(i: number, to: number, at: Vec3 | null, mine: boolean): void {
    const d = this.m.defs[i] as ColdDef;
    if (d.kind === 'thermal') {
      if (at) audio.play3d('valve', at, { vol: 1, ref: 4, maxDist: 60 });
      // everybody has to know: hands get cold there, floors icy, ways open and shut
      this.hud.callout(`Loop ${LETTER[to as Loop]} shut off`, `${d.loops[to as Loop]} goes cold`, 'var(--h-warn)');
    } else if (d.kind === 'gate') {
      if (at) audio.play3d('gate_lever', at, { vol: 1, ref: 4, maxDist: 60 });
      if (mine) this.hud.callout('Door open', 'It shuts again in a moment');
    } else if (d.kind === 'drill' && mine) this.hud.callout('Through the ice', 'There is something behind it');
  }

  update(dt: number, me: PlayerState | null, ear: Vec3): void {
    const { m } = this, now = this.s.time;
    this.heating(now, dt, ear);
    this.freezing(now, dt, me, ear);
    // ---- the drill while somebody holds it, and the ice as it falls in
    const c = this.drill.controls[0]!.at, w = [...this.s.players.values()].some((p) => p.alive && m.doing(p.id, now)?.i === this.di);
    this.bit.set(w ? 1 : 0, w ? { x: c.x + 0.8, y: c.y, z: c.z } : null, dt);
    const k = drilled(m.state[this.di]!, now);
    if (k > 0 && this.fallen === 0 && k < 1) audio.play3d('ice_fall', { x: this.drill.at.x, y: this.drill.at.y + 1, z: this.drill.at.z }, { vol: 1, ref: 7, maxDist: 90, weight: 2 });
    this.fallen = k;
  }

  // ---------------------------------------------------------------- loops
  private heating(now: number, dt: number, ear: Vec3): void {
    const { m, heat } = this, s = m.state[this.hi]!, on = s.a < 3;
    this.boiler.set(on ? 0.7 : 0.18, { x: 21, y: 1.6, z: 0 }, dt, on ? 1 : 0.8);
    if (s.t !== this.turned) (this.since = now), (this.turned = s.t);
    // water in the pipes over one's head: only where a loop is being heated again
    const l = this.loopAt(ear), u = now - s.t;
    if (l !== null) {
      const warm = warmAt(heat, s, l, now), before = u - dt;
      if (served(s, l) && s.t > 0 && warm < 1) for (const [t, rate] of KNOCKS) if (before < t && u >= t) audio.play3d('knock', { x: ear.x + 3 * Math.sin(t * 7), y: ear.y + 1.4, z: ear.z + 3 * Math.cos(t * 7) }, { vol: 0.7, ref: 3, maxDist: 24, rate });
      if (warm > 0.03 && warm < 0.7 && (this.crack -= dt) < 0) {
        this.crack = CRACKS * (0.5 + Math.random());
        const a = Math.random() * 6.28;
        audio.play3d('ice_crack', { x: ear.x + 4 * Math.cos(a), y: ear.y + 0.6, z: ear.z + 4 * Math.sin(a) }, { vol: 0.5, ref: 3, maxDist: 22, rate: 0.85 + Math.random() * 0.35 });
      }
    }
    // the plugs: the way is open, or it has frozen shut
    heat.plugs.forEach((p, i) => {
      const there = m.of[this.hi]![i]!.show.y > -0.4, was = this.stood[i];
      this.stood[i] = there;
      if (was === undefined || was === there) return;
      audio.play3d(there ? 'ice_grow' : 'ice_fall', { x: p.at.x, y: p.at.y + 1, z: p.at.z }, { vol: 0.9, ref: 6, maxDist: 80, weight: 2 });
      if (i === 0) this.hud.callout(there ? 'The tunnel arms freeze shut' : 'The tunnel arms are open', there ? 'Loop C is cold' : 'The ice has melted');
    });
  }

  private loopAt(p: Vec3): Loop | null {
    for (const z of this.s.map.zones) if (typeof z.loop === 'number' && p.x > z.min.x && p.x < z.max.x && p.y > z.min.y && p.y < z.max.y && p.z > z.min.z && p.z < z.max.z) return z.loop as Loop;
    return null;
  }

  // ---------------------------------------------------------------- the deep store
  private freezing(now: number, dt: number, me: PlayerState | null, ear: Vec3): void {
    const { store } = this, f = freezeAt(store, now), inside = !!me?.alive && this.m.inStore(me.move.pos), mid = { x: 0, y: 3, z: 0 };
    if (f.phase !== this.phase) {
      // (whoever joins in the middle reads it from the lamps)
      if (this.phase && f.since < 1) this.tell(f.phase, inside, ear);
      this.phase = f.phase;
      this.told = false;
    } else if (f.phase === 'warn') {
      for (const t of HORNS) if (this.left > t && f.left <= t) for (const g of this.gates) if (!g.d.at.y) audio.play3d('store_horn', g.at, { vol: 0.6, ref: 7, maxDist: 60, weight: 2 });
      if (inside && f.left < LAST && !this.told) (this.told = true), this.hud.callout('Get out of the store', `The doors shut in ${Math.ceil(f.left)} s`, 'var(--h-enemy)');
    } else if (f.phase === 'shut' && inside && f.since > store.after - 1 && !this.told) {
      this.told = true;
      this.hud.callout('You are freezing', 'A lever beside every door opens it', 'var(--h-enemy)');
    }
    this.left = f.left;
    const blow = f.phase === 'shut' ? Math.min(1, f.since / 2) : f.phase === 'vent' ? f.left / store.vent : 0;
    this.fans.set(blow, blow > 0 ? mid : null, dt, f.phase === 'vent' ? 0.92 : 1);
    this.units.forEach((u, i) => u.set(0.45, { x: i ? 8 : -8, y: 5, z: i ? -5 : 5 }, dt, 1 + i * 0.04));
    // ---- the nearest two doors that move
    const near: { at: Vec3; far: number }[] = [];
    for (const g of this.gates) {
      const k = gateAt(store, this.m.state[g.i]!, now), was = g.was;
      g.was = k;
      if (was < 0 || Math.abs(k - was) < 1e-5) continue;
      near.push({ at: g.at, far: Math.hypot(g.at.x - ear.x, (g.at.y - ear.y) * 2, g.at.z - ear.z) });
      if (k === 0) audio.play3d('gate_shut', g.at, { vol: 1, ref: 6, maxDist: 90, weight: 2 });
      else if (was === 0) audio.play3d('gate_open', g.at, { vol: 0.9, ref: 5, maxDist: 70, weight: 2 });
    }
    near.sort((a, b) => a.far - b.far);
    this.rolls.forEach((d, n) => d.set(near[n] ? 0.8 : 0, near[n]?.at ?? null, dt));
  }

  private tell(p: FreezePhase, inside: boolean, ear: Vec3): void {
    if (p === 'warn') this.hud.callout(`Deep store freezes in ${this.store.warn} s`, inside ? 'Get out before the doors shut' : 'Its doors will shut', 'var(--h-warn)');
    else if (p === 'shut') this.hud.callout('Deep store shut', inside ? 'A lever beside every door opens it' : `${this.store.frozen}° inside, for ${this.store.shut} s`, inside ? 'var(--h-enemy)' : 'var(--h-warn)');
    else if (p === 'vent') {
      this.hud.callout('Deep store open', 'The fog clears');
      audio.play3d('vent_out', { x: Math.max(-10, Math.min(10, ear.x)), y: 4, z: Math.max(-8, Math.min(8, ear.z)) }, { vol: 0.9, ref: 9, maxDist: 90, weight: 2 });
    }
  }

  dispose(): void {
    for (const d of [this.fans, this.boiler, this.bit, ...this.units, ...this.rolls]) d.stop(0.2);
  }
}
