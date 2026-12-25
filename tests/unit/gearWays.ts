import { beforeAll, describe, expect, it } from 'vitest';
import { MEDS, PLATE, THROW_RECOVER, type GearId } from '../../packages/game-core/src/index.js';
import { Vector3, type TransformNode } from '../../apps/game-client/src/engine/babylon';
import type { HoldState } from '../../apps/game-client/src/engine/viewmodel';
import { Bench, type Side, type Solid } from './bench';

/** What the hands do with grenades, medicine and the armour plate, as the player sees it: the real models and hands, picture by picture. */
export let B: Bench;
/** The bench with the things on it, for a test file. */
export const openBench = (): void => beforeAll(async () => void (B = await Bench.open()), 60000);

export const SIDES: Side[] = ['R', 'L'], HELD = 0.9;
export const thrown = (id: GearId): boolean => id === 'frag' || id === 'smoke' || id === 'flash';
export const takes = (id: GearId): number => (id === 'plate' ? PLATE.time : MEDS[id as keyof typeof MEDS].time);
/** The whole of it: a grenade is held ready for a while and thrown, everything else is used up. */
export const whole = (id: GearId): { end: number; hold: (t: number) => HoldState | null } =>
  thrown(id)
    ? { end: HELD + THROW_RECOVER, hold: (t) => (t < HELD ? { item: id, phase: 'ready', t } : t < HELD + THROW_RECOVER ? { item: id, phase: 'throw', t: t - HELD } : null) }
    : { end: takes(id) + 0.25, hold: (t) => (t < takes(id) + 0.25 ? { item: id, phase: 'use', t } : null) };
/** Things lie where they were laid or are still in their box or pocket: no hand has to be on them. */
export const LIES: Partial<Record<GearId, (thing: string, t: number) => boolean>> = {
  medkit: (n, t) => (n === 'vm_compress' ? t < 0.98 || t > 1.62 : n === 'vm_m_bandage' ? t < 2.09 || t > 3.68 : t > 1.4),
  plate: (_, t) => t > 0.9,
  firstaid: (n, t) => n === 'vm_injector' && t < 1.02,
  bandage: (_, t) => t > 1.35,
  // (they fall from the box into the hand)
  pills: (n, t) => n === 'vm_tablet.a' ? t < 0.76 : n === 'vm_tablet.b' && t < 0.88,
};
export const inside = (p: Vector3): boolean => B.inView(p, undefined, 1);

/** Every picture of the whole of it. That takes a while: these run in files of their own, side by side. */
export const watch = (...ids: GearId[]): void => describe('with grenades, medicine and armour in the hands', () => {
  openBench();
  it.each(ids)('%s: nothing jumps, floats or goes through a hand, and the weapon is back in time', async (id) => {
    const wrong: string[] = [], { end, hold } = whole(id), P = 1 / 120;
    const solids = new Map<string, Solid>();
    for (const who of ['fcig_0', 'pmpd_0']) {
      await B.wear(who);
      const was = new Map<string, { p: Vector3; v: number }>(), ways = new Map<number, Vector3[]>();
      const say = (what: string, t: number, v: number): void => void wrong.push(`${who} ${t.toFixed(2)} s: ${what} ${v.toFixed(1)}`);
      let n = 0;
      const move = (name: string, p: Vector3, t: number): void => {
        const l = was.get(name), v = l ? Vector3.Distance(p, l.p) / P : 0;
        if (l && inside(p)) {
          if (v > 6) say(`${name} is as fast as (m/s)`, t, v);
          if (Math.abs(v - l.v) > 2) say(`${name} jumps by (m/s)`, t, v - l.v);
        }
        was.set(name, { p, v });
      };
      const { cues } = B.carry('kv7', { fps: 120, long: end + 0.1, hold }, (t) => {
        const wrists = SIDES.map((s) => B.wrist(s));
        ways.set(Math.round(t / P), wrists);
        SIDES.forEach((s, i) => {
          move(s, wrists[i]!, t);
          const by = B.bent(s);
          if (by > 75) say(`${s} wrist bent by (°)`, t, by);
        });
        const things = B.things();
        for (const name of was.keys()) if (name.startsWith('vm_') && !things.some((x) => x.name === name)) was.delete(name);
        for (const x of things) move(x.name, x.computeWorldMatrix(true).getTranslation().clone(), t);
        if (n++ % 6) return;
        // round and round the arm, not through it
        if ((id === 'bandage' || id === 'medkit') && inside(wrists[0]!)) {
          const deep = B.intoArm();
          if (deep > 20) say('R is in the other arm by (mm)', t, deep);
        }
        for (const x of things) {
          if (x.name === 'vm_vest' || !inside(x.getAbsolutePosition())) continue;
          // every part for itself: an open lid leaves room for a hand
          const parts = (x.getChildTransformNodes(true) as TransformNode[]).filter((y) => y.isEnabled() && B.drawnUnder(y).length), lies = LIES[id]?.(x.name, t);
          let near = 99;
          for (const y of parts) {
            const key = `${x.name} ${y.name}`;
            if (!solids.has(key)) solids.set(key, B.solid(y));
            for (const s of SIDES) {
              const h = B.held(s, solids.get(key)!);
              near = Math.min(near, h.near);
              if (!lies && h.deep > 8) say(`${s} is inside of ${y.name} (mm)`, t, h.deep);
            }
          }
          if (!lies && near > 3) say(`${x.name} is away from every hand (mm)`, t, near);
        }
      });
      expect(cues.length).toBeGreaterThan(0);
      // the weapon can be fired again as the rules say so: both hands hold it
      const back = ways.get(Math.floor((end - 0.05) / P))!;
      B.take('kv7');
      SIDES.forEach((s, i) => {
        const off = Vector3.Distance(back[i]!, B.wrist(s)) * 1000;
        if (off > 4) say(`${s} is not back at the weapon (mm)`, end, off);
      });
      // and it looks the same at every frame rate
      for (const fps of [60, 30]) {
        const heard = B.carry('kv7', { fps, long: end + 0.1, hold }, (t) => {
          const then = ways.get(Math.round(t / P));
          if (then) SIDES.forEach((s, i) => {
            const off = Vector3.Distance(then[i]!, B.wrist(s)) * 1000;
            if (off > 1) say(`at ${fps} pictures ${s} is elsewhere (mm)`, t, off);
          });
        }).cues;
        expect(heard.map((c) => c.key), `${fps} pictures`).toEqual(cues.map((c) => c.key));
      }
    }
    expect(wrong).toEqual([]);
  }, 120000);
});
