import { describe, expect, it } from 'vitest';
import {
  CollisionWorld, createMoveState, decodeInput, dirFromYawPitch, emptyInput, emptyPlayerInput, encodeInput, eyeHeight, getMap, makeBox, Match, mergeInput, sanitizeInput,
  selectScenario, Stance, stepMovement, stowTime, WEAPONS, type GameEvent, type PlayerInput, type PlayerState, type Vec3,
} from '@frontline/game-core';
import { LocalSession } from '../../apps/game-client/src/game/session';
import { CameraMotion, MOTION_PRESETS } from '../../apps/game-client/src/game/cameraMotion';

const DT = 1 / 60, DEG = Math.PI / 180;
const floor = (): CollisionWorld => {
  const w = new CollisionWorld();
  w.add(makeBox(-60, -1, -60, 60, 0, 60, 'concrete'));
  return w;
};

/** A duel on a bare floor with a wall 25 m ahead. */
function range(weapon: string): { m: Match; me: PlayerState; foe: PlayerState; w: CollisionWorld; step: (i: Partial<PlayerInput>) => GameEvent[] } {
  const m = new Match(getMap('blackwater'), { mapId: 'blackwater', mode: 'tdm', botDifficulty: 'regular', seed: 3, scenario: selectScenario('blackwater', 'tdm', 1) });
  const me = m.addPlayer({ id: 'me', name: 'Me', isBot: false, team: 0, primary: weapon }), foe = m.addPlayer({ id: 'foe', name: 'Foe', isBot: false, team: 1 });
  m.step(DT);
  const w = floor();
  w.add(makeBox(-60, 0, 25, 60, 30, 26, 'concrete'));
  (m as unknown as { world: CollisionWorld }).world = w;
  for (const p of [me, foe]) Object.assign(p, { alive: true, hp: 100, protectUntil: 0, equipEnd: 0 });
  me.move = createMoveState({ x: 0, y: 0, z: 0 });
  foe.move = createMoveState({ x: 0, y: 0, z: -40 });
  me.move.onGround = foe.move.onGround = true;
  let seq = 0;
  const step = (i: Partial<PlayerInput>): GameEvent[] => {
    (m as unknown as { time: number }).time += DT;
    m.stepPlayer(me, { ...emptyPlayerInput(), seq: ++seq, ...i }, DT);
    return m.drainEvents();
  };
  step({});
  return { m, me, foe, w, step };
}
const shot = (evs: GameEvent[]): Extract<GameEvent, { t: 'shot' }> => {
  const s = evs.find((e) => e.t === 'shot');
  expect(s, 'a shot was fired').toBeTruthy();
  return s as Extract<GameEvent, { t: 'shot' }>;
};
const angle = (o: Vec3, a: Vec3, b: Vec3): number => {
  const u = [a.x - o.x, a.y - o.y, a.z - o.z], v = [b.x - o.x, b.y - o.y, b.z - o.z], n = (q: number[]): number => Math.hypot(q[0]!, q[1]!, q[2]!);
  return Math.acos(Math.min(1, (u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!) / (n(u) * n(v))));
};

