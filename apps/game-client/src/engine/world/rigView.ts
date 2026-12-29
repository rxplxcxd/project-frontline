import { Color3, Mesh, MeshBuilder, StandardMaterial, TransformNode, Vector3, type AbstractMesh, type Scene } from '../babylon';
import { bridgeAt, FLARE_AT, type BridgeDef, type FlareDef, type Machines, type MapDef } from '@frontline/game-core';
import { CELL, MIRROR, type Puff, type PuffSystem } from '../puffs';
import type { QualityProfile } from '../quality';
import type { BuildPart } from './movers';

/** Light that comes from a flare: from where it falls, how much, and its colour (linear). */
export interface FlareLight {
  dir: Vector3;
  k: number;
  color: Color3;
}

const RED = new Color3(1, 0.13, 0.07), ORANGE = new Color3(1, 0.42, 0.12), WHITE = new Color3(1, 0.72, 0.62);
/** The hanging half swings down in so long, and hangs at such an angle (rad); the other one is in the water after so long. */
const SWING = 1.7, HANG = 1.42, FALL = 1.9;

/**
 * What one sees of a drilling platform's machines (game-core, rig.ts): the flare that hangs over it with its smoke and
 * its parachute, the halves of the bridge when they go, and the flame that burns on the boom in the weathers without a
 * flare. All of it follows from the clock and the machines' state.
 */
export class RigView {
  /** The light of the flare that burns now. */
  readonly flare: FlareLight = { dir: new Vector3(0, -1, 0), k: 0, color: new Color3() };
  /** Are the lamps lit? They come back with a few flickers. */
  lamps = true;
  readonly casters: AbstractMesh[] = [];
  private puffs!: PuffSystem;
  private readonly bi: number;
  private readonly bridge: BridgeDef | null;
  private readonly fd: FlareDef | null;
  private readonly halves: TransformNode[] = [];
  private readonly chute: TransformNode;
  private readonly owned: { dispose(): void }[] = [];
  private readonly glows: Puff[] = [];
  private smoke = 0;
  private flame = 0;
  private splash = false;
  private lit = 0;
  private readonly few: number;

  constructor(private readonly scene: Scene, q: QualityProfile, private readonly map: MapDef, build: BuildPart, root: TransformNode) {
    const defs = map.machines ?? [];
    this.few = q.family === 'mobile' ? 0.45 : 1;
    this.bi = defs.findIndex((d) => d.kind === 'bridge');
    this.bridge = (defs[this.bi] as BridgeDef | undefined) ?? null;
    this.fd = (defs.find((d) => d.kind === 'flare') as FlareDef | undefined) ?? null;
    this.bridge?.halves.forEach((p, k) => {
      const b = build(p, `bridge_gone${k}`);
      // turned about the end it hangs on
      const x = Math.max(...p.boxes.flatMap((o) => [o.min.x, o.max.x].map(Math.abs))) * (k ? 1 : -1), hinge = new TransformNode(`hinge${k}`, scene);
      hinge.parent = root;
      hinge.position.x = x;
      b.node.parent = hinge;
      b.node.position.x = -x;
      hinge.setEnabled(false);
      this.halves.push(hinge);
      this.casters.push(...b.casters);
    });
    this.chute = this.parachute(root);
  }

