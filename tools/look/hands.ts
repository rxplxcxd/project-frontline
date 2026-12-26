/**
 * The weapon in the player's own hands, in motion, without a browser: the real movement, the real weapon code and the real models,
 * drawn as plain shaded shapes. Made for judging movement: a strip of pictures of one action takes seconds, not minutes.
 *
 * Run: npx tsx tools/look/hands.ts <out.jpg> <weapon[+attachment…]>[,…] <action>[,…] [--at 0,0.05,0.1,…] [--cols n] [--size 320x180] [--fov 80] [--path] [--all dir] [--who fcig_0]
 * Actions are at the end of this file; each row of the sheet is one weapon in one action, each picture has its time in seconds.
 * --path draws the way of the muzzle (and, aimed, of the sight line) over the whole action instead of pictures.
 * --all writes every picture at 60 a second as numbered PNG files, for a film.
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { ITEM_FILES, loadParts, WEAPON_FILES } from '../../apps/game-client/src/engine/assets.js';
import { Camera, Color3, Vector3, type Mesh } from '../../apps/game-client/src/engine/babylon.js';
import { Wardrobe } from '../../apps/game-client/src/engine/hands/wear.js';
import { halfHeight } from '../../apps/game-client/src/engine/sightLine.js';
import { Viewmodel, type HoldState } from '../../apps/game-client/src/engine/viewmodel.js';
import { CameraMotion, MOTION_PRESETS } from '../../apps/game-client/src/game/cameraMotion.js';
import { Grasps } from '../../apps/game-client/src/game/grasp.js';
import { applyAttachments, ATTACHMENTS, beginReload, BoxFlag, Climb, CollisionWorld, createMoveState, emptyInput, fireInterval, fumble, MapBuilder, MEDS, MoveEvent, RAISE, stowTime, type PlayerState, newWeapon, PLATE, reloadLength, reloadPhase, Stance, stepMovement, THROW_RECOVER, WEAPONS, workReload, type GearId, type Loadout, type WeaponDef } from '../../packages/game-core/src/index.js';
import { headlessScene, PUBLIC } from '../../tests/unit/headless.js';

const DEG = Math.PI / 180, STEP = 1 / 60, NEAR = 0.04;
const args = process.argv.slice(2), opt = (k: string, d: string): string => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1]! : d);
const [out, guns, acts] = args;
if (!out || !guns || !acts) throw new Error('npx tsx tools/look/hands.ts <out.jpg> <weapon…> <action…>');
const [W, H] = opt('size', '320x180').split('x').map(Number) as [number, number], FOV = Number(opt('fov', '80')) * DEG, times = opt('at', '').split(',').filter(Boolean).map(Number);

/** What the player does at a moment: movement, a turn of the view (rad/s), the hands. */
interface Doing { inspect?: number; fwd?: number; right?: number; sprint?: boolean; ads?: boolean; fire?: boolean; jump?: boolean; crouch?: boolean; prone?: boolean; turn?: [number, number]; wall?: number; look?: number; load?: boolean; cut?: boolean; body?: { effort: number; stress: number; cold: number }; melee?: number; hold?: HoldState | null }
/** `world`: what there is besides the floor, `start`: so far behind 0 one begins (m). `mag`: how many rounds are in it as it begins (a share of what fits). `slips`: the magazine misses its well. */
type Action = { time: number | ((d: WeaponDef) => number); at: number[] | ((d: WeaponDef) => number[]); do: (t: number, d: WeaponDef) => Doing; mag?: number; slips?: boolean; world?: (w: CollisionWorld, seen: CollisionWorld) => void; start?: number };

const { scene, camera, resize } = await headlessScene(W, H);
const vm = new Viewmodel(scene, camera, await loadParts(scene, PUBLIC, [...WEAPON_FILES, ...ITEM_FILES])), wardrobe = new Wardrobe(scene, PUBLIC, true), worn = await wardrobe.want(opt('who', 'fcig_0'));
vm.wear(worn, wardrobe.skeleton!);

interface Shot { px: Uint8Array; t: number; muzzle: [number, number]; line: [number, number] }

