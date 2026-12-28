import { beforeAll, describe, expect, it } from 'vitest';
import { ATTACHMENTS, WEAPONS, applyAttachments, type Loadout } from '../../packages/game-core/src/index.js';
import { ITEM_FILES, loadParts, WEAPON_FILES, type Templates } from '../../apps/game-client/src/engine/assets';
import { Color3, Vector3, VertexBuffer, type Mesh, type Scene } from '../../apps/game-client/src/engine/babylon';
import { flashFor, type MuzzleDevice } from '../../apps/game-client/src/engine/muzzleFx';
import { Wardrobe } from '../../apps/game-client/src/engine/hands/wear';
import { halfHeight, IRONS, opticPart, SECOND, SIGHTS, type Sight } from '../../apps/game-client/src/engine/sightLine';
import { Viewmodel, type ViewState } from '../../apps/game-client/src/engine/viewmodel';
import { headlessScene, PUBLIC } from './headless';

/**
 * Looks through every sight on every weapon, with every attachment that fits, exactly as the game holds
 * them: the real models, the real first-person code, drawn by a small rasteriser from the player's eye.
 */
const DEG = Math.PI / 180, NEAR = 0.04, WINDOW = 1;

type Slot = 'optic' | 'muzzle' | 'barrel' | 'underbarrel' | 'laser' | 'magazine';
const fits = (w: string, slot: Slot): (string | undefined)[] => {
  const d = WEAPONS[w]!;
  return [undefined, ...(d.slots.includes(slot) ? Object.values(ATTACHMENTS).filter((a) => a.slot === slot && a.classes.includes(d.class)).map((a) => a.id) : [])];
};
const GUNS = Object.keys(WEAPONS);
/** What can be at the front end: every muzzle device, and every barrel with nothing and with the longest device on it. */
const ends = (w: string): { muzzle?: string; barrel?: string }[] => [
  ...fits(w, 'muzzle').map((muzzle) => ({ muzzle })),
  ...fits(w, 'barrel').slice(1).flatMap((barrel) => [undefined, 'suppressor'].filter((m) => fits(w, 'muzzle').includes(m)).map((muzzle) => ({ muzzle, barrel }))),
];
const named = (e: { muzzle?: string; barrel?: string }): string => [e.barrel, e.muzzle].filter(Boolean).join(' + ');

let scene: Scene, tpl: Templates, vm: Viewmodel, resize: (w: number, h: number) => void;

beforeAll(async () => {
  const h = await headlessScene(1280, 720);
  ({ scene, resize } = h);
  tpl = await loadParts(scene, PUBLIC, [...WEAPON_FILES, ...ITEM_FILES]);
  vm = new Viewmodel(scene, h.camera, tpl);
  // the thickest hands there are
  const wardrobe = new Wardrobe(scene, PUBLIC, true);
  vm.wear(await wardrobe.want('mis_1'), wardrobe.skeleton!);
}, 60000);

const STILL: Omit<ViewState, 'tan'> = {
  ads: 1, sprinting: false, onGround: true, stance: 0, load: null, equip: 0, turnYaw: 0, turnPitch: 0, pitch: 0, vel: [0, 0, 0], mag: 12, steady: 1, dt: 1 / 60, hold: null, step: 0, swayScale: 1,
};
const GREY = new Color3(0.5, 0.5, 0.5);

/** Takes a weapon up and aims it; what comes back is the tangent of half the picture's height. */
let near = false;
function aim(w: string, loadout: Loadout, fov = 75, width = 1280, height = 720, s: Partial<ViewState> = {}, frames = 40): number {
  resize(width, height);
  const def = applyAttachments(WEAPONS[w]!, loadout), tan = halfHeight(fov * DEG, def.adsZoom, width, height);
  vm.near = near;
  vm.setWeapon(w, loadout, def);
  for (let i = 0; i < frames; i++) vm.update({ ...STILL, ...s, tan }, GREY);
  return tan;
}

const drawn = (): Mesh[] => scene.meshes.filter((m): m is Mesh => m.isEnabled() && m.renderingGroupId === 1 && m.getTotalVertices() > 0 && m.visibility > 0.02 && m.name !== 'sightPane' && isUnder(m)) as Mesh[];
const isUnder = (m: Mesh): boolean => {
  for (let n = m.parent; n; n = n.parent) if (n === vm.root) return true;
  return false;
};

