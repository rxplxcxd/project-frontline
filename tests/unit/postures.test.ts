import { beforeAll, describe, expect, it } from 'vitest';
import { createMoveState, CollisionWorld, currentSpread, emptyInput, lies, makeBox, Stance, stepMovement, WEAPONS, type PlayerInput } from '@frontline/game-core';
import { CameraMotion, MOTION_PRESETS, strideFor } from '../../apps/game-client/src/game/cameraMotion';
import { Quaternion, TransformNode, Vector3 } from '../../apps/game-client/src/engine/babylon';
import { LOOKING } from '../../apps/game-client/src/engine/inspect';
import { Bench, GREY, STILL } from './bench';
import { built, Mover, type Picture } from './mover';

/** Down on the ground, along it and up again, and a slide out of a run: what the hands, the weapon and the head do. */
let b: Bench;
beforeAll(async () => {
  b = await Bench.open([]);
  await b.wear('fcig_0');
}, 120_000);

const FPS = [30, 60, 120], DEG = Math.PI / 180, flat = (): void => {};
type Press = (t: number) => Partial<PlayerInput>;
/** Where the weapon is and how it lies in the hand (m, rad) in the picture just made. */
const gun = (): { p: Vector3; e: Vector3 } => {
  const g = (b.vm as unknown as { gun: { position: Vector3; rotationQuaternion: Quaternion } }).gun;
  return { p: g.position.clone(), e: g.rotationQuaternion.toEulerAngles() };
};
/** One number of every picture. */
const course = (fps: number, secs: number, press: Press, f: (m: Mover, p: Picture) => number): number[] => {
  const m = new Mover(b, fps, flat), out: number[] = [];
  m.run(secs, press, (p) => out.push(f(m, p)));
  return out;
};
const most = (a: number[]): number => Math.max(...a.map(Math.abs));

