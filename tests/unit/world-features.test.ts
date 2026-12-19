import { describe, expect, it } from 'vitest';
import {
  BoxFlag, buildCollision, COLLISION_PROFILES, COLLISION_PROFILE_IDS, createMoveState, emptyInput, getMap, MAP_LIST, MapBuilder, Match, MoveEvent, stepMovement,
  traceShot, validateMap, type MapDef, type MoveInput,
} from '../../packages/game-core/src/index';

const STEP = 1 / 60;
const playable = MAP_LIST.filter((m) => m.available);

function run(map: MapDef, start: { x: number; y: number; z: number }, frames: number, input: (f: number) => Partial<MoveInput>) {
  const w = buildCollision(map);
  const s = createMoveState(start);
  let events = 0;
  let maxY = start.y;
  for (let f = 0; f < frames; f++) {
    events |= stepMovement(s, { ...emptyInput(), ...input(f) }, STEP, w);
    maxY = Math.max(maxY, s.pos.y);
  }
  return { s, events, maxY };
}

describe('collision profiles', () => {
  it('defines all ten profiles from the directive', () => {
    expect(COLLISION_PROFILE_IDS.sort()).toEqual(['character', 'climbable', 'destructible', 'ladder', 'movable_prop', 'static', 'trigger', 'vehicle', 'walkable', 'zipline']);
    for (const id of COLLISION_PROFILE_IDS) expect(COLLISION_PROFILES[id].id).toBe(id);
    // non-solid profiles never block movement
    for (const id of ['trigger', 'ladder', 'zipline'] as const) expect(COLLISION_PROFILES[id].blocksMovement).toBe(false);
  });
});

describe('map geometry validation', () => {
  for (const info of playable) {
    it(`${info.id}: no errors, z-fighting bounded`, () => {
      const r = validateMap(getMap(info.id));
      expect(r.errors.map((e) => e.msg)).toEqual([]);
      // the island has ~10x the boxes of an arena map
      expect(r.stats.zFightPairs).toBeLessThanOrEqual(info.large ? 100 : 40);
    });
  }

  it('catches planted defects', () => {
    const m = new MapBuilder();
    m.box(-20, -0.5, -20, 20, 0, 20, 'concrete', 'concrete');
    m.container(0, 0, 0, 6.06, 'red', 0);
    m.container(2, 0, 0.5, 6.06, 'blue', 0); // intersects the first
    m.container(10, 0, 8, 6.06, 'grey', 1.5); // floats 1.5 m
    m.box(5, 0, -5, 6, 2, -4, 'concrete', 'concrete');
    m.spawn(5.5, 0, -4.5, 0, 0); // inside that box
    m.destructible(-5, 0, -5, -4, 1, -4, 'crate', 'wood', 0); // no hit points
    m.ladder(-10, -10, 0, 4, '+x'); // no platform at the top
    const map = { id: 't', name: 't', subtitle: '', lore: '', boxes: m.boxes, containers: m.containers, props: m.props, lights: [], spawns: m.spawns, zones: [], volumes: m.volumes, capture: [], bounds: { min: { x: -20, y: -1, z: -20 }, max: { x: 20, y: 10, z: 20 } }, killY: -10, waterY: -100, variants: {}, hotspots: [] } as MapDef;
    const codes = new Set(validateMap(map).errors.map((e) => e.code));
    for (const c of ['container-overlap', 'container-floating', 'spawn-blocked', 'destructible-hp', 'ladder-no-top']) expect(codes.has(c), c).toBe(true);
  });
});

describe('container archetypes', () => {
  it('room containers have a floor, roof, two sides and one blind end on the right side', () => {
    for (const flip of [false, true]) {
      const m = new MapBuilder();
      const c = m.container(0, 0, 0, 12.19, 'teal', 0, { room: true, flip });
      expect(c.kind).toBe('room');
      expect(m.boxes.length).toBe(5);
      const end = m.boxes[4]!;
      // doors face -x, so the blind end is at +x; flipped 180° it sits at -x
      if (flip) expect(end.max.x).toBeLessThan(-5.9);
      else expect(end.min.x).toBeGreaterThan(5.9);
    }
    const t = new MapBuilder();
    expect(t.container(0, 0, 0, 6.06, 'red', 0, { open: true }).kind).toBe('tunnel');
    expect(t.boxes.length).toBe(4);
  });
});