function play(gun: string, act: Action, wanted: number[] | null, sink?: (s: Shot) => void): Shot[] {
  // (kv7>p9: from the one to the other at 0)
  const [first, second] = gun.split('>') as [string, string?];
  let [id, ...parts] = first.split('+') as [string, ...string[]];
  const base = WEAPONS[id!]!, loadout = Object.fromEntries(parts.map((p) => [ATTACHMENTS[p]!.slot, p])) as Loadout, carried = applyAttachments(base, loadout);
  let def = carried, swapped = -1;
  vm.setWeapon(id!, loadout, def);
  let w = newWeapon(id!, { [id!]: loadout });
  const T0 = 100, length = typeof act.time === 'number' ? act.time : act.time(def);
  w.mag = Math.ceil(def.magSize * (act.mag ?? 0.4));
  vm.motion.rest();
  const world = new CollisionWorld(), move = createMoveState({ x: 0, y: 0, z: -(act.start ?? 0) }), cam = new CameraMotion(MOTION_PRESETS.realistic), climb = new Climb();
  world.add({ min: { x: -60, y: -1, z: -60 }, max: { x: 60, y: 0, z: 60 }, mat: 'concrete' });
  const seen = new CollisionWorld();
  act.world?.(world, seen);
  for (const b of world.boxes) seen.add(b);
  vm.fresh();
  const grasps = new Grasps(world), me = { alive: true, move, current: 0, weapons: [w], sprintEnd: 0, equipEnd: 0, adsT: 0, yaw: 0, gear: {} } as unknown as PlayerState;
  let yaw = 0, pitch = 0, adsT = 0, sprintEnd = -9, next = 0, shots = 0, eyeY = 1.62, trigger = false, land = 0;
  const pics: Shot[] = [], due = wanted ? [...wanted] : null, aspect = H / W;
  resize(W, H);
  camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
  camera.fov = FOV;
  camera.getProjectionMatrix(true);
  // half a second of standing still first, or the time the run up takes
  let before = 30;
  if (act.world && act.start) {
    const m = createMoveState({ x: 0, y: 0, z: -act.start }), flat = new CollisionWorld();
    flat.add({ min: { x: -60, y: -1, z: -60 }, max: { x: 60, y: 0, z: 60 }, mat: 'concrete' });
    for (before = 0; before < 600 && m.pos.z < 0; before++) stepMovement(m, { ...emptyInput(), fwd: 1, sprint: act.do(-1, def).sprint ?? false }, STEP, flat, def.moveSpeedMult);
  }
  for (let k = -before; k * STEP <= length + 1e-6; k++) {
    const t = k * STEP, now = T0 + t, d = k < 0 && !act.world ? {} : act.do(t, def), [ty, tp] = d.turn ?? [0, 0];
    // loading by the rules of the match
    if (d.cut) w.reloading = false;
    if (second && k === 0) {
      [id, ...parts] = second.split('+') as [string, ...string[]];
      const on = Object.fromEntries(parts.map((p) => [ATTACHMENTS[p]!.slot, p])) as Loadout, to = applyAttachments(WEAPONS[id]!, on), name = id;
      def = to;
      w = newWeapon(id, { [id]: on });
      swapped = now + stowTime(carried) + to.equipTime;
      vm.change(to, swapped - now, () => vm.setWeapon(name, on, to));
    }
    if (w.reloading) {
      workReload(w, now);
      if (now >= w.reloadEnd) {
        w.reloading = false;
        if (def.perShellReload && w.mag < def.magSize) beginReload(w, w.reloadEnd, w.way === 'empty' ? 'half' : 'next');
      }
    } else if (d.load && (w.lack || w.mag < def.magSize)) {
      beginReload(w, now);
      if (act.slips) fumble(w);
    }
    const input = { ...emptyInput(), fwd: d.fwd ?? 0, right: d.right ?? 0, sprint: !!d.sprint && !d.fire, ads: !!d.ads, jump: !!d.jump, crouch: !!d.crouch, prone: !!d.prone, yaw, pitch };
    adsT = Math.max(0, Math.min(1, adsT + (d.ads ? STEP / def.adsTime : -STEP / (def.adsTime * 0.8))));
    const ev = stepMovement(move, input, STEP, world, def.moveSpeedMult);
    if (ev & MoveEvent.Land) land = move.landSpeed;
    if (move.sprinting) sprintEnd = t;
    const auto = def.fireMode === 'auto';
    if (d.fire && t >= next && t - sprintEnd > def.sprintToFire && (auto || !trigger)) {
      next = t + fireInterval(def);
      w.mag = Math.max(0, w.mag - 1);
      vm.fire(w.mag);
      climb.shot(def.recoil, 1 - adsT * 0.15, 0.5 + 0.5 * Math.sin(shots++ * 2.4));
    }
    trigger = !!d.fire;
    const ride = climb.step(STEP, !!d.fire, tp * STEP, def.recoil.recovery);
    yaw += ty * STEP + ride.yaw;
    pitch += tp * STEP + ride.pitch;
    if (d.look !== undefined) pitch = d.look;
    const sy = Math.sin(yaw), cy = Math.cos(yaw), v = move.vel, right = v.x * cy - v.z * sy, ahead = v.x * sy + v.z * cy, rise = (move.pos.y + move.eye - eyeY) / STEP;
    eyeY = move.pos.y + move.eye;
    const mo = cam.update({ dt: STEP, fwd: ahead, right, onGround: move.onGround, sprinting: move.sprinting, crouched: move.stance === Stance.Crouch, prone: move.stance === Stance.Prone, sliding: move.stance === Stance.Slide, ads: adsT, land, bend: act.world ? grasps.nod(me, now, now) : 0 });
    land = 0;
    const eye = { x: move.pos.x + cy * mo.x, y: eyeY + mo.y, z: move.pos.z - sy * mo.x };
    camera.position.set(eye.x, eye.y, eye.z);
    camera.rotation.set(pitch + mo.pitch, yaw + mo.yaw, mo.roll);
    if (move.sprinting || move.ladder || move.mantle?.both) me.sprintEnd = now + (move.sprinting ? 0 : Math.max(0, RAISE - def.sprintToFire));
    vm.update({
      ads: adsT, sprinting: move.sprinting, onGround: move.onGround, stance: move.stance, load: w.reloading ? { way: w.way, ...reloadPhase(w, now), caught: w.slipTo > 0 && !w.loaded } : null, lack: w.lack, body: d.body, equip: swapped < 0 ? 0 : swapped - now, meleeT: d.melee ?? 0,
      turnYaw: ty * STEP, turnPitch: tp * STEP, pitch, vel: [right, rise, ahead], step: mo.step, swayScale: 1, blocked: d.wall ?? 0, mag: w.mag, dt: STEP, hold: d.hold ?? null, inspectT: d.inspect ?? 0, grasp: d.hold ? null : grasps.at(Object.assign(me, { adsT, yaw }), now, now, eye, STEP),
      tan: halfHeight(FOV, def.adsZoom, W, H),
    }, new Color3(0.5, 0.5, 0.5));
    // (everything is drawn as if the eye were at 0)
    camera.position.setAll(0);
    camera.rotation.setAll(0);
    camera.getViewMatrix(true);
    vm.root.computeWorldMatrix(true);
    if (k < 0 && !(due && due[0]! < 0)) continue;
    const pick = !due || (due.length > 0 && t >= due[0]! - 1e-6);
    if (!pick && !sink) continue;
    due?.shift();
    const zoom = (1 - (1 - def.adsZoom) * adsT * (1 - vm.loading)) * (move.sprinting ? 1.06 : 1), tx = Math.tan((FOV * zoom) / 2), mz = vm.muzzleWorld();
    const head = vm.motion.head, view = { yaw: yaw + mo.yaw + head.yaw, pitch: pitch + mo.pitch + head.pitch, roll: mo.roll + head.roll, ...eye, world: act.world ? seen : null };
    const shot: Shot = { px: args.includes('--path') ? new Uint8Array() : draw(tx, tx * aspect, view), t, muzzle: [mz.x / mz.z / tx, mz.y / mz.z / tx], line: [vm.line.yaw / DEG, vm.line.pitch / DEG] };
    if (sink) sink(shot);
    else pics.push(shot);
  }
  return pics;
}

