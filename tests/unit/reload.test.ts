import { beforeAll, describe, expect, it } from 'vitest';
import { applyAttachments, SEAT, WEAPONS, type WeaponDef } from '../../packages/game-core/src/index.js';
import { loadParts, WEAPON_FILES } from '../../apps/game-client/src/engine/assets';
import { Color3, Quaternion, Vector3, type Mesh, type Scene, type TransformNode } from '../../apps/game-client/src/engine/babylon';
import { Wardrobe } from '../../apps/game-client/src/engine/hands/wear';
import { halfHeight } from '../../apps/game-client/src/engine/sightLine';
import { Viewmodel, type ViewState } from '../../apps/game-client/src/engine/viewmodel';
import { headlessScene, PUBLIC } from './headless';

/**
 * Loading as one's own hands do it, with the real models and the real first-person code: what goes in is seen going in, nothing
 * jumps, and the sights are back at the eye when the reload is over.
 */
const DEG = Math.PI / 180, DT = 1 / 60, GREY = new Color3(0.5, 0.5, 0.5);
const MAGS = Object.values(WEAPONS).filter((d) => !d.perShellReload).map((d) => d.id);
const STILL: ViewState = {
  ads: 0, sprinting: false, onGround: true, stance: 0, reloading: false, reloadT: 0, equipT: 0, turnYaw: 0, turnPitch: 0, pitch: 0, vel: [0, 0, 0], mag: 12, steady: 1, dt: DT, mantle: false, hold: null, tan: 0.5,
};

let scene: Scene, vm: Viewmodel, resize: (w: number, h: number) => void;
beforeAll(async () => {
  const h = await headlessScene(1280, 720);
  ({ scene, resize } = h);
  vm = new Viewmodel(scene, h.camera, await loadParts(scene, PUBLIC, WEAPON_FILES));
  const wardrobe = new Wardrobe(scene, PUBLIC, true);
  vm.wear(await wardrobe.want('fcig_0'), wardrobe.skeleton!);
}, 60000);

/** The left wrist. */
function wrist(): Vector3 {
  const s = scene.skeletons.find((x) => /hand_L$/.test(x.name))!;
  s.prepare(true);
  return s.bones.find((b) => b.name === 'hand')!.getFinalMatrix().getTranslation();
}

const node = (name: string): TransformNode => scene.getTransformNodeByName(name)!;
/** Where a part is before the eye, and which way it is turned. */
function at(name: string): { p: Vector3; q: Quaternion } {
  const q = new Quaternion(), p = new Vector3();
  node(name).computeWorldMatrix(true).decompose(undefined, q, p);
  return { p, q };
}
const turn = (a: Quaternion, b: Quaternion): number => (2 * Math.acos(Math.min(1, Math.abs(Quaternion.Dot(a, b))))) / DEG;

/** Takes the weapon up and holds it still for a second. */
function take(id: string, s: Partial<ViewState> = {}, size: [number, number] = [1280, 720], fov = 82): { def: WeaponDef; tan: number } {
  resize(...size);
  const def = applyAttachments(WEAPONS[id]!, {}), tan = halfHeight(fov * DEG, def.adsZoom, ...size);
  vm.setWeapon(id, {}, def);
  for (let i = 0; i < 60; i++) vm.update({ ...STILL, ...s, tan }, GREY);
  return { def, tan };
}

/** The corners of the magazine, as shares of the picture (−1..1 is inside), and how many of them are inside. */
function magazine(fov: number, [w, h]: [number, number]): { inside: number; mid: [number, number] } {
  const tx = Math.tan((fov * DEG) / 2), ty = (tx * h) / w, v = new Vector3(), mid: [number, number] = [0, 0];
  let n = 0, inside = 0;
  for (const m of node('vm_mag').getChildMeshes() as Mesh[]) {
    if (!m.isEnabled() || !m.getTotalVertices()) continue;
    const wm = m.computeWorldMatrix(true), p = m.getVerticesData('position')!;
    for (let i = 0; i < p.length; i += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(p[i]!, p[i + 1]!, p[i + 2]!, wm, v);
      const x = v.x / v.z / tx, y = v.y / v.z / ty;
      n++;
      mid[0] += x;
      mid[1] += y;
      if (v.z > 0.04 && Math.abs(x) < 1 && Math.abs(y) < 1) inside++;
    }
  }
  return { inside: inside / n, mid: [mid[0] / n, mid[1] / n] };
}

describe('the magazine', () => {
  const SCREENS: { name: string; size: [number, number]; fov: number }[] = [
    { name: 'a computer', size: [1280, 720], fov: 82 }, { name: 'a wide picture', size: [1280, 720], fov: 105 }, { name: 'a narrow one', size: [1280, 720], fov: 65 },
    { name: 'a phone', size: [844, 390], fov: 82 }, { name: 'a tablet', size: [1180, 820], fov: 82 },
  ];
  it.each(MAGS)('%s: is seen going in, and seen when it does not want to, on every screen', (id) => {
    for (const { name, size, fov } of SCREENS) {
      const { tan } = take(id, {}, size, fov), s = { ...STILL, tan, reloading: true };
      // up to the well, then home
      for (let r = 0; r < 0.65; r += DT / 2) vm.update({ ...s, reloadT: r }, GREY);
      const near = magazine(fov, size);
      expect(near.inside, `${name}, on its way in: ${near.mid.map((x) => x.toFixed(2))}`).toBeGreaterThan(0.5);
      // it catches and drops back
      let low = 0;
      const seated = ((): number => {
        for (let r = 0.65; r < SEAT; r += DT / 2) vm.update({ ...s, reloadT: r }, GREY);
        return node('vm_mag').position.y;
      })();
      for (let k = 0; k < 1; k += DT / 0.5) {
        vm.update({ ...s, reloadT: SEAT, slip: Math.max(0.01, k) }, GREY);
        low = Math.min(low, node('vm_mag').position.y - seated);
        const m = magazine(fov, size);
        if (k > 0.25 && k < 0.6) expect(m.inside, `${name}, slipped: ${m.mid.map((x) => x.toFixed(2))}`).toBeGreaterThan(0.4);
      }
      // far enough to be understood
      expect(low, name).toBeLessThan(-0.035);
    }
  });
});

