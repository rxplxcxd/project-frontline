/** Big pieces that come out of walls and floors: they tumble down, burst or stay lying for a while. */
import type { CollisionWorld } from '@frontline/game-core';
import { Quaternion, TransformNode, type Mesh, type Scene, type Vector3 } from '../babylon';
import { fly, type Flyer } from './fly';

export interface Slab extends Flyer {
  node: TransformNode;
  meshes: Mesh[];
  t: number;
  life: number;
  brittle: number;
  /** Came down at this speed; true when it burst. */
  onHit: (at: Vector3, speed: number, burst: boolean) => void;
}

export class Slabs {
  readonly list: Slab[] = [];
  onCasters: ((add: Mesh[], remove: Mesh[]) => void) | null = null;

  constructor(private readonly scene: Scene, private world: CollisionWorld, readonly cap: number) {}

  setWorld(w: CollisionWorld): void {
    this.world = w;
    this.clear();
  }

  get room(): number {
    return this.cap - this.list.reduce((n, s) => n + (s.lying < 0 ? 1 : 0), 0);
  }

  /** `meshes` have their corners relative to `at`. */
  add(meshes: Mesh[], at: Vector3, o: Pick<Slab, 'v' | 'axis' | 'w' | 'half' | 'thin' | 'brittle' | 'onHit'> & { life?: number }): Slab {
    // the oldest one lying about makes room
    if (this.list.length >= this.cap * 2) this.drop(this.list.find((s) => s.lying >= 0) ?? this.list[0]!);
    const node = new TransformNode('slab', this.scene);
    node.position.copyFrom(at);
    node.rotationQuaternion = new Quaternion();
    for (const m of meshes) {
      m.unfreezeWorldMatrix();
      m.parent = node;
      m.doNotSyncBoundingInfo = false;
    }
    const s: Slab = { ...o, node, meshes, p: node.position, q: node.rotationQuaternion, t: 0, lying: -1, bounce: 0, life: o.life ?? 11 + Math.random() * 7, to: null };
    this.list.push(s);
    // panes have an alphaIndex of their own and cast no shadow
    this.onCasters?.(meshes.filter((m) => m.alphaIndex > 1000), []);
    return s;
  }

  private drop(s: Slab): void {
    this.list.splice(this.list.indexOf(s), 1);
    this.onCasters?.([], s.meshes);
    for (const m of s.meshes) m.dispose(false, false);
    s.node.dispose();
  }

  update(dt: number): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i]!;
      s.t += dt;
      const speed = fly(s, this.world, dt);
      if (speed) {
        const burst = speed > 3.2 && Math.random() < s.brittle * Math.min(1, speed / 7), at = s.p.clone();
        at.y -= s.half[s.thin];
        s.onHit(at, speed, burst);
        if (burst) this.drop(s);
      } else if (s.lying > s.life) {
        s.p.y -= dt * 0.25;
        if (s.lying > s.life + 1.6) this.drop(s);
      } else if (s.lying < 0 && (s.p.y < -60 || s.t > 8)) this.drop(s);
    }
  }

  clear(): void {
    for (const s of [...this.list]) this.drop(s);
  }
}
