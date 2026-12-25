import { existsSync, readFileSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { CREW, CROUCH_HEIGHT, crewOf, FACTIONS, OPERATIONS, PEOPLE, personBy, personOf, SLIDE_HEIGHT, STAND_HEIGHT, WEAPONS } from '@frontline/game-core';
import { ITEM_FILES, loadParts, WEAPON_FILES } from '../../apps/game-client/src/engine/assets.js';
import { Quaternion, Vector3 } from '../../apps/game-client/src/engine/babylon.js';
import { barsOf, CharacterFactory, type RigState } from '../../apps/game-client/src/engine/characters.js';
import { clearOf, closeOn } from '../../apps/game-client/src/engine/grip.js';
import { addMove, buildFor, LOOPS, readMoves, STILLS, type Build, type MoveId } from '../../apps/game-client/src/engine/moves.js';
import { handsOf, People, poseOf } from '../../apps/game-client/src/engine/people.js';
import { headlessScene, PUBLIC } from './headless';

/**
 * The people of the game as they are shipped: everybody is there, has the skeleton the movements were made for, stands on the
 * ground and has their eyes where the game hits a head.
 */
const DIR = 'apps/game-client/public/assets/people';
const moves = readMoves(gunzipSync(readFileSync(`${DIR}/moves.gz`)));

interface Glb {
  nodes: { name: string; mesh?: number; skin?: number; children?: number[]; translation?: number[]; rotation?: number[] }[];
  meshes: { name: string }[];
  skins: { joints: number[] }[];
  accessors: { count: number }[];
  materials: { name: string; alphaMode?: string }[];
}
const everybody = Object.keys(FACTIONS).flatMap(crewOf);
const read = (key: string): Glb => {
  const b = readFileSync(`${DIR}/${key}.glb`);
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as Glb;
};
/** Resting pose of somebody, the way engine/people.ts takes it from the loaded model. */
const skeleton = (g: Glb) => {
  const { joints } = g.skins[0]!, names = joints.map((j) => g.nodes[j]!.name);
  const parent = joints.map((j) => joints.findIndex((p) => g.nodes[p]!.children?.includes(j)));
  const restPos = joints.map((j) => new Vector3(...((g.nodes[j]!.translation ?? [0, 0, 0]) as [number, number, number])));
  const restRot = joints.map((j) => new Quaternion(...((g.nodes[j]!.rotation ?? [0, 0, 0, 1]) as [number, number, number, number])));
  const bone = Object.fromEntries(names.map((n, i) => [n, i])), rest = Float32Array.from(restRot.flatMap((q) => [q.x, q.y, q.z, q.w]));
  return { names, parent: Int16Array.from(parent), restPos, restRot, bone, rest, build: buildFor(moves, restPos[bone.calf_l!]!.length()) };
};
type Skeleton = ReturnType<typeof skeleton>;
const posed = (s: Skeleton, build: Build, id: MoveId, at: number) => {
  const turns = new Float32Array(s.names.length * 4), pelvis = new Float32Array(3);
  addMove(build.moves[id], at, true, 1, s.rest, turns, pelvis);
  const L = s.names.map((_, i) => new Quaternion(...(turns.slice(i * 4, i * 4 + 4) as unknown as [number, number, number, number])).normalize());
  return poseOf(s.parent, L, s.restPos.map((p, i) => (i === s.bone.pelvis ? new Vector3(...(pelvis as unknown as [number, number, number])) : p)));
};

describe('people', () => {
  it('every side has its people, with pictures in every size', () => {
    expect(everybody).toHaveLength(Object.keys(FACTIONS).length * CREW);
    for (const k of everybody) {
      expect(existsSync(`${DIR}/${k}.glb`), k).toBe(true);
      // a phone on the road fetches six of them before a match
      expect(statSync(`${DIR}/${k}.glb`).size, k).toBeLessThan(420_000);
      for (const side of [1024, 2048]) for (const p of ['colour', 'normal', 'orm']) expect(existsSync(`${DIR}/fine/${side}/${k}_${p}.webp`), `${k} ${side} ${p}`).toBe(true);
      expect(statSync(`${DIR}/face/${k}.webp`).size, `portrait of ${k}`).toBeLessThan(20_000);
    }
  });

  it('everybody has a name of their own, a job and a line that fits its place', () => {
    expect(Object.keys(PEOPLE)).toEqual(Object.keys(FACTIONS));
    const all = everybody.map(personBy);
    expect(new Set(all.map((p) => p.name)).size).toBe(all.length);
    for (const p of all) {
      expect(p.name.length, p.name).toBeLessThanOrEqual(16);
      expect(p.role.length, p.name).toBeLessThanOrEqual(18);
      expect(p.line.length, p.name).toBeLessThanOrEqual(70);
    }
  });

  it('whoever is asked for exists: sides nobody knows and numbers out of range too', () => {
    expect(personOf('mis', 4)).toBe('mis_1');
    expect(personOf('pmpd', -1)).toBe('pmpd_2');
    expect(everybody).toContain(personOf('nobody', 7));
    for (const o of OPERATIONS) for (const f of o.factions) for (const k of crewOf(f)) expect(everybody).toContain(k);
  });

  it('all have the joints of the movements, a body for near and far, and nothing the engine does not know', () => {
    for (const k of everybody) {
      const g = read(k);
      expect(g.skins[0]!.joints.map((j) => g.nodes[j]!.name), k).toEqual(moves.joints);
      const parts = g.nodes.filter((n) => n.mesh !== undefined).map((n) => n.name);
      expect(parts, k).toEqual(expect.arrayContaining(['body', 'far']));
      expect(parts.every((p) => ['body', 'hair', 'glass', 'far'].includes(p)), `${k}: ${parts.join()}`).toBe(true);
      expect(g.materials.every((m) => ['mat_body', 'mat_hair', 'mat_glass'].includes(m.name)), k).toBe(true);
    }
  });

  it('both builds have all movements; loops end where they begin and get faster from walk to run', () => {
    expect(moves.builds).toHaveLength(2);
    for (const { moves: m } of moves.builds) {
      expect(Object.keys(m).sort()).toEqual([...LOOPS, ...STILLS, 'death'].sort());
      expect(m.walk.speed).toBeLessThan(m.jog.speed);
      expect(m.jog.speed).toBeLessThan(m.run.speed);
      for (const id of LOOPS) {
        const { pelvis, n, turns } = m[id];
        expect(n).toBeGreaterThan(12);
        for (let c = 0; c < 3; c++) expect(Math.abs(pelvis[c]! - pelvis[(n - 1) * 3 + c]!), id).toBeLessThan(0.004);
        for (const t of turns) {
          if (!t || t.length === 4) continue;
          const e = t.length - 4;
          expect(Math.abs(t[0]! * t[e]! + t[1]! * t[e + 1]! + t[2]! * t[e + 2]! + t[3]! * t[e + 3]!), id).toBeGreaterThan(0.9995);
        }
      }
    }
  });

  it('eyes are where the game hits a head, and feet on the ground', () => {
    for (const k of everybody) {
      const s = skeleton(read(k)), look = (id: MoveId, at: number) => {
        const { WP } = posed(s, s.build, id, at), eyes = Vector3.Center(WP[s.bone.eye_l!]!, WP[s.bone.eye_r!]!);
        return { eyes, toes: Math.min(WP[s.bone.ball_l!]!.y, WP[s.bone.ball_r!]!.y), feet: Math.min(WP[s.bone.foot_l!]!.y, WP[s.bone.foot_r!]!.y) };
      };
      // heights of the head ball in packages/game-core/src/combat.ts: the body's height less 0.17, its radius 0.155; the middle of a head is a finger behind the eyes
      for (const [ids, high] of [[['idle', 'ready', 'walk', 'jog', 'run'], 1.8], [['cidle', 'cwalk'], 1.25], [['slide'], 1.0]] as const)
        for (const id of ids)
          for (const at of [0, 0.2, 0.45, 0.7]) {
            const { eyes, toes, feet } = look(id, at);
            const off = Math.hypot(eyes.x, eyes.y - (high - 0.17), eyes.z - 0.08);
            expect(off, `${k} ${id} ${at}: eyes at ${eyes.x.toFixed(2)}, ${eyes.y.toFixed(2)}, ${eyes.z.toFixed(2)}`).toBeLessThan(0.1);
            expect(toes, `${k} ${id} ${at}: toes`).toBeGreaterThan(-0.03);
            if (id !== 'slide') expect(Math.min(toes, feet), `${k} ${id} ${at}: a foot on the ground`).toBeLessThan(id === 'run' || id === 'jog' ? 0.2 : 0.13);
          }
    }
  });

  it('everybody has arms of a grown person and a right hand that can make a fist', () => {
    for (const k of everybody) {
      const s = skeleton(read(k)), h = handsOf(s);
      expect(h.fist.size, k).toBe(15);
      expect(h.arm.a, k).toBeGreaterThan(0.22);
      expect(h.arm.b, k).toBeGreaterThan(0.2);
    }
  });

  it('both hands touch every weapon with their fingers and have none of them inside', async () => {
    const { scene } = await headlessScene(320, 180), tpl = await loadParts(scene, PUBLIC, [...WEAPON_FILES, ...ITEM_FILES]);
    for (const k of everybody) {
      const s = skeleton(read(k)), still = poseOf(s.parent, s.restRot, s.restPos);
      for (const id of Object.keys(WEAPONS)) for (const side of ['l', 'r'] as const) {
        const bar = barsOf(tpl.weapons.get(id)!)[side], held = closeOn({ bone: s.bone, parent: s.parent, ...still }, bar), L = s.restRot.map((q) => q.clone()), what = `${k} ${id} ${side}`;
        for (const [i, q] of held.fingers) L[i] = q;
        // the hand alone, put where it lies on the weapon
        const { WP, W } = poseOf(s.parent, L, s.restPos), h = s.bone[`hand_${side}`]!, there = held.turn.multiply(Quaternion.Inverse(W[h]!));
        const at = (n: string) => WP[s.bone[`${n}_${side}`]!]!.subtract(WP[h]!).applyRotationQuaternion(there).addInPlace(held.at);
        const near = (f: string, n: number) => clearOf(bar, at(`${f}_0${n}`)) * 1000, fingers = ['index', 'middle', 'ring', 'pinky'];
        expect(held.fingers.length, what).toBe(15);
        // half a finger is 8.5 mm, half a thumb 10.5 mm, a palm 18 mm: nothing sinks in
        for (const f of fingers) {
          expect(near(f, 1), `${what}: knuckle of the ${f} finger`).toBeGreaterThan(17);
          for (const n of [2, 3]) expect(near(f, n), `${what}: ${f} finger, joint ${n}`).toBeGreaterThan(8);
        }
        for (const n of [2, 3]) expect(near('thumb', n), `${what}: thumb, joint ${n}`).toBeGreaterThan(9.5);
        // and it is held: two fingers or more lie on it, and the thumb is at its side
        expect(fingers.filter((f) => near(f, 3) < 17).length, `${what}: fingers that hold it`).toBeGreaterThan(side === 'l' ? 2 : 1);
        expect(near('thumb', 3), `${what}: how far the thumb stands off`).toBeLessThan(32);
        // round a grip the thumb goes to the other side, the first finger stays straight on its own
        if (side === 'r') {
          const across = (n: string) => Vector3.Dot(at(n).subtract(bar.at), bar.up);
          expect(across('thumb_03'), `${what}: the thumb is on the left`).toBeGreaterThan(0.01);
          expect(across('index_03'), `${what}: the first finger is on the right`).toBeLessThan(-0.01);
        }
      }
    }
    scene.dispose();
  }, 60_000);

  it('whatever somebody aims at and however they walk, the head is where the game hits it and the feet are on the floor', async () => {
    const { scene, camera } = await headlessScene(320, 180), tpl = await loadParts(scene, PUBLIC, [...WEAPON_FILES, ...ITEM_FILES]), people = new People(scene, PUBLIC), factory = new CharacterFactory(scene, tpl, people);
    camera.position.set(0, 1, 3);
    const ways: Record<string, Partial<RigState>> = {
      'at the hip': {}, 'at the eye': { ads: 1 }, 'downhill': { ads: 1, pitch: 0.6 }, 'uphill': { ads: 1, pitch: -0.6 }, 'with the weapon down': { carry: 1 },
      'walking': { ads: 1, vel: new Vector3(0, 0, 2.6) }, 'sideways': { ads: 1, vel: new Vector3(2.6, 0, 0) }, 'backwards': { ads: 1, vel: new Vector3(0, 0, -2.6) }, 'running': { vel: new Vector3(0, 0, 5.3) }, 'sprinting': { sprinting: true, vel: new Vector3(0, 0, 7.7) },
      'crouched': { stance: 1, ads: 1 }, 'crouched, downhill': { stance: 1, ads: 1, pitch: 0.6 }, 'crouched, uphill': { stance: 1, ads: 1, pitch: -0.6 }, 'crouched, walking': { stance: 1, ads: 1, vel: new Vector3(0, 0, 1.9) },
      'sliding': { stance: 2, vel: new Vector3(0, 0, 8) }, 'in the air': { onGround: false, vel: new Vector3(0, 2, 4) },
    };
    for (const who of ['hct_0', 'aegis_1']) {
      await people.want(who);
      for (const id of ['kv7', 'p9']) for (const [way, p] of Object.entries(ways)) {
        const rig = factory.figure(who, who), what = `${who} ${id} ${way}`;
        rig.setWeapon(id);
        rig.setVisible(true);
        // turned somewhere, so that nothing only works facing north
        const s: RigState = { pos: new Vector3(3, 1, -2), yaw: 2.2, pitch: 0, onGround: true, stance: 0, sprinting: false, ads: 0, alive: true, mantle: false, fireKick: 0, swapT: 0, ...p, vel: Vector3.Zero() };
        const v = p.vel ?? Vector3.Zero(), sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
        s.vel = new Vector3(v.x * cos + v.z * sin, v.y, v.z * cos - v.x * sin);
        const ball = new Vector3(s.pos.x, s.pos.y + [STAND_HEIGHT, CROUCH_HEIGHT, SLIDE_HEIGHT][s.stance]! - 0.17, s.pos.z);
        for (let t = 0, i = 0; t < 3.2; t += 1 / 60, i++) {
          // somebody jumped down from something meanwhile
          if (i === 100 && s.onGround) rig.land(12);
          rig.update(s, 1 / 60);
          if (s.onGround && i > 60) for (const toe of ['ball_l', 'ball_r']) expect(rig.boneWorld(toe).y - s.pos.y, `${what}: ${toe} above the floor (m)`).toBeGreaterThan(-0.015);
          // the middle of a head lies a hand's breadth behind the eyes; the ball the game asks for has a radius of 0.155 m
          if (i < 90 || (i >= 100 && i < 125)) continue;
          const eyes = Vector3.Center(rig.boneWorld('eye_l'), rig.boneWorld('eye_r')), ahead = new Vector3(sin * Math.cos(s.pitch * 0.7), -Math.sin(s.pitch * 0.7), cos * Math.cos(s.pitch * 0.7));
          expect(Vector3.Distance(eyes.subtract(ahead.scale(0.08)), ball), `${what}: the head from where it is hit (m)`).toBeLessThan(0.15);
        }
        rig.dispose();
      }
    }
    scene.dispose();
  }, 120_000);

  it('nobody holds a weapon as no wrist or arm could', async () => {
    const { scene, camera } = await headlessScene(320, 180), tpl = await loadParts(scene, PUBLIC, [...WEAPON_FILES, ...ITEM_FILES]), people = new People(scene, PUBLIC), factory = new CharacterFactory(scene, tpl, people);
    camera.position.set(0, 1, 3);
    const poses: Record<string, Partial<RigState>> = {
      'at the hip': {}, 'at the eye': { ads: 1 }, 'downhill': { ads: 1, pitch: 0.6 }, 'uphill': { ads: 1, pitch: -0.6 }, 'crouched': { stance: 1 }, 'sliding': { stance: 2, vel: new Vector3(0, 0, 7) }, 'lying': { stance: 3, ads: 1 },
      'running': { sprinting: true, vel: new Vector3(0, 0, 7.7) }, 'carrying it': { carry: 1 },
    };
    for (const who of ['hct_0', 'aegis_1']) {
      await people.want(who);
      const rig = factory.figure(who, who);
      rig.setVisible(true);
      for (const id of Object.keys(WEAPONS)) {
        rig.setWeapon(id);
        for (const [pose, p] of Object.entries(poses)) {
          const s: RigState = { pos: Vector3.Zero(), yaw: 0, pitch: 0, vel: Vector3.Zero(), onGround: true, stance: 0, sprinting: false, ads: 0, alive: true, mantle: false, fireKick: 0, swapT: 0, ...p };
          for (let t = 0; t < 1.5; t += 1 / 30) rig.update(s, 1 / 30);
          const at = (n: string) => rig.boneWorld(n), way = (a: string, b: string) => at(b).subtract(at(a)).normalize(), what = `${who} ${id} ${pose}`;
          const bend = (Math.acos(Math.min(1, Vector3.Dot(way('lowerarm_r', 'hand_r'), way('hand_r', 'middle_01_r')))) * 180) / Math.PI;
          expect(bend, `${what}: the right wrist (degrees)`).toBeLessThan(id === 'm12' ? 110 : 80);
          // the hands are in front of the chest, not in it: along the way the chest faces, from the spine (whoever lies has them beyond the head)
          if (s.stance === 3) continue;
          const up = way('spine_02', 'neck_01'), across = way('upperarm_l', 'upperarm_r'), front = Vector3.Cross(across, up).normalize();
          for (const h of ['hand_l', 'hand_r']) expect(Vector3.Dot(at(h).subtract(at('spine_03')), front), `${what}: ${h} before the chest (m)`).toBeGreaterThan(0.1);
        }
      }
    }
    scene.dispose();
  }, 120_000);
});
