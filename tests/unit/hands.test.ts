import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyAttachments, ATTACHMENTS, GEAR_WIRE, PEOPLE, WEAPONS, crewOf, type GearId, type Loadout } from '../../packages/game-core/src/index.js';
import type { GripFile } from '../../apps/game-client/src/engine/hands/bones';
import { WEAR } from '../../apps/game-client/src/engine/hands/wear';
import { movementOf } from '../../apps/game-client/src/engine/reloads';
import type { ViewState } from '../../apps/game-client/src/engine/viewmodel';
import { Bench, FINGERS, GREY, show, SOFT, STILL, type Finger, type Side, type Solid } from './bench';
import { PUBLIC } from './headless';

/**
 * The player's own hands on everything they hold, with the real models and the real first-person code: closed round it, not inside of it,
 * for every kind of hand and glove; and everybody who can be played has hands of their own.
 */
const ROOT = join(fileURLToPath(new URL('../../', import.meta.url)), '/');
const file = JSON.parse(readFileSync(`${PUBLIC}assets/hands/grips.json`, 'utf8')) as GripFile;

let B: Bench;
beforeAll(async () => void (B = await Bench.open()), 60000);

/** One of everybody who has the same kind of hands. */
const KINDS = [...new Map(Object.entries(WEAR).map(([who, w]) => [`${w.hand}${w.slim ? ' slim' : ''}`, who]))];

/** What every kind of hand has been taught to do with what one carries. */
const ITEM_WAYS: Record<string, string[]> = {
  frag: ['right'], smoke: ['right'], flash: ['right'], drink: ['right'], pills: ['left', 'flip'], bandage: ['right', 'thin'], firstaid: ['left'], injector: ['right', 'press'], medkit: ['left'], plate: ['right'], vest: ['left'],
  free: ['ring', 'pinch', 'flat', 'cup', 'easy', 'fist'],
};
/** Moments in which something is simply held: the item, when, what it is about, and which hand is on which part. */
const CARRIED: [GearId, number, string, Partial<Record<Side, string>>][] = [
  ['frag', 1, 'ready to throw', { R: 'vm_g_frag.body' }],
  ['smoke', 1, 'ready to throw', { R: 'vm_g_smoke.body' }],
  ['flash', 1, 'ready to throw', { R: 'vm_g_flash.body' }],
  ['drink', 0.3, 'the can', { R: 'vm_m_drink.body' }],
  ['pills', 0.6, 'the jar', { L: 'vm_m_pills.body' }],
  ['bandage', 0.3, 'the roll', { R: 'vm_m_bandage.body' }],
  ['firstaid', 0.8, 'the pouch', { L: 'vm_m_firstaid.body' }],
  ['firstaid', 1.3, 'the injector', { R: 'vm_injector.body' }],
  ['medkit', 0.9, 'the box', { L: 'vm_m_medkit.body' }],
  ['medkit', 1.2, 'the compress', { R: 'vm_compress.body' }],
  ['plate', 0.6, 'the plate over the pocket of the vest', { R: 'vm_plate.body', L: 'vm_vest.front' }],
];

describe('hands for everybody', () => {
  it('everybody who can be played has hands and sleeves, just those their colours were painted for', () => {
    const people = Object.keys(PEOPLE).flatMap(crewOf), painted = JSON.parse(readFileSync(`${ROOT}blender/hands/people.json`, 'utf8')) as Record<string, { hand: string; slim?: boolean; sleeve?: string | null }>;
    expect(Object.keys(WEAR).sort()).toEqual([...people].sort());
    for (const who of people) {
      const w = WEAR[who]!, p = painted[who]!;
      expect({ hand: w.hand, slim: !!w.slim, sleeve: w.sleeve }, who).toEqual({ hand: p.hand, slim: !!p.slim, sleeve: p.sleeve ?? null });
      for (const f of [`${w.hand}_hand.glb`, `${w.sleeve ?? `${w.hand}_arm`}.glb`, `tone/${who}_hand.webp`, `tone/${who}_arm.webp`]) expect(existsSync(`${PUBLIC}assets/hands/${f}`), `${who}: ${f}`).toBe(true);
    }
  });

  it('every kind of hand knows how to hold every weapon and every item', () => {
    for (const [kind, { grips }] of Object.entries(file.hands)) {
      for (const d of Object.values(WEAPONS)) {
        const g = grips[d.id]!, under = d.slots.includes('underbarrel') ? Object.values(ATTACHMENTS).filter((a) => a.slot === 'underbarrel' && a.classes.includes(d.class)).map((a) => a.id) : [];
        for (const way of ['right', 'left', ...(d.perShellReload ? ['shell', 'port'] : ['mag', 'bolt']), ...under]) expect(g[way], `${kind}: ${d.id} ${way}`).toBeTruthy();
        // the first finger has three places
        for (const at of ['rest', 'ready', 'fire'] as const) expect(g.right![at], `${kind}: ${d.id} trigger`).toHaveLength(4);
      }
      for (const [id, ways] of Object.entries(ITEM_WAYS)) for (const way of ways) expect(grips[id]?.[way], `${kind}: ${id} ${way}`).toBeTruthy();
    }
  });
});