describe('a shot goes where the sights are', () => {
  it('to the very point the player sees under them, not along the view', () => {
    // the LR-50 aimed has no spread at all: what is left is the way of the shot itself
    for (const [x, y] of [[0, 1.62], [0.6, 1.9], [-0.9, 1.1], [3, 3.5]] as const) {
      const { step } = range('lr50');
      for (let k = 0; k < 60; k++) step({ ads: true });
      const at = { x, y, z: 25 }, s = shot(step({ ads: true, fire: true, at }));
      expect(Math.hypot(s.e[0]!.x - x, s.e[0]!.y - y), `wanted ${x}, ${y}`).toBeLessThan(0.005);
      expect(s.e[0]!.z).toBeCloseTo(25, 1);
    }
  });

  it('from every height of the eyes: while ducking, lying down and getting up', () => {
    const { step, me } = range('lr50');
    for (let k = 0; k < 60; k++) step({ ads: true });
    const at = { x: 1, y: 1.3, z: 25 };
    let fired = 0;
    for (let k = 0; k < 260; k++) {
      const s = step({ ads: true, crouch: k > 10 && k < 60, prone: k > 90 && k < 170, fire: k % 9 === 0, at }).find((e) => e.t === 'shot');
      // the bolt is worked at once here: the test is about the way of the shot
      Object.assign(me.weapons[0]!, { nextFire: 0, mag: 5, triggerHeld: false });
      if (s?.t !== 'shot' || me.adsT < 1) continue;
      fired++;
      expect(s.o.y).toBeCloseTo(me.move.pos.y + me.move.eye, 6);
      expect(Math.hypot(s.e[0]!.x - at.x, s.e[0]!.y - at.y), `step ${k}, eyes at ${me.move.eye.toFixed(2)} m`).toBeLessThan(0.005);
    }
    expect(fired).toBeGreaterThan(12);
  });

  it('with the spread of the weapon around that point', () => {
    const { step, me } = range('kv7');
    const at = { x: -1.2, y: 1.4, z: 25 };
    let far = 0, fired = 0, sum = { x: 0, y: 0 };
    for (let k = 0; k < 900; k++) {
      const s = step({ fire: true, at }).find((e) => e.t === 'shot');
      Object.assign(me.weapons[0]!, { mag: 30, bloom: 0 });
      if (s?.t !== 'shot') continue;
      fired++;
      far = Math.max(far, angle(s.o, at, s.e[0]!));
      sum = { x: sum.x + s.e[0]!.x, y: sum.y + s.e[0]!.y };
    }
    expect(fired).toBeGreaterThan(100);
    expect(far).toBeLessThan(WEAPONS.kv7!.spread.hip * 1.35);
    expect(far).toBeGreaterThan(WEAPONS.kv7!.spread.hip * 0.5);
    expect(sum.x / fired).toBeCloseTo(at.x, 0);
    expect(sum.y / fired).toBeCloseTo(at.y, 0);
  });

  it('hits the player under the sights, and not the one beside them', () => {
    for (const [x, hit] of [[0, true], [0.75, false]] as const) {
      const { step, foe } = range('lr50');
      foe.move.pos = { x: 0, y: 0, z: 12 };
      for (let k = 0; k < 60; k++) step({ ads: true });
      step({ ads: true, fire: true, at: { x: x, y: 1.2, z: 12 } });
      expect(foe.alive).toBe(!hit);
    }
  });

  it('a point that does not belong to the view counts for nothing', () => {
    for (const at of [{ x: 0, y: 1.6, z: -20 }, { x: 40, y: 1.6, z: 5 }, { x: 0, y: 1.62, z: 0.001 }]) {
      const { step } = range('lr50');
      for (let k = 0; k < 60; k++) step({ ads: true });
      const s = shot(step({ ads: true, fire: true, at }));
      expect(Math.hypot(s.e[0]!.x, s.e[0]!.y - 1.62), JSON.stringify(at)).toBeLessThan(0.01);
    }
  });

  it('without a point it goes along the view, as for the bots', () => {
    const { step } = range('lr50');
    for (let k = 0; k < 60; k++) step({ ads: true, yaw: 0.2, pitch: -0.05 });
    const s = shot(step({ ads: true, yaw: 0.2, pitch: -0.05, fire: true })), d = dirFromYawPitch(0.2, -0.05), far = { x: s.o.x + d.x * 20, y: s.o.y + d.y * 20, z: s.o.z + d.z * 20 };
    expect(angle(s.o, s.e[0]!, far) / DEG).toBeLessThan(0.02);
  });

  it('reaches the server unchanged, and nonsense does not', () => {
    const at = { x: -41.2374, y: 12.0006, z: 977.4999 };
    const n = sanitizeInput(JSON.parse(JSON.stringify(encodeInput(7, 1, 0, 0.3, -0.1, 16, 0, 0, -1, at))))!, back = decodeInput(n).at!;
    for (const k of ['x', 'y', 'z'] as const) expect(Math.abs(back[k] - at[k])).toBeLessThan(0.00051);
    expect(decodeInput(encodeInput(7, 1, 0, 0, 0, 0, 0)).at).toBeUndefined();
    for (const a of [[1, 2], [1, 2, 'x'], [1, 2, null], [NaN, 0, 0], [1e9, 0, 0], 'abc', { 0: 1 }, [Infinity, 0, 0]]) {
      const bad = sanitizeInput({ ...encodeInput(7, 1, 0, 0, 0, 16, 0), a });
      expect(bad).not.toBeNull();
      expect(bad!.a, JSON.stringify(a)).toBeUndefined();
    }
  });

  it('a tap that fell between two steps keeps its point', () => {
    const tap: PlayerInput = { ...emptyPlayerInput(), fire: true, at: { x: 1, y: 2, z: 3 } }, after = emptyPlayerInput();
    expect(mergeInput(tap, after)).toMatchObject({ fire: true, at: { x: 1, y: 2, z: 3 } });
    expect(mergeInput(tap, { ...after, fire: true, at: { x: 4, y: 5, z: 6 } }).at).toEqual({ x: 4, y: 5, z: 6 });
  });
});

