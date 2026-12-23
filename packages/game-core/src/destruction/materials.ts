/**
 * What things are made of, for the destruction system: every number that decides how a material
 * takes bullets, blades, collisions and explosions, how far it carries itself and how it fails.
 *
 * Damage to a wall, floor or window goes to cells (about half a metre wide); a crate, chair or
 * barrel is one piece. A hit first loses `toughness` (small arms) or `armour` (blasts), then the
 * rest is multiplied by the share for its kind of force. A concrete wall therefore shrugs off a
 * whole magazine that would saw through a plank wall, and only strong charges open it.
 */
export type MaterialId =
  | 'glass'
  | 'ceramic'
  | 'plastic'
  | 'device'
  | 'cardboard'
  | 'fabric'
  | 'plant'
  | 'plaster'
  | 'wood'
  | 'timber'
  | 'wire'
  | 'railing'
  | 'sheet'
  | 'vehicle'
  | 'steel'
  | 'brick'
  | 'concrete'
  | 'stone'
  | 'rope';

/**
 * How it fails, which decides the pieces, dust and sound:
 * shatter (glass, tiles), splinter (wood), crumble (masonry, plaster), tear (metal bends, then
 * rips), burst (stuffing, cardboard, leaves), snap (ropes and cables).
 */
export type BreakStyle = 'shatter' | 'splinter' | 'crumble' | 'tear' | 'burst' | 'snap';

/** Kinds of force. */
export type ForceKind = 'shot' | 'blade' | 'bump' | 'blast';

export interface MaterialProfile {
  id: MaterialId;
  name: string;
  /** Light: rifles, knives, a running player. Medium: many hits or explosives. Heavy: strong charges only. */
  tier: 'light' | 'medium' | 'heavy';
  /** kg/m³. With the size it gives the weight: how far a blast throws a piece, what a falling one does. */
  density: number;
  /** Mohs-like 1..10: how much a bullet or blade marks the surface instead of the bullet. */
  hardness: number;
  /** Hit points of one cell (walls) at `thickness`, or of a quarter-cubic-metre object. */
  strength: number;
  /** Reference thickness in metres; thicker parts hold proportionally more. */
  thickness: number;
  /** Damage every bullet or blow loses before it counts. */
  toughness: number;
  /** Blast power that leaves no trace. */
  armour: number;
  /** Share of each kind of force that acts. */
  force: Record<ForceKind, number>;
  /** 0..1 how strongly it slows bullets that go through (0 = like air). */
  resist: number;
  /** 0..1 gives way and springs back before it fails (bent metal, swinging rope). */
  elasticity: number;
  /** How far (m) it reaches out over nothing before it falls. */
  span: number;
  /** What it carries, relative to a brick wall (0: nothing may rest on it alone). */
  bearing: number;
  style: BreakStyle;
  /** Cell width in metres. */
  cell: number;
}

const f = (shot: number, blade: number, bump: number, blast: number): Record<ForceKind, number> => ({ shot, blade, bump, blast });

