/**
 * How people hold themselves in a match, for whatever works on them outside the game: the turns of all joints in the stances one
 * sees them in, once for the men's and once for the women's proportions. blender/people/build.py bakes the shade of their
 * clothes over these and mends the cloth that is stretched in them.
 * Run after a change of the stances: npx tsx tools/look/poses.ts        (writes blender/people/poses.json)
 */
import { writeFileSync } from 'node:fs';
import { loadParts, WEAPON_FILES } from '../../apps/game-client/src/engine/assets.js';
import { Vector3, type Quaternion } from '../../apps/game-client/src/engine/babylon.js';
import { CharacterFactory, type RigState } from '../../apps/game-client/src/engine/characters.js';
import { People, type Body } from '../../apps/game-client/src/engine/people.js';
import { headlessScene, PUBLIC } from '../../tests/unit/headless.js';

/** `share`: how much of what one sees of others looks like this. */
const POSES: { name: string; share: number; seconds?: number; state: Partial<RigState> }[] = [
  { name: 'ready', share: 2, state: {} },
  { name: 'aiming', share: 3, state: { ads: 1 } },
  { name: 'crouched', share: 2, state: { stance: 1, ads: 1 } },
  { name: 'running', share: 1, seconds: 2, state: { sprinting: true, vel: new Vector3(0, 0, 7.7) } },
  { name: 'running on', share: 1, seconds: 2.29, state: { sprinting: true, vel: new Vector3(0, 0, 7.7) } },
  { name: 'sliding', share: 1, state: { stance: 2, vel: new Vector3(0, 0, 7) } },
];
const WHO = ['hct_0', 'aegis_1'];

const { scene, camera } = await headlessScene(320, 180);
camera.position.set(0, 1, 3);
const tpl = await loadParts(scene, PUBLIC, WEAPON_FILES), people = new People(scene, PUBLIC), factory = new CharacterFactory(scene, tpl, people);
const n = (v: number) => Math.round(v * 1e5) / 1e5, kinds = [];
for (const who of WHO) {
  await people.want(who);
  const poses = POSES.map(({ name, share, seconds = 2.5, state }) => {
    const rig = factory.figure(`${who} ${name}`, who), s: RigState = { pos: Vector3.Zero(), yaw: 0, pitch: 0, vel: Vector3.Zero(), onGround: true, stance: 0, sprinting: false, ads: 0, reloading: false, reloadT: 0, alive: true, mantle: false, fireKick: 0, swapT: 0, ...state };
    rig.setWeapon('kv7');
    rig.setVisible(true);
    for (let t = 0; t < seconds; t += 1 / 60) rig.update(s, 1 / 60);
    const { b, L, P } = rig as unknown as { b: Body; L: Quaternion[]; P: Vector3[] }, hips = P[b.bone.pelvis!]!;
    return { name, share, pelvis: [hips.x, hips.y, hips.z].map(n), turns: Object.fromEntries(b.names.map((j, i) => [j, [L[i]!.x, L[i]!.y, L[i]!.z, L[i]!.w].map(n)])) };
  });
  const b = people.get(who)!;
  kinds.push({ who, thigh: n(b.restPos[b.bone.calf_l!]!.length()), poses });
}
writeFileSync('blender/people/poses.json', `${JSON.stringify({ kinds }).replace(/\{"name"/g, '\n{"name"')}\n`);
console.log(kinds.map((k) => `${k.who} ${k.thigh}: ${k.poses.map((p) => p.name).join(', ')}`).join('\n'));
process.exit(0);