describe('the eyes', () => {
  it('follow every change of stance as a movement', () => {
    const w = floor(), s = createMoveState({ x: 0, y: 0, z: 0 });
    for (const [inp, stance] of [[{ crouch: true }, Stance.Crouch], [{}, Stance.Stand], [{ prone: true }, Stance.Prone], [{}, Stance.Stand]] as const) {
      const from = s.eye, to = eyeHeight(stance);
      let last = from;
      for (let k = 0; k < 40; k++) {
        stepMovement(s, { ...emptyInput(), ...inp }, DT, w);
        // straight there, without a jump and without swinging past
        expect(Math.abs(s.eye - last)).toBeLessThan(0.26);
        if (to < from) expect(s.eye).toBeLessThanOrEqual(last + 1e-9);
        else expect(s.eye).toBeGreaterThanOrEqual(last - 1e-9);
        last = s.eye;
      }
      expect(s.stance).toBe(stance);
      expect(s.eye).toBeCloseTo(to, 2);
    }
  });

  it('glide up and down a flight of stairs that the feet take in jumps', () => {
    const w = floor();
    for (let i = 0; i < 12; i++) w.add(makeBox(-1.5, 0, 3 + i * 0.3, 1.5, (i + 1) * 0.2, 3 + 12 * 0.3 + 4, 'concrete'));
    const s = createMoveState({ x: 0, y: 0, z: 0 });
    const walk = (yaw: number, sec: number): { feet: number; head: number; low: number; high: number } => {
      let feet = 0, head = 0, low = 9, high = 0;
      for (let k = 0; k < sec * 60; k++) {
        const y = s.pos.y, e = y + s.eye;
        stepMovement(s, { ...emptyInput(), yaw, fwd: 1 }, DT, w);
        feet = Math.max(feet, Math.abs(s.pos.y - y));
        head = Math.max(head, Math.abs(s.pos.y + s.eye - e));
        low = Math.min(low, s.eye);
        high = Math.max(high, s.eye);
      }
      return { feet, head, low, high };
    };
    const up = walk(0, 1.75);
    expect(s.pos.y).toBeCloseTo(2.4, 1);
    expect(up.feet, 'the feet jump up a step').toBeGreaterThan(0.19);
    expect(up.head, 'the eyes do not').toBeLessThan(0.09);
    expect(up.low).toBeGreaterThan(1.02);
    for (let k = 0; k < 30; k++) stepMovement(s, emptyInput(), DT, w);
    expect(s.eye).toBeCloseTo(1.62, 2);
    const down = walk(Math.PI, 1.9);
    expect(s.pos.y).toBeCloseTo(0, 1);
    expect(down.head, 'on the way down').toBeLessThan(0.12);
    expect(down.high).toBeLessThan(1.93);
  });

  it('stay with the body when it drops or jumps', () => {
    const w = floor();
    w.add(makeBox(-2, 0, -2, 2, 3, 2, 'concrete'));
    const s = createMoveState({ x: 0, y: 3, z: 0 });
    for (let k = 0; k < 90; k++) {
      stepMovement(s, { ...emptyInput(), fwd: 1, jump: k === 5 }, DT, w);
      expect(Math.abs(s.eye - 1.62), `step ${k}, feet at ${s.pos.y.toFixed(2)}`).toBeLessThan(0.02);
    }
    expect(s.pos.y).toBeCloseTo(0, 2);
  });
});