export const MATERIALS: Record<MaterialId, MaterialProfile> = {
  // ---- light: any weapon, a knife, a running player
  glass: { id: 'glass', name: 'Glass', tier: 'light', density: 2500, hardness: 6, strength: 60, thickness: 0.06, toughness: 0, armour: 0, force: f(1, 2, 2.5, 2.4), resist: 0.05, elasticity: 0, span: 0.4, bearing: 0, style: 'shatter', cell: 1.2 },
  ceramic: { id: 'ceramic', name: 'Ceramics', tier: 'light', density: 2300, hardness: 7, strength: 90, thickness: 0.03, toughness: 0, armour: 0, force: f(1, 1.4, 1, 1.8), resist: 0.15, elasticity: 0, span: 0.4, bearing: 0, style: 'shatter', cell: 0.5 },
  plastic: { id: 'plastic', name: 'Plastic', tier: 'light', density: 420, hardness: 2, strength: 80, thickness: 0.03, toughness: 1, armour: 6, force: f(1, 1.2, 1, 1.3), resist: 0.08, elasticity: 0.45, span: 1, bearing: 0.05, style: 'tear', cell: 0.6 },
  device: { id: 'device', name: 'Electronics', tier: 'light', density: 480, hardness: 4, strength: 90, thickness: 0.1, toughness: 1, armour: 5, force: f(1, 1, 0.8, 1.4), resist: 0.2, elasticity: 0.05, span: 0.5, bearing: 0, style: 'shatter', cell: 0.5 },
  cardboard: { id: 'cardboard', name: 'Cardboard', tier: 'light', density: 120, hardness: 1, strength: 55, thickness: 0.02, toughness: 0, armour: 3, force: f(1, 1.6, 1.4, 1.6), resist: 0.02, elasticity: 0.3, span: 0.5, bearing: 0, style: 'burst', cell: 0.5 },
  fabric: { id: 'fabric', name: 'Upholstery', tier: 'light', density: 90, hardness: 1, strength: 170, thickness: 0.3, toughness: 2, armour: 12, force: f(1, 0.8, 0.2, 1.1), resist: 0.12, elasticity: 0.8, span: 0.6, bearing: 0, style: 'burst', cell: 0.6 },
  plant: { id: 'plant', name: 'Plants', tier: 'light', density: 60, hardness: 1, strength: 60, thickness: 0.3, toughness: 0, armour: 4, force: f(1, 1.6, 0.8, 1.5), resist: 0.03, elasticity: 0.7, span: 1, bearing: 0, style: 'burst', cell: 0.6 },
  rope: { id: 'rope', name: 'Ropes and cables', tier: 'light', density: 1100, hardness: 3, strength: 55, thickness: 0.04, toughness: 0, armour: 0, force: f(1, 2, 0, 2), resist: 0, elasticity: 0.9, span: 60, bearing: 0, style: 'snap', cell: 1 },
  wire: { id: 'wire', name: 'Wire mesh', tier: 'light', density: 300, hardness: 5, strength: 70, thickness: 0.05, toughness: 6, armour: 10, force: f(0.5, 0.9, 0.6, 1.4), resist: 0, elasticity: 0.7, span: 3, bearing: 0, style: 'tear', cell: 0.6 },
  plaster: { id: 'plaster', name: 'Drywall', tier: 'light', density: 700, hardness: 2, strength: 125, thickness: 0.12, toughness: 3, armour: 10, force: f(1, 1, 0.7, 1), resist: 0.1, elasticity: 0.05, span: 1.6, bearing: 0.12, style: 'crumble', cell: 0.5 },
  wood: { id: 'wood', name: 'Wood', tier: 'light', density: 560, hardness: 3, strength: 165, thickness: 0.1, toughness: 4, armour: 14, force: f(1, 1, 0.6, 1.05), resist: 0.2, elasticity: 0.15, span: 2.4, bearing: 0.45, style: 'splinter', cell: 0.5 },
  // ---- medium: many hits, collisions with vehicles, explosives
  timber: { id: 'timber', name: 'Heavy timber', tier: 'medium', density: 760, hardness: 4, strength: 420, thickness: 0.3, toughness: 9, armour: 35, force: f(0.9, 0.6, 0.3, 0.95), resist: 0.45, elasticity: 0.1, span: 4, bearing: 0.8, style: 'splinter', cell: 0.5 },
  railing: { id: 'railing', name: 'Railings', tier: 'medium', density: 900, hardness: 7, strength: 170, thickness: 0.1, toughness: 18, armour: 20, force: f(0.4, 0.1, 0.4, 1.25), resist: 0.1, elasticity: 0.6, span: 3, bearing: 0, style: 'tear', cell: 1.4 },
  sheet: { id: 'sheet', name: 'Sheet metal', tier: 'medium', density: 950, hardness: 6, strength: 260, thickness: 0.15, toughness: 14, armour: 20, force: f(0.9, 0.25, 0.4, 1.3), resist: 0.3, elasticity: 0.55, span: 3.2, bearing: 0.35, style: 'tear', cell: 0.5 },
  vehicle: { id: 'vehicle', name: 'Vehicle body', tier: 'medium', density: 210, hardness: 6, strength: 620, thickness: 0.5, toughness: 9, armour: 25, force: f(0.8, 0.1, 0.5, 1.4), resist: 0.5, elasticity: 0.45, span: 9, bearing: 0, style: 'tear', cell: 9 },
  // ---- heavy: grenades chip it, launchers and charges open it
  brick: { id: 'brick', name: 'Brickwork', tier: 'heavy', density: 1800, hardness: 5, strength: 430, thickness: 0.3, toughness: 22, armour: 58, force: f(0.8, 0.05, 0.2, 1), resist: 0.8, elasticity: 0, span: 1.1, bearing: 1, style: 'crumble', cell: 0.5 },
  concrete: { id: 'concrete', name: 'Concrete', tier: 'heavy', density: 2400, hardness: 7, strength: 1400, thickness: 0.3, toughness: 42, armour: 120, force: f(0.7, 0, 0.1, 1), resist: 1, elasticity: 0, span: 4.2, bearing: 1.6, style: 'crumble', cell: 0.5 },
  stone: { id: 'stone', name: 'Stone', tier: 'heavy', density: 2600, hardness: 7, strength: 1500, thickness: 0.4, toughness: 42, armour: 130, force: f(0.7, 0, 0.1, 1), resist: 1, elasticity: 0, span: 1.2, bearing: 1.6, style: 'crumble', cell: 0.5 },
  steel: { id: 'steel', name: 'Structural steel', tier: 'heavy', density: 7800, hardness: 8, strength: 1250, thickness: 0.3, toughness: 75, armour: 200, force: f(0.5, 0, 0.1, 0.95), resist: 1, elasticity: 0.35, span: 8, bearing: 2.4, style: 'tear', cell: 0.5 },
};