describe('ladders, ziplines, destructibles (Dead Freight)', () => {
  const df = getMap('dead_freight');

  it('climbs the water tower ladder onto the tank top', () => {
    // west of the tank, facing +x (yaw = 90°)
    const { s } = run(df, { x: -43.6, y: 0, z: 15 }, 60 * 6, (f) => ({ fwd: f < 60 * 4.2 ? 1 : 0, yaw: Math.PI / 2 }));
    expect(s.pos.y).toBeGreaterThan(12.5);
    expect(s.pos.x).toBeGreaterThan(-42.7);
    expect(s.ladder).toBe(false);
  });

  it('letting go of a ladder (jump) drops the player', () => {
    const { s } = run(df, { x: -43.6, y: 0, z: 15 }, 60 * 4, (f) => ({ fwd: f < 60 ? 1 : 0, jump: f === 70, yaw: Math.PI / 2 }));
    expect(s.ladder).toBe(false);
    expect(s.pos.y).toBeLessThan(0.5);
  });

  it('rides the zipline from the water tower to the signal box roof', () => {
    const a = { x: -39.5, z: 13.5 }, b = { x: 1.5, z: -12 };
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    const { s, events } = run(df, { x: -39.5, y: 12.6, z: 13.5 }, 60 * 7, (f) => ({ jump: f === 5, yaw }));
    expect(events & MoveEvent.ZipStart).toBeTruthy();
    expect(s.zip).toBeNull();
    expect(Math.hypot(s.pos.x - 1.5, s.pos.z + 12)).toBeLessThan(3);
    expect(s.pos.y).toBeGreaterThan(6.8); // on the roof
  });

  it('shooting a crate destroys it; bullets and players then pass', () => {
    const match = new Match(df, { mapId: 'dead_freight', mode: 'tdm', botDifficulty: 'regular', seed: 1, scenario: { operation: { id: 'x' } as never, teamFactions: ['a', 'b'] } as never });
    const idx = df.boxes.findIndex((b) => b.flags & BoxFlag.DESTRUCTIBLE);
    const crate = df.boxes[idx]!;
    const o = { x: crate.min.x - 3, y: 0.6, z: (crate.min.z + crate.max.z) / 2 };
    const before = traceShot(match.world, o, { x: 1, y: 0, z: 0 }, 10, [], 'p', 0);
    expect(before.struck).toContain(crate);
    for (let i = 0; i < 20 && !match.destroyed.length; i++) match.damageBox(crate, 30, 'p');
    expect(match.destroyed).toEqual([idx]);
    expect(match.drainEvents().some((e) => e.t === 'destroy' && e.i === idx)).toBe(true);
    const after = traceShot(match.world, o, { x: 1, y: 0, z: 0 }, 10, [], 'p', 0);
    expect(after.struck).not.toContain(crate);
    // the cached map definition is untouched: a new match sees the crate again
    const fresh = buildCollision(df);
    expect(fresh.isDisabled(crate)).toBe(false);
  });
});

describe('ladder descent', () => {
  it('walking off the top onto the ladder climbs down to the floor', () => {
    const df = getMap('dead_freight');
    // on the tank top next to the ladder, facing away from the tank (-x), walking forward
    const { s, maxY } = run(df, { x: -42.4, y: 12.6, z: 15 }, 60 * 6, () => ({ fwd: 1, yaw: -Math.PI / 2 }));
    expect(maxY).toBeLessThan(12.8);
    expect(s.pos.y).toBeLessThan(0.2);
    expect(s.landSpeed).toBeLessThan(4); // climbed, not dropped 12 m
  });
});