describe('hands on a weapon', () => {
  it.each(Object.keys(WEAPONS))('%s: closed round it and not inside, whoever holds it', async (id) => {
    const report: string[] = [], base = WEAPONS[id]!, unders = [undefined, ...(base.slots.includes('underbarrel') ? ['vgrip', 'agrip'] : [])];
    for (const under of unders) {
      const loadout = { underbarrel: under } as Loadout, def = applyAttachments(base, loadout);
      let solid: Solid | null = null;
      for (const [kind, who] of KINDS) {
        await B.wear(who);
        B.vm.setWeapon(id, loadout, def);
        for (let i = 0; i < 40; i++) B.vm.update(STILL, GREY);
        solid ??= B.solid(B.node('vm_gun'));
        const R = B.held('R', solid), L = B.held('L', solid), say = `${kind} ${under ?? ''}`;
        // the first finger lies along the weapon while nobody aims
        for (const f of ['thumb', 'middle', 'ring', 'pinky'] as const) if (R.far[f] > 5) report.push(`${say} right: ${show(R)}`);
        if (['thumb', 'index', 'middle', 'ring'].filter((f) => L.far[f as Finger] <= 5).length < 3) report.push(`${say} left: ${show(L)}`);
        if (R.deep > SOFT) report.push(`${say} right: ${show(R)}`);
        if (L.deep > SOFT) report.push(`${say} left: ${show(L)}`);
      }
    }
    expect(report).toEqual([]);
  }, 60000);

  /** The hands at a moment of a reload: `t` seconds after it began. */
  const loading = (id: string, way: 'half' | 'empty', t: number): void => void B.load(id, { way, cut: t, after: 1e-9 });

  it.each(Object.values(WEAPONS).filter((d) => !d.perShellReload).map((d) => d.id))('%s: the left hand has the magazine when it is out', async (id) => {
    const report: string[] = [], m = movementOf(WEAPONS[id]!, 'half');
    let solid: Solid | null = null;
    for (const [kind, who] of KINDS) {
      await B.wear(who);
      loading(id, 'half', m.has[0]![0] + 0.12);
      solid ??= B.solid(B.node('vm_mag'));
      const L = B.held('L', solid);
      if (L.far.thumb > 5 || ['index', 'middle', 'ring'].filter((f) => L.far[f as Finger] <= 5).length < 2 || L.deep > SOFT) report.push(`${kind}: ${show(L)}`);
    }
    expect(report).toEqual([]);
  }, 60000);

  it.each(['half', 'empty'] as const)('m12 %s: the shell lies in the fingers on its way in', async (way) => {
    const report: string[] = [], m = movementOf(WEAPONS.m12!, way);
    let solid: Solid | null = null;
    for (const [kind, who] of KINDS) {
      await B.wear(who);
      loading('m12', way, m.seat - 0.06);
      solid ??= B.solid(B.node('vm_shell'));
      const L = B.held('L', solid);
      // (through the port on the right the fingers bring it from below, the thumb stays on this side of the weapon)
      if ((way === 'half' ? ['thumb', 'index', 'middle', 'ring'] : FINGERS).filter((f) => L.far[f as Finger] <= 5).length < 3 || L.deep > SOFT) report.push(`${kind}: ${show(L)}`);
    }
    expect(report).toEqual([]);
  }, 60000);

  it.each(Object.values(WEAPONS).filter((d) => !d.perShellReload).map((d) => d.id))('%s: a hand is on what lets its bolt go, whoever does it', async (id) => {
    const report: string[] = [], d = WEAPONS[id]!, when = d.beats.empty.bolt * d.reloadEmptyTime, side = id === 'lr50' ? 'R' : 'L';
    let solid: Solid | null = null;
    for (const [kind, who] of KINDS) {
      await B.wear(who);
      // the slap of an open hand just before it lands, everything else while it is pulled or pushed
      loading(id, 'empty', id === 'kv7' ? when : id === 'lr50' ? when - 0.25 : when - 0.03);
      solid ??= B.solid(B.node('vm_gun'));
      const h = B.held(side, solid), on = FINGERS.filter((f) => h.far[f] <= 5).length;
      if ((id === 'kv7' ? h.near > 4 : on < 2) || h.deep > SOFT + 1) report.push(`${kind}: ${show(h)}`);
    }
    expect(report).toEqual([]);
  }, 60000);
});

