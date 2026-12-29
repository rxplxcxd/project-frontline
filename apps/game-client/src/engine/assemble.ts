import { ATTACHMENTS, WEAPONS, type Loadout, type WeaponDef } from '@frontline/game-core';
import type { BakedPart, Templates, WeaponTemplate } from './assets';
import { Vector3 } from './babylon';
import type { MuzzleDevice } from './muzzleFx';
import { IRONS, opticPart, SECOND, SIGHTS, type Sight } from './sightLine';

/** What a part is fixed to: the weapon itself, its magazine, what moves with every shot, what a finger moves, or a glass on a hinge. */
export type Holder = 'gun' | 'mag' | 'bolt' | 'trigger' | 'charge' | 'flap';
export interface Mounted {
  part: BakedPart;
  on: Holder;
  /** Where it stands on the weapon, if not where it was built. */
  at?: Vector3;
}
/** A weapon with everything that is mounted on it, as a list of parts, and the places that matter. */
export interface Assembly {
  t: WeaponTemplate;
  parts: Mounted[];
  /** Its magazine when there is nothing left in it. */
  spent: Mounted[];
  /** What is aimed with, where the eye looks through it, and its pane if it has one. */
  look: Sight;
  sight: Vector3;
  lens: { part: BakedPart; on: Holder; at: Vector3 } | null;
  /** The other sight of two in one. What is on the `flap` hangs on the hinge, and is up where it was built. */
  other: { look: Sight; sight: Vector3; lens: { part: BakedPart; on: Holder; at: Vector3 }; hinge: Vector3 | null } | null;
  muzzle: Vector3;
  device: MuzzleDevice;
  eject: Vector3;
  gripR: Vector3;
  gripL: Vector3;
  /** Where the beam of a laser begins. */
  laser: Vector3 | null;
  /** The light on it, and where that begins; null where none is fitted (by day nobody carries one). */
  lamp: Vector3 | null;
}

/** Puts a weapon together: the one way for the player's hands and for the bench in the menu. */
export function assemble(tpl: Templates, id: string, loadout: Loadout | undefined, def: WeaponDef, light = false): Assembly {
  const t = tpl.weapons.get(id) ?? tpl.weapons.get(WEAPONS[id]?.model.slice(2) ?? 'kv7')!, at = t.points, parts: Mounted[] = [];
  const model = (slot: 'optic' | 'muzzle' | 'underbarrel' | 'laser' | 'magazine') => ATTACHMENTS[loadout?.[slot] ?? '']?.model.slice(2) ?? '';
  const part = (name: string, mount: Vector3 | undefined) => (mount ? tpl.attachments.get(name) : undefined);
  const put = (list: readonly BakedPart[], on: Holder, where?: Vector3) => {
    for (const p of list) parts.push({ part: p, on, at: where });
  };
  // a longer or shorter barrel takes along what stands on it
  const cut = loadout?.barrel === 'longbarrel' ? t.other.long : loadout?.barrel === 'shortbarrel' ? t.other.short : undefined, by = new Vector3(0, 0, cut?.by ?? 0);
  put(t.body, 'gun');
  put(cut?.barrel ?? t.barrel, 'gun');
  put(t.bolt, 'bolt');
  put(t.trigger, 'trigger');
  put(t.charge, 'charge');
  const long = model('magazine') === 'extmag', spent: Mounted[] = (long ? t.longSpent : t.spent).map((p) => ({ part: p, on: 'mag' }));
  put(long ? t.longMag : t.mag, 'mag');
  // a magazine to be drawn quickly has a loop to pull at
  if (model('magazine') === 'fastmag') for (const p of part('pull', at.mag_end)?.body ?? []) for (const list of [parts, spent]) list.push({ part: p, on: 'mag', at: at.mag_end });
  put(part(model('underbarrel'), at.under_mount)?.body ?? [], 'gun', at.under_mount);
  // pistols carry theirs under the frame, everything else at the side
  const beam = part(def.class === 'PISTOL' && tpl.attachments.has(`${model('laser')}_low`) ? `${model('laser')}_low` : model('laser'), at.laser_mount);
  put(beam?.body ?? [], 'gun', at.laser_mount);
  // the light sits where a laser would; beside one it goes to the other side, on a pistol below it
  const low = def.class === 'PISTOL', side = at.laser_mount, seat2 = light && side ? (!beam ? side.clone() : low ? side.add(new Vector3(0, -0.0215, 0)) : new Vector3(-side.x, side.y, side.z)) : undefined;
  const lamp = part(low ? 'lamp_low' : beam ? 'lamp_left' : 'lamp', seat2);
  put(lamp?.body ?? [], 'gun', seat2);
  // the sights: an optic, or the weapon's own. On a pistol both travel with the slide
  const irons = IRONS[t.id], holder: Holder = irons?.slide ? 'bolt' : 'gun', name = opticPart(model('optic'), def.class), seat = at.optic_mount ?? at.iron_rear, optic = part(name, seat);
  put(optic ? (cut ?? t).folded : (cut ?? t).irons, holder);
  put(optic?.body ?? [], holder, seat);
  const foot = (optic ? seat : at.iron_rear) ?? Vector3.Zero(), lens = optic ? optic.lens : t.lens;
  // two in one: the second glass is a part of its own
  const two = optic && seat ? SECOND[name] : undefined, second = two && tpl.attachments.get(two.part);
  let other: Assembly['other'] = null;
  if (second?.lens) {
    const on: Holder = two!.swings ? 'flap' : holder;
    put(second.body, on, seat);
    other = { look: SIGHTS[two!.part]!, sight: seat!.add(second.points.sight!), lens: { part: second.lens, on, at: seat! }, hinge: two!.swings ? seat!.add(optic!.points.hinge!) : null };
  }
  // the muzzle: its own device, or another in its place
  const device = part(model('muzzle'), at.muzzle_mount), dev = loadout?.muzzle, mount = (at.muzzle_mount ?? at.muzzle ?? Vector3.Zero()).add(by);
  put(device ? device.body : t.tip, 'gun', device ? mount : cut ? by : undefined);
  return {
    t,
    parts,
    spent,
    look: SIGHTS[optic ? name : irons?.rear ?? ''] ?? SIGHTS.flip_rear!,
    sight: optic?.points.sight ? foot.add(optic.points.sight) : (at.sight ?? new Vector3(0, 0.06, 0.1)).clone(),
    lens: lens ? { part: lens, on: holder, at: foot } : null,
    muzzle: device?.points.muzzle ? mount.add(device.points.muzzle) : (at.muzzle ?? new Vector3(0, 0, 0.6)).add(by),
    other,
    device: dev === 'suppressor' || dev === 'flashhider' || dev === 'comp' ? dev : null,
    eject: (at.eject ?? new Vector3(0.03, 0.03, 0.05)).clone(),
    gripR: (at.grip_R ?? Vector3.Zero()).clone(),
    gripL: loadout?.underbarrel && at.under_mount ? at.under_mount.add(new Vector3(0, -0.06, 0)) : (at.grip_L ?? new Vector3(0, -0.02, 0.25)).clone(),
    lamp: lamp ? seat2!.add(lamp.points.beam ?? Vector3.Zero()) : null,
    laser: beam ? at.laser_mount!.add(beam.points.beam ?? Vector3.Zero()) : null,
  };
}