export const MATERIAL_IDS = Object.keys(MATERIALS) as MaterialId[];

/** An explosion's effect on structures (its effect on people is separate, see ThrowDef.damage). */
export interface BlastSpec {
  /** Power at the centre, in the same unit as cell hit points. */
  power: number;
  /** Metres at which it has faded to nothing. */
  reach: number;
  /** Metres at which the shock still breaks windows and china. */
  air: number;
}

export type BlastId = 'frag' | 'grenade40' | 'rocket' | 'charge' | 'barrel' | 'cylinder' | 'tank' | 'vehicle';

export const BLASTS: Record<BlastId, BlastSpec> = {
  frag: { power: 300, reach: 4.5, air: 7 },
  grenade40: { power: 680, reach: 3.9, air: 8 },
  rocket: { power: 1600, reach: 3.4, air: 12 },
  charge: { power: 3000, reach: 3.4, air: 12 },
  barrel: { power: 620, reach: 5.2, air: 9 },
  cylinder: { power: 480, reach: 4.6, air: 8 },
  tank: { power: 1500, reach: 6.5, air: 18 },
  vehicle: { power: 700, reach: 5.5, air: 11 },
};

/** Blast power left at a distance. */
export function blastAt(s: BlastSpec, d: number): number {
  if (d >= s.reach) return 0;
  const k = 1 - d / s.reach;
  return s.power * k * k;
}

/** The same for something brittle: the shock wave breaks panes far beyond the blast itself. */
export function shockAt(s: BlastSpec, d: number, p: MaterialProfile): number {
  const near = blastAt(s, d);
  if (p.style !== 'shatter' || d >= s.air) return near;
  const k = 1 - d / s.air;
  return Math.max(near, (p.strength / p.force.blast) * 2.6 * k + p.armour);
}

/** What a hit takes off a cell or piece. */
export function forceDamage(p: MaterialProfile, kind: ForceKind, amount: number, penetration = 0): number {
  const loss = kind === 'blast' ? p.armour : p.toughness * (kind === 'shot' ? 1 - 0.45 * penetration : 0.5);
  return Math.max(0, amount - loss) * p.force[kind];
}

/** Hit points of one cell of a part this thick. */
export function cellStrength(p: MaterialProfile, thickness: number): number {
  return p.strength * Math.max(0.45, Math.min(3, thickness / p.thickness));
}

/** Hit points of a whole object from its bounding volume (m³). */
export function objectStrength(p: MaterialProfile, volume: number): number {
  return p.strength * Math.max(0.12, Math.min(3.2, Math.sqrt(volume / 0.25)));
}