// ---------------------------------------------------------------- drawing
const S = 2, w2 = W * S, h2 = H * S, depth = new Float32Array(w2 * h2), tone = new Uint8Array(w2 * h2 * 3), cache = new Map<string, { p: Float32Array | number[]; ix: ArrayLike<number> }>();
const isUnder = (m: Mesh): boolean => {
  for (let n = m.parent; n; n = n.parent) if (n === vm.root) return true;
  return false;
};
const LIGHT = new Vector3(-0.45, 0.75, -0.5).normalize();

function draw(tx: number, ty: number, v: { yaw: number; pitch: number; roll: number; x: number; y: number; z: number; world: CollisionWorld | null }): Uint8Array {
  depth.fill(0);
  // the world: a floor with a grid, the horizon, posts every ten metres
  const cr = Math.cos(v.roll), sr = Math.sin(v.roll), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch), cy = Math.cos(v.yaw), sy = Math.sin(v.yaw);
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
    const a0 = ((x + 0.5) / w2 * 2 - 1) * tx, b0 = (1 - (y + 0.5) / h2 * 2) * ty, a = a0 * cr - b0 * sr, b = a0 * sr + b0 * cr;
    const dy = b * cp - sp, dz0 = b * sp + cp, dx = a * cy + dz0 * sy, dz = -a * sy + dz0 * cy, i = (y * w2 + x) * 3;
    let g = 200 - 26 * Math.min(1, Math.abs(dy) * 1.6);
    if (dy < -1e-3) {
      const k = v.y / -dy, gx = v.x + dx * k, gz = v.z + dz * k, far = Math.hypot(gx - v.x, gz - v.z), wide = 0.02 + far * 0.004;
      const line = (q: number): boolean => Math.abs(q / 2 - Math.round(q / 2)) * 2 < wide;
      g = 150 - 30 * Math.min(1, far / 40) + (far < 45 && (line(gx) || line(gz)) ? -34 : 0);
    } else {
      const yaw = Math.atan2(dx, dz) / DEG, off = Math.abs(yaw / 15 - Math.round(yaw / 15)) * 15;
      if (dy < 0.16 && off < 0.5) g = 120;
    }
    // what stands there: a grid of ten centimetres on it
    const hit = v.world?.raycast(v, { x: dx / Math.hypot(dx, dy, dz), y: dy / Math.hypot(dx, dy, dz), z: dz / Math.hypot(dx, dy, dz) }, 40);
    if (hit && hit.point.y > 0.001) {
      const { point: q, normal: n } = hit, on = (u: number): boolean => Math.abs(u * 10 - Math.round(u * 10)) < 0.05 + hit.t * 0.02;
      g = (Math.abs(n.y) > 0.5 ? 178 : Math.abs(n.x) > 0.5 ? 118 : 142) - ((Math.abs(n.x) < 0.5 && on(q.x)) || (Math.abs(n.y) < 0.5 && on(q.y)) || (Math.abs(n.z) < 0.5 && on(q.z)) ? 24 : 0);
    }
    tone[i] = g * 0.96;
    tone[i + 1] = g;
    tone[i + 2] = g * 1.04;
  }
  const P = [new Vector3(), new Vector3(), new Vector3()] as const;
  for (const mesh of scene.meshes as Mesh[]) {
    if (!mesh.isEnabled() || mesh.renderingGroupId !== 1 || !mesh.getTotalVertices() || mesh.visibility < 0.02 || /sight(Pane|Clear)|^flash|laser/i.test(mesh.name) || !isUnder(mesh)) continue;
    const key = mesh.name;
    let c = cache.get(key);
    if (!c) cache.set(key, (c = { p: mesh.getVerticesData('position')!, ix: mesh.getIndices()! }));
    // a bandage grows, a compress is bent
    if (/^band_/.test(key)) c.ix = mesh.getIndices()!.slice(0, mesh.subMeshes[0]!.indexCount);
    if (/compress/.test(key)) c.p = mesh.getVerticesData('position')!;
    // hands and sleeves stand as their joints do
    if (mesh.skeleton) {
      mesh.skeleton.prepare(true);
      c = { p: mesh.getPositionData(true, false)!, ix: c.ix };
    }
    const m = mesh.computeWorldMatrix(true), n = c.p.length / 3, e = new Float32Array(n * 3), q = P[0];
    for (let i = 0; i < n; i++) {
      Vector3.TransformCoordinatesFromFloatsToRef(c.p[i * 3]!, c.p[i * 3 + 1]!, c.p[i * 3 + 2]!, m, q);
      e[i * 3] = q.x;
      e[i * 3 + 1] = q.y;
      e[i * 3 + 2] = q.z;
    }
    const base = /sleeve/i.test(mesh.name) ? [104, 112, 92] : /arm|hand/i.test(mesh.name) ? [196, 150, 122] : /^band|compress/.test(mesh.name) ? [206, 202, 190] : /mag/i.test(mesh.name) ? [92, 98, 88] : [84, 88, 94];
    for (let t = 0; t < c.ix.length; t += 3) {
      const A = c.ix[t]! * 3, B = c.ix[t + 1]! * 3, C = c.ix[t + 2]! * 3, az = e[A + 2]!, bz = e[B + 2]!, cz = e[C + 2]!;
      if (az < NEAR || bz < NEAR || cz < NEAR) continue;
      const ux = e[B]! - e[A]!, uy = e[B + 1]! - e[A + 1]!, uz = bz - az, wx = e[C]! - e[A]!, wy = e[C + 1]! - e[A + 1]!, wz = cz - az;
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      // whichever way it is wound, the side towards the eye is seen
      if (nx * e[A]! + ny * e[A + 1]! + nz * az > 0) { nx = -nx; ny = -ny; nz = -nz; }
      const lit = 0.34 + 0.78 * Math.max(0, nx * LIGHT.x + ny * LIGHT.y + nz * LIGHT.z) + 0.16 * (1 + nz);
      const X = (i: number, z: number): number => ((e[i]! / z / tx + 1) / 2) * w2 - 0.5, Y = (i: number, z: number): number => ((1 - e[i + 1]! / z / ty) / 2) * h2 - 0.5;
      const ax = X(A, az), ay = Y(A, az), bx = X(B, bz), by = Y(B, bz), cx = X(C, cz), cyy = Y(C, cz), area = (bx - ax) * (cyy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-9) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(w2 - 1, Math.floor(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cyy))), y1 = Math.min(h2 - 1, Math.floor(Math.max(ay, by, cyy)));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const u = ((bx - x) * (cyy - y) - (cx - x) * (by - y)) / area, o = ((cx - x) * (ay - y) - (ax - x) * (cyy - y)) / area, r = 1 - u - o;
        if (u < 0 || o < 0 || r < 0) continue;
        const z = u / az + o / bz + r / cz, i = y * w2 + x;
        if (z <= depth[i]!) continue;
        depth[i] = z;
        tone[i * 3] = Math.min(255, base[0]! * lit);
        tone[i * 3 + 1] = Math.min(255, base[1]! * lit);
        tone[i * 3 + 2] = Math.min(255, base[2]! * lit);
      }
    }
  }
  // the middle of the picture, where the shot goes
  const px = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = 0; k < 3; k++) {
    let sum = 0;
    for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) {
      const i = (y * S + b) * w2 + x * S + a;
      // a dark edge where something stands before something else
      const edge = depth[i]! > 0 && x > 0 && x < W - 1 && y > 0 && y < H - 1 && (depth[i]! > depth[i - 1]! * 1.06 || depth[i]! > depth[i - w2]! * 1.06 || depth[i]! > depth[i + 1]! * 1.06);
      sum += tone[i * 3 + k]! * (edge ? 0.45 : 1);
    }
    px[(y * W + x) * 3 + k] = sum / (S * S);
  }
  for (const [x, y] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) px.set([255, 60, 40], ((H / 2 + y!) * W + W / 2 + x!) * 3);
  return px;
}

