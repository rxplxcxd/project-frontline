import { Constants, DynamicTexture, Mesh, MeshBuilder, StandardMaterial, Color3, Vector3, type Scene } from '../babylon';
import { BoxFlag, dirFromYawPitch, LAMP, type CollisionWorld, type PlayerState } from '@frontline/game-core';
import { worldLight } from './worldLight';

/** One's own lamp stands beside the eye, so its light needs no shadow. Other people's ends at the wall it meets: `reach`. */
const POWER = 4, GLARES = 8, RAYS = [[0, 0], [0.1, 0], [-0.1, 0], [0, 0.1], [0, -0.1]] as const;

/** One's own light: where it begins, which way it goes, whether it is the lamp in the hand, and how strong it is (0..1). */
export interface Shine {
  at: Vector3;
  dir: Vector3;
  hand?: boolean;
  glow?: number;
}

interface Beam {
  id: string;
  hand: boolean;
  /** Fades in and out within a tenth of a second, so that none jumps when the nearest ones change. */
  k: number;
  on: boolean;
  reach: number;
  asked: number;
  at: Vector3;
  dir: Vector3;
}

/**
 * The lights on the weapons (game-core lamp.ts), where the picture shows any. The light itself is worked out in the shader of everything in the
 * world (WL_TORCH in worldLight.ts): one's own and the nearest others', always the same number, so that switching on builds no shader. Whoever
 * looks into a lamp sees its glare.
 */
export class Torches {
  private readonly others: Beam[] = [];
  private own = 0;
  private hand = false;
  private glow = 1;
  private readonly glares: { mesh: Mesh; mat: StandardMaterial; id: string; k: number; free: boolean; asked: number }[] = [];
  private now = 0;
  private readonly tex: DynamicTexture;

