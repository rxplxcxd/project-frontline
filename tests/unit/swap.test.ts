import { beforeAll, describe, expect, it } from 'vitest';
import { stowTime, WEAPONS } from '@frontline/game-core';
import { Bench } from './bench';
import { Mover } from './mover';

/** From one weapon to the other: the old one is put away before the new one comes, and that one is up when the rules let it fire. */
let b: Bench;
beforeAll(async () => {
  b = await Bench.open([]);
  await b.wear('fcig_0');
}, 120_000);

const LONG = ['kv7', 'vx9', 'm12', 'lr50', 'sr3'] as const, SIZES: [number, number][] = [[1280, 720], [844, 390], [390, 844], [1024, 768]];
const swap = (): { busy: boolean; off: number; free(s: 'R' | 'L'): number } => (b.vm as unknown as { swap: { busy: boolean; off: number; free(s: 'R' | 'L'): number } }).swap;
const inHand = (): string => (b.vm as unknown as { def: { id: string } }).def.id;
const none = (): void => {};

describe('changing weapons', () => {
  it('in a new life the weapon of the last one is not seen again, and one that is there at once stays', () => {
    const vm = b.vm, put = (id: string) => (): void => void vm.setWeapon(id, {}, WEAPONS[id]!);
    vm.change(WEAPONS.sr3!, 0, put('sr3'));
    expect(inHand()).toBe('sr3');
    vm.fresh();
    vm.change(WEAPONS.kv7!, 0.35, put('kv7'));
    expect(inHand(), 'from the first picture on').toBe('kv7');
    expect(swap().busy, 'it comes up').toBe(true);
    // from then on one is put away again before the next one comes
    vm.change(WEAPONS.p9!, 0.6, put('p9'));
    expect(inHand()).toBe('kv7');
    // asked for at once meanwhile: what was on its way is forgotten
    vm.change(WEAPONS.m12!, 0, put('m12'));
    expect([inHand(), swap().busy]).toEqual(['m12', false]);
    const m = new Mover(b, 60, none, { weapon: 'm12' });
    m.run(1, () => ({}));
    expect(inHand()).toBe('m12');
  });

  it.each(LONG)('the %s is out of the picture before the pistol is there, and the other way round', (weapon) => {
    for (const size of SIZES) {
      const m = new Mover(b, 60, none, { weapon, size });
      for (const slot of [1, 0]) {
        const from = inHand();
        let was = 0, gone = false, saw = 0;
        m.run(1.4, () => ({ slot }), () => {
          const now = b.seen('vm_gun', m.tan, size).inside;
          if (!gone && inHand() !== from) {
            gone = true;
            expect(was, `${from} on ${size}, as it goes`).toBeLessThan(0.03);
            expect(now, `${inHand()} on ${size}, as it comes`).toBeLessThan(0.03);
          }
          if (!gone && now > 0.1) saw++;
          was = now;
        });
        expect(inHand()).toBe(slot ? 'p9' : weapon);
        expect(saw, `${from} is seen going`).toBeGreaterThan(1);
        expect(was, `${inHand()} is up`).toBeGreaterThan(0.3);
      }
    }
  });

  it('it is up, with both hands on it, when it fires; and it fires as soon as the rules say so', () => {
    for (const fps of [30, 60, 120]) for (const weapon of LONG) for (const ads of [false, true]) for (const slot of [1, 0]) {
      const m = new Mover(b, fps, none, { weapon });
      if (!slot) m.run(1.2, () => ({ slot: 1 }));
      const from = slot ? weapon : 'p9', to = slot ? 'p9' : weapon;
      let last = { off: 1, free: 1 }, at = 0, n = 0;
      m.run(1.6, (t) => ({ slot, ads, fire: Math.floor(t * 20) % 2 === 0 }), (p) => {
        n++;
        if (!at && inHand() === to && p.events.some((e) => e.t === 'shot')) {
          at = n / fps;
          expect(last.off, `${to} at ${fps} pictures${ads ? ', aimed' : ''}`).toBeLessThan(0.05);
          expect(last.free, 'hands').toBeLessThan(0.02);
        }
        last = { off: swap().off, free: Math.max(swap().free('R'), swap().free('L')) };
      });
      const due = stowTime(WEAPONS[from]!) + WEAPONS[to]!.equipTime;
      expect(at, `${from} to ${to}`).toBeGreaterThan(due - 0.01);
      expect(at, `${from} to ${to}`).toBeLessThan(due + 0.17);
    }
  });

  it('wanted back half way, the old one just comes up again', () => {
    for (const fps of [30, 60, 120]) {
      const m = new Mover(b, fps, none), seen = new Set<string>();
      let most = 0;
      m.run(1, (t) => ({ slot: t < 0.06 ? 1 : 0 }), () => {
        seen.add(inHand());
        most = Math.max(most, swap().off);
      });
      expect([...seen]).toEqual(['kv7']);
      expect(most).toBeGreaterThan(0.02);
      expect(swap().busy).toBe(false);
      expect(b.seen('vm_gun', m.tan).inside).toBeGreaterThan(0.3);
    }
  });

  it('no arm sweeps through the picture, whoever changes', async () => {
    for (const who of ['pmpd_2', 'fcig_2']) {
      await b.wear(who);
      for (const weapon of ['kv7', 'm12', 'lr50']) {
        const m = new Mover(b, 60, none, { weapon });
        let k = 0;
        for (const slot of [1, 0]) {
          m.run(0.7, () => ({ slot }), (p) => {
            if (k++ % 2) return;
            expect(b.arms(m.tan), `${who}, ${weapon}, to ${slot} at ${p.t.toFixed(2)} s`).toBeLessThan(0.16);
          });
        }
      }
    }
    await b.wear('fcig_0');
  });
});
