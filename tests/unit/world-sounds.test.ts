import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import BANK from '../../apps/game-client/src/content/worldSounds.json';
import { blastFor, clipFor, WorldSounds, type Emit, type SoundFamily, type Stage3d, type Voice } from '../../apps/game-client/src/audio/worldSounds';
import { SHATTER } from '../../apps/game-client/src/engine/wreck/looks';

const clips = BANK.clips as unknown as Record<string, [number, number][]>;
const FAMILIES: SoundFamily[] = ['glass', 'ceramic', 'wood', 'tree', 'plaster', 'stone', 'metal', 'plastic', 'soft', 'wire', 'rope'];

/** A stage that notes down what is played instead of playing it. */
function stage(ear = { x: 0, y: 0, z: 0 }) {
  const ctx = { currentTime: 1 }, out: { at: { x: number; y: number; z: number }; o: Emit; stopped: boolean }[] = [], stand: string[] = [];
  const s: Stage3d = {
    ctx: ctx as unknown as AudioContext,
    ear,
    emit(_b, at, o = {}) {
      const e = { at, o, stopped: false };
      out.push(e);
      const v: Voice = { gain: { gain: { setTargetAtTime() {} } } as unknown as GainNode, end: o.loop ? Infinity : ctx.currentTime + (o.dur ?? 1), move() {}, stop: () => (e.stopped = true) };
      return v;
    },
    play3d: (k) => void stand.push(k),
  };
  const w = new WorldSounds(s);
  (w as unknown as { bank: unknown }).bank = {};
  return { w, ctx, out, stand };
}

