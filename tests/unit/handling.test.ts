import { describe, expect, it } from 'vitest';
import { applyAttachments, BURST_GAP, Climb, fireInterval, throwOf, WEAPONS, type WeaponDef, rng } from '@frontline/game-core';
import { AIM_SWAY, Breath, feelOf, Handling, type HandlingInput } from '../../apps/game-client/src/engine/handling';
import { Spring } from '../../apps/game-client/src/core/spring';

const DEG = Math.PI / 180, GUNS = Object.values(WEAPONS);

/** What a player does at time `t`: turning (rad/s), speed (m/s), stance, aim. */
interface Doing { turn?: [number, number]; go?: [number, number, number]; aim?: number; stance?: number; sprint?: boolean; steady?: number; effort?: number; stress?: number; cold?: number; scale?: number; air?: boolean }
type Out = [yaw: number, pitch: number, roll: number, x: number, y: number, z: number, lineYaw: number, linePitch: number, back: number];

/** Plays `act` with pictures of length `dt()`; `shots`: when the weapon fires. Returns what `h` showed at each of `at`. */
function play(def: WeaponDef, act: (t: number) => Doing, at: number[], dt: (k: number) => number, shots: number[] = [], each?: (h: Handling, t: number) => void): Out[] {
  const h = new Handling(), out: Out[] = [], due = [...shots];
  h.take(def);
  let t = 0, step = 0, k = 0, i = 0;
  while (i < at.length) {
    // pictures fall on the wanted moments, whatever their pace
    const d = Math.min(dt(k++), at[i]! - t), n = 8;
    let yaw = 0, pitch = 0, now: Doing = {};
    for (let j = 0; j < n; j++) {
      now = act(t + ((j + 0.5) * d) / n);
      yaw += ((now.turn?.[0] ?? 0) * d) / n;
      pitch += ((now.turn?.[1] ?? 0) * d) / n;
      step += (Math.hypot(now.go?.[0] ?? 0, now.go?.[2] ?? 0) * d) / n / 1.65;
    }
    t += d;
    now = act(t);
    while (due.length && due[0]! <= t) {
      due.shift();
      h.fire(0.4);
    }
    const input: HandlingInput = {
      dt: d, turnYaw: yaw, turnPitch: pitch, right: now.go?.[0] ?? 0, up: now.go?.[1] ?? 0, ahead: now.go?.[2] ?? 0, step, onGround: !now.air, sprinting: !!now.sprint, stance: now.stance ?? 0,
      aim: now.aim ?? 0, scale: now.scale ?? 1, steady: now.steady, effort: now.effort, stress: now.stress, cold: now.cold,
    };
    h.update(input);
    each?.(h, t);
    if (t >= at[i]! - 1e-9) {
      i++;
      const aim = now.aim ?? 0;
      out.push([h.yaw, h.pitch, h.roll, h.x, h.y, h.z, h.line.yaw * aim, h.line.pitch * aim, h.back * aim]);
    }
  }
  return out;
}
const every = (step: number, end: number): number[] => Array.from({ length: Math.round(end / step) }, (_, i) => (i + 1) * step);
/** The largest value of something over the whole scene, at 240 pictures a second. */
function peak(def: WeaponDef, act: (t: number) => Doing, end: number, what: (h: Handling) => number, from = 0, shots: number[] = []): number {
  let m = 0;
  play(def, act, [end], () => 1 / 240, shots, (h, t) => {
    if (t >= from) m = Math.max(m, Math.abs(what(h)));
  });
  return m;
}
const flick = (t: number): Doing => ({ turn: [t < 0.16 ? 9.8 : 0, 0] });

/** Everything at once: runs off, looks round, stops dead, sidesteps, jumps, lands, aims, turns, fires. */
const fight = (t: number): Doing => {
  const ramp = (a: number, b: number): number => Math.max(0, Math.min(1, (t - a) / 0.09)) - Math.max(0, Math.min(1, (t - b) / 0.09));
  const fall = t > 1.6 && t < 2.2;
  return {
    turn: [ramp(0.2, 0.5) * 3 - ramp(0.55, 0.7) * 8 + ramp(2.6, 2.9) * 2.5, ramp(0.9, 1.1) * -2 + ramp(3, 3.2) * 1.5],
    go: [ramp(1.1, 1.5) * 5 - ramp(2.4, 3) * 3, fall ? 7 - (t - 1.6) * 21 : 0, ramp(0, 1) * 7],
    sprint: t < 1, air: fall, aim: Math.max(0, Math.min(1, (t - 2.3) / 0.22)),
  };
};