describe('wrists', () => {
  /** As far as a wrist bends without looking broken. */
  const MOST = 62;
  const doing: Record<string, (t: number) => Partial<ViewState>> = {
    'at the hip': () => ({}),
    aiming: (t) => ({ ads: Math.min(1, t * 5) }),
    'aiming up': () => ({ ads: 1, pitch: -1.2 }),
    sprinting: () => ({ sprinting: true, vel: [0, 0, 7.7] }),
    'before a wall': () => ({ blocked: 0.8 }),
    'taking it up': (t) => ({ equipT: Math.max(0, 1 - t / 0.45) }),
  };
  it.each(Object.keys(WEAPONS))('%s: bent no further than a wrist goes, whatever one does', async (id) => {
    const report: string[] = [];
    for (const who of ['fcig_0', 'pmpd_0']) {
      await B.wear(who);
      B.vm.setWeapon(id, {}, WEAPONS[id]!);
      for (const [what, state] of Object.entries(doing)) {
        for (let i = 0; i < 40; i++) B.vm.update(STILL, GREY);
        const most = { R: 0, L: 0 };
        for (let t = 0; t < 1; t += 1 / 60) {
          B.vm.update({ ...STILL, ...state(t) }, GREY);
          for (const side of ['R', 'L'] as const) most[side] = Math.max(most[side], B.bent(side));
        }
        for (const side of ['R', 'L'] as const) if (most[side] > MOST) report.push(`${who} ${what} ${side}: ${most[side].toFixed(0)}°`);
      }
    }
    expect(report).toEqual([]);
  }, 60000);
});

describe('hands on what one carries', () => {
  it('there is something to look at for every item', () => {
    expect([...new Set(CARRIED.map((c) => c[0]))].sort()).toEqual([...GEAR_WIRE].sort());
  });

  it.each(CARRIED)('%s after %d s: %s', async (id, t, _, holds) => {
    const report: string[] = [], phase = id === 'frag' || id === 'smoke' || id === 'flash' ? 'ready' : 'use', solids = new Map<string, Solid>();
    for (const [kind, who] of KINDS) {
      await B.wear(who);
      B.take('kv7');
      for (let k = 24; k >= 0; k--) B.vm.update({ ...STILL, dt: 1 / 60, hold: { item: id, phase, t: Math.max(0, t - k / 60) } }, GREY);
      for (const [side, name] of Object.entries(holds) as [Side, string][]) {
        const thing = B.things().find((x) => name.startsWith(`${x.name}.`)), part = thing?.getChildTransformNodes(true).find((x) => x.name === name);
        if (!part) {
          report.push(`${kind}: ${name} is not there`);
          continue;
        }
        if (!solids.has(name)) solids.set(name, B.solid(part));
        const h = B.held(side, solids.get(name)!), closed = FINGERS.filter((f) => h.far[f] <= 5).length;
        if (closed < 3 || h.deep > SOFT) report.push(`${kind} ${side} on ${name}: ${show(h)}`);
      }
    }
    expect(report).toEqual([]);
  }, 60000);
});