interface Picture { ids: Uint8Array; names: string[]; w: number; h: number; at: (x: number, y: number) => number }

/** Draws what is before the eye into a w x h picture that spans ±tx, ±ty (tangents). 0 = free, 1 = the glass, others a part of the weapon. */
function look(tx: number, ty: number, w: number, h: number): Picture {
  const depth = new Float32Array(w * h), ids = new Uint8Array(w * h), names = ['', 'glass'];
  const list = drawn().sort((a, b) => Number(b.name === 'sightClear') - Number(a.name === 'sightClear'));
  const v = new Vector3();
  for (const mesh of list) {
    const id = mesh.name === 'sightClear' ? WINDOW : (names.push(mesh.name), names.length - 1);
    mesh.skeleton?.prepare(true);
    const m = mesh.computeWorldMatrix(true), p = mesh.skeleton ? mesh.getPositionData(true, false)! : mesh.getVerticesData(VertexBuffer.PositionKind)!, ix = mesh.getIndices()!, n = p.length / 3, e = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      Vector3.TransformCoordinatesFromFloatsToRef(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!, m, v);
      e.set([v.x, v.y, v.z], i * 3);
    }
    const poly: number[][] = [];
    for (let t = 0; t < ix.length; t += 3) {
      // cut off what is nearer than the near plane
      poly.length = 0;
      for (let k = 0; k < 3; k++) {
        const a = ix[t + k]! * 3, b = ix[t + ((k + 1) % 3)]! * 3, az = e[a + 2]!, bz = e[b + 2]!;
        if (az >= NEAR) poly.push([e[a]!, e[a + 1]!, az]);
        if (az >= NEAR !== bz >= NEAR) {
          const f = (NEAR - az) / (bz - az);
          poly.push([e[a]! + (e[b]! - e[a]!) * f, e[a + 1]! + (e[b + 1]! - e[a + 1]!) * f, NEAR]);
        }
      }
      for (let k = 1; k + 1 < poly.length; k++) tri(poly[0]!, poly[k]!, poly[k + 1]!, id);
    }
  }
  function tri(a: number[], b: number[], c: number[], id: number): void {
    const X = (q: number[]) => ((q[0]! / q[2]! / tx + 1) / 2) * w - 0.5, Y = (q: number[]) => ((1 - q[1]! / q[2]! / ty) / 2) * h - 0.5;
    const ax = X(a), ay = Y(a), bx = X(b), by = Y(b), cx = X(c), cy = Y(c), area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) return;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area, o = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area, q = 1 - u - o;
      if (u < 0 || o < 0 || q < 0) continue;
      const z = u / a[2]! + o / b[2]! + q / c[2]!, i = y * w + x;
      if (z > depth[i]! + 1e-6) {
        depth[i] = z;
        ids[i] = id;
      }
    }
  }
  return { ids, names, w, h, at: (x, y) => ids[y * w + x]! };
}