/** Plays a reload of `sec` seconds, cut short at `cut` (0..1), and gives the greatest step of one picture. */
function smooth(id: string, sec: number, cut = 1, s: Partial<ViewState> = {}, slip = false): { gun: number; turn: number; hand: number; mag: number; end: number } {
  const { tan } = take(id, s), most = { gun: 0, turn: 0, hand: 0, mag: 0, end: 0 };
  let a = at('vm_gun'), h = wrist(), m = at('vm_mag').p;
  const see = (v: Partial<ViewState>): void => {
    vm.update({ ...STILL, ...s, tan, ...v }, GREY);
    const b = at('vm_gun'), g = wrist(), n = at('vm_mag').p;
    most.gun = Math.max(most.gun, Vector3.Distance(a.p, b.p));
    most.turn = Math.max(most.turn, turn(a.q, b.q));
    most.hand = Math.max(most.hand, Vector3.Distance(h, g));
    most.mag = Math.max(most.mag, Vector3.Distance(m, n));
    [a, h, m] = [b, g, n];
  };
  let done = false;
  for (let t = 0; t / sec < cut; t += DT) {
    if (slip && !done && t / sec >= SEAT) {
      for (let k = 0.01; k < 1; k += DT / 0.5) see({ reloading: true, reloadT: SEAT, slip: k });
      done = true;
    }
    see({ reloading: true, reloadT: t / sec });
  }
  most.end = vm.loading;
  for (let i = 0; i < 40; i++) see({});
  return most;
}

describe('the hands while loading', () => {
  it.each(MAGS)('%s: nothing jumps, neither loading, nor when it slips, nor cut short', (id) => {
    const d = WEAPONS[id]!;
    for (const [what, m] of [
      ['whole', smooth(id, d.reloadTime)], ['slips', smooth(id, d.reloadTime, 1, {}, true)], ['aimed', smooth(id, d.reloadTime, 1, { ads: 1 })], ['cut at the start', smooth(id, d.reloadTime, 0.2)], ['cut in the middle', smooth(id, d.reloadTime, 0.5)],
    ] as const) {
      const say = `${what} ${JSON.stringify(m)}`;
      expect(m.gun, say).toBeLessThan(0.05);
      expect(m.turn, say).toBeLessThan(12);
      expect(m.hand, say).toBeLessThan(0.09);
      expect(m.mag, say).toBeLessThan(0.075);
    }
  });

  it('a shotgun takes one shell after the other without the hand ever jumping', () => {
    const { tan } = take('m12'), d = WEAPONS.m12!;
    let h = wrist(), most = 0, seen = 0;
    const see = (v: Partial<ViewState>): void => {
      vm.update({ ...STILL, tan, ...v }, GREY);
      const g = wrist();
      most = Math.max(most, Vector3.Distance(h, g));
      h = g;
    };
    for (let shell = 0; shell < 3; shell++) {
      const len = d.perShellReload! + (shell ? 0 : 0.25);
      for (let t = 0; t < len; t += DT) see({ reloading: true, reloadT: t / len });
      seen = vm.loading;
    }
    expect(seen).toBeGreaterThan(0.99);
    for (let i = 0; i < 30; i++) see({});
    expect(most).toBeLessThan(0.08);
    expect(vm.loading).toBe(0);
  });

  it.each(Object.keys(WEAPONS))('%s: goes down from the eye to load and is back at it when the reload is over', (id) => {
    const d = WEAPONS[id]!, sec = d.perShellReload ?? d.reloadTime;
    // the same second without a reload, to compare with
    const { tan } = take(id, { ads: 1 });
    const still = at('vm_gun');
    let down = 0;
    const from = wrist();
    let went = 0;
    for (let t = 0; t < sec; t += DT) {
      vm.update({ ...STILL, ads: 1 - vm.loading, tan, reloading: true, reloadT: t / sec }, GREY);
      down = Math.max(down, vm.loading);
      went = Math.max(went, Vector3.Distance(from, wrist()));
    }
    expect(down).toBeGreaterThan(0.99);
    // the hand does go to work
    expect(went).toBeGreaterThan(0.08);
    // a shotgun has to be brought up by whoever cuts it short: that is what BACK_UP in the rules allows for
    for (let t = 0; t < (d.perShellReload ? 0.13 : 0.02); t += DT) vm.update({ ...STILL, ads: 1 - vm.loading, tan }, GREY);
    expect(vm.loading).toBeLessThan(0.005);
    vm.update({ ...STILL, ads: 1 - vm.loading, tan }, GREY);
    const back = at('vm_gun');
    expect(Vector3.Distance(still.p, back.p)).toBeLessThan(0.004);
    expect(turn(still.q, back.q)).toBeLessThan(0.7);
  });
});