describe('down on the ground and up again', () => {
  it('the left hand bears the body: it lies on the ground, stays there, and is back on the weapon', () => {
    for (const fps of FPS) {
      const m = new Mover(b, fps, flat);
      const seen: { t: number; on: number; miss: number; x: number; z: number }[] = [];
      m.run(2.2, (t) => ({ prone: t > 0.1 && t < 1.2 }), (p) => {
        const L = p.grasp?.L;
        if (!L?.at) return void seen.push({ t: p.t, on: 0, miss: 0, x: 0, z: 0 });
        const grip = (b.vm as unknown as { grips: Record<string, Record<string, { p: Vector3 }>> }).grips.free![L.at.as]!;
        expect(L.at.p.y).toBeCloseTo(0, 3);
        seen.push({ t: p.t, on: L.on, miss: Math.abs(Vector3.Distance(b.wrist('L'), m.before(L.at.p)) - grip.p.length()) * 1000, x: L.at.p.x, z: L.at.p.z });
      });
      for (const [what, from, to] of [['down', 0.1, 1.1], ['up', 1.2, 2.2]] as const) {
        const part = seen.filter((s) => s.t > from && s.t <= to), on = part.filter((s) => s.on >= 1), note = `${what}, ${fps} pictures`;
        expect(on.length, note).toBeGreaterThan(fps * 0.06);
        // it reaches the ground while the body comes near enough, and stays in one place
        expect(Math.min(...on.map((s) => s.miss)), note).toBeLessThan(2);
        expect(new Set(on.map((s) => `${s.x} ${s.z}`)).size, note).toBe(1);
        expect(part.filter((s) => s.t > from + 0.62).every((s) => s.on === 0), `${note}: back again`).toBe(true);
      }
    }
  });

  it('who fires, aims or loads has both hands on the weapon at once', () => {
    for (const fps of FPS) for (const act of [{ fire: true }, { ads: true }, { reload: true }]) {
      const m = new Mover(b, fps, flat);
      m.me.weapons[0]!.mag = 12;
      let last = 1;
      m.run(0.6, (t) => ({ prone: t > 0.1, ...(t > 0.25 ? act : {}) }), (p) => {
        if (p.t > 0.25 + 0.052 + 0.13 + 1 / fps) expect(p.grasp?.L.on ?? 0, `${JSON.stringify(act)}, ${fps} pictures, ${p.t.toFixed(3)} s`).toBe(0);
        last = p.grasp?.L.on ?? 0;
      });
      expect(last).toBe(0);
    }
  });

  it('no hand reaches for a ground that is not there', () => {
    // on a beam as wide as the body
    const m = new Mover(b, 60, built((w) => w.box(-0.18, 3, -4, 0.18, 4, 4, 'concrete', 'concrete')), { from: { x: 0, y: 4, z: 0 } });
    m.run(0.7, (t) => ({ prone: t > 0.1 }), (p) => expect(p.grasp?.L.at ?? null).toBeNull());
    expect(m.me.move.stance).toBe(Stance.Prone);
  });

  it('the eyes come down with a swing, not from one step to the next, and only who lies has the ground to rest on', () => {
    const w = new CollisionWorld(), s = createMoveState({ x: 0, y: 0, z: 0 });
    w.add(makeBox(-60, -1, -60, 60, 0, 60, 'concrete'));
    for (let k = 0; k < 10; k++) stepMovement(s, emptyInput(), 1 / 60, w);
    for (const prone of [true, false]) {
      let v = 0, there = 0;
      const from = s.eye;
      for (let k = 1; k <= 48; k++) {
        const e = s.eye;
        stepMovement(s, { ...emptyInput(), prone }, 1 / 60, w);
        const now = (s.eye - e) * 60;
        // m/s that come or go within a sixtieth of a second
        expect(Math.abs(now - v), `step ${k}`).toBeLessThan(2.3);
        v = now;
        if (!there && Math.abs(s.eye - from) > 1.08) there = k / 60;
        if (prone && s.eye > 0.6) expect(lies(s)).toBe(false);
      }
      expect(there).toBeGreaterThan(0.2);
      expect(there).toBeLessThan(0.36);
      expect(lies(s)).toBe(prone);
    }
    const at = { ads: 0, moving: 0, airborne: false, bloom: 0, crouch: false, sliding: false };
    expect(currentSpread(WEAPONS.kv7!, { ...at, prone: true })).toBeLessThan(currentSpread(WEAPONS.kv7!, { ...at, prone: false }));
  });

  it('turning back half way does not make the weapon jump', () => {
    for (const back of [0.12, 0.2, 0.3, 0.4]) {
      const at: { p: Vector3; e: Vector3 }[] = [];
      new Mover(b, 120, flat).run(1.4, (t) => ({ prone: t > 0.1 && t < 0.1 + back }), () => at.push(gun()));
      for (let i = 2; i < at.length; i++) {
        expect(Vector3.Distance(at[i]!.p, at[i - 1]!.p) * 1000, `mm, back after ${back} s, ${(i / 120).toFixed(2)} s`).toBeLessThan(14);
        expect(Vector3.Distance(at[i]!.e, at[i - 1]!.e) / DEG, `degrees, back after ${back} s, ${(i / 120).toFixed(2)} s`).toBeLessThan(5);
      }
    }
  });
});

