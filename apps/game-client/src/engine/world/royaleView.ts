/**
 * What one sees of Battle Royale (rules: game-core/royale.ts): the plane, canopies, crates from the air, what lies about, and the wall of
 * the ring. Everything here is a copy of a few meshes, so that a hundred things on the ground cost a handful of draw calls.
 */
import {
  Color3, Color4, Constants, InstancedMesh, Mesh, MeshBuilder, Quaternion, RawTexture, StandardMaterial, Texture, TransformNode, Vector3, type AbstractMesh, type Scene,
} from '../babylon';
import { GOOD_IDS, type Heightfield, type LootItem, type LootWhat, type Royale, type Vec3 } from '@frontline/game-core';
import { tintCopies, type BakedPart, type Templates } from '../assets';
import { GEAR_MODEL, LAY } from '../gearFx';
import { carryLight } from './worldLight';

export const RARE = ['#c9d2d6', '#62c26a', '#4aa3ff', '#ff9a3d'] as const;
/** So far things on the ground are drawn (m), guns with all their parts, and how many new ones a picture takes on. */
const SHOW = 62, FINE = 9, FRESH = 5;
const ROADS = new Set(['asphalt']);
/** How a canopy opens (s), and how long an empty one is seen sinking down. */
const OPENS = 1.15, SHED = 3.2;

interface Lying {
  it: LootItem;
  node: TransformNode;
  parts: InstancedMesh[];
  fine: boolean;
  t: number;
}
interface Canopy {
  node: TransformNode;
  parts: InstancedMesh[];
  t: number;
  /** Whoever hung on it is gone: since when, and which way it drifts. */
  free: number;
  drift: Vector3;
  seen: boolean;
}

/** Somebody in the air, as this picture shows them. */
export interface Hanging {
  id: string;
  pos: Vec3;
  yaw: number;
  /** Nose down 0..1, to the side -1..1. */
  dive: number;
  bank: number;
}

export class RoyaleView {
  readonly root: TransformNode;
  private readonly plane: TransformNode;
  /** Where the plane is in this picture. */
  get at(): Vector3 {
    return this.plane.position;
  }
  private readonly props: TransformNode[] = [];
  private readonly planeParts: Mesh[] = [];
  private readonly things = new Map<number, Lying>();
  private readonly canopies = new Map<string, Canopy>();
  private readonly crates = new Map<number, { node: TransformNode; round: InstancedMesh[]; shut: InstancedMesh[]; open: InstancedMesh[] | null; puff: number }>();
  private readonly wall: Mesh;
  private readonly wallMat: StandardMaterial;
  private readonly wallTex: RawTexture;
  private readonly glow: Mesh;
  private readonly shaft: Mesh;
  private readonly mats: { dispose(): void }[] = [];
  private clock = 0;
  private asked = 1;
  /** Smoke over a crate that is down, dust under feet that touch the ground. */
  smoke: (at: Vector3, col: Color3) => void = () => {};
  light: (p: Vector3) => Color3 = () => Color3.White();