  constructor(scene: Scene, private readonly world: CollisionWorld) {
    for (let i = 1; i < worldLight.torches; i++) this.others.push({ id: '', hand: false, k: 0, on: false, reach: 0, asked: -1, at: new Vector3(), dir: new Vector3(0, 0, 1) });
    const t = (this.tex = new DynamicTexture('glareTex', { width: 128, height: 128 }, scene, false)), c = t.getContext() as CanvasRenderingContext2D;
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [at, v] of [[0, 255], [0.06, 235], [0.12, 120], [0.3, 38], [0.6, 9], [1, 0]] as const) g.addColorStop(at, `rgb(${v},${v},${Math.round(v * 0.96)})`);
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
    t.update();
    for (let i = 0; i < GLARES; i++) {
      const mesh = MeshBuilder.CreatePlane(`glare${i}`, { size: 1 }, scene), mat = new StandardMaterial(`glare${i}`, scene);
      mat.emissiveTexture = t;
      mat.diffuseColor = mat.specularColor = mat.emissiveColor = Color3.Black();
      mat.disableLighting = true;
      mat.alphaMode = Constants.ALPHA_ADD;
      mat.alpha = 0.999;
      mat.disableDepthWrite = true;
      mat.depthFunction = Constants.ALWAYS;
      mat.fogEnabled = false;
      mesh.material = mat;
      mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
      mesh.isPickable = false;
      mesh.isVisible = false;
      this.glares.push({ mesh, mat, id: '', k: 0, free: false, asked: -1 });
    }
  }

  /**
   * `mine`: where one's own light sits and shines, null while it is off or not to be seen. `people`: everybody else whose lamp may be seen, with
   * the place of it.
   */
  update(dt: number, eye: Vector3, mine: Shine | null, people: readonly { p: PlayerState; at: Vector3; dir?: Vector3 }[]): void {
    const P = worldLight.torchPos, D = worldLight.torchDir, step = dt / 0.09;
    this.now += dt;
    this.own = Math.max(0, Math.min(1, this.own + (mine ? step : -step)));
    if (mine) {
      mine.at.toArray(P, 0);
      mine.dir.toArray(D, 0);
      this.hand = !!mine.hand;
      this.glow = mine.glow ?? 1;
    }
    P[3] = this.hand ? 46 : 60;
    // (the lamp in the hand is told by its sign: wider and warmer)
    D[3] = POWER * this.own * this.glow * (this.hand ? -1 : 1);
    const near = people.map((o) => ({ ...o, d: Vector3.DistanceSquared(o.at, eye) })).filter((o) => o.d < 70 * 70).sort((a, b) => a.d - b.d);
    // ---- whose light falls on things
    const want = near.slice(0, this.others.length);
    for (const b of this.others) {
      const o = want.find((w) => w.p.id === b.id);
      b.on = !!o;
      if (o) this.aim(b, o.p, o.at, o.dir);
    }
    for (const o of want) {
      if (this.others.some((b) => b.id === o.p.id)) continue;
      const b = this.others.find((x) => !x.on && x.k <= 0);
      if (!b) continue;
      Object.assign(b, { id: o.p.id, on: true, asked: -1, reach: 0 });
      this.aim(b, o.p, o.at, o.dir);
    }
    this.others.forEach((b, i) => {
      b.k = Math.max(0, Math.min(1, b.k + (b.on ? step : -step)));
      const n = (i + 1) * 4;
      b.at.toArray(P, n);
      b.dir.toArray(D, n);
      P[n + 3] = Math.max(0.5, b.reach);
      D[n + 3] = POWER * b.k * (b.hand ? -1 : 1);
    });
    // ---- whose lamp one looks into
    this.glares.forEach((g, i) => {
      const o = near[i], v = o ? eye.subtract(o.at) : null, d = v?.length() ?? 0;
      if (o && o.p.id !== g.id) Object.assign(g, { id: o.p.id, k: 0, asked: -1 });
      let want = 0, size = 0;
      if (o && v && d > 0.3) {
        v.scaleInPlace(1 / d);
        if (this.now > g.asked) {
          g.asked = this.now + 0.08;
          g.free = !this.world.raycast(o.at, v, d - 0.1, BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE);
        }
        const f = o.dir ?? dirFromYawPitch(o.p.yaw, o.p.pitch), a = Math.acos(Math.max(-1, Math.min(1, f.x * v.x + f.y * v.y + f.z * v.z)));
        const into = Math.max(0, 1 - a / LAMP.eyes), beside = Math.max(0, 1 - a / 1.3);
        want = g.free ? 0.25 * beside + 0.75 * Math.sqrt(into) : 0;
        // looked straight into from close by it covers a fifth of the picture and no more
        size = d * (0.03 * beside + 0.55 * into * Math.min(1, LAMP.dazzle / d)) + 0.12;
        g.mesh.position.copyFrom(o.at).addInPlace(v.scaleInPlace(0.05));
        g.mesh.scaling.setAll(size);
      }
      g.k += (want - g.k) * (1 - Math.exp(-dt / (want > g.k ? 0.03 : 0.12)));
      g.mesh.isVisible = g.k > 0.01;
      g.mat.emissiveColor.set(g.k, g.k, g.k * 0.97);
    });
  }

  /** Everything visible for a moment, so that its shader is built while loading. */
  all(on: boolean): void {
    for (const g of this.glares) g.mesh.isVisible = on;
  }

  private aim(b: Beam, p: PlayerState, at: Vector3, dir?: Vector3): void {
    const f = dir ?? dirFromYawPitch(p.yaw, p.pitch);
    b.hand = p.empty;
    b.at.copyFrom(at);
    b.dir.set(f.x, f.y, f.z);
    if (this.now < b.asked) return;
    b.asked = this.now + 0.1;
    // as far as the farthest of five rays gets: what stands in the middle of the beam does not put out the rest of it
    const side = Vector3.Cross(b.dir, Math.abs(f.y) > 0.9 ? Vector3.Right() : Vector3.Up()).normalize(), up = Vector3.Cross(side, b.dir);
    let far = 0;
    for (const [x, y] of RAYS) {
      const d = b.dir.add(side.scale(x)).addInPlace(up.scale(y)).normalize(), h = this.world.raycast(at, d, LAMP.range, BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE);
      far = Math.max(far, h ? h.t : LAMP.range);
    }
    b.reach = (far + 0.5) * 1.12;
  }

  dispose(): void {
    for (const g of this.glares) {
      g.mesh.dispose();
      g.mat.dispose();
    }
    this.tex.dispose();
    worldLight.torchDir.fill(0);
  }
}
