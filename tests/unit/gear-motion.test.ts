import { describe, expect, it } from 'vitest';
import { GEAR_WIRE, WEAPONS } from '../../packages/game-core/src/index.js';
import BANK from '../../apps/game-client/src/content/worldSounds.json';
import { Vector3 } from '../../apps/game-client/src/engine/babylon';
import { allMoves, LET_GO, type GearMove } from '../../apps/game-client/src/engine/gearMoves';
import { B, HELD, inside, openBench, SIDES, takes, thrown, whole } from './gearWays';

/** What the hands do with grenades, medicine and the armour plate, as the player sees it: the real models and hands, picture by picture. */
openBench();

describe('the ways of hands and things', () => {
  it('one stop comes after the other', () => {
    const wrong: string[] = [];
    for (const m of allMoves()) for (const [who, p] of [['R', m.R], ['L', m.L], ...Object.entries(m.things).map(([n, w]) => [n, w.path])] as [string, GearMove['R']][])
      for (let i = 1; i < p.stops.length; i++) if (p.stops[i]!.t <= p.stops[i - 1]!.t) wrong.push(`${Object.keys(m.things)[0]} ${who}: ${p.stops[i - 1]!.t} → ${p.stops[i]!.t}`);
    expect(wrong).toEqual([]);
  });

  it('everything one hears of it has been recorded', () => {
    const clips = Object.keys((BANK as unknown as { clips: object }).clips), missing = new Set<string>();
    for (const m of allMoves()) for (const c of m.cues) if (!clips.includes(`own_${c.key}`)) missing.add(c.key);
    expect([...missing]).toEqual([]);
  });
});

describe('with grenades, medicine and armour in the hands', () => {
  it('the compress stays under its bandage, on thick sleeves and on thin arms', async () => {
    const wrong: string[] = [];
    for (const who of ['fcig_0', 'pmpd_0', 'pmpd_2', 'atlas_0', 'dockside_1', 'northstar_0']) {
      await B.wear(who);
      B.carry('kv7', { fps: 20, long: 3.45, hold: (t) => ({ item: 'medkit', phase: 'use', t }) }, (t) => {
        const pad = t > 2.7 && Math.round(t * 20) % 4 === 0 && B.things().find((x) => x.name.includes('compress')), by = pad ? B.comesThrough(pad) : 0;
        if (by > 0.5) wrong.push(`${who} ${t.toFixed(2)} s: by ${by.toFixed(1)} mm`);
      });
    }
    expect(wrong).toEqual([]);
  }, 60000);

  it.each([...GEAR_WIRE])('%s: given up half way, the hands go back and nothing is left in the air', async (id) => {
    await B.wear('fcig_0');
    B.take('kv7');
    const wrong: string[] = [], still = SIDES.map((s) => B.wrist(s)), { end, hold } = whole(id);
    for (const share of [0.12, 0.3, 0.5, 0.7]) {
      const cut = (thrown(id) ? HELD : end) * share, was: (Vector3 | null)[] = [null, null], v = [0, 0];
      let last: Vector3[] = [], left: string[] = [];
      B.carry('kv7', { fps: 120, long: cut + 0.36, hold: (t) => (t < cut ? hold(t) : null) }, (t) => {
        last = SIDES.map((s) => B.wrist(s));
        left = B.things().map((x) => x.name);
        last.forEach((p, i) => {
          const now = was[i] ? Vector3.Distance(p, was[i]!) * 120 : 0;
          if (was[i] && inside(p) && Math.abs(now - v[i]!) > 2.2) wrong.push(`cut at ${cut.toFixed(2)}, ${t.toFixed(3)} s: ${SIDES[i]} jumps by ${(now - v[i]!).toFixed(1)} m/s`);
          v[i] = now;
          was[i] = p;
        });
      });
      last.forEach((p, i) => {
        const off = Vector3.Distance(p, still[i]!) * 1000;
        if (off > 4) wrong.push(`cut at ${cut.toFixed(2)}: ${SIDES[i]} still ${off.toFixed(0)} mm from the weapon`);
      });
      if (left.length) wrong.push(`cut at ${cut.toFixed(2)}: ${left.join(', ')} still there`);
    }
    expect(wrong).toEqual([]);
  }, 60000);

  it('a grenade is seen once: it flies from the moment the hand lets go, whether the word of the throw comes at once or late', async () => {
    B.take('kv7');
    const seen: string[] = [];
    B.carry('kv7', { fps: 120, long: 1.2, hold: whole('frag').hold }, (t) => {
      const { has, from } = B.vm.gear.release, there = B.things().find((x) => x.name === 'vm_g_frag');
      if (t > 0.3 && has() !== !!there) seen.push(`${t.toFixed(3)} s: ${there ? 'seen in the hand and already flying' : 'neither here nor there'}`);
      if (t > 0.3 && !there !== t - HELD >= LET_GO - 1e-6) seen.push(`${t.toFixed(3)} s: ${there ? 'still' : 'no longer'} in the hand`);
      if (there && t > HELD && Vector3.Distance(from, there.getAbsolutePosition()) > 1e-4) seen.push(`${t.toFixed(3)} s: starts elsewhere`);
    });
    expect(seen).toEqual([]);
  });

  it.each(Object.keys(WEAPONS))('%s hangs out of the picture meanwhile, upright and across', async (weapon) => {
    await B.wear('fcig_0');
    for (const size of [[1280, 720], [390, 844], [844, 390]] as [number, number][]) {
      let most = 0;
      const tan = B.take(weapon, { size }).tan;
      B.carry(weapon, { fps: 30, long: 1.2, hold: (t) => ({ item: 'plate', phase: 'use', t }) }, (t) => {
        if (t > 0.3) most = Math.max(most, B.seen('vm_gun', tan, size).inside);
      }, { size });
      expect(most, `${size}: share of the weapon in the picture`).toBeLessThan(0.12);
    }
  }, 60000);
});