  constructor(private readonly scene: Scene, private readonly tpl: Templates, private readonly ground?: Heightfield) {
    this.root = new TransformNode('royale', scene);
    this.plane = new TransformNode('br_plane', scene);
    this.plane.parent = this.root;
    const own = (name: string, parent: TransformNode): void => {
      for (const p of tpl.props.get(name) ?? []) {
        const c = p.mesh.clone(`royale_${name}`, parent, true) as Mesh;
        c.position.setAll(0);
        Object.assign(c, { isPickable: false, doNotSyncBoundingInfo: false, alwaysSelectAsActiveMesh: true });
        c.setEnabled(true);
        this.planeParts.push(c);
      }
    };
    own('br_plane', this.plane);
    const blur = new StandardMaterial('br_blur', scene);
    Object.assign(blur, { disableLighting: true, alpha: 0.13, backFaceCulling: false, disableDepthWrite: true });
    blur.emissiveColor = new Color3(0.32, 0.34, 0.36);
    this.mats.push(blur);
    for (const x of [10.55, 5.26, -5.12, -10.42]) {
      const n = new TransformNode('br_prop', scene);
      n.parent = this.plane;
      n.position.set(x, 0.64, 3.44);
      own('br_prop', n);
      this.props.push(n);
      const d = MeshBuilder.CreateDisc('br_prop_blur', { radius: 1.83, tessellation: 32, sideOrientation: Mesh.DOUBLESIDE }, scene);
      Object.assign(d, { parent: this.plane, material: blur, isPickable: false });
      d.position.set(x, 0.64, 3.9);
      this.planeParts.push(d);
    }
    this.plane.setEnabled(false);

    // the wall: fine upright lines that get denser towards the ground, slowly rising
    this.wallTex = curtain(scene);
    this.wallMat = new StandardMaterial('br_ring', scene);
    Object.assign(this.wallMat, { disableLighting: true, backFaceCulling: false, disableDepthWrite: true, fogEnabled: false, opacityTexture: this.wallTex, alphaMode: Constants.ALPHA_COMBINE });
    this.wallMat.emissiveColor = new Color3(1, 0.5, 0.16);
    this.wall = MeshBuilder.CreateCylinder('br_ring', { height: 1, diameter: 2, tessellation: 128, cap: Mesh.NO_CAP, sideOrientation: Mesh.FRONTSIDE }, scene);
    Object.assign(this.wall, { parent: this.root, material: this.wallMat, isPickable: false, alwaysSelectAsActiveMesh: true });
    this.wall.setEnabled(false);
    this.mats.push(this.wallMat, this.wallTex);

    // how rare a thing is: a glow on the ground, and over the best ones a shaft of light
    const halo = soft(scene, false), beam = soft(scene, true);
    const glowing = (name: string, tex: Texture): StandardMaterial => {
      const m = new StandardMaterial(name, scene);
      Object.assign(m, { disableLighting: true, disableDepthWrite: true, opacityTexture: tex, backFaceCulling: false, alphaMode: Constants.ALPHA_ADD });
      m.emissiveColor = Color3.White();
      this.mats.push(m, tex);
      return m;
    };
    this.glow = MeshBuilder.CreateGround('br_glow', { width: 1, height: 1 }, scene);
    this.glow.material = glowing('br_glow', halo);
    this.shaft = MeshBuilder.CreatePlane('br_shaft', { width: 0.3, height: 1.25, sideOrientation: Mesh.DOUBLESIDE }, scene);
    this.shaft.position.y = 0.62;
    this.shaft.bakeCurrentTransformIntoVertices();
    this.shaft.material = glowing('br_shaft', beam);
    for (const m of [this.glow, this.shaft]) {
      m.parent = this.root;
      m.isPickable = false;
      tintCopies(m);
      m.isVisible = false;
    }
  }

  /** Meshes that must have their shaders before the match: what is only seen as copies. */
  get sources(): Mesh[] {
    const out: Mesh[] = [this.glow, this.shaft, this.wall, ...this.planeParts];
    for (const n of ['br_canopy', 'br_round', 'br_crate', 'br_crate_open', 'br_ammo_light', 'br_ammo_medium', 'br_ammo_heavy', 'br_ammo_shell', 'br_vest1', 'br_vest2', 'br_vest3', 'br_pack1', 'br_pack2', 'br_pack3', ...Object.values(GEAR_MODEL), ...RoyaleView.goods]) {
      for (const p of this.tpl.props.get(n) ?? []) out.push(tintCopies(p.mesh));
    }
    for (const t of this.tpl.attachments.values()) for (const p of t.body) out.push(tintCopies(p.mesh));
    return out;
  }

  /** Which models of what is worth something there are. */
  static readonly goods = [...GOOD_IDS.map((id) => `sv_${id}`), 'sv_safe', 'sv_safe_open', 'sv_boat', 'sv_ship'];

  update(dt: number, r: Royale, hanging: readonly Hanging[], eye: Vector3, aimed: LootItem | null): void {
    if (r !== this.of) {
      this.empty();
      this.of = r;
    };
    this.clock += dt;
    if (!r.grounded) {
      this.fly(dt, r);
      this.sail(dt, hanging, eye);
      this.drop(dt, r);
      this.ring(r, eye);
    }
    this.lie(dt, r, eye, aimed);
  }