describe('the rate of fire', () => {
  it('is the one of the weapon, whenever the trigger is pulled', () => {
    for (const id of ['kv7', 'vx9'] as const) for (const later of [0, 7.013, 61.37, 240.0166, 599.9]) {
      const { m, me, step } = range(id), w = me.weapons[0]!, secs = 2;
      for (let k = 0; k < later * 60; k++) (m as unknown as { time: number }).time += DT;
      Object.assign(w, { mag: 999, nextFire: 0 });
      let n = 0;
      for (let k = 0; k < secs * 60; k++) if (step({ fire: true }).some((e) => e.t === 'shot')) n++;
      expect(n, `${id}, ${later} s into the match`).toBe(Math.round((secs * WEAPONS[id].rpm) / 60));
    }
  });

  it('keeps its average when it does not fall on the steps of the simulation', () => {
    for (const rpm of [650, 800, 850, 1000]) {
      const { me, step } = range('kv7'), w = me.weapons[0]!;
      Object.assign(w, { mag: 999, nextFire: 0 });
      w.def = { ...w.def, rpm };
      let n = 0;
      for (let k = 0; k < 600; k++) if (step({ fire: true }).some((e) => e.t === 'shot')) n++;
      expect(Math.abs(n - rpm / 6), `${rpm} rounds a minute: ${n} in ten seconds`).toBeLessThanOrEqual(1);
    }
  });

  it('is never beaten by a quick finger or a line that stutters', () => {
    const { m, me, step } = range('p9'), w = me.weapons[0]!, at: number[] = [];
    Object.assign(w, { mag: 999, nextFire: 0 });
    for (let k = 0; k < 600; k++) if (step({ fire: k % 2 === 0 }).some((e) => e.t === 'shot')) at.push(m.time);
    const least = 60 / w.def.rpm;
    for (let i = 5; i < at.length; i++) expect(at[i]! - at[i - 5]!).toBeGreaterThan(least * 5 - 0.051);
    expect(at.length / 10).toBeLessThanOrEqual(w.def.rpm / 60 + 0.1);
  });
});

describe('the picture that is being worked out', () => {
  it('is known before its steps are taken, whatever the player does and however fast the pictures come', () => {
    for (const fps of [24, 30, 60, 90, 120, 144, 0]) {
      const s = new LocalSession({ mapId: 'blackwater', mode: 'tdm', difficulty: 'recruit', bots: 0, playerName: 'Me', primary: 'kv7', secondary: 'p9', loadouts: {}, seed: 5 });
      s.update(0.05, emptyPlayerInput());
      const me = s.players.get(s.localId)!, at = { x: 0, y: 0, z: 0 }, head = new CameraMotion(MOTION_PRESETS.realistic);
      const goes = (m: typeof me.move, v: { x: number; z: number }, land: number, dt: number) => ({
        dt, fwd: v.z, right: v.x, onGround: m.onGround, sprinting: m.sprinting, crouched: m.stance === 1, prone: m.stance === 3, sliding: m.stance === 2, ads: 0, land,
      });
      let r = 7, most = 0, n = 0, nod = 0, lands = 0;
      const rnd = (): number => (r = (r * 48271) % 2147483647) / 2147483647;
      for (let t = 0, k = 0; t < 20; k++) {
        const dt = fps ? 1 / fps : 0.004 + rnd() * 0.05, a = Math.floor(t * 1.7) % 8;
        const inp: PlayerInput = {
          ...emptyPlayerInput(), seq: k, slot: 0, yaw: Math.sin(t) * 3, pitch: 0.2, fwd: a % 3 ? 1 : 0, right: a === 5 ? 1 : a === 2 ? -1 : 0, sprint: a === 1 || a === 4, crouch: a === 2 || a === 4, prone: a === 6, jump: a === 3 || a === 7,
          ads: a === 5, fire: k % 2 === 0,
        };
        const guess = s.ahead(dt, inp), head2 = guess && head.peek(goes(guess.body, guess.vel, guess.land, dt));
        s.update(dt, inp);
        t += dt;
        let land = 0;
        for (const e of s.drainEvents()) if (e.t === 'move' && e.ev & 2) land = Math.max(land, me.move.landSpeed || e.ls || 0);
        const o = head.update(goes(me.move, s.own.vel, land, dt));
        if (!guess || !me.alive) continue;
        if (land) lands++;
        nod = Math.max(nod, Math.hypot(head2!.x - o.x, head2!.y - o.y));
        s.renderPos(s.localId, at);
        n++;
        most = Math.max(most, Math.hypot(guess.x - at.x, guess.y - at.y - s.own.eye, guess.z - at.z));
      }
      expect(n).toBeGreaterThan(80);
      expect(most, `${fps || 'uneven'} pictures a second`).toBeLessThan(1e-6);
      // the head goes on by the same rules, also as one lands
      expect(lands).toBeGreaterThan(0);
      expect(nod, `the head at ${fps || 'uneven'} pictures a second`).toBeLessThan(0.0015);
    }
  });

  it('is only asked for when a shot can come of it, and until the shot has been fired', () => {
    const s = new LocalSession({ mapId: 'blackwater', mode: 'tdm', difficulty: 'recruit', bots: 0, playerName: 'Me', primary: 'kv7', secondary: 'p9', loadouts: {}, seed: 5 }), tap = { ...emptyPlayerInput(), fire: true };
    s.update(1 / 60, emptyPlayerInput());
    s.players.get(s.localId)!.equipEnd = 0;
    expect(s.ahead(1 / 240, emptyPlayerInput())).toBeNull();
    expect(s.ahead(1 / 240, tap)).not.toBeNull();
    s.update(1 / 240, tap);
    // the finger is off the trigger again before a step has seen it: the shot is still to come and follows the sights
    expect(s.ahead(1 / 240, emptyPlayerInput())).not.toBeNull();
    for (let k = 0; k < 4; k++) s.update(1 / 240, emptyPlayerInput());
    expect(s.ahead(1 / 240, emptyPlayerInput())).toBeNull();
  });
});

