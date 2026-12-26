import { afterEach, describe, expect, it, vi } from 'vitest';
import { FileLost, getCode, getFile } from '../../apps/game-client/src/core/files';
import { heldUpright } from '../../apps/game-client/src/core/viewport';
import { Governor } from '../../apps/game-client/src/engine/governor';

/** Runs the governor for `secs`; `cost` says how long a picture of that sharpness takes. Gives back every change. */
function run(secs: number, cost: (d: number) => number, from = 3): { d: number; changes: number[]; less: number } {
  const g = new Governor(), changes: number[] = [];
  let d = from, less = 0;
  for (let t = 0; t < secs * 1000; ) {
    const ms = cost(d), to = g.frame(ms, { current: d, target: 3, floor: 2 });
    t += ms;
    if (to === 'less') less++;
    else if (to !== null) changes.push((d = to));
  }
  return { d, changes, less };
}

describe('sharpness that adapts', () => {
  it('fast enough: nothing ever changes', () => {
    for (const ms of [8.3, 16.7, 25]) expect(run(300, () => ms)).toEqual({ d: 3, changes: [], less: 0 });
  });
  it('too slow: down to the floor within seconds, then asks for less', () => {
    const r = run(60, () => 40);
    expect(r.d).toBe(2);
    expect(r.changes.length).toBeLessThanOrEqual(4);
    expect(r.less).toBeGreaterThan(0);
  });
  it('too much when sharp, fast when not: finds its place instead of going up and down for ever', () => {
    // the case of a phone with 120 pictures a second; before, it changed about every second
    const r = run(600, (d) => (d > 2.6 ? 34 : 8.3), 2);
    expect(r.changes.length).toBeLessThan(30);
    // in the last three minutes there are hardly any
    const late = run(780, (d) => (d > 2.6 ? 34 : 8.3), 2).changes.length - r.changes.length;
    expect(late).toBeLessThanOrEqual(8);
  });
  it('comes back once there is room again, on screens of 60 and of 120 pictures', () => {
    for (const ms of [8.3, 16.7]) expect(run(120, () => ms, 2).d).toBe(3);
  });
  it('a pause in the background says nothing', () => {
    const g = new Governor();
    for (let i = 0; i < 500; i++) expect(g.frame(i % 5 ? 8 : 3000, { current: 3, target: 3, floor: 2 })).toBeNull();
  });
});

describe('a phone held upright', () => {
  it('is told from a window beside another app and from a computer', () => {
    expect(heldUpright(430, 932, 430, true)).toBe(true);
    expect(heldUpright(390, 664, 390, true)).toBe(true); // in a browser tab
    expect(heldUpright(820, 1180, 820, true)).toBe(true);
    expect(heldUpright(932, 430, 430, true)).toBe(false);
    expect(heldUpright(590, 810, 834, true)).toBe(false); // half of an iPad
    expect(heldUpright(600, 1000, 1080, false)).toBe(false); // a narrow window on a computer
  });
});

describe('files over a bad line', () => {
  const ok = () => new Response('here');
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const with_ = async (answers: (() => Response)[], nav?: { onLine: boolean }) => {
    vi.useFakeTimers();
    let n = 0;
    vi.stubGlobal('fetch', async () => answers[Math.min(n++, answers.length - 1)]!());
    if (nav) vi.stubGlobal('navigator', nav);
    const t0 = performance.now(), p = getFile('a/b.bin').then((b) => b.text(), (e: unknown) => e);
    return { p, asked: () => n, t0 };
  };
  const lost = (): Response => {
    throw new TypeError('Load failed');
  };
  it('three failures in a row go unnoticed', async () => {
    const r = await with_([lost, () => new Response('', { status: 503 }), lost, ok]);
    await vi.advanceTimersByTimeAsync(7000);
    expect(await r.p).toBe('here');
    expect(r.asked()).toBe(4);
  });
  it('gives up after the fourth, and at once when the server says there is no such file', async () => {
    const r = await with_([lost]);
    await vi.advanceTimersByTimeAsync(20000);
    expect(await r.p).toMatchObject({ final: false });
    expect(r.asked()).toBe(4);
    const no = await with_([() => new Response('', { status: 404 })]);
    await vi.advanceTimersByTimeAsync(10);
    expect(await no.p).toMatchObject({ final: true });
    expect(no.asked()).toBe(1);
  });
  it('without any network nothing is used up: it goes on when the network is back', async () => {
    const nav = { onLine: false }, r = await with_([() => (nav.onLine ? ok() : lost())], nav);
    await vi.advanceTimersByTimeAsync(40000);
    nav.onLine = true;
    await vi.advanceTimersByTimeAsync(3000);
    expect(await r.p).toBe('here');
  });
  it('a part of the program is asked for again as well', async () => {
    vi.useFakeTimers();
    let n = 0;
    const p = getCode(async () => (++n < 3 ? lost() : 'code'));
    await vi.advanceTimersByTimeAsync(5000);
    expect(await p).toBe('code');
    const q = getCode(async () => lost()).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(10000);
    expect(await q).toBeInstanceOf(FileLost);
  });
});