describe('a blow in the middle of a picture', () => {
  it('leaves the spring just where it would be, had there been a picture at that very moment', () => {
    for (const [hz, damping] of [[4, 0.35], [9, 0.7], [2, 1]] as const) for (const late of [0.001, 0.009, 0.0333]) {
      const exact = new Spring(hz, damping), told = new Spring(hz, damping);
      exact.x = told.x = 0.02;
      exact.v = told.v = -0.3;
      // as it is: up to the blow, the blow, and on
      exact.step(late);
      exact.push(1.7);
      exact.step(1 / 30 - late);
      told.push(1.7, late);
      told.step(1 / 30);
      expect(told.x, `${hz} Hz, ${late} s late`).toBeCloseTo(exact.x, 9);
      expect(told.v, `${hz} Hz, ${late} s late`).toBeCloseTo(exact.v, 7);
    }
  });
});

describe('weapon handling', () => {
  it('goes the same way at every frame rate, even at a jumpy one', () => {
    // a picture may show a moment up to its own length earlier or later. Apart from that all of them have to show the same movement
    const FINE = 960, end = 3.6;
    const what = ['yaw °', 'pitch °', 'roll °', 'x mm', 'y mm', 'z mm', 'sights to the side °', 'sights up °', 'back mm'] as const;
    const unit = [DEG, DEG, DEG, 1e-3, 1e-3, 1e-3, DEG, DEG, 1e-3], limit = [0.12, 0.45, 0.26, 0.7, 2.7, 3.4, 0.015, 0.04, 0.7];
    const paces: [string, (k: number) => number, long: number, times: number][] = [
      ['144', () => 1 / 144, 1 / 144, 0.5], ['120', () => 1 / 120, 1 / 120, 0.6], ['60', () => 1 / 60, 1 / 60, 1], ['30', () => 1 / 30, 1 / 30, 2], ['24 to 120', (k) => 1 / (24 + ((k * 37) % 97)), 1 / 24, 2.3],
    ];
    for (const def of GUNS) {
      const shots = [2.72, 2.72 + fireInterval(def), 2.72 + 2 * fireInterval(def)];
      const fine = play(def, fight, every(1 / FINE, end), () => 1, shots);
      for (const [name, dt, long, times] of paces) {
        const at: number[] = [], seen: Out[] = [];
        play(def, fight, [end], dt, shots, (h, t) => {
          at.push(t);
          const aim = fight(t).aim!;
          seen.push([h.yaw, h.pitch, h.roll, h.x, h.y, h.z, h.line.yaw * aim, h.line.pitch * aim, h.back * aim]);
        });
        const worst = what.map(() => 0), when = what.map(() => 0);
        seen.forEach((o, i) => {
          const from = Math.max(0, Math.floor((at[i]! - long) * FINE) - 1), to = Math.min(fine.length - 1, Math.ceil((at[i]! + long) * FINE));
          for (let j = 0; j < what.length; j++) {
            let lo = Infinity, hi = -Infinity;
            for (let k = from; k <= to; k++) (lo = Math.min(lo, fine[k]![j]!)), (hi = Math.max(hi, fine[k]![j]!));
            const off = Math.max(lo - o[j]!, o[j]! - hi, 0) / unit[j]!;
            if (off > worst[j]!) (worst[j] = off), (when[j] = at[i]!);
          }
        });
        for (let j = 0; j < what.length; j++) expect(worst[j]!, `${def.id} at ${name} pictures a second, ${what[j]}, ${when[j]!.toFixed(2)} s`).toBeLessThan(limit[j]! * times);
      }
    }
  });

  it('stays in hand whatever happens: thrown about, blown up, at four pictures a second', () => {
    let seed = 7;
    const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (const def of GUNS) {
      const h = new Handling();
      h.take(def);
      for (let k = 0; k < 4000; k++) {
        if (k % 3 === 0) h.fire(rnd());
        if (k % 50 === 0) h.jolt(rnd() * 3, rnd() * 3, rnd() * 4);
        const dt = k % 7 === 0 ? 0.25 : 1 / (20 + (k % 100)), aim = k % 200 < 100 ? 0 : 1;
        h.update({ dt, turnYaw: rnd() * 2, turnPitch: rnd() * 2, right: rnd() * 9, up: rnd() * 14, ahead: rnd() * 9, step: k * 0.05, onGround: k % 5 !== 0, sprinting: k % 2 === 0, stance: k % 4, aim, scale: 1, effort: 1, stress: 1, cold: 1 });
        for (const v of [h.yaw, h.pitch, h.roll]) expect(Math.abs(v)).toBeLessThan(45 * DEG);
        expect(Math.hypot(h.x, h.y, h.z)).toBeLessThan(0.3);
        // where the sights point stays near the middle: turning, walking and firing by AIM_SWAY at most, breath, fear and cold on top
        expect(Math.hypot(h.line.yaw, h.line.pitch)).toBeLessThan(AIM_SWAY * Math.SQRT2 + 1.7 * DEG);
      }
    }
  });

  it('follows at once and comes to rest: nothing swims', () => {
    for (const def of GUNS) {
      // in a quick quarter turn the muzzle hangs back a few degrees, never more
      const behind = peak(def, flick, 0.3, (h) => h.yaw) / DEG;
      expect(behind, `${def.id} hangs back`).toBeGreaterThan(2.5);
      expect(behind, `${def.id} hangs back`).toBeLessThan(13);
      // a third of a second after the turn it is as good as there, after a second it is at rest (what is left is breath)
      expect(peak(def, flick, 0.6, (h) => h.yaw, 0.16 + 0.32) / DEG, `${def.id} after a third of a second`).toBeLessThan(def.id === 'lr50' ? 3 : 2);
      expect(peak(def, flick, 3, (h) => h.yaw, 1.4) / DEG, `${def.id} after a second`).toBeLessThan(1.1);
    }
    // the sights leave the middle for a moment only
    const aimed = (t: number): Doing => ({ ...flick(t), aim: 1 });
    for (const def of GUNS) expect(peak(def, aimed, 3, (h) => Math.hypot(h.line.yaw, h.line.pitch), 0.16 + 0.35) / DEG, def.id).toBeLessThan(0.32);
  });

  it('every weapon has a weight of its own, and what hangs on it counts', () => {
    // how far it hangs back, and for how long
    const lag = (d: WeaponDef): number => play(d, flick, every(1 / 120, 0.8), () => 1 / 120).reduce((a, o) => a + Math.abs(o[0]), 0);
    const heavy = (d: WeaponDef): number => feelOf(d.build).heavy;
    const order = ['p9', 'vx9', 'kv7', 'm12', 'sr3', 'lr50'].map((id) => WEAPONS[id]!);
    for (let i = 1; i < order.length; i++) {
      expect(heavy(order[i]!), `${order[i]!.id} is heavier than ${order[i - 1]!.id}`).toBeGreaterThan(heavy(order[i - 1]!) * 1.05);
      expect(lag(order[i]!), `${order[i]!.id} follows later than ${order[i - 1]!.id}`).toBeGreaterThan(lag(order[i - 1]!));
      expect(feelOf(order[i]!.build).turnHz).toBeLessThan(feelOf(order[i - 1]!.build).turnHz);
    }
    const kv7 = WEAPONS.kv7!, full = applyAttachments(kv7, { optic: 'holo', muzzle: 'suppressor', barrel: 'longbarrel', magazine: 'extmag' }), short = applyAttachments(kv7, { barrel: 'shortbarrel' });
    expect(full.build.mass).toBeGreaterThan(kv7.build.mass + 0.6);
    expect(full.build.reach).toBeGreaterThan(kv7.build.reach + 0.1);
    expect(heavy(full)).toBeGreaterThan(heavy(kv7) * 1.1);
    expect(heavy(short)).toBeLessThan(heavy(kv7));
    // and the weapon in the shop stays what it was
    expect(kv7.build).toEqual({ mass: 3.7, length: 0.84, reach: 0.58, balance: 0.14, stock: true });
  });

  it('breath and hands move the sights: less when low, hardly at all with the breath held, more when spent, afraid or cold', () => {
    const drift = (more: Doing): number => peak(WEAPONS.sr3!, () => ({ aim: 1, ...more }), 20, (h) => Math.hypot(h.line.yaw, h.line.pitch)) / DEG;
    const stand = drift({}), crouch = drift({ stance: 1 }), prone = drift({ stance: 3 }), held = drift({ steady: 1 });
    expect(stand).toBeGreaterThan(0.1);
    expect(stand).toBeLessThan(0.3);
    expect(crouch).toBeLessThan(stand * 0.75);
    expect(prone).toBeLessThan(crouch * 0.6);
    expect(held).toBeLessThan(stand * 0.2);
    expect(drift({ effort: 1 })).toBeGreaterThan(stand * 1.8);
    expect(drift({ stress: 1 })).toBeGreaterThan(stand * 1.4);
    expect(drift({ cold: 1 })).toBeGreaterThan(stand * 1.15);
    // the setting for sway does not steady the hand: nobody buys a better aim with it
    expect(drift({ scale: 0 })).toBeCloseTo(stand, 2);
  });

  it('a shot throws it back and up, and it is back before the next one is due', () => {
    for (const def of GUNS) {
      const up = peak(def, () => ({}), 0.4, (h) => Math.min(0, h.pitch), 0, [0.01]) / DEG, back = -Math.min(...play(def, () => ({}), every(1 / 240, 0.3), () => 1 / 240, [0.01]).map((o) => o[5]));
      expect(up, `${def.id} up`).toBeGreaterThan(1.2);
      expect(up, `${def.id} up`).toBeLessThan(9);
      expect(back, `${def.id} back`).toBeGreaterThan(0.012);
      expect(back, `${def.id} back`).toBeLessThan(0.075);
      // a long burst does not carry it away
      const next = fireInterval(def), burst = every(next, Math.max(next * 6, 2)), far = -Math.min(...play(def, () => ({}), burst, () => 1 / 240, burst.map((t) => t - next + 0.001)).map((o) => o[5]));
      expect(far, `${def.id} pushed back in a burst`).toBeLessThan(0.05);
    }
  });

  it('the breath lasts a few seconds, and after running empty it needs a pause', () => {
    const b = new Breath();
    let t = 0;
    const go = (sec: number, want: boolean): void => {
      for (let k = 0; k < sec * 60; k++) b.update(1 / 60, want), (t += 1 / 60);
    };
    go(0.5, true);
    expect(b.steady).toBeGreaterThan(0.9);
    go(3, true);
    expect(b.steady).toBeGreaterThan(0.95);
    go(1.5, true);
    expect(b.spent).toBe(true);
    expect(b.steady).toBeLessThan(0.3);
    // holding on does not help
    go(0.5, true);
    expect(b.steady).toBeLessThan(0.2);
    go(3, false);
    go(0.5, true);
    expect(b.steady).toBeGreaterThan(0.9);
    // the same at any pace
    const slow = new Breath(), quick = new Breath();
    for (let k = 0; k < 60; k++) slow.update(1 / 30, true);
    for (let k = 0; k < 240; k++) quick.update(1 / 120, true);
    expect(slow.steady).toBeCloseTo(quick.steady, 6);
    expect(slow.air).toBeCloseTo(quick.air, 6);
  });
});

