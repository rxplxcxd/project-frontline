/**
 * What one sees of Night Watch besides the people (rules: game-core/horde.ts): boards in the openings, doors that are nailed up, machines,
 * bench, generator, chest and the weapons on the walls; and the infected themselves, each moved by what it does (crowd.ts).
 * The models are found ones (blender/generators/night_found.py).
 */
import { Color3, Color4, Constants, InstancedMesh, Mesh, MeshBuilder, Quaternion, StandardMaterial, Texture, DynamicTexture, TransformNode, Vector3, type Scene } from '../babylon';
import { NIGHT, type Horde, type Infected, type PerkId, type Vec3 } from '@frontline/game-core';
import { tintCopies, type BakedPart, type Templates } from '../assets';
import type { MaterialLibrary } from '../materials';
import type { ContactShade } from '../contactShade';
import { STRIDE, Walker, type Clip, type Crowd } from '../crowd';

export const PERK_COLOUR: Record<PerkId, string> = { ballast: '#ff6a3d', sea_legs: '#5fd2ff', second_watch: '#7dff9a', union_card: '#ffc14d', tapetum: '#c58bff', cold_blood: '#8fb4ff' };
/** A dead one lies so long, then the ground takes it (s). */
const LIES = 7, GOES = 1.6;
/** From here on nobody draws them any more (m): the fog and the dark have them. */
const FAR = 95;

interface Board {
  node: TransformNode;
  parts: InstancedMesh[];
  /** Where it is nailed to. */
  home: Vector3;
  turn: Quaternion;
  /** 0 off … 1 on; while it falls: speed and spin. */
  on: boolean;
  t: number;
  fall: { v: Vector3; w: Vector3; t: number } | null;
}
interface Seen {
  w: Walker;
  /** Where it was in the last picture, and how fast it goes. */
  x: number; y: number; z: number; yaw: number;
  speed: number;
  dead: number;
  fell: Clip;
  size: number;
  hit: number;
  i: Infected;
}

const soft = (dt: number, k: number): number => 1 - Math.exp(-dt * k);

export class NightView {
  private readonly root: TransformNode;
  private readonly boards: Board[][] = [];
  private readonly doors: { node: TransformNode; open: number; boards: Board[]; sheet: Mesh }[] = [];
  private readonly lamps: { mat: StandardMaterial; id: PerkId }[] = [];
  private readonly chests: { lid: TransformNode; node: TransformNode; gun: TransformNode; shown: string; up: number }[] = [];
  private readonly bolts: TransformNode[] = [];
  private readonly owned: { dispose(): void }[] = [];
  private readonly beam: Mesh;
  private readonly rotor: { node: TransformNode; k: number } | null = null;
  readonly seen = new Map<number, Seen>();
  readonly sources: Mesh[];
  /** Dust and splinters where wood breaks, and a breath of soil where one comes up. */
  chips: (at: Vector3, n: Vector3) => void = () => {};
  /** Where one stands on, for a dead body's feet. */
  floor: (x: number, y: number, z: number) => number | null = () => null;
  light: (p: Vector3) => Color3 = () => Color3.White();
  private clock = 0;