// ---------------------------------------------------------------- what is done
const pulse = (t: number, a: number, b: number): boolean => t >= a && t < b, spread = (a: number, b: number, n: number): number[] => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
/** Medicine or a plate from the first moment until the weapon is up again; given up at `cut`. */
const use = (item: GearId, time: number, cut = 99): Action => ({ time: time + 0.45, at: spread(0, time + 0.3, 24), do: (t) => ({ hold: t < Math.min(cut, time + 0.25) ? { item, phase: 'use', t } : null }) });
/** A grenade: held until `go`, thrown, or put away. */
const nade = (item: GearId, go: number, away = false): Action => ({
  time: go + THROW_RECOVER + 0.3, at: spread(0, go + THROW_RECOVER + 0.1, 24),
  do: (t) => ({ hold: t < go ? { item, phase: 'ready', t } : !away && t - go < THROW_RECOVER ? { item, phase: 'throw', t: t - go } : null }),
});
/** Something `h` high and `deep` in the way, 0.6 m ahead as one jumps. */
const over = (h: number, deep: number, run: boolean, climb = false): Action => ({
  time: 1.5, at: spread(0, 0.3 + (h > 1.3 ? h * 0.42 : 0.35), 18), start: run ? 6 : 0,
  world: (w) => w.add({ min: { x: -3, y: 0, z: 0.75 }, max: { x: 3, y: h, z: 0.75 + deep }, mat: 'concrete', flags: climb ? BoxFlag.CLIMBABLE : 0 } as never),
  do: (t) => ({ fwd: run || t > 0 ? 1 : 0, sprint: run, jump: pulse(t, -0.001, 0.05), look: h > 1.3 && t < 0.25 ? -0.25 : 0 }),
});
/** A ladder on a wall four metres high, its foot 0.9 m ahead (as MapBuilder.ladder makes them). */
function rungs(w: CollisionWorld, seen: CollisionWorld): void {
  const b = new MapBuilder();
  b.box(-3, 0, 0, 3, 4, 5, 'concrete', 'concrete');
  b.ladder(0, 0, 0, 4, '+z');
  for (const x of b.boxes) if (x.noCollide) seen.add(x);
  for (const x of b.boxes) if (!x.noCollide) w.add(x);
  w.volumes.push(...b.volumes);
}
function rope(w: CollisionWorld): void {
  const b = new MapBuilder();
  b.zipline({ x: 0, y: 2.6, z: -1 }, { x: 0, y: 0.4, z: 40 });
  for (const x of b.boxes) if (!x.noCollide) w.add(x);
  w.volumes.push(...b.volumes);
}
const ACTIONS: Record<string, Action> = {
  drink: use('drink', MEDS.drink.time), pills: use('pills', MEDS.pills.time), firstaid: use('firstaid', MEDS.firstaid.time), medkit: use('medkit', MEDS.medkit.time), bandage: use('bandage', MEDS.bandage.time), plate: use('plate', PLATE.time),
  frag: nade('frag', 0.9), smoke: nade('smoke', 0.9), flash: nade('flash', 0.9), quick: nade('frag', 0.283), putaway: nade('frag', 0.6, true),
  dropdrink: use('drink', MEDS.drink.time, 0.6), dropplate: use('plate', PLATE.time, 0.8), dropband: use('bandage', MEDS.bandage.time, 0.8),
  idle: { time: 6, at: [0, 0.6, 1.2, 1.8, 2.4, 3, 3.6, 4.2], do: () => ({}) },
  /** A quick quarter turn to the right and a dead stop. */
  flick: { time: 1.2, at: [0, 0.04, 0.08, 0.14, 0.2, 0.26, 0.34, 0.45, 0.6, 0.8], do: (t) => ({ turn: [pulse(t, 0, 0.16) ? 9.8 : 0, 0] }) },
  /** Looking round at an easy pace: left, right, up. */
  look: { time: 2.4, at: [0, 0.2, 0.5, 0.8, 1, 1.3, 1.6, 1.9, 2.1, 2.4], do: (t) => ({ turn: [t < 0.8 ? -2.4 : t < 1.6 ? 2.4 : 0, pulse(t, 1.6, 2) ? -2 : 0] }) },
  strafe: { time: 1.6, at: [0, 0.05, 0.1, 0.18, 0.3, 0.5, 0.8, 0.85, 0.92, 1, 1.15, 1.4], do: (t) => ({ right: t < 0.8 ? 1 : 0 }) },
  walk: { time: 2, at: [0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1, 1.15, 1.3, 1.45, 1.6], do: (t) => ({ fwd: t < 1.7 ? 1 : 0 }) },
  run: { time: 2.6, at: [0, 0.08, 0.16, 0.24, 0.32, 0.45, 0.6, 0.75, 0.9, 1.05, 1.2, 1.62, 1.66, 1.72, 1.8, 2], do: (t) => ({ fwd: t < 1.6 ? 1 : 0, sprint: t < 1.6 }) },
  jump: { time: 1.6, at: [0, 0.05, 0.12, 0.25, 0.4, 0.55, 0.66, 0.7, 0.74, 0.8, 0.9, 1.1], do: (t) => ({ jump: pulse(t, 0, 0.05) }) },
  crouch: { time: 1.6, at: [0, 0.05, 0.1, 0.2, 0.35, 0.6, 0.8, 0.85, 0.9, 1, 1.15, 1.4], do: (t) => ({ crouch: t < 0.8 }) },
  aim: { time: 1.6, at: [0, 0.05, 0.1, 0.15, 0.2, 0.28, 0.4, 0.8, 0.85, 0.9, 0.95, 1.05, 1.2], do: (t) => ({ ads: t < 0.8 }) },
  aimed: { time: 6, at: [0.6, 1.2, 1.8, 2.4, 3, 3.6, 4.2, 5], do: () => ({ ads: true }) },
  shot: { time: 1, at: [0.03, 0.05, 0.067, 0.084, 0.1, 0.13, 0.17, 0.25, 0.4, 0.7], do: (t) => ({ fire: pulse(t, 0.045, 0.06) }) },
  burst: { time: 1.4, at: [0, 0.03, 0.07, 0.12, 0.2, 0.3, 0.4, 0.55, 0.7, 0.75, 0.82, 0.95, 1.2], do: (t) => ({ fire: t < 0.7 }) },
  aimshot: { time: 1.4, at: [0.5, 0.517, 0.534, 0.567, 0.6, 0.65, 0.7, 0.8, 0.95, 1.2], do: (t) => ({ ads: true, fire: pulse(t, 0.5, 0.52) }) },
  aimburst: { time: 2, at: [0.5, 0.53, 0.57, 0.62, 0.7, 0.8, 0.9, 1.05, 1.2, 1.25, 1.35, 1.5, 1.8], do: (t) => ({ ads: true, fire: pulse(t, 0.5, 1.2) }) },
  aimwalk: { time: 2.4, at: [0.5, 0.65, 0.8, 0.95, 1.1, 1.25, 1.4, 1.55, 1.7, 1.85, 2], do: (t) => ({ ads: true, fwd: t > 0.4 ? 1 : 0 }) },
  aimflick: { time: 1.6, at: [0.5, 0.54, 0.58, 0.64, 0.7, 0.76, 0.84, 0.95, 1.1, 1.3], do: (t) => ({ ads: true, turn: [pulse(t, 0.5, 0.66) ? 4 : 0, 0] }) },
  wall: { time: 1.4, at: [0, 0.1, 0.2, 0.35, 0.6, 0.75, 0.85, 1, 1.3], do: (t) => ({ wall: t < 0.7 ? 0.8 : 0 }) },
  updown: { time: 2, at: [0, 1, 2], do: (t) => ({ look: t < 0.7 ? -1.1 : t < 1.4 ? 0 : 1.1 }) },
  /** Loading by the rules: with rounds left, from empty, with a magazine that misses its well, cut short half way and gone on with; and what the hands do after a shot. */
  reload: { time: (d) => reloadLength(d, 'half') + 0.35, at: (d) => spread(0, reloadLength(d, 'half') + 0.2, 18), do: (t) => ({ load: t < 0.02 }), mag: 0.6 },
  empty: { time: (d) => reloadLength(d, 'empty') + (d.perShellReload ? 1.6 : 0.35), at: (d) => spread(0, reloadLength(d, 'empty') + (d.perShellReload ? 1.4 : 0.2), 24), do: (t) => ({ load: t < 0.02 }), mag: 0 },
  shells: { time: 2.4, at: () => spread(0, 2.1, 24), do: (t) => ({ load: t < 0.02 }), mag: 0.6 },
  fumble: { time: (d) => reloadLength(d, 'half') + 0.9, at: (d) => spread(d.beats.half.fetch * d.reloadTime, reloadLength(d, 'half') + 0.6, 18), do: (t) => ({ load: t < 0.02 }), mag: 0.6, slips: true },
  cut: { time: 3, at: () => spread(0, 2.6, 24), do: (t, d) => ({ load: t < 0.02 || (t > d.reloadTime * 0.55 && t < d.reloadTime * 0.55 + 0.02), cut: pulse(t, d.reloadTime * 0.3, d.reloadTime * 0.3 + 0.02) }), mag: 0.6 },
  cycle: { time: 1.4, at: () => spread(0.03, 1.2, 18), do: (t) => ({ fire: pulse(t, 0, 0.03) }) },
  last: { time: 1.4, at: () => spread(0.03, 1.2, 18), do: (t) => ({ fire: pulse(t, 0, 0.03) }), mag: 0.001 },
  /** The same with the sights at the eye: down to load and back up in time. */
  aimreload: { time: (d) => reloadLength(d, 'half') + 0.7, at: (d) => spread(0.35, reloadLength(d, 'half') + 0.6, 18), do: (t) => ({ ads: true, load: pulse(t, 0.4, 0.42) }), mag: 0.6 },
  aimcycle: { time: 2, at: () => spread(0.55, 1.8, 18), do: (t) => ({ ads: true, fire: pulse(t, 0.6, 0.62) }) },
  /** The way of the sights (--path) for somebody out of breath, under fire, frozen, all of it. */
  aimwinded: { time: 6, at: [1, 2, 3, 4, 5], do: () => ({ ads: true, body: { effort: 1, stress: 0, cold: 0 } }) },
  aimshaken: { time: 6, at: [1, 2, 3, 4, 5], do: () => ({ ads: true, body: { effort: 0, stress: 1, cold: 0 } }) },
  aimcold: { time: 6, at: [1, 2, 3, 4, 5], do: () => ({ ads: true, body: { effort: 0, stress: 0, cold: 0.8 } }) },
  aimspent: { time: 6, at: [1, 2, 3, 4, 5], do: () => ({ ads: true, body: { effort: 1, stress: 1, cold: 0.8 } }) },
  /** From one weapon to the other (kv7>p9), and with the sights wanted all the time. */
  swap: { time: 1, at: spread(0, 0.62, 18), do: () => ({}) },
  inspect: { time: 3.8, at: spread(0, 3.6, 18), do: (t) => ({ inspect: Math.max(1e-6, t) }) },
  aimswap: { time: 1.4, at: spread(0, 0.9, 18), do: () => ({ ads: true }) },
  /** Over a wall one metre high at a run, over a knee-high one, up a crate, up walls as high as a head and higher, up a container; a ladder up, over its top; down one; a rope. */
  vault: over(1, 0.3, true), vaultlow: over(0.6, 0.3, true), vaulthigh: over(1.3, 0.3, false), step: over(0.6, 4, false), crate: over(1.05, 4, false), climb: over(1.7, 4, false), climbhigh: over(2.15, 4, false), climbtop: over(3.1, 4, false, true),
  ladder: { time: 3, at: spread(0.1, 2.6, 24), start: 0.9, world: rungs, do: (t) => ({ fwd: t > 0 ? 1 : 0, look: t < 1.4 ? -0.25 : 0 }) },
  /** Down on the ground and up again; along it; and a slide out of a run. */
  prone: { time: 2, at: [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.8, 1, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3, 1.35, 1.4, 1.5, 1.6, 1.8], do: (t) => ({ prone: t < 1 }) },
  crawl: { time: 4, at: spread(1.4, 2.6, 18), do: (t) => ({ prone: true, fwd: t > 0.6 && t < 3 ? 1 : 0 }) },
  aimcrawl: { time: 4, at: spread(1.4, 2.6, 18), do: (t) => ({ prone: true, ads: true, fwd: t > 0.6 && t < 3 ? 1 : 0 }) },
  slide: { time: 2.4, at: spread(0.75, 2.1, 24), do: (t) => ({ fwd: t < 1.6 ? 1 : 0, sprint: t < 0.8, crouch: t > 0.8 && t < 1.7 }) },
  zip: { time: 1.6, at: spread(0, 1.2, 12), world: (w) => rope(w), do: (t) => ({ jump: pulse(t, 0, 0.03), look: t < 0.7 ? 0 : -0.8 }) },
  melee: { time: 0.8, at: [0, 0.05, 0.1, 0.16, 0.22, 0.3, 0.4, 0.5], do: (t) => ({ melee: t < 0.45 ? t / 0.45 : 0 }) },
};