  private fly(dt: number, r: Royale): void {
    const s = r.flown(), on = s < r.flight.length + 1400;
    if (on !== this.plane.isEnabled(false)) this.plane.setEnabled(on);
    if (!on) return;
    const p = r.planeAt();
    // (it is air it flies through: a slow roll, a little up and down)
    this.plane.position.set(p.x, p.y + Math.sin(this.clock * 0.43) * 0.5, p.z);
    this.plane.rotation.set(Math.sin(this.clock * 0.31) * 0.008, r.flight.yaw, Math.sin(this.clock * 0.52) * 0.018);
    this.props.forEach((n, i) => (n.rotation.z += dt * (i % 2 ? -21 : 21)));
  }

  copies(parts: readonly BakedPart[] | undefined, parent: TransformNode, light: Color3): InstancedMesh[] {
    return (parts ?? []).map((p) => {
      const src = tintCopies(p.mesh);
      // (a source another view keeps switched off still lends its shape)
      const i = src.createInstance(`br_${p.mat}`);
      Object.assign(i, { parent, isPickable: false });
      i.position.setAll(0);
      i.instancedBuffers.color = new Color4(light.r, light.g, light.b, 1);
      return i;
    });
  }
  lit(parts: readonly InstancedMesh[], at: Vector3): void {
    for (const i of parts) if (i.sourceMesh !== this.glow && i.sourceMesh !== this.shaft) carryLight(i, at.x, at.y, at.z);
  }

  // ------------------------------------------------------------------ canopies
  private sail(dt: number, hanging: readonly Hanging[], eye: Vector3): void {
    for (const q of hanging) {
      let c = this.canopies.get(q.id);
      if (!c || c.free >= 0) {
        if (c) this.fold(q.id, c);
        const node = new TransformNode('br_canopy', this.scene);
        node.parent = this.root;
        node.rotationQuaternion = new Quaternion();
        c = { node, parts: this.copies(this.tpl.props.get('br_canopy'), node, this.light(eye)), t: 0, free: -1, drift: new Vector3(), seen: true };
        this.canopies.set(q.id, c);
      }
      c.t += dt;
      // out of the bag as a long roll first, then it fills from the middle and swings back once
      const k = Math.min(1, c.t / OPENS), up = Math.min(1, k / 0.35), wide = Math.max(0.16, 1 - (1 - Math.max(0, (k - 0.25) / 0.75)) ** 2), breath = 1 + 0.018 * Math.sin(this.clock * 2.1 + q.pos.x);
      c.node.scaling.set(wide * breath, (0.72 + 0.28 * wide) * up, wide);
      c.node.position.set(q.pos.x, q.pos.y + 1.42, q.pos.z);
      Quaternion.RotationYawPitchRollToRef(q.yaw, q.dive * 0.24 - 0.1 * Math.sin(Math.min(1, c.t / 1.8) * Math.PI) * (1 - k * 0.5), -q.bank * 0.42 + 0.03 * Math.sin(this.clock * 1.3 + q.pos.z), c.node.rotationQuaternion!);
      c.drift.copyFromFloats(q.pos.x, q.pos.y, q.pos.z);
      this.lit(c.parts, c.node.position);
    }
    for (const [id, c] of this.canopies) {
      if (c.free < 0) {
        if (hanging.some((q) => q.id === id)) continue;
        c.free = 0;
      }
      c.free += dt;
      const k = c.free / SHED;
      if (k >= 1) {
        this.fold(id, c);
        continue;
      }
      // nobody holds it down any more: it goes on for a moment, falls together and lies down
      const f = Math.min(1, c.free / 1.1);
      c.node.position.y -= dt * (1.2 + 4.2 * f * (1 - f));
      c.node.position.x += Math.sin(c.node.rotation.y) * dt * 1.4 * (1 - k);
      c.node.scaling.set(1 - 0.35 * f, Math.max(0.05, 1 - 0.95 * f), 1 - 0.25 * f);
      if (k > 0.8) c.node.scaling.scaleInPlace(Math.max(0.02, 1 - (k - 0.8) / 0.2));
    }
  }
  private fold(id: string, c: Canopy): void {
    for (const p of c.parts) p.dispose();
    c.node.dispose();
    this.canopies.delete(id);
  }