  constructor(private readonly scene: Scene, private readonly tpl: Templates, mats: MaterialLibrary, private readonly crowd: Crowd, private readonly horde: Horde) {
    this.root = new TransformNode('night', scene);
    const used = new Set<Mesh>(), d = horde.def;
    const copies = (parts: readonly BakedPart[] | undefined, parent: TransformNode): InstancedMesh[] =>
      (parts ?? []).map((p) => {
        used.add(tintCopies(p.mesh));
        const c = p.mesh.createInstance('night_part');
        c.parent = parent;
        c.isPickable = false;
        c.position.setAll(0);
        c.instancedBuffers.color = new Color4(1, 1, 1, 1);
        return c;
      });
    const stand = (name: string, at: Vec3, yaw: number): TransformNode => {
      const n = new TransformNode(name, scene);
      n.parent = this.root;
      n.position.set(at.x, at.y, at.z);
      n.rotation.y = yaw;
      copies(tpl.props.get(name), n);
      return n;
    };
    const board = (k: number, at: Vector3, yaw: number, wide: number, tilt: number, out: boolean): Board => {
      const node = new TransformNode('night_board', scene);
      node.parent = this.root;
      const parts = copies(tpl.props.get(`n_board${k % 3}`), node), turn = Quaternion.RotationYawPitchRoll(yaw, 0, tilt);
      node.scaling.set(wide, 1.15 + ((k * 7) % 5) * 0.06, 1);
      node.position.copyFrom(at);
      node.rotationQuaternion = turn.clone();
      return { node, parts, home: at.clone(), turn, on: out, t: 1, fall: null };
    };
    // every opening: five rows, a wide one with two planks to each row
    horde.openings.forEach((o, n) => {
      const q = o.def, rows: Board[] = [], fx = Math.sin(q.yaw), fz = Math.cos(q.yaw), ax = Math.cos(q.yaw), az = -Math.sin(q.yaw), two = q.w > 2.4, low = Math.max(0.12, q.sill);
      for (let r = 0; r < NIGHT.boards; r++) {
        const y = q.at.y + low + ((r + 0.5) / NIGHT.boards) * (q.top - low), list = two ? [-1, 1] : [0];
        for (const s of list) {
          const j = ((n * 5 + r * 3 + s) * 0.618) % 1, off = s * q.w * 0.24 + (j - 0.5) * 0.12, back = 0.1 + (s > 0 ? 0.035 : 0) + (r % 2) * 0.004;
          rows.push(board(n + r + (s > 0 ? 1 : 0), new Vector3(q.at.x + ax * off - fx * back, y + (j - 0.5) * 0.05, q.at.z + az * off - fz * back), q.yaw, two ? q.w * 0.56 : q.w + 0.36, (j - 0.5) * 0.16, true));
        }
      }
      this.boards.push(rows);
    });
    // what is shut: sheets of corrugated iron, on doors one can buy with planks across
    const vis = ['corrugated', 'metal_panel', 'steel_dark'].find((v) => mats.has(v)), iron = vis ? mats.get(vis) : null;
    const sheet = (at: Vec3, yaw: number, w: number, h: number, parent: TransformNode): Mesh => {
      const m = MeshBuilder.CreateBox('night_sheet', { width: w, height: h, depth: 0.05, wrap: true, faceUV: undefined }, scene), uv = m.getVerticesData('uv')!;
      for (let i = 0; i < uv.length; i += 2) (uv[i] = uv[i]! * (w / 2.7)), (uv[i + 1] = uv[i + 1]! * (h / 2.7));
      m.setVerticesData('uv', uv);
      m.material = iron;
      m.parent = parent;
      m.position.set(at.x, at.y + h / 2, at.z);
      m.rotation.y = yaw;
      m.isPickable = false;
      m.receiveShadows = true;
      return m;
    };
    for (const s of d.shut) sheet(s.at, s.yaw, s.w, s.h, this.root).freezeWorldMatrix();
    horde.doors.forEach(({ def: q }, n) => {
      const node = new TransformNode('night_door', scene);
      node.parent = this.root;
      const list: Board[] = [], fx = Math.sin(q.yaw), fz = Math.cos(q.yaw);
      for (const side of [-1, 1]) for (const [i, [y, tilt]] of ([[0.5, 0.05], [1.05, -0.62], [1.25, 0.58], [2.05, -0.04]] as const).entries()) {
        list.push(board(n + i, new Vector3(q.at.x + fx * side * (0.09 + i * 0.012), q.at.y + y, q.at.z + fz * side * (0.09 + i * 0.012)), q.yaw, i === 1 || i === 2 ? q.w * 1.15 : q.w + 0.3, tilt, true));
      }
      this.doors.push({ node, open: 0, boards: list, sheet: sheet(q.at, q.yaw, q.w, q.h, node) });
    });
    // machines: dead until the power is on, then a lamp over each in its own colour
    for (const p of d.perks) {
      stand('n_perk', p.at, p.yaw + Math.PI);
      const m = new StandardMaterial('night_lamp', scene), l = MeshBuilder.CreateBox('night_lamp', { width: 0.5, height: 0.07, depth: 0.05 }, scene);
      m.disableLighting = true;
      m.emissiveColor = new Color3(0.02, 0.02, 0.02);
      l.material = m;
      l.parent = this.root;
      l.position.set(p.at.x - Math.sin(p.yaw) * 0.27, p.at.y + 1.9, p.at.z - Math.cos(p.yaw) * 0.27);
      l.rotation.y = p.yaw;
      l.isPickable = false;
      this.owned.push(m);
      this.lamps.push({ mat: m, id: p.id });
    }
    stand('n_bench', d.bench.at, d.bench.yaw + Math.PI);
    stand('n_kit', d.kit.at, d.kit.yaw + Math.PI);
    const gen = stand('n_power', d.power.at, d.power.yaw + Math.PI);
    this.rotor = { node: gen, k: 0 };
    for (const c of d.crates) {
      const node = stand('n_chest', c.at, c.yaw + Math.PI), lid = new TransformNode('n_lid', scene), gun = new TransformNode('night_gun', scene);
      lid.parent = gun.parent = node;
      lid.position.set(0, 0.62, -0.33);
      copies(tpl.props.get('n_lid'), lid);
      this.chests.push({ node, lid, gun, shown: '', up: 0 });
    }
    // weapons on the wall: on their side, muzzle to the left
    for (const g of d.guns) {
      const n = new TransformNode('night_gun', scene);
      n.parent = this.root;
      n.position.set(g.at.x, g.at.y + 1.5, g.at.z);
      n.rotation.y = g.yaw + Math.PI / 2;
      this.gun(g.id, n, copies);
      for (const s of [-1, 1]) {
        const b = MeshBuilder.CreateCylinder('night_hook', { diameter: 0.02, height: 0.16, tessellation: 6 }, scene);
        b.material = iron;
        b.parent = this.root;
        b.rotation.set(Math.PI / 2, g.yaw, 0);
        b.rotation.y = g.yaw;
        b.position.set(n.position.x + Math.cos(g.yaw) * s * 0.12 + Math.sin(g.yaw) * 0.04, n.position.y - 0.05, n.position.z - Math.sin(g.yaw) * s * 0.12 + Math.cos(g.yaw) * 0.04);
        b.isPickable = false;
        this.bolts.push(b);
      }
    }
    // over the chest that is in use stands a shaft of light, seen across the yard
    const tex = new DynamicTexture('night_beam', { width: 32, height: 64 }, scene, false), g = tex.getContext() as CanvasRenderingContext2D, img = g.createImageData(32, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 32; x++) {
      const u = Math.abs(x - 15.5) / 16, v = y / 63;
      img.data.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - u * u) ** 2 * v * v * 0.55)], (y * 32 + x) * 4);
    }
    g.putImageData(img, 0, 0);
    tex.hasAlpha = true;
    tex.update();
    const bm = new StandardMaterial('night_beam', scene);
    Object.assign(bm, { disableLighting: true, disableDepthWrite: true, opacityTexture: tex as Texture, backFaceCulling: false, alphaMode: Constants.ALPHA_ADD });
    bm.emissiveColor = new Color3(0.55, 0.8, 1).scale(0.7);
    this.beam = MeshBuilder.CreatePlane('night_beam', { width: 0.9, height: 7 }, scene);
    this.beam.material = bm;
    this.beam.parent = this.root;
    this.beam.billboardMode = Mesh.BILLBOARDMODE_Y;
    this.beam.isPickable = false;
    this.owned.push(bm, tex);
    this.sources = [...used, ...crowd.sources, this.beam, ...this.root.getChildMeshes(false).filter((m): m is Mesh => m instanceof Mesh && !m.isAnInstance && m !== this.beam)];
    this.copies = copies;
    for (const n of this.root.getDescendants(false)) if (n instanceof TransformNode) n.computeWorldMatrix(true);
  }
  private readonly copies: (parts: readonly BakedPart[] | undefined, parent: TransformNode) => InstancedMesh[];

  private gun(id: string, n: TransformNode, copies: (p: readonly BakedPart[] | undefined, n: TransformNode) => InstancedMesh[]): void {
    const t = this.tpl.weapons.get(id);
    if (t) copies([...t.body, ...t.bolt, ...t.trigger, ...t.charge, ...t.barrel, ...t.tip, ...t.mag, ...t.irons], n);
  }

  /** A board comes off: it flies into the room (`push`), or down when somebody opened a door. */
  private drop(b: Board, dir: Vector3): void {
    b.on = false;
    const r = () => Math.random() - 0.5;
    b.fall = { v: dir.scale(1.6 + Math.random()).addInPlaceFromFloats(r(), 0.8 + Math.random(), r()), w: new Vector3(r() * 7, r() * 4, r() * 9), t: 0 };
  }

  private moveBoard(b: Board, want: boolean, dt: number, dir: Vector3): void {
    if (want && !b.on) {
      b.on = true;
      b.t = 0;
      b.fall = null;
      b.node.setEnabled(true);
    } else if (!want && b.on) this.drop(b, dir);
    if (b.fall) {
      const f = b.fall;
      f.t += dt;
      f.v.y -= 9.8 * dt;
      b.node.position.addInPlace(f.v.scale(dt));
      const g = this.floor(b.node.position.x, b.home.y, b.node.position.z) ?? b.home.y - 2;
      if (b.node.position.y < g + 0.03) {
        b.node.position.y = g + 0.03;
        f.v.set(f.v.x * 0.4, Math.abs(f.v.y) > 1 ? -f.v.y * 0.25 : 0, f.v.z * 0.4);
        f.w.scaleInPlace(0.35);
        // it comes to lie flat
        const e = b.node.rotationQuaternion!.toEulerAngles();
        Quaternion.SlerpToRef(b.node.rotationQuaternion!, Quaternion.RotationYawPitchRoll(e.y, Math.PI / 2, 0), soft(dt, 12), b.node.rotationQuaternion!);
      } else b.node.rotationQuaternion!.multiplyInPlace(Quaternion.RotationYawPitchRoll(f.w.y * dt, f.w.x * dt, f.w.z * dt));
      if (f.t > 9) b.node.position.y -= dt * 0.1;
      if (f.t > 10.5) (b.fall = null), b.node.setEnabled(false);
    } else if (b.on && b.t < 1) {
      // put up from inside, straightened, hit
      b.t = Math.min(1, b.t + dt / 0.3);
      const k = 1 - (1 - b.t) ** 3;
      b.node.position.copyFrom(b.home).subtractInPlace(dir.scale(-(1 - k) * 0.5)).addInPlaceFromFloats(0, -(1 - k) * 0.35, 0);
      Quaternion.SlerpToRef(b.turn.multiply(Quaternion.RotationYawPitchRoll(0, 0.5, 0.3)), b.turn, k, b.node.rotationQuaternion!);
    }
  }

  /** `pos` gives where one of them is between two steps of the simulation. */
  update(dt: number, now: number, eye: Vector3, pos: (i: Infected) => Vec3, contact: ContactShade | null): void {
    this.clock += dt;
    const h = this.horde;
    h.openings.forEach((o, n) => {
      const list = this.boards[n]!, each = list.length / NIGHT.boards, dir = new Vector3(-Math.sin(o.def.yaw), 0, -Math.cos(o.def.yaw));
      list.forEach((b, k) => {
        const row = Math.floor(k / each), want = row < o.boards;
        if (!want && b.on) this.chips(b.home, dir);
        this.moveBoard(b, want, dt, dir);
        // the uppermost one shakes while somebody tears at it
        if (b.on && b.t >= 1 && row === o.boards - 1 && o.busy > 0) {
          const s = Math.sin(this.clock * 31 + n) * 0.5 + Math.sin(this.clock * 47) * 0.5;
          Quaternion.RotationYawPitchRollToRef(o.def.yaw, s * 0.05 * (0.4 + o.work), b.turn.toEulerAngles().z + s * 0.025, b.node.rotationQuaternion!);
        }
      });
    });
    h.doors.forEach((q, n) => {
      const d = this.doors[n]!;
      if (q.open && d.open < 1) {
        const was = d.open;
        d.open = Math.min(1, d.open + dt / 0.9);
        if (!was) d.boards.forEach((b) => this.chips(b.home, Vector3.Up()));
        // the sheet falls outwards
        const k = d.open * d.open;
        d.sheet.setPivotPoint(new Vector3(0, -q.def.h / 2, 0));
        d.sheet.rotation.x = k * 1.5;
        if (d.open >= 1) d.sheet.setEnabled(false);
      }
      for (const b of d.boards) this.moveBoard(b, !q.open, dt, new Vector3(Math.sin(q.def.yaw), 0, Math.cos(q.def.yaw)));
    });
    for (const l of this.lamps) {
      const c = Color3.FromHexString(PERK_COLOUR[l.id]), k = h.power ? 0.9 + 0.1 * Math.sin(this.clock * 9 + l.id.length) : 0.02;
      l.mat.emissiveColor.copyFrom(c.scaleInPlace(k));
    }
    if (h.power && this.rotor) {
      // the engine shakes on its rubber feet
      this.rotor.k = Math.min(1, this.rotor.k + dt / 2);
      this.rotor.node.position.y = h.def.power.at.y + Math.sin(this.clock * 88) * 0.0016 * this.rotor.k;
    }
    const c = h.crate, at = this.chests[c.at]!.node.position;
    this.beam.position.set(at.x, at.y + 4, at.z);
    this.chests.forEach((x, n) => {
      const spin = n === c.at && c.spun >= 0, up = spin ? 1 : 0;
      x.up += (up - x.up) * soft(dt, spin ? 5 : 7);
      x.lid.rotation.x = -1.75 * x.up;
      const turning = spin && now < c.ready, guns = [...this.tpl.weapons.keys()].filter((g) => g !== 'knife'), id = !spin ? '' : turning ? guns[Math.floor(this.clock * (4 + 8 * Math.min(1, (c.ready - now) / 2.5))) % guns.length]! : c.gun;
      if (id !== x.shown) {
        for (const m of [...x.gun.getChildMeshes(false)]) m.dispose();
        x.shown = id;
        if (id) this.gun(id, x.gun, this.copies);
      }
      x.gun.position.set(0, 0.45 + 0.65 * x.up + Math.sin(this.clock * 2) * 0.02, 0);
      x.gun.rotation.y = Math.PI / 2;
    });
    this.people(dt, now, eye, pos, contact);
  }

  // ---------------------------------------------------------------- the infected
  private born(i: Infected): Seen {
    const all = this.crowd.bodies, k = i.kind === 'hull' ? all.findIndex((b) => b.id === 'guard') : i.kind === 'swollen' ? all.findIndex((b) => b.id === 'hazmat') : i.kind === 'bell' ? all.findIndex((b) => b.id === 'docker') : i.look % all.length;
    const r = ((i.n * 0.618) % 1);
    const w = new Walker(Math.max(0, k), 0.72 + 0.4 * r, r * 6), p = i.move.pos;
    w.t = r * 3;
    return { w, x: p.x, y: p.y, z: p.z, yaw: i.yaw, speed: 0, dead: -1, fell: 'sink', size: (i.kind === 'hull' ? 1.1 : i.kind === 'swollen' ? 1.06 : 1) * (0.96 + 0.07 * ((i.n * 0.37) % 1)), hit: 0, i };
  }
  private gait(i: Infected, v: number): Clip {
    if (i.kind === 'crawler') return 'crawl';
    if (v < 0.25) return i.n % 2 ? 'sway' : 'idle';
    if (v < 2.3) return (['walk', 'limp', 'drag'] as const)[i.n % 3]!;
    if (v < 4.2) return i.n % 4 ? 'stagger' : 'run';
    return i.n % 3 ? 'run' : 'dash';
  }
  /** One was hit: it bleeds there from then on. */
  hurt(n: number, part: number): void {
    const s = this.seen.get(n);
    if (s) (s.w.blood = Math.min(0.55, s.w.blood + 0.08 + Math.min(1, part) * 0.3)), (s.hit = 1);
  }
  /** One is down for good. `push`: how hard it was thrown, `ahead`: from in front. */
  down(n: number, ahead: boolean, hard: boolean): void {
    const s = this.seen.get(n);
    if (!s) return;
    s.dead = 0;
    s.fell = s.i.kind === 'crawler' ? 'crawl' : hard ? (ahead ? 'back' : 'front') : (['sink', 'back', 'front', 'sink'] as const)[n % 4]!;
    s.w.blood = Math.max(s.w.blood, 0.35);
    s.w.play(s.fell, this.crowd, 0.12);
  }

  private people(dt: number, now: number, eye: Vector3, pos: (i: Infected) => Vec3, contact: ContactShade | null): void {
    const { crowd, horde: h } = this;
    crowd.begin();
    for (const i of h.all) if (!this.seen.has(i.n) && i.hp > 0) this.seen.set(i.n, this.born(i));
    const alive = new Set(h.all.map((i) => i.n));
    for (const [n, s] of this.seen) {
      const { i, w } = s;
      if (s.dead < 0 && !alive.has(n)) {
        // gone without a word (put back elsewhere, the end of a watch)
        this.seen.delete(n);
        continue;
      }
      let lift = 0, tilt = 0, rate = 1;
      if (s.dead >= 0) {
        s.dead += dt;
        if (s.dead > LIES + GOES) {
          this.seen.delete(n);
          continue;
        }
        const g = this.floor(s.x, s.y, s.z);
        if (g !== null && s.fell !== 'crawl') s.y += (g - s.y) * soft(dt, 9);
        if (s.dead > LIES) lift = -0.55 * ((s.dead - LIES) / GOES);
        // it dies faster than the actor did
        rate = s.fell === 'sink' ? 1.9 : s.fell === 'crawl' ? 0 : 1.15;
      } else {
        const p = pos(i), v = Math.hypot(p.x - s.x, p.z - s.z) / Math.max(dt, 1e-3), t = now - i.since;
        if (v < 14) s.speed += (v - s.speed) * soft(dt, 10);
        s.x = p.x;
        s.y = p.y;
        s.z = p.z;
        s.yaw += Math.atan2(Math.sin(i.yaw - s.yaw), Math.cos(i.yaw - s.yaw)) * soft(dt, 14);
        switch (i.state) {
          case 'rise': {
            // out of the ground: the fall backwards in time
            const k = Math.min(1, t / NIGHT.rise), len = crowd.length('sink');
            if (i.kind !== 'crawler') {
              w.play('sink', crowd, 0.01);
              w.t = len * (1 - k) * 0.97;
              rate = 0;
            } else w.play('crawl', crowd, 0.01);
            lift = -0.75 * (1 - Math.min(1, k * 1.7)) ** 2;
            break;
          }
          case 'climb': {
            // on hands and knees over the sill
            w.play('crawl', crowd, 0.18);
            rate = 2;
            const d = Math.min(1, t / NIGHT.climb);
            tilt = -0.75 * Math.cos(d * Math.PI) * Math.min(1, d * 5) * Math.min(1, (1 - d) * 5);
            break;
          }
          case 'tear':
            w.play('claw', crowd, 0.2);
            if (w.t > crowd.length('claw')) w.t = 0;
            rate = 0.85 + (i.n % 5) * 0.06;
            break;
          case 'swing': {
            const c: Clip = i.kind === 'crawler' ? 'crawl' : i.kind === 'hull' ? 'slam' : 'claw';
            w.play(c, crowd, 0.12);
            // its hand is there when the blow falls
            rate = c === 'crawl' ? 2.2 : (crowd.length(c) * 0.52) / NIGHT.wind;
            if (t > NIGHT.wind) rate = (crowd.length(c) * 0.48) / NIGHT.rest;
            break;
          }
          case 'reel':
            if (i.kind !== 'crawler') {
              w.play('back', crowd, 0.08);
              w.t = 0.34 * Math.sin(Math.min(1, t / 0.42) * Math.PI);
              rate = 0;
            }
            break;
          default: {
            const c = i.bellAt - now > 14 && i.kind === 'bell' ? 'scream' : this.gait(i, s.speed);
            if (c !== w.clip) w.play(c, crowd, 0.25, i.n % 3);
            const st = STRIDE[c];
            rate = st ? Math.min(3.2, Math.max(0.5, s.speed / st)) : 1;
          }
        }
        s.hit = Math.max(0, s.hit - dt * 5);
        tilt -= s.hit * 0.12;
      }
      w.step(dt, rate);
      if (Math.abs(s.x - eye.x) + Math.abs(s.z - eye.z) > FAR * 1.4) continue;
      crowd.add(w, s.x, s.y + lift, s.z, s.yaw, eye, s.size, tilt);
      if (lift > -0.3 && i.state !== 'climb') contact?.spot(s.x, s.y, s.z, s.dead >= 0 ? 0.5 : 0.34, eye);
    }
    crowd.end();
  }

  /** How close the nearest one is, and where: for whoever makes the sounds. */
  *near(p: Vector3, r: number): Generator<Seen> {
    for (const s of this.seen.values()) if (s.dead < 0 && (s.x - p.x) ** 2 + (s.z - p.z) ** 2 < r * r) yield s;
  }

  dispose(): void {
    this.root.dispose(false, false);
    for (const o of this.owned) o.dispose();
    this.crowd.dispose();
    this.seen.clear();
  }
}
