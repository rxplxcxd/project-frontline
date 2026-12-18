import {
  HavokPlugin,
  PhysicsBody,
  PhysicsMotionType,
  PhysicsShapeBox,
  PhysicsShapeContainer,
  Quaternion,
  TransformNode,
  Vector3,
  type Scene,
} from './babylon';
import HavokPhysics from '@babylonjs/havok';
import havokWasmUrl from '@babylonjs/havok/lib/esm/HavokPhysics.wasm?url';
import type { MapDef } from '@frontline/game-core';

/**
 * Havok is used for cosmetic physics only (ragdolls, loose props, casings).
 * Gameplay movement/hit detection stays in the deterministic shared simulation so
 * client, server and bots agree exactly.
 */
export async function initPhysics(scene: Scene): Promise<HavokPlugin | null> {
  try {
    const hk = await HavokPhysics({ locateFile: () => havokWasmUrl });
    const plugin = new HavokPlugin(true, hk);
    scene.enablePhysics(new Vector3(0, -9.81, 0), plugin);
    // a missing scene component must degrade to "no cosmetic physics", never break boot
    if (!scene.getPhysicsEngine()) throw new Error('physics engine component not registered');
    return plugin;
  } catch (e) {
    console.warn('[physics] Havok unavailable, cosmetic physics disabled', e);
    return null;
  }
}

export function addStaticWorld(scene: Scene, map: MapDef): PhysicsBody {
  const node = new TransformNode('staticWorld', scene);
  const body = new PhysicsBody(node, PhysicsMotionType.STATIC, false, scene);
  const container = new PhysicsShapeContainer(scene);
  for (const b of map.boxes) {
    if (b.noCollide) continue;
    const ext = new Vector3(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
    if (ext.x < 0.02 || ext.y < 0.02 || ext.z < 0.02) continue;
    const c = new Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
    const s = new PhysicsShapeBox(c, Quaternion.Identity(), ext, scene);
    s.material = { friction: 0.7, restitution: 0.15 };
    container.addChild(s);
  }
  // sea floor catcher so nothing falls forever
  const floor = new PhysicsShapeBox(new Vector3(0, map.waterY - 3, 0), Quaternion.Identity(), new Vector3(600, 1, 600), scene);
  container.addChild(floor);
  body.shape = container;
  return body;
}