describe('crawling', () => {
  const crawl: Press = (t) => ({ prone: true, fwd: t > 0.8 && t < 4 ? 1 : 0 });

  it('one elbow after the other: the weapon leans from side to side with every pull, and lies still when one stops', () => {
    const lean = course(60, 6, crawl, () => gun().e.z), on = lean.slice(150, 240), rest = lean.slice(330);
    const mid = on.reduce((a, x) => a + x, 0) / on.length, wide = (Math.max(...on) - Math.min(...on)) / DEG;
    expect(wide, 'degrees from side to side').toBeGreaterThan(3);
    expect(wide).toBeLessThan(11);
    const over = on.filter((x, i) => i && Math.sign(x - mid) !== Math.sign(on[i - 1]! - mid)).length;
    // 1.5 s at 1.15 m/s: so many pulls
    expect(Math.abs(over - (1.5 * 1.15) / strideFor(false, true))).toBeLessThanOrEqual(1);
    expect((Math.max(...rest) - Math.min(...rest)) / DEG, 'at rest').toBeLessThan(1.8);
  });

  it('is the same at every frame rate', () => {
    const ways = FPS.map((fps) => course(fps, 3.4, crawl, (m) => m.motion.out.roll).filter((_, i) => (i + 1) % (fps / 30) === 0));
    for (const way of ways.slice(1)) for (let i = 0; i < 100; i++) expect(Math.abs(way[i]! - ways[0]![i]!) / DEG, `picture ${i}`).toBeLessThan(0.16);
  });

  it('with the sights at the eye they hardly move', () => {
    const line = course(60, 3.6, (t) => ({ prone: true, ads: true, fwd: t > 0.8 ? 1 : 0 }), () => b.vm.line.yaw).slice(130);
    expect(most(line) / DEG).toBeLessThan(0.45);
  });
});

describe('a slide', () => {
  const slide: Press = (t) => ({ fwd: 1, sprint: t < 0.9, crouch: t > 0.9 && t < 1.7 });

  it('leans the weapon over with the body and brings it up again, at every frame rate', () => {
    const ways = FPS.map((fps) => course(fps, 3.2, slide, () => gun().e.z).filter((_, i) => (i + 1) % (fps / 30) === 0));
    for (const way of ways) {
      const during = way.slice(36, 48).reduce((a, x) => a + x, 0) / 12, after = way.slice(80).reduce((a, x) => a + x, 0) / 16;
      expect(during / DEG).toBeLessThan(-13);
      expect(Math.abs(after) / DEG).toBeLessThan(6);
    }
    for (const way of ways.slice(1)) for (let i = 33; i < 90; i++) expect(Math.abs(way[i]! - ways[0]![i]!) / DEG, `picture ${i}`).toBeLessThan(2.5);
  });

  it('both hands stay on the weapon, and it can be fired', () => {
    const m = new Mover(b, 60, flat);
    let shots = 0, slid = 0;
    m.run(1.7, (t) => ({ ...slide(t), fire: t > 1.15 }), (p) => {
      if (m.me.move.stance === Stance.Slide) {
        slid++;
        shots += p.events.filter((e) => e.t === 'shot').length;
        expect(p.grasp?.L.on ?? 0).toBe(0);
      }
    });
    expect(slid).toBeGreaterThan(20);
    expect(shots).toBeGreaterThan(2);
  });
});

describe('a run', () => {
  const ride = (fps: number): { y: number[]; pitch: number[]; roll: number[] } => {
    const cam = new CameraMotion(MOTION_PRESETS.realistic), out = { y: [] as number[], pitch: [] as number[], roll: [] as number[] };
    let v = 0;
    for (let i = 1; i <= fps * 4; i++) {
      const t = i / fps, want = t < 2.5 ? 7.7 : 0;
      v += (want - v) * (1 - Math.exp((-1 / fps) * (want ? 11 : 9)));
      const o = cam.update({ dt: 1 / fps, fwd: v, right: 0, onGround: true, sprinting: want > 0, crouched: false, prone: false, sliding: false, ads: 0, land: 0 });
      out.y.push(o.y);
      out.pitch.push(o.pitch);
      out.roll.push(o.roll);
    }
    return out;
  };
  it('has weight: the head is carried lower, leans into it, and swings out when one stops', () => {
    for (const fps of FPS) {
      const r = ride(fps), at = (a: number[], x: number, y: number): number[] => a.slice(Math.round(x * fps), Math.round(y * fps)), mean = (a: number[]): number => a.reduce((n, x) => n + x, 0) / a.length;
      const y = at(r.y, 1.2, 2.4);
      expect(mean(y) * 1000, 'mm lower').toBeLessThan(-35);
      expect((Math.max(...y) - Math.min(...y)) * 1000, 'mm up and down').toBeGreaterThan(35);
      expect((Math.max(...y) - Math.min(...y)) * 1000).toBeLessThan(75);
      expect(mean(at(r.pitch, 1.2, 2.4)), 'looks down a little').toBeGreaterThan(0.004);
      // stopped: it still moves a moment later, and is level and at rest before a second is over
      expect(most(at(r.y, 2.65, 2.9)) * 1000).toBeGreaterThan(8);
      expect(most(at(r.y, 3.5, 4)) * 1000).toBeLessThan(2);
      expect(most(at(r.roll, 3.5, 4)) / DEG).toBeLessThan(0.03);
    }
  });
});