  // ------------------------------------------------------------------ crates
  private drop(dt: number, r: Royale): void {
    for (const c of r.crates) {
      const high = r.crateHigh(c);
      if (high === null) continue;
      let v = this.crates.get(c.id);
      if (!v) {
        const node = new TransformNode('br_crate', this.scene), l = this.light(new Vector3(c.at.x, c.ground + 1, c.at.z));
        node.parent = this.root;
        const top = new TransformNode('br_crate_top', this.scene);
        top.parent = node;
        top.position.y = 0.98;
        v = { node, round: this.copies(this.tpl.props.get('br_round'), top, l), shut: this.copies(this.tpl.props.get('br_crate'), node, l), open: null, puff: 0 };
        this.crates.set(c.id, v);
      }
      const sway = high > 0 ? Math.min(1, high / 10) : 0;
      v.node.position.set(c.at.x, c.ground + high, c.at.z);
      v.node.rotation.set(0.05 * sway * Math.sin(this.clock * 0.9), c.id * 2.1 + sway * 0.3 * Math.sin(this.clock * 0.2), 0.06 * sway * Math.sin(this.clock * 1.17 + 1));
      this.lit([...v.round, ...v.shut, ...(v.open ?? [])], v.node.position);
      if (c.open && !v.open) {
        for (const p of [...v.round, ...v.shut]) p.dispose();
        v.round = v.shut = [];
        v.open = this.copies(this.tpl.props.get('br_crate_open'), v.node, this.light(v.node.position));
      }
      // orange smoke says where it is: on the way down and for two minutes after
      if ((high > 0 || r.sinceDown(c) < 120) && (v.puff -= dt) <= 0) {
        v.puff = high > 0 ? 0.34 : 0.22;
        this.smoke(new Vector3(c.at.x + 0.5, c.ground + high + 1, c.at.z + 0.3), new Color3(1, 0.42, 0.12));
      }
    }
  }

  // ------------------------------------------------------------------ the ring
  private ring(r: Royale, eye: Vector3): void {
    const z = r.ring.now, on = r.ring.step >= 0 && z.r > 0.4 && Math.abs(Math.hypot(eye.x - z.x, eye.z - z.z) - z.r) < 2600;
    if (on !== this.wall.isEnabled(false)) this.wall.setEnabled(on);
    if (!on) return;
    const high = 420;
    this.wall.position.set(z.x, high / 2 - 30, z.z);
    this.wall.scaling.set(z.r, high, z.r);
    this.wallTex.uScale = Math.max(4, Math.round((Math.PI * 2 * z.r) / 26));
    this.wallTex.vOffset = 0;
    this.wallTex.uOffset = this.clock * 0.012 * (r.ring.closing ? 3 : 1);
    // near it one sees through it, or it would be in the way of a fight
    const off = Math.abs(Math.hypot(eye.x - z.x, eye.z - z.z) - z.r);
    this.wallMat.alpha = 0.34 + 0.42 * Math.min(1, off / 90) + (r.ring.closing ? 0.06 * Math.sin(this.clock * 3) : 0);
  }

  // ------------------------------------------------------------------ what lies about
  private readonly close: LootItem[] = [];
  private lie(dt: number, r: Royale, eye: Vector3, aimed: LootItem | null): void {
    this.asked += dt;
    if (this.asked > 0.2) {
      this.asked = 0;
      r.near(eye, SHOW, this.close);
      const here = new Set(this.close.map((i) => i.id));
      for (const [id, l] of this.things) if (!here.has(id) || !r.items.has(id)) this.clear(id, l);
      this.close.sort((a, b) => (a.pos.x - eye.x) ** 2 + (a.pos.z - eye.z) ** 2 - (b.pos.x - eye.x) ** 2 - (b.pos.z - eye.z) ** 2);
    }
    let fresh = 0;
    for (const it of this.close) {
      if (fresh >= FRESH) break;
      if (!r.items.has(it.id) || Math.abs(it.pos.y - eye.y) > 40) continue;
      const l = this.things.get(it.id), fine = it.what.k === 'gun' && (it.pos.x - eye.x) ** 2 + (it.pos.z - eye.z) ** 2 + (it.pos.y - eye.y) ** 2 < (l?.fine ? FINE + 2 : FINE) ** 2;
      if (l && l.fine === fine) continue;
      const t = l?.t ?? 0;
      if (l) this.clear(it.id, l);
      this.things.set(it.id, this.put(it, fine, t));
      fresh++;
    }
    for (const [id, l] of this.things) {
      if (!r.items.has(id)) {
        this.clear(id, l);
        continue;
      }
      l.t += dt;
      // what somebody lays down drops from the hand; what one looks at stirs
      const k = Math.min(1, l.t / 0.3), up = l.it.fresh ? 0.7 * (1 - k * k) : 0;
      l.node.position.set(l.it.pos.x, l.it.pos.y + up + (l.it === aimed ? 0.012 + 0.008 * Math.sin(this.clock * 5) : 0), l.it.pos.z);
    }
  }

