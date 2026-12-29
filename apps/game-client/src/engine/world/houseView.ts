import { TransformNode, type AbstractMesh, type InstancedMesh, type Scene } from '../babylon';
import { doorAt, phaseAt, type DoorDef, type HouseDef, type Machines, type MapDef, type PropPlacement } from '@frontline/game-core';

export type PlaceProp = (p: PropPlacement) => { node: TransformNode; insts: InstancedMesh[] } | null;

interface Shutter {
  d: DoorDef;
  k: number;
  foot: TransformNode | null;
  slats: TransformNode[];
  at: number;
}

/** One slat above the other (m), and the bar at the bottom; a slat is gone once it is so far in the box over the opening. */
const PITCH = 0.115, FOOT = 0.1, IN = 0.06;
/** The door of the vault: the middle of the disc over the floor, and how big it is. It rolls. */
const HUB = 1.15, RADIUS = 1.6;
/** The gold light goes out, for a moment there is none that belongs anywhere, then the red one stands (s after the lockdown began). */
const STROBE = [0, 0.16, 0.3, 0.42, 0.5];

/**
 * What one sees of a house that closes its doors (game-core, house.ts): shutters whose slats run up into their boxes
 * one by one, the round door of the vault that rolls aside, and the light that turns red. All of it follows from the
 * clock and the state of the machine.
 */
export class HouseView {
  /** The lamps burn as always; false: the light of the alarm. */
  lamps = true;
  readonly casters: AbstractMesh[] = [];
  private readonly shutters: Shutter[] = [];
  private readonly rolls: { k: number; d: DoorDef; hub: TransformNode; was: number }[] = [];
  /** Slot machines that pay out: the letters over them, alight. */
  private readonly lucky: { i: number; lasts: number; lit: TransformNode }[] = [];
  private readonly def: HouseDef;
  private readonly i: number;

  constructor(map: MapDef, place: PlaceProp, scene: Scene, root: TransformNode) {
    this.i = map.machines!.findIndex((d) => d.kind === 'house');
    this.def = map.machines![this.i] as HouseDef;
    map.machines!.forEach((d, i) => {
      if (d.kind !== 'vent' || d.what !== 'jackpot') return;
      const c = d.at[0]!, sign = map.props.filter((p) => p.type === 'jackpot').sort((a, b) => Math.hypot(a.pos.x - c.x, a.pos.z - c.z) - Math.hypot(b.pos.x - c.x, b.pos.z - c.z))[0];
      const q = sign && place({ ...sign, type: 'jackpotlit', pos: { ...sign.pos } });
      if (!q) return;
      q.node.setEnabled(false);
      this.lucky.push({ i, lasts: d.lasts, lit: q.node });
    });
    this.def.doors.forEach((d, k) => {
      const turn = d.axis === 'x' ? 0 : Math.PI / 2;
      if (d.kind === 'shutter') {
        const put = (type: string): TransformNode | null => {
          const q = place({ type, pos: { ...d.at }, rotY: turn });
          if (!q) return null;
          q.node.scaling.x = d.w;
          this.casters.push(...q.insts);
          q.node.setEnabled(false);
          return q.node;
        };
        const slats: TransformNode[] = [];
        for (let n = 0; n < Math.ceil(d.h / PITCH); n++) {
          const s = put('slat');
          if (s) slats.push(s);
        }
        this.shutters.push({ d, k, foot: put('slatfoot'), slats, at: -1 });
      } else if (d.round) {
        const hub = new TransformNode('vault_hub', scene), q = place({ type: 'vaultdoor', pos: { x: 0, y: -HUB, z: 0 }, rotY: 0 });
        if (!q) return;
        hub.parent = root;
        hub.position.set(d.at.x, d.at.y + HUB, d.at.z);
        q.node.parent = hub;
        this.casters.push(...q.insts);
        this.rolls.push({ k, d, hub, was: 0 });
      }
    });
  }

  update(m: Machines | null, now: number): void {
    if (!m) return;
    const s = m.state[this.i]!, { phase, since } = phaseAt(this.def, s, now);
    this.lamps = phase !== 'lockdown' || STROBE.findIndex((t) => since < t) % 2 === 1;
    for (const l of this.lucky) {
      const q = m.state[l.i]!, t = q.a ? now - q.t : Infinity, on = t < l.lasts && Math.floor(t * 7) % 3 !== 2;
      if (l.lit.isEnabled() !== on) l.lit.setEnabled(on);
    }
    for (const h of this.shutters) {
      const k = doorAt(this.def, h.d, s, now);
      if (Math.abs(k - h.at) < 1e-4) continue;
      h.at = k;
      const open = k > h.d.h - 0.01;
      // the bar at the bottom always looks out of the box a little
      h.foot?.setEnabled(true);
      if (h.foot) h.foot.position.y = h.d.at.y + Math.min(k, h.d.h - 0.02);
      h.slats.forEach((n, i) => {
        const y = k + FOOT + i * PITCH, on = !open && y < h.d.h + IN;
        if (n.isEnabled() !== on) n.setEnabled(on);
        if (on) n.position.y = h.d.at.y + y;
      });
    }
    for (const r of this.rolls) {
      const by = (r.d.by ?? -r.d.w) * doorAt(this.def, r.d, s, now);
      if (by === r.was) continue;
      r.was = by;
      r.hub.position.z = r.d.at.z + by;
      r.hub.rotation.x = by / RADIUS;
    }
  }

  /** Everything in the picture once, or as it was: so that its shaders are there before the first lockdown is. */
  all(on: boolean): void {
    for (const l of this.lucky) l.lit.setEnabled(on);
    for (const h of this.shutters) {
      for (const n of [h.foot, ...h.slats]) n?.setEnabled(on);
      h.at = -1;
    }
  }
}