/** What stands in a region of a picture, by name and share. */
function inside(p: Picture, where: (x: number, y: number) => boolean, ok: (id: number) => boolean = (id) => id === 0): { share: number; by: string } {
  let all = 0, bad = 0;
  const by = new Map<string, number>();
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    if (!where((x + 0.5) / p.w * 2 - 1, 1 - (y + 0.5) / p.h * 2)) continue;
    all++;
    const id = p.at(x, y);
    if (!ok(id)) {
      bad++;
      by.set(p.names[id]!, (by.get(p.names[id]!) ?? 0) + 1);
    }
  }
  return { share: all ? bad / all : 1, by: [...by].sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} ${((c / all) * 100).toFixed(1)}%`).join(', ') };
}

const SCREENS = [['16:9', 1280, 720], ['phone', 2796, 1290], ['4:3', 1024, 768]] as const;

describe('aiming: what one sees through every sight', () => {
  it('every weapon has its own sights, and every optic a part in the kit', () => {
    for (const w of GUNS) {
      expect(IRONS[w], w).toBeTruthy();
      for (const o of fits(w, 'optic')) if (o) expect(tpl.attachments.get(opticPart(ATTACHMENTS[o]!.model.slice(2), WEAPONS[w]!.class))?.lens, `${w} ${o}`).toBeTruthy();
      const t = tpl.weapons.get(w)!;
      expect(t.irons.length, w).toBeGreaterThan(0);
      if (t.points.sight_front) {
        // rear and front on one level, over the middle of the barrel
        expect(Math.abs(t.points.sight_front.y - t.points.sight!.y), w).toBeLessThan(0.0002);
        expect(Math.abs(t.points.sight_front.x - t.points.sight!.x), w).toBeLessThan(0.0002);
      }
    }
  });

  it('through an optic nothing stands in the way: any weapon, any muzzle device, any screen, any field of view', () => {
    const report: string[] = [];
    let looked = 0;
    for (const w of GUNS) for (const optic of fits(w, 'optic')) {
      const part = optic ? opticPart(ATTACHMENTS[optic]!.model.slice(2), WEAPONS[w]!.class) : IRONS[w]!.rear, own = SIGHTS[part]!;
      if (!own.mark) continue;
      // two sights in one: once through each of them
      const views: [string, Sight, boolean][] = [part, ...(SECOND[part] ? [SECOND[part]!.part] : [])].map((n) => [n, SIGHTS[n]!, !SIGHTS[n]!.deep]);
      for (const [which, s, close] of SECOND[part] ? views : [[part, own, false] as (typeof views)[number]]) for (const end of ends(w)) for (const [name, W, H] of named(end) ? SCREENS.slice(0, 1) : SCREENS) for (const fov of named(end) ? [75] : [60, 75, 105]) {
        const label = `${w} ${which} ${named(end)} ${name} ${fov}°`;
        const rest = { underbarrel: fits(w, 'underbarrel')[1], laser: fits(w, 'laser')[1], magazine: fits(w, 'magazine')[1] };
        near = close;
        const ty = aim(w, { optic, ...end, ...rest } as Loadout, fov, W, H), tx = (ty * W) / H, pw = 320, ph = Math.round((pw * H) / W);
        const p = look(tx, ty, pw, ph);
        near = false;
        // the glass, as it stands before the eye
        const pane = scene.meshes.find((m) => m.name === 'sightClear' && m.isEnabled())!;
        const { minimumWorld: lo, maximumWorld: hi } = (pane.computeWorldMatrix(true), pane.refreshBoundingInfo(), pane.getBoundingInfo().boundingBox), z = (lo.z + hi.z) / 2;
        const l = lo.x / z / tx, r = hi.x / z / tx, b = lo.y / z / ty, t = hi.y / z / ty, round = s.w === undefined;
        const cov = inside(p, (x, y) => {
          const u = (x - (l + r) / 2) / ((r - l) / 2), v = (y - (b + t) / 2) / ((t - b) / 2);
          return round ? Math.hypot(u, v) < 0.96 : Math.abs(u) ** 6 + Math.abs(v) ** 6 < 0.72;
        }, (id) => id === WINDOW);
        looked++;
        if (cov.share > 0.004) report.push(`${label}: ${(cov.share * 100).toFixed(1)} % covered by ${cov.by}`);
        if (Math.abs(l + r) > 0.02 || Math.abs(b + t) > 0.02) report.push(`${label}: the glass is not in the middle (${((l + r) / 2).toFixed(3)}, ${((b + t) / 2).toFixed(3)})`);
        // the enclosed sight is the smallest window by design, and cannot come nearer than the near plane allows
        const height = (t - b) / 2, least = part.endsWith('_low') ? 0.18 : which === 'closed' ? 0.27 : which === 'ridge_top' ? 0.21 : 0.3;
        if (height < least) report.push(`${label}: the glass takes only ${(height * 100).toFixed(0)} % of the picture's height`);
      }
    }
    expect(report).toEqual([]);
    expect(looked).toBeGreaterThan(100);
  }, 60000);

  it('over iron sights the target is free: the front post ends at the aim point, nothing above it', () => {
    const report: string[] = [];
    for (const w of GUNS) {
      const rear = IRONS[w]!, s = SIGHTS[rear.rear]!;
      if (s.mark) continue;
      for (const end of ends(w)) for (const [name, W, H] of named(end) ? SCREENS.slice(0, 1) : SCREENS) for (const fov of named(end) ? [75] : [60, 75, 105]) {
        const label = `${w} irons ${named(end)} ${name} ${fov}°`;
        const rest = { underbarrel: fits(w, 'underbarrel')[1], laser: fits(w, 'laser')[1], magazine: fits(w, 'magazine')[1] };
        const ty = aim(w, { ...end, ...rest } as Loadout, fov, W, H), tx = (ty * W) / H;
        // the middle of the picture, three degrees to every side; `wide` is a twentieth of its half height,
        // at most what a head takes up from ten steps away
        const T = Math.tan(3 * DEG), p = look(T, T, 300, 300), deg = (d: number) => Math.tan(d * DEG) / T, wide = Math.min(0.05 * ty, Math.tan(0.85 * DEG)) / T;
        const above = inside(p, (x, y) => y > deg(0.06) && Math.hypot(x, y) < wide);
        if (above.share > 0.002) report.push(`${label}: ${(above.share * 100).toFixed(1)} % above the aim point covered by ${above.by}`);
        const beside = inside(p, (x, y) => Math.abs(y) < deg(0.06) && Math.abs(x) > wide * 0.45 && Math.abs(x) < wide);
        if (rear.rear !== 'notch_rear' && beside.share > 0.02) report.push(`${label}: ${(beside.share * 100).toFixed(1)} % beside the aim point covered by ${beside.by}`);
        // the post: starts right under the middle and is slim
        const x = 150, top = Array.from({ length: 150 }, (_, i) => i).find((i) => p.at(x, 150 + i) !== 0);
        if (top === undefined || top > 12) report.push(`${label}: no front post within a quarter degree under the aim point (${top === undefined ? 'none' : (top / 50).toFixed(2) + '°'})`);
        else {
          const row = 150 + top + 6;
          let a = x, b = x;
          while (a > 0 && p.at(a - 1, row) !== 0) a--;
          while (b < 299 && p.at(b + 1, row) !== 0) b++;
          if ((b - a + 1) / 50 > 0.8) report.push(`${label}: the front post is ${((b - a + 1) / 50).toFixed(2)}° wide`);
          // in a notch there is light on both sides of the post
          if (rear.rear === 'notch_rear') for (const d of [-1, 1]) {
            let k = d < 0 ? a - 1 : b + 1, light = 0;
            while (k >= 0 && k < 300 && p.at(k, row) === 0) (k += d), light++;
            if (light / 50 < 0.12 || k < 0 || k > 299) report.push(`${label}: ${(light / 50).toFixed(2)}° of light beside the post`);
          }
        }
        // the whole picture: a free upper half, and hands and weapon do not fill the lower one
        const q = look(tx, ty, 320, Math.round((320 * H) / W)), up = inside(q, (_x, y) => y > 0.02), down = inside(q, (_x, y) => y < 0);
        if (up.share > 0.09) report.push(`${label}: ${(up.share * 100).toFixed(1)} % of the upper half covered by ${up.by}`);
        if (down.share > 0.5) report.push(`${label}: ${(down.share * 100).toFixed(1)} % of the lower half covered by ${down.by}`);
      }
    }
    expect(report).toEqual([]);
  }, 60000);

  it('the flash of a shot stays a small thing below the aim point', () => {
    const report: string[] = [];
    for (const w of GUNS) for (const optic of fits(w, 'optic')) for (const end of ends(w)) {
      const { muzzle } = end;
      aim(w, { optic, ...end } as Loadout);
      const at = scene.getTransformNodeByName('flash')!.computeWorldMatrix(true).getTranslation(), f = flashFor(WEAPONS[w]!.class, (muzzle ?? null) as MuzzleDevice, 1, 1);
      const size = (2 * Math.atan(f.core / 2 / at.z)) / DEG, below = Math.atan(-at.y / at.z) / DEG, label = `${w} ${optic ?? ''} ${named(end)}`;
      if (at.z < 0.25) report.push(`${label}: the muzzle is ${at.z.toFixed(2)} m from the eye`);
      if (size > 8) report.push(`${label}: the flash is ${size.toFixed(1)}° wide`);
      if (below < 1.2) report.push(`${label}: the muzzle is only ${below.toFixed(1)}° below the aim point`);
    }
    expect(report).toEqual([]);
  });

  it('turning, walking and firing never bring the sights out of line', () => {
    const report: string[] = [];
    for (const w of GUNS) {
      const t = tpl.weapons.get(w)!;
      if (!t.points.sight_front) continue;
      const def = WEAPONS[w]!, tan = aim(w, {});
      let line = 0, off = 0;
      for (let i = 0; i < 240; i++) {
        if (i % 7 === 0 && i < 160) vm.fire();
        vm.update({ ...STILL, tan, turnYaw: Math.sin(i / 9) * 0.13, turnPitch: Math.cos(i / 13) * 0.09, vel: [Math.sin(i / 17) * 4, 0, 3], step: i / 22 }, GREY);
        const m = scene.getTransformNodeByName('vm_gun')!.computeWorldMatrix(true), b = scene.getTransformNodeByName('vm_bolt')!;
        const move = IRONS[w]!.slide ? b.position : Vector3.Zero();
        const at = (q: Vector3) => Vector3.TransformCoordinates(q.add(move), m), a = at(t.points.sight!), f = at(t.points.sight_front);
        line = Math.max(line, Math.hypot(a.x / a.z - f.x / f.z, a.y / a.z - f.y / f.z) / DEG);
        off = Math.max(off, Math.hypot(a.x / a.z, a.y / a.z) / DEG);
      }
      if (line > 0.06) report.push(`${w}: rear and front sight ${line.toFixed(2)}° apart`);
      if (off > 0.65) report.push(`${w}: the sights wander ${off.toFixed(2)}° off the aim point`);
      void def;
    }
    expect(report).toEqual([]);
  }, 60000);

  it('the mark in every glass stands where the weapon points, whatever hand and body do', () => {
    const report: string[] = [];
    let far = 0;
    for (const w of GUNS) for (const optic of fits(w, 'optic')) {
      const loadout = { optic } as Loadout, tan = aim(w, loadout);
      if (!vm.glass.fitted) continue;
      const pane = scene.getMeshByName('sightPane')!, gun = scene.getTransformNodeByName('vm_gun')!, eye = scene.activeCamera!;
      let off = 0;
      for (let i = 0; i < 240; i++) {
        if (i % 9 === 0 && i > 60 && i < 160) vm.fire();
        vm.update({ ...STILL, tan, ads: i < 200 ? 1 : 1 - (i - 200) / 40, turnYaw: Math.sin(i / 9) * 0.13, turnPitch: Math.cos(i / 13) * 0.09, vel: [Math.sin(i / 17) * 4, 0, 3], step: i / 22 }, GREY);
        // the barrel as the eye sees it, from the drawn weapon; the mark as the glass is told to draw it
        const b = Vector3.TransformNormal(Vector3.TransformNormal(Vector3.Forward(), gun.computeWorldMatrix(true)), eye.getWorldMatrix().clone().invert());
        const m = (pane.material as unknown as { _vectors4: { axis: { x: number; y: number } } })._vectors4.axis;
        off = Math.max(off, Math.hypot(b.x / b.z - m.x, b.y / b.z - m.y) / DEG);
        far = Math.max(far, Math.hypot(m.x, m.y) / DEG);
      }
      if (off > 0.002) report.push(`${w} ${optic ?? 'own scope'}: the mark is up to ${off.toFixed(3)}° beside the barrel`);
    }
    expect(report).toEqual([]);
    expect(far, 'the sights do move in this').toBeGreaterThan(0.3);
  }, 60000);

  it('changing between two sights in one swings the glass aside and brings the eye behind the other, on one line with the barrel', () => {
    for (const optic of ['latch3x', 'ridge4x']) {
      const w = GUNS.find((g) => fits(g, 'optic').includes(optic))!, tan = aim(w, { optic } as Loadout), pane = scene.getMeshByName('sightPane')!, sees = (): [number, number] => {
        const open = scene.meshes.filter((m) => m.name === 'sightClear' && m.isEnabled());
        expect(open.length, `${optic}: one glass is looked through`).toBe(1);
        const c = open[0]!.computeWorldMatrix(true) && open[0]!.getBoundingInfo().boundingBox.centerWorld;
        return [c.x, c.y];
      };
      void pane;
      const far = sees();
      vm.near = true;
      let least = 9;
      for (let i = 0; i < 40; i++) {
        vm.update({ ...STILL, tan }, GREY);
        least = Math.min(least, scene.meshes.filter((m) => m.name === 'sightClear' && m.isEnabled()).length);
      }
      const close = sees();
      vm.near = false;
      expect(least, `${optic}: on the way it is behind neither`).toBe(0);
      for (const [x, y] of [far, close]) expect(Math.hypot(x, y), optic).toBeLessThan(0.0005);
    }
  });

  it('a long and a short barrel can be seen, and what is at its end goes along', () => {
    for (const w of GUNS) {
      if (!WEAPONS[w]!.slots.includes('barrel')) continue;
      const at = (loadout: Loadout): { flash: number; barrel: number; end: number; front: number } => {
        aim(w, loadout, 75, 1280, 720, { ads: 0 }, 1);
        const gun = scene.getTransformNodeByName('vm_gun')!, back = gun.computeWorldMatrix(true).clone().invert(), reach = { barrel: -9, end: -9, front: -9 };
        for (const m of drawn()) {
          const kind = /_barrel/.test(m.name) ? 'barrel' : /_tip|suppressor/.test(m.name) ? 'end' : /irons/.test(m.name) ? 'front' : null;
          if (!kind) continue;
          const p = m.getVerticesData(VertexBuffer.PositionKind)!, to = m.computeWorldMatrix(true).multiply(back), v = new Vector3();
          for (let i = 0; i < p.length; i += 3) {
            Vector3.TransformCoordinatesFromFloatsToRef(p[i]!, p[i + 1]!, p[i + 2]!, to, v);
            reach[kind] = Math.max(reach[kind], v.z);
          }
        }
        // some have nothing on their barrel
        if (reach.end < 0) reach.end = reach.barrel;
        return { ...reach, flash: Vector3.TransformCoordinates(scene.getTransformNodeByName('flash')!.computeWorldMatrix(true).getTranslation(), back).z };
      };
      for (const muzzle of [undefined, 'suppressor']) {
        const own = at({ muzzle } as Loadout), long = at({ muzzle, barrel: 'longbarrel' } as Loadout), short = at({ muzzle, barrel: 'shortbarrel' } as Loadout), more = long.barrel - own.barrel, less = own.barrel - short.barrel;
        expect(more, `${w}: longer`).toBeGreaterThan(0.05);
        expect(less, `${w}: shorter`).toBeGreaterThan(0.03);
        for (const what of ['flash', 'end'] as const) {
          expect(long[what] - own[what], `${w} ${muzzle}: ${what} of the long barrel`).toBeCloseTo(more, 3);
          expect(own[what] - short[what], `${w} ${muzzle}: ${what} of the short barrel`).toBeCloseTo(less, 3);
        }
        // the end is where the shot comes out, and only a sight on the barrel moves with it
        expect(Math.abs(own.flash - own.end), `${w} ${muzzle}: muzzle`).toBeLessThan(0.012);
        expect(long.front - own.front, `${w}: front sight`).toBeCloseTo(IRONS[w]!.front === 'bead_front' ? more : 0, 3);
      }
    }
  });

  it('magazines sit in their weapon, longer ones reach further down, and the hand finds them', () => {
    for (const w of GUNS) {
      const t = tpl.weapons.get(w)!;
      expect(t.points.mag!.y, `${w}: where the hand takes the magazine`).toBeGreaterThan(-0.3);
      if (!WEAPONS[w]!.slots.includes('magazine')) continue;
      const low = (loadout: Loadout) => {
        aim(w, loadout, 75, 1280, 720, { ads: 0 }, 1);
        const node = scene.getTransformNodeByName('vm_mag')!;
        return Math.min(...node.getChildMeshes().map((m) => (m.computeWorldMatrix(true), m.refreshBoundingInfo(), m.getBoundingInfo().boundingBox.minimumWorld.y)));
      };
      const own = low({}), more = low({ magazine: 'extmag' }), loop = low({ magazine: 'fastmag' });
      expect(own - more, `${w}: extended magazine`).toBeGreaterThan(0.015);
      expect(own - loop, `${w}: loop under the magazine`).toBeGreaterThan(0.015);
    }
  });
});
