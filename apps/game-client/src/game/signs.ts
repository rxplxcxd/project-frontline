import { mistAt, personBy, personOf, reloadPhase, SEAT, Stance, type PlayerState, type WeaponState } from '@frontline/game-core';
import { audio } from '../audio/audio';
import { Vector3 } from '../engine/babylon';
import type { Stage } from '../engine/stage';
import type { Session } from './session';

/** From how much effort on one hears oneself breathe, and from how much stress on the heart. */
const HEARD = 0.34, POUNDS = 0.5;
/** How far away others are heard loading, and their breath is seen (m). */
const NEAR = 25, MIST = 16;

const clamp = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * What one hears and sees of bodies at work: the own breath and heart, breath in cold air, and the sounds of a reload, each as the hands get
 * there and not by the clock, so a magazine that will not go in is heard while it is seen.
 */
export class Signs {
  /** The own body as the picture shows it (0..1 each). What changes at once in the rules reaches the hands within a quarter of a second. */
  readonly body = { effort: 0, stress: 0, cold: 0 };
  private readonly reloads = new Map<string, { from: number; r: number; slip: number }>();
  /** How far each body is with its breath: whole numbers are the beginning of one, out from .4 on. */
  private readonly lungs = new Map<string, number>();
  private breaths = 0;
  private beat = 0;

  constructor(private readonly s: Session, private readonly stage: Stage) {}

  /** A new life. */
  reset(): void {
    Object.assign(this.body, { effort: 0, stress: 0, cold: 0 });
    this.beat = 0;
  }

  /** How far `p` is with loading. Whatever the hands got to since the last picture is heard. */
  reload(p: PlayerState, w: WeaponState, now: number): { r: number; slip: number } {
    const at = reloadPhase(w, now), was = this.reloads.get(p.id);
    if (!w.reloading) {
      if (was) this.reloads.delete(p.id);
      return at;
    }
    const last = was?.from === w.reloadFrom ? was : { from: w.reloadFrom, r: 0, slip: 0 };
    const past = (x: number): boolean => last.r < x && at.r >= x;
    const stuck = at.slip > 0 && !(last.slip > 0), home = at.slip === 0 && at.r >= SEAT && (last.r < SEAT || last.slip > 0);
    if (w.def.perShellReload) {
      if (stuck) this.click(p, 'slip', 0.5, 1.15);
      if (home) this.click(p, 'shell', 0.6);
    } else {
      if (past(0.1)) this.click(p, 'magout', 0.6);
      if (stuck) this.click(p, 'slip', 0.75);
      // at the second try it is rammed home
      if (home) this.click(p, 'magin', last.slip > 0 ? 0.95 : 0.7, last.slip > 0 ? 0.92 : 1);
      if (past(0.9) && (w.mag === 0 || w.def.class === 'SNIPER' || w.def.class === 'DMR')) this.click(p, 'bolt', 0.6);
    }
    this.reloads.set(p.id, { from: w.reloadFrom, ...at });
    return at;
  }

  private click(p: PlayerState, key: string, vol: number, rate = 1): void {
    if (p.id === this.s.localId) audio.play2d(key, vol, rate);
    else if (this.s.isVisible(p.id)) audio.play3d(key, { x: p.move.pos.x, y: p.move.pos.y + 1.2, z: p.move.pos.z }, { vol: vol * 0.8, ref: 1.5, rate, maxDist: NEAR });
  }

  /** The own body. `breaths`: how many the hands have felt so far (`Handling.breaths`), so that it is heard, seen and felt in one. */
  own(dt: number, me: PlayerState, breaths: number, mouth: Vector3 | null, ahead: Vector3): void {
    const b = me.body, k = 1 - Math.exp(-dt * 9);
    this.body.effort += (b.effort - this.body.effort) * k;
    this.body.stress += (b.stress - this.body.stress) * k;
    this.body.cold += (b.cold - this.body.cold) * k;
    const { effort, stress } = this.body, was = this.breaths;
    this.breaths = breaths;
    const inn = Math.floor(breaths) > Math.floor(was), out = Math.floor(breaths - 0.4) > Math.floor(was - 0.4);
    const pant = clamp((effort - HEARD) / (1 - HEARD));
    if (pant > 0 && (inn || out)) audio.breath(inn ? 'in' : 'out', 0.12 + 0.5 * pant, (0.94 + 0.12 * pant) * personBy(personOf(me.faction, me.look)).voice);
    // with the sights at the eye one breathes past them, not into them
    if (out && mouth) this.mist(me, mouth, ahead, (0.55 + 0.45 * effort) * (1 - 0.7 * me.adsT));
    // the heart: a bad wound, or too much at once
    const weak = me.hp < 30 ? 1 : 0, fear = clamp((stress - POUNDS) / (1 - POUNDS));
    this.beat -= dt;
    if (weak || fear > 0.02) {
      if (this.beat <= 0) {
        audio.play2d('heartbeat', Math.max(0.6 * weak, 0.12 + 0.36 * fear));
        this.beat = 0.95 - 0.33 * Math.max(fear, effort * 0.5);
      }
    } else this.beat = Math.max(this.beat, 0);
  }

  /** Breath of somebody else, close enough to be seen in cold air. */
  other(dt: number, p: PlayerState, mouth: Vector3, ahead: Vector3): void {
    const eye = this.stage.renderer.camera.position;
    if (Vector3.DistanceSquared(eye, mouth) > MIST * MIST) return;
    const v = Math.hypot(p.move.vel.x, p.move.vel.z), was = this.lungs.get(p.id) ?? Math.random(), at = was + dt * (0.26 + 0.05 * v);
    this.lungs.set(p.id, at);
    if (Math.floor(at - 0.4) > Math.floor(was - 0.4)) this.mist(p, mouth, ahead, 0.55 + 0.06 * v);
  }

  private mist(p: PlayerState, mouth: Vector3, ahead: Vector3, k: number): void {
    const cold = mistAt(this.s.map, this.s.map.variants[this.stage.variant], p.move.pos);
    if (cold < 0.05 || mouth.y < (this.s.world.terrain?.waterAt(mouth.x, mouth.z) ?? -Infinity) + 0.05) return;
    // lying down it goes into the ground
    const down = p.move.stance === Stance.Prone ? 0.6 : 1;
    this.stage.effects.breath(mouth, ahead, p.move.vel, cold * Math.min(1, k) * down);
  }

  forget(id: string): void {
    this.reloads.delete(id);
    this.lungs.delete(id);
  }
}