describe('the view on a firing weapon', () => {
  /** A burst of `n` and what follows; returns how the view turned (up and right, rad) at each picture. */
  const burst = (def: WeaponDef, n: number, fps: number, pull: (t: number) => number = () => 0, end = 3): { t: number; up: number; right: number }[] => {
    const c = new Climb(), gap = fireInterval(def), out: { t: number; up: number; right: number }[] = [];
    let up = 0, right = 0, fired = 0;
    for (let k = 1; k <= end * fps; k++) {
      const t = k / fps, dt = 1 / fps, own = pull(t) * dt, r = c.step(dt, fired < n, own, def.recoil.recovery);
      up -= r.pitch;
      right += r.yaw;
      while (fired < n && fired * gap <= t) c.shot(def.recoil, 1, 0.5), fired++;
      out.push({ t, up: up - own, right });
      up -= own;
    }
    return out;
  };
  const last = <T,>(a: T[]): T => a[a.length - 1]!;

  it('climbs the same at 30, 60 and 120 pictures a second', () => {
    for (const def of GUNS) {
      const a = burst(def, 12, 120, undefined, 4);
      for (const fps of [30, 60]) {
        const b = burst(def, 12, fps, undefined, 4);
        for (const t of [0.5, 1, 1.5, 2, 3]) {
          const p = a[Math.round(t * 120) - 1]!, q = b[Math.round(t * fps) - 1]!, all = Math.max(...a.map((o) => o.up));
          expect(Math.abs(p.up - q.up), `${def.id} at ${fps}, ${t} s`).toBeLessThan(Math.max(all * 0.16, 0.2 * DEG));
          expect(Math.abs(p.right - q.right), `${def.id} sideways at ${fps}, ${t} s`).toBeLessThan(0.35 * DEG);
        }
      }
    }
  });

  it('rises as a movement, not from one picture to the next, and a good part of it comes back', () => {
    for (const def of GUNS) {
      const thrown = def.recoil.vertical * def.recoil.firstShot;
      const b = burst(def, 1, 120), top = Math.max(...b.map((o) => o.up)), jump = Math.max(...b.slice(1).map((o, i) => o.up - b[i]!.up));
      expect(top, def.id).toBeGreaterThan(thrown * 0.55);
      expect(top, def.id).toBeLessThan(thrown);
      expect(jump, `${def.id}: the largest step between two pictures`).toBeLessThan(thrown * 0.3);
      expect(last(b).up / thrown, `${def.id}: what is left of it`).toBeCloseTo(0.45, 2);
    }
  });

  it('never takes the view below where the player holds it', () => {
    const def = WEAPONS.kv7!;
    // pulled down by exactly as much as it climbs: afterwards nothing drops
    const free = burst(def, 20, 60), held = burst(def, 20, 60, (t) => (t < 20 * fireInterval(def) ? def.recoil.vertical / fireInterval(def) : 0));
    const end = held.findIndex((o) => o.t > 20 * fireInterval(def) + 0.05);
    expect(last(held).up).toBeGreaterThan(held[end]!.up - 0.12 * DEG);
    expect(last(free).up).toBeGreaterThan(0);
  });

  it('an automatic weapon wanders the same way every time, others fall to either side', () => {
    const { kv7, vx9, sr3 } = WEAPONS as Record<string, WeaponDef>;
    for (const d of [kv7!, vx9!]) {
      const path = (rnd: () => number): number[] => {
        let x = 0;
        return Array.from({ length: d.magSize }, (_, n) => (x += throwOf(d.recoil, n, rnd()).side));
      };
      // four hundred magazines, the same ones every time: chance must not decide whether this test passes
      const a = path(() => 0.5), wide = Math.max(...a) - Math.min(...a), roll = rng(11);
      const worst = Array.from({ length: 400 }, () => path(roll)).map((b) => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)))).sort((x, y) => x - y);
      expect(worst[200], `${d.id}: scatter of a usual magazine against its own pattern`).toBeLessThan(wide * 0.5);
      expect(worst[380], `${d.id}: scatter of all but one in twenty`).toBeLessThan(wide);
      expect(wide / DEG, `${d.id}: how far it wanders`).toBeGreaterThan(0.6);
      expect(Math.abs(last(a)) / DEG, `${d.id}: it does not run away to one side`).toBeLessThan(2);
    }
    expect(throwOf(sr3!.recoil, 3, 0).side).toBeLessThan(0);
    expect(throwOf(sr3!.recoil, 3, 1).side).toBeGreaterThan(0);
  });

  it('after a pause a burst starts from the beginning', () => {
    const def = WEAPONS.kv7!, c = new Climb();
    for (let k = 0; k < 5; k++) c.shot(def.recoil, 1, 0.5), c.step(fireInterval(def), true, 0, 6);
    expect(c.n).toBe(5);
    c.step(BURST_GAP + 0.01, false, 0, 6);
    c.shot(def.recoil, 1, 0.5);
    expect(c.n).toBe(1);
  });
});