  private put(it: LootItem, fine: boolean, t: number): Lying {
    const node = new TransformNode('br_thing', this.scene), at = new Vector3(it.pos.x, it.pos.y + 0.2, it.pos.z), light = this.light(at), body = new TransformNode('br_body', this.scene);
    node.parent = this.root;
    body.parent = node;
    body.rotationQuaternion = Quaternion.RotationAxis(Vector3.UpReadOnly, it.yaw);
    const parts = this.shape(it.what, body, light, fine);
    // roads are drawn a hand's breadth above the ground they are walked on
    const paved = !!this.ground && ROADS.has(this.ground.matAt(it.pos.x, it.pos.z)) && Math.abs(this.ground.heightAt(it.pos.x, it.pos.z) - it.pos.y) < 0.05 ? 0.07 : 0;
    body.position.y += paved;
    this.lit(parts, at);
    const col = Color3.FromHexString(RARE[it.rarity]), size = it.what.k === 'gun' ? 1.15 : it.what.k === 'pack' || it.what.k === 'vest' ? 0.95 : 0.55;
    const g = this.glow.createInstance('br_glow');
    g.parent = node;
    g.position.y = 0.022 + paved;
    g.scaling.set(size, 1, size);
    const a = [0.16, 0.34, 0.5, 0.62][it.rarity]!;
    g.instancedBuffers.color = new Color4(col.r * a, col.g * a, col.b * a, 1);
    parts.push(g);
    if (it.rarity >= 2) {
      const s = this.shaft.createInstance('br_shaft');
      s.parent = node;
      s.billboardMode = Mesh.BILLBOARDMODE_Y;
      s.instancedBuffers.color = new Color4(col.r * 0.5, col.g * 0.5, col.b * 0.5, 1);
      parts.push(s);
    }
    for (const p of parts) p.isPickable = false;
    return { it, node, parts, fine, t };
  }

  /** The model of a thing, lying as it would. */
  private shape(w: LootWhat, body: TransformNode, light: Color3, fine: boolean): InstancedMesh[] {
    const { props, weapons, attachments } = this.tpl;
    switch (w.k) {
      case 'gun': {
        const t = weapons.get(w.id);
        if (!t) return [];
        // on its side, the grip in the middle
        body.position.y = 0.032;
        const lay = new TransformNode('br_gun', this.scene);
        lay.parent = body;
        lay.rotation.z = Math.PI / 2;
        const list = fine || !t.far.length ? [...t.body, ...t.bolt, ...t.trigger, ...t.charge, ...t.barrel, ...t.tip, ...(w.fit.optic ? t.folded.length ? t.folded : t.irons : t.irons), ...t.mag] : t.far;
        return this.copies(list, lay, light);
      }
      case 'ammo': return this.copies(props.get(`br_ammo_${w.cal}`), body, light);
      case 'good': return this.copies(props.get(`sv_${w.id}`), body, light);
      case 'vest': return this.copies(props.get(`br_vest${w.lv}`), body, light);
      case 'pack': return this.copies(props.get(`br_pack${w.lv}`), body, light);
      case 'part': {
        const t = attachments.get(w.id);
        body.position.y = 0.03;
        const lay = new TransformNode('br_part', this.scene);
        lay.parent = body;
        lay.scaling.setAll(1.35);
        const got = this.copies(t?.body, lay, light);
        // its origin is where it is mounted: in the middle it shall lie, and on the ground
        let lo = new Vector3(9, 9, 9), hi = new Vector3(-9, -9, -9);
        for (const p of t?.body ?? []) {
          const b = p.mesh.getBoundingInfo().boundingBox;
          lo = Vector3.Minimize(lo, b.minimum);
          hi = Vector3.Maximize(hi, b.maximum);
        }
        if (got.length) lay.position.set((-(lo.x + hi.x) / 2) * 1.35, -lo.y * 1.35 - 0.028, (-(lo.z + hi.z) / 2) * 1.35);
        return got;
      }
      case 'gear': {
        const [half, turn, tilt, k] = LAY[w.id], lay = new TransformNode('br_gear', this.scene);
        lay.parent = body;
        lay.position.y = half * k * 1.15;
        lay.rotation.set(tilt, turn, 0);
        lay.scaling.setAll(k * 1.15);
        return this.copies(props.get(GEAR_MODEL[w.id]), lay, light);
      }
    }
  }