  private parachute(root: TransformNode): TransformNode {
    const n = new TransformNode('chute', this.scene), m = new StandardMaterial('chuteMat', this.scene);
    n.parent = root;
    m.disableLighting = true;
    m.emissiveColor = new Color3(0.5, 0.1, 0.06);
    m.backFaceCulling = false;
    const dome = MeshBuilder.CreateSphere('chuteDome', { diameterX: 3, diameterZ: 3, diameterY: 2, slice: 0.42, segments: 10, sideOrientation: Mesh.DOUBLESIDE }, this.scene);
    dome.position.y = 3.2;
    const list: Mesh[] = [dome];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      list.push(MeshBuilder.CreateTube('chuteLine', { path: [new Vector3(0, 0, 0), new Vector3(Math.cos(a) * 1.46, 3.3, Math.sin(a) * 1.46)], radius: 0.02, tessellation: 4 }, this.scene));
    }
    for (const x of list) {
      x.material = m;
      x.isPickable = false;
      x.parent = n;
      x.alwaysSelectAsActiveMesh = false;
    }
    this.owned.push(m);
    n.setEnabled(false);
    return n;
  }

  private glow(i: number, x: number, y: number, z: number, size: number, a: number, c: Color3): void {
    // (a new match empties the air)
    if (this.glows[i] && !this.puffs.has(this.glows[i]!)) delete this.glows[i];
    const p = (this.glows[i] ??= this.puffs.add({ x, y, z, life: 1e9, s0: size, held: true, cell: CELL.glow, add: 1, lit: 0, sun: 0, heat: 0 }));
    Object.assign(p, { x, y, z, s0: size, s1: size, r: c.r, g: c.g, b: c.b, a, t: 1 });
  }

  update(dt: number, m: Machines | null, now: number, puffs: PuffSystem): void {
    this.puffs = puffs;
    const f = m?.flare(now) ?? null, L = this.flare, r = Math.random;
    // ---- the flare
    L.k = f?.k ?? 0;
    const burning = !!f && f.since > 0 && f.k > 0;
    if (burning) {
      const p = f.pos, w = f.warm, d = this.fd!;
      Color3.LerpToRef(RED, f.since < FLARE_AT.lit + 0.5 ? WHITE : ORANGE, Math.min(1, Math.max(0, w)), L.color);
      L.dir.set(-p.x, -p.y, -p.z).normalize();
      this.glow(0, p.x, p.y, p.z, 5 + 9 * f.k, Math.min(1, 0.25 + f.k), L.color.scale(2.2));
      this.glow(1, p.x, p.y, p.z, 26 + 30 * f.k, 0.3 * Math.min(1, f.k), L.color);
      this.glow(2, p.x, p.y, p.z, 1.6, 1, WHITE.scale(2.5));
      this.smoke += dt * (f.since < FLARE_AT.lit ? 22 : 5) * this.few;
      while (this.smoke >= 1) {
        this.smoke--;
        const up = f.since < FLARE_AT.lit, c = 0.16 + r() * 0.06;
        this.puffs.add({ x: p.x + (r() - 0.5) * 0.6, y: p.y + (up ? -1 : 1), z: p.z + (r() - 0.5) * 0.6, vx: d.wind.x * 0.9, vy: up ? 0.3 : 1.2, vz: d.wind.z * 0.9, drag: 0.05, life: 5 + r() * 3, s0: up ? 1 : 1.4, s1: 5 + r() * 3,
          cell: [CELL.billow, CELL.cloud, CELL.ragged][Math.floor(r() * 3)]!, r: c * (1 + 2.2 * L.color.r * f.k), g: c * (1 + L.color.g * f.k), b: c, a: 0.3, sun: 0, lit: 0.8, rot: r() * 6.28, spin: (r() - 0.5) * 0.2, soft: 0.5 });
      }
    } else this.douse();
    const hangs = burning && f.since > FLARE_AT.lit;
    if (this.chute.isEnabled() !== hangs) this.chute.setEnabled(hangs);
    if (hangs) {
      this.chute.position.set(f.pos.x, f.pos.y, f.pos.z);
      this.chute.rotation.set(Math.sin(now * 0.9) * 0.12, 0, Math.sin(now * 0.7 + 1) * 0.12);
    }
    // ---- the lamps: they die at once and come back like tubes do
    const on = m?.lamps ?? true;
    this.lit = on ? this.lit + dt : 0;
    this.lamps = on && (this.lit > 0.75 || (this.lit > 0.12 && this.lit < 0.2) || (this.lit > 0.42 && this.lit < 0.55));
    // ---- the bridge
    if (this.bridge) {
      const gone = m ? bridgeAt(this.bridge, m.state[this.bi]!, now).gone : -1;
      this.halves.forEach((h, k) => {
        const seen = gone >= 0 && (k === 0 || gone < FALL + 4);
        if (h.isEnabled() !== seen) h.setEnabled(seen);
        if (!seen) return;
        if (k === 0) {
          // swings down on its last bolts, strikes the platform's edge and hangs
          const t = Math.min(1, gone / SWING), over = gone > SWING ? 0.1 * Math.exp(-(gone - SWING) * 1.6) * Math.cos((gone - SWING) * 5) : 0;
          h.rotation.z = -(HANG * t * t) + over * (gone > SWING ? 1 : 0);
          h.position.y = 0;
        } else {
          // the other one goes all the way down, its free end first, and sinks
          const t = Math.min(FALL, gone), under = Math.max(0, gone - FALL);
          h.rotation.z = 0.42 * Math.min(1, t / 1.2) ** 2 + under * 0.1;
          h.position.y = -0.5 * 6.2 * t * t - under * 2.2;
        }
      });
      if (gone < 0) this.splash = false;
      else if (gone > 1.35 && gone < 4 && !this.splash) {
        this.splash = true;
        for (let i = 0; i < 46 * this.few; i++) {
          const x = -8 + r() * 21, z = (r() - 0.5) * 5, h = r();
          this.puffs.add({ x, y: this.map.waterY! + 0.4, z, vx: (r() - 0.5) * 4, vy: 5 + h * 11, vz: (r() - 0.5) * 6, drag: 0.5, rise: -7.5, t: -r() * 0.5, life: 1.5 + r() * 1.1, s0: 0.9, s1: 3.2 + r() * 2.4,
            cell: r() < 0.5 ? CELL.wisp : CELL.ragged, r: 0.75, g: 0.8, b: 0.83, a: 0.55, rot: r() * 6.28, soft: 0.1 });
        }
      }
    }
  }

  /** Gas burning at the end of the boom. */
  burn(dt: number, at: { x: number; y: number; z: number }, k: number): void {
    const r = Math.random;
    this.flame += dt * 15 * this.few * k;
    while (this.flame >= 1) {
      this.flame--;
      const s = 2.4 + r() * 1.8, end = s * 1.9, life = 0.55 + r() * 0.4;
      this.puffs.add({ x: at.x + (r() - 0.5) * 0.7, y: at.y + s * 0.42, z: at.z + (r() - 0.5) * 0.7, vx: -2.2 - r() * 1.5, vy: 4.6 + r() * 2, vz: 1.2, drag: 0.1, life, s0: s, s1: end, rot: (r() < 0.5 ? 0 : MIRROR) + 0.35 + (r() - 0.5) * 0.3,
        cell: r() < 0.6 ? CELL.flame : CELL.fire, heat: 1.5 + r() * 0.4, cool: 1.5, lit: 0, sun: 0, add: 0.8, a: 0.9, r: 0.05, g: 0.045, b: 0.04, soft: 0.06 });
      if (r() < 0.3) this.puffs.add({ x: at.x - 1.5, y: at.y + 7, z: at.z + 0.6, vx: -3.4, vy: 3, vz: 1.6, drag: 0.05, life: 5 + r() * 3, s0: 2, s1: 9 + r() * 4, cell: CELL.billow, r: 0.04, g: 0.04, b: 0.04, a: 0.22, rot: r() * 6.28, spin: 0.1, soft: 0.9 });
    }
    const f = 0.85 + 0.1 * Math.sin(performance.now() * 0.013) + 0.06 * Math.sin(performance.now() * 0.031);
    this.glow(3, at.x - 1, at.y + 3, at.z, 22 * f, 0.4 * k, ORANGE);
  }

  private douse(): void {
    for (const i of [0, 1, 2]) {
      if (this.glows[i]) this.puffs.remove(this.glows[i]!);
      delete this.glows[i];
    }
  }

  /** Everything in the picture once, or as it was, so that its shaders are there. */
  all(on: boolean): void {
    for (const h of [...this.halves, this.chute]) h.setEnabled(on);
  }

  dispose(): void {
    for (const g of this.glows) if (g) this.puffs?.remove(g);
    this.glows.length = 0;
    for (const o of this.owned) o.dispose();
  }
}