describe('the trigger', () => {
  const semi = ['p9', 'sr3', 'm12', 'lr50'] as const, all = [...semi, 'kv7', 'vx9'] as const;
  /** The steps in which shots fell while the trigger is down in the steps `down`. */
  const shots = (r: ReturnType<typeof range>, steps: number, down: (k: number) => boolean, more: (k: number) => Partial<PlayerInput> = () => ({})): number[] => {
    const at: number[] = [];
    for (let k = 0; k < steps; k++) if (r.step({ fire: down(k), ...more(k) }).some((e) => e.t === 'shot')) at.push(k);
    return at;
  };

  it('forgives a finger that is a moment early', () => {
    for (const id of all) {
      const r = range(id), wait = Math.ceil((60 / WEAPONS[id].rpm) * 60 - 1e-6), next = 10 + wait, early = Math.min(6, wait - 2);
      // a shot, and the next pull up to a tenth of a second before the weapon is ready, let go again at once
      expect(shots(r, next + 40, (k) => k === 10 || (k >= next - early && k < next - early / 2)), id).toEqual([10, next]);
    }
  });

  it('but not one that is much too early, and never fires twice for one pull', () => {
    for (const id of semi) {
      const r = range(id), wait = Math.ceil((60 / WEAPONS[id].rpm) * 60 - 1e-6), next = 10 + wait;
      if (wait > 16) expect(shots(r, next + 40, (k) => k === 10 || (k >= next - 15 && k < next - 12)), id).toEqual([10]);
      // held all the way: once, as soon as the weapon is ready
      const h = range(id);
      expect(shots(h, 200, (k) => k === 10 || (k >= 12 && k < 190)), id).toEqual([10, next]);
    }
  });

  it('waits for the weapon to come up after a sprint or a change of weapons', () => {
    for (const id of semi) {
      const r = range(id), run = { fwd: 1, sprint: true };
      const [first, ...rest] = shots(r, 120, (k) => k >= 60, (k) => (k < 60 ? run : {}));
      expect(rest).toEqual([]);
      expect(first! / 60 - 1, `${id} after a sprint`).toBeCloseTo(WEAPONS[id].sprintToFire, 1);
      if (id === 'p9') continue;
      const c = range(id);
      for (let k = 0; k < 60; k++) c.step({ slot: 1 });
      const [up, ...more] = shots(c, 90, () => true, () => ({ slot: 0 }));
      expect(more).toEqual([]);
      expect(up! / 60, `${id} drawn`).toBeCloseTo(stowTime(WEAPONS.p9) + WEAPONS[id].equipTime, 1);
    }
  });

  it('is not kept through a reload', () => {
    for (const id of ['p9', 'sr3', 'lr50'] as const) {
      const r = range(id);
      expect(shots(r, 300, (k) => k === 10 || k > 40, (k) => ({ reload: k === 40 })), id).toEqual([10]);
      expect(shots(r, 60, (k) => k > 5 && k < 8), `${id}, pulled again`).toHaveLength(1);
    }
  });
});