  private clear(id: number, l: Lying): void {
    for (const p of l.parts) p.dispose();
    l.node.dispose(false, false);
    this.things.delete(id);
  }

  /** How many things are drawn right now (tests). */
  get shown(): number {
    return this.things.size;
  }
  get sails(): number {
    return this.canopies.size;
  }

  private of: Royale | null = null;
  /** The match is over: nothing of it stays. */
  empty(): void {
    this.of = null;
    for (const [id, l] of this.things) this.clear(id, l);
    for (const [id, c] of this.canopies) this.fold(id, c);
    for (const c of this.crates.values()) {
      for (const p of [...c.round, ...c.shut, ...(c.open ?? [])] as AbstractMesh[]) p.dispose();
      c.node.dispose(false, false);
    }
    this.crates.clear();
    this.plane.setEnabled(false);
    this.wall.setEnabled(false);
  }

  dispose(): void {
    this.empty();
    for (const m of [...this.planeParts, this.wall, this.glow, this.shaft]) m.dispose(false, false);
    this.root.dispose(false, false);
    for (const m of this.mats) m.dispose();
  }
}

/** Upright lines, thick below and gone at the top; tiles round the ring. */
function curtain(scene: Scene): RawTexture {
  const W = 128, H = 256, px = new Uint8Array(W * H * 4);
  let s = 7;
  const rnd = (): number => ((s = (s * 16807) % 2147483647), s / 2147483647);
  const col = Array.from({ length: W }, () => 0.35 + 0.3 * rnd());
  for (let i = 0; i < 16; i++) {
    const at = Math.floor(rnd() * W), k = 0.4 + rnd() * 0.6;
    col[at] = 1 * k + 0.4;
    col[(at + 1) % W]! += 0.25 * k;
    col[(at + W - 1) % W]! += 0.25 * k;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = y / (H - 1), low = Math.exp(-v * 5.2), a = Math.min(1, col[x]! * (0.08 + 0.75 * low + 0.17 * Math.max(0, 1 - v * 1.4))) * Math.min(1, (1 - v) * 5), o = (y * W + x) * 4;
    px[o] = px[o + 1] = px[o + 2] = 255;
    px[o + 3] = Math.round(255 * Math.max(0, a));
  }
  const t = RawTexture.CreateRGBATexture(px, W, H, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  t.name = 'br_curtain';
  t.hasAlpha = true;
  t.wrapU = Texture.WRAP_ADDRESSMODE;
  t.wrapV = Texture.CLAMP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 4;
  return t;
}

/** A soft spot, or a soft shaft that fades upwards. */
function soft(scene: Scene, up: boolean): RawTexture {
  const N = 64, px = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N * 2 - 1, v = (y + 0.5) / N * 2 - 1, d = Math.hypot(u, v), o = (y * N + x) * 4;
    const a = up ? Math.exp(-u * u * 9) * (1 - Math.abs(u)) * Math.max(0, 1 - (v + 1) / 2) ** 1.4 : Math.max(0, 1 - d) ** 1.6 + 0.35 * Math.exp(-(((d - 0.72) / 0.07) ** 2)) * (d < 1 ? 1 : 0);
    px[o] = px[o + 1] = px[o + 2] = 255;
    px[o + 3] = Math.round(255 * Math.min(1, a));
  }
  const t = RawTexture.CreateRGBATexture(px, N, N, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  t.name = up ? 'br_beam' : 'br_halo';
  t.hasAlpha = true;
  t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
  return t;
}