describe('looking at the weapon', () => {
  it('both hands stay on it, no wrist breaks, nothing jumps, also when one stops half way', () => {
    for (const gun of ['kv7', 'vx9', 'm12', 'sr3', 'lr50', 'p9']) {
      const { tan } = b.take(gun, {});
      let last: { p: Vector3; e: Quaternion } | null = null, wrist = 0, jump = 0, turn = 0, far = 0;
      for (let i = 1; i <= 120 * 5; i++) {
        const t = i / 120, looks = t < LOOKING ? t : t > 3.9 && t < 4.4 ? t - 3.9 : 0;
        b.vm.update({ ...STILL, inspectT: looks, dt: 1 / 120, tan }, GREY);
        const g = (b.vm as unknown as { gun: { position: Vector3; rotationQuaternion: Quaternion } }).gun, now = { p: g.position.clone(), e: g.rotationQuaternion.clone() };
        if (last) {
          jump = Math.max(jump, Vector3.Distance(last.p, now.p) * 1000);
          turn = Math.max(turn, (2 * Math.acos(Math.min(1, Math.abs(Quaternion.Dot(last.e, now.e))))) / DEG);
        }
        last = now;
        if (i % 6 === 0) wrist = Math.max(wrist, b.bent('L', tan), b.bent('R', tan));
        far = Math.max(far, Math.abs(now.e.toEulerAngles().y) / DEG);
      }
      expect(far, `${gun}: it is really turned`).toBeGreaterThan(20);
      expect(wrist, `${gun}: wrists`).toBeLessThan(70);
      expect(jump, `${gun}: mm in 8 ms`).toBeLessThan(18);
      expect(turn, `${gun}: degrees in 8 ms`).toBeLessThan(7);
    }
  });
});

describe('on the run', () => {
  // an iPhone held sideways, a computer: whoever runs has to see where to
  for (const size of [[932, 430], [1280, 720]] as [number, number][]) {
    for (const id of ['kv7', 'vx9', 'm12', 'lr50', 'sr3', 'p9']) {
      it(`${id} on ${size.join(' × ')}: the middle of the picture stays free, the weapon stays in it`, () => {
        const { tan } = b.take(id, { size }), tx = (tan * size[0]) / size[1], eye = new TransformNode('eye', b.scene);
        let high = -9, inside = 0, middle = 0;
        for (let k = 0; k < 120; k++) {
          b.vm.update({ ...STILL, tan, sprinting: true, vel: [0, 0, 7.7] }, GREY);
          if (k < 40 || k % 5) continue;
          for (const m of b.drawnUnder(b.vm.root)) {
            const p = b.corners(m, eye);
            for (let i = 0; i < p.length; i += 3) {
              const z = p[i + 2]!, x = p[i]! / z / tx, y = p[i + 1]! / z / tan;
              if (z < 0.04 || Math.abs(x) > 1 || y < -1) continue;
              inside++;
              high = Math.max(high, y);
              if (Math.abs(x) < 0.4 && y > -0.3) middle++;
            }
          }
        }
        eye.dispose();
        expect(middle).toBe(0);
        expect(high).toBeLessThan(-0.15);
        expect(inside).toBeGreaterThan(50);
      });
    }
  }
});