// ---------------------------------------------------------------- the sheet
const rows: { label: string; shots: Shot[] }[] = [];
for (const act of acts.split(',')) for (const gun of guns.split(',')) {
  const a = ACTIONS[act];
  if (!a) throw new Error(`${act}? one of ${Object.keys(ACTIONS).join(' ')}`);
  if (args.includes('--all')) {
    const dir = `${opt('all', '.')}/${gun}-${act}`;
    mkdirSync(dir, { recursive: true });
    const list: Shot[] = [];
    play(gun, a, null, (s) => list.push({ ...s, px: s.px.slice() }));
    await Promise.all(list.map((s, i) => sharp(Buffer.from(s.px), { raw: { width: W, height: H, channels: 3 } }).png().toFile(`${dir}/${String(i).padStart(4, '0')}.png`)));
    console.log(`${dir}: ${list.length} pictures`);
    continue;
  }
  rows.push({ label: `${gun} ${act}`, shots: play(gun, a, args.includes('--path') ? null : times.length ? times : typeof a.at === 'function' ? a.at(applyAttachments(WEAPONS[gun.split('+')[0]!]!, {})) : a.at) });
}
const text = (s: string, size = 12): string => `<text x="4" y="${size + 1}" font-family="sans-serif" font-size="${size}" fill="#fff" stroke="#000" stroke-width="2.4" paint-order="stroke">${s}</text>`;
if (args.includes('--path')) {
  // where the muzzle goes on the picture, and where the sights point, drawn from blue (first) to red (last)
  const cols = Number(opt('cols', '4')), size = 300, cells = rows.map((r) => {
    const aimed = r.label.includes('aim'), pts = r.shots.map((s) => (aimed ? s.line : s.muzzle)), k = aimed ? 1 / 0.6 : 1 / 0.16;
    const mx = aimed ? 0 : pts[0]![0], my = aimed ? 0 : pts[0]![1], at = (p: [number, number]): string => `${(size / 2 + (p[0] - mx) * k * size / 2).toFixed(1)},${(size / 2 - (aimed ? -1 : 1) * (p[1] - my) * k * size / 2).toFixed(1)}`;
    const line = pts.slice(1).map((p, i) => `<polyline points="${at(pts[i]!)} ${at(p)}" stroke="hsl(${240 - (240 * i) / pts.length},90%,45%)" fill="none" stroke-width="2"/>`).join('');
    const reach = Math.max(...pts.map((p) => Math.hypot(p[0] - mx, p[1] - my)));
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" fill="#f4f4f2"/><path d="M${size / 2} 0V${size}M0 ${size / 2}H${size}" stroke="#ccc"/>${line}${text(`${r.label}  ${aimed ? `${reach.toFixed(2)}°` : `${(reach * 50).toFixed(1)} % of the width`}`)}</svg>`;
  });
  const n = Math.ceil(cells.length / cols);
  await sharp({ create: { width: cols * size, height: n * size, channels: 3, background: '#888' } }).composite(cells.map((c, i) => ({ input: Buffer.from(c), left: (i % cols) * size, top: Math.floor(i / cols) * size }))).jpeg({ quality: 88 }).toFile(out);
} else if (rows.length) {
  // one picture each: side by side
  const flow = rows.every((r) => r.shots.length === 1) ? rows.map((r) => ({ ...r.shots[0]!, label: r.label })) : null;
  const cols = Number(opt('cols', String(flow ? 3 : Math.max(...rows.map((r) => r.shots.length))))), lines = rows.map((r) => (flow ? 1 / cols : Math.ceil(r.shots.length / cols))), n = Math.ceil(lines.reduce((a, b) => a + b, 0) - 1e-6);
  const parts: sharp.OverlayOptions[] = [];
  let y = 0;
  rows.forEach((r, ri) => {
    r.shots.forEach((s, i) => {
      const left = (flow ? ri % cols : i % cols) * W, top = (flow ? Math.floor(ri / cols) : y + Math.floor(i / cols)) * H;
      parts.push({ input: Buffer.from(s.px), raw: { width: W, height: H, channels: 3 }, left, top });
      parts.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${text(`${i === 0 ? r.label + '  ' : ''}${s.t.toFixed(2)}`)}</svg>`), left, top });
    });
    y += lines[ri]!;
  });
  await sharp({ create: { width: cols * W, height: n * H, channels: 3, background: '#444' } }).composite(parts).jpeg({ quality: 86 }).toFile(out);
}
process.exit(0);