describe('sounds of the world', () => {
  it('every clip lies inside the file, none overlap, and the file is there', () => {
    const all = Object.entries(clips).flatMap(([k, l]) => l.map(([a, d]) => ({ k, a, d }))).sort((x, y) => x.a - y.a);
    expect(all.length).toBeGreaterThan(150);
    let end = 0.09;
    for (const c of all) {
      expect(c.a, c.k).toBeGreaterThan(end + 0.005);
      expect(c.d, c.k).toBeGreaterThan(0.04);
      end = c.a + c.d;
    }
    expect(end).toBeLessThanOrEqual(BANK.length);
    const file = 'apps/game-client/public/audio/world/bank.mp3', kb = statSync(file).size / 1024;
    expect(readFileSync(file).subarray(0, 3).toString('latin1') === 'ID3' || readFileSync(file)[0] === 0xff).toBe(true);
    // 96 kbit/s: the length of the file follows from its size
    expect(Math.abs((kb * 8.192) / 96 - BANK.length)).toBeLessThan(1);
  });

  it('there is a sound for every material that breaks, at every size, whole or in bits', () => {
    const made = new Set(Object.values(SHATTER).map((s) => s.sound));
    for (const f of made) expect(FAMILIES).toContain(f);
    for (const f of FAMILIES)
      for (const how of ['break', 'bits', 'drop'] as const)
        for (const size of [0, 0.3, 0.7, 1]) expect(clips[clipFor(f, size, how)], `${f} ${how} ${size}`).toBeTruthy();
    // a wall sounds bigger than a bottle
    expect(clipFor('stone', 1)).not.toBe(clipFor('stone', 0.1));
    expect(clipFor('glass', 1)).not.toBe(clipFor('glass', 0.1));
  });

  it('there is a sound for every surface a bullet can strike', () => {
    const src = readFileSync('apps/game-client/src/engine/impacts.ts', 'utf8');
    const kinds = new Set([...src.matchAll(/sound: '(\w+)'/g)].map((m) => m[1]!));
    expect(kinds.size).toBeGreaterThan(10);
    for (const k of kinds) expect(clips[`hit_${k}`], k).toBeTruthy();
    expect(clips.ricochet).toBeTruthy();
  });

  it('blasts turn into a dull roll far away, later for bigger ones', () => {
    expect(blastFor(1, 5)).toBe('blast');
    expect(blastFor(2.6, 5)).toBe('blast_l');
    expect(blastFor(1, 60)).toBe('blast_far');
    expect(blastFor(2.6, 60)).toBe('blast_l');
    expect(blastFor(2.6, 200)).toBe('blast_far');
    for (const c of ['blast', 'blast_l', 'blast_far', 'fire']) expect(clips[c]).toBeTruthy();
  });

  it('a blast that breaks sixty things plays a handful of sounds, the nearest of each kind', () => {
    const { w, out } = stage();
    for (let i = 60; i > 0; i--) w.crash(FAMILIES[i % 4]!, { x: i, y: 0, z: 0 }, 0.8);
    w.blast({ x: 4, y: 0, z: 0 }, 1);
    w.update();
    expect(out.length).toBeGreaterThan(2);
    expect(out.length).toBeLessThanOrEqual(6);
    // what broke four metres away is heard, not what broke fifty metres away
    for (const e of out) expect(e.at.x).toBeLessThanOrEqual(6);
  });

  it('the same sound does not start twice at once, but again a moment later', () => {
    const { w, ctx, out } = stage();
    for (let i = 0; i < 5; i++) w.crash('metal', { x: 2, y: 0, z: i }, 0.5);
    w.update();
    expect(out.length).toBe(1);
    ctx.currentTime += 0.02;
    w.crash('metal', { x: 2, y: 0, z: 0 }, 0.5);
    w.update();
    expect(out.length).toBe(1);
    ctx.currentTime += 0.05;
    w.crash('metal', { x: 2, y: 0, z: 0 }, 0.5);
    w.update();
    expect(out.length).toBe(2);
  });

  it('with all voices taken a louder sound replaces the quietest, a quieter one is left out', () => {
    const { w, ctx, out } = stage();
    w.most = 3;
    for (const d of [10, 40, 20]) {
      ctx.currentTime += 0.06;
      w.crash('stone', { x: d, y: 0, z: 0 }, 1);
      w.update();
    }
    expect(out.length).toBe(3);
    ctx.currentTime += 0.06;
    w.crash('stone', { x: 60, y: 0, z: 0 }, 1);
    w.update();
    expect(out.length).toBe(3);
    ctx.currentTime += 0.06;
    w.crash('stone', { x: 5, y: 0, z: 0 }, 1);
    w.update();
    expect(out.length).toBe(4);
    expect(out.map((e) => e.stopped)).toEqual([false, true, false, false]);
  });

  it('what is too far to be heard is not played', () => {
    const { w, out } = stage();
    w.crash('glass', { x: 90, y: 0, z: 0 }, 0.05);
    w.strike('stone', { x: 120, y: 0, z: 0 }, 1, 0);
    w.update();
    expect(out.length).toBe(0);
  });

  it('a fire is heard as long as it burns, and everything ends with the match', () => {
    const { w, ctx, out } = stage(), id = {};
    for (let i = 0; i < 5; i++) {
      w.burn(id, { x: 3, y: 0, z: 0 }, 0.8);
      ctx.currentTime += 0.02;
      w.update();
    }
    expect(out.length).toBe(1);
    expect(out[0]!.o.loop).toBe(true);
    expect(out[0]!.stopped).toBe(false);
    w.update();
    expect(out[0]!.stopped).toBe(true);
    w.burn({}, { x: 3, y: 0, z: 0 }, 0.8);
    w.crash('wood', { x: 3, y: 0, z: 0 }, 0.8);
    w.update();
    w.clear();
    expect(out.slice(1).every((e) => e.stopped)).toBe(true);
  });

  it('until the recordings are there, stand-ins play', () => {
    const { w, stand } = stage();
    (w as unknown as { bank: unknown }).bank = null;
    w.blast({ x: 4, y: 0, z: 0 }, 1);
    w.strike('metal', { x: 4, y: 0, z: 0 }, 1, 0);
    w.crash('wood', { x: 4, y: 0, z: 0 }, 0.5);
    w.burn({}, { x: 4, y: 0, z: 0 }, 1);
    w.update();
    expect(new Set(stand)).toEqual(new Set(['frag', 'imp_metal', 'imp_soft']));
  });
});
