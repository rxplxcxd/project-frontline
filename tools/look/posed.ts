/**
 * Somebody of the game in a pose of the game, as a plain shape: the code of a match puts the body, the hands and the weapon where
 * they belong, only without a browser and without a picture. For whatever draws figures outside the game (the stance icons of
 * blender/generators/hud_icons.py).
 * Run: npx tsx tools/look/posed.ts <out.json> <person> <weapon | none> '<fields of RigState as JS>' [seconds]
 * Writes [{ name, gun, positions, indices }], metres, y up, facing +z, its right hand at +x.
 */
import { writeFileSync } from 'node:fs';
import { loadParts, WEAPON_FILES } from '../../apps/game-client/src/engine/assets.js';
import { Vector3, type AbstractMesh, type InstancedMesh, type Mesh } from '../../apps/game-client/src/engine/babylon.js';
import { CharacterFactory, type RigState } from '../../apps/game-client/src/engine/characters.js';
import { People } from '../../apps/game-client/src/engine/people.js';
import { headlessScene, PUBLIC } from '../../tests/unit/headless.js';

const [out, person, weapon, state = '{}', seconds = '3'] = process.argv.slice(2);
if (!out || !person || !weapon) throw new Error('npx tsx tools/look/posed.ts <out.json> <person> <weapon | none> <state> [seconds]');
const { scene, camera } = await headlessScene(640, 640);
camera.position.set(0, 1, 3);
const tpl = await loadParts(scene, PUBLIC, WEAPON_FILES), people = new People(scene, PUBLIC), factory = new CharacterFactory(scene, tpl, people);
await people.want(person);
const rig = factory.figure('posed', person);
if (weapon !== 'none') rig.setWeapon(weapon);
rig.setVisible(true);
const s: RigState = {
  pos: Vector3.Zero(), yaw: 0, pitch: 0, vel: Vector3.Zero(), onGround: true, stance: 0, sprinting: false, ads: 0, reloading: false, reloadT: 0, alive: true, mantle: false, fireKick: 0, swapT: 0,
  ...(new Function('V', `return (${state})`) as (V: typeof Vector3) => Partial<RigState>)(Vector3),
};
for (let t = 0; t < Number(seconds); t += 1 / 60) rig.update(s, 1 / 60);

const shapes = rig.parts.filter((m) => m.isEnabled() && m.layerMask).map((m: AbstractMesh) => {
  const mesh = ((m as InstancedMesh).sourceMesh ?? m) as Mesh;
  m.skeleton?.prepare(true);
  const p = m.skeleton ? (m as Mesh).getPositionData(true, false)! : mesh.getVerticesData('position')!, w = m.computeWorldMatrix(true), at = Vector3.Zero(), positions: number[] = [];
  for (let i = 0; i < p.length; i += 3) {
    Vector3.TransformCoordinatesFromFloatsToRef(p[i]!, p[i + 1]!, p[i + 2]!, w, at);
    positions.push(...[at.x, at.y, at.z].map((v) => Math.round(v * 1e5) / 1e5));
  }
  return { name: m.name, gun: !m.skeleton, positions, indices: Array.from(mesh.getIndices()!) };
});
writeFileSync(out, JSON.stringify(shapes));
console.log(shapes.map((x) => `${x.name} ${x.indices.length / 3}`).join(', '));
process.exit(0);
