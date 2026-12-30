/**
 * Data-driven weapon definitions. All values are versioned here and consumed by
 * the client (feel, visuals, audio) and the server (authoritative damage).
 * Every weapon is fictional; names, manufacturers and lore are original.
 */
export type WeaponClass = 'AR' | 'SMG' | 'SHOTGUN' | 'SNIPER' | 'DMR' | 'LMG' | 'PISTOL' | 'BLADE';
export type FireMode = 'auto' | 'semi' | 'burst' | 'bolt' | 'pump';
export type HitZone = 'head' | 'torso' | 'legs';

export interface DamageProfile {
  /** Damage at close range. */
  max: number;
  /** Damage beyond rangeEnd. */
  min: number;
  rangeStart: number;
  rangeEnd: number;
  headMult: number;
  legMult: number;
}

export interface RecoilProfile {
  /** Vertical kick per shot (radians). */
  vertical: number;
  /** Horizontal kick range per shot (radians, +/-). */
  horizontal: number;
  /** Horizontal bias -1 (left) .. 1 (right). */
  bias: number;
  /** Recovery speed (1/s). */
  recovery: number;
  /** Visual camera kick multiplier (does not affect aim). */
  visualKick: number;
  /** First shot recoil multiplier. */
  firstShot: number;
  /** Automatic weapons: which way a burst wanders, shot by shot, as shares of `horizontal` (+ right). It starts over at its end. */
  path?: number[];
}

export interface SpreadProfile {
  /** Hip-fire cone half-angle (radians). */
  hip: number;
  ads: number;
  moveAdd: number;
  airAdd: number;
  perShot: number;
  maxBloom: number;
  recovery: number;
}

export interface WeaponSound {
  /** Base pitch in Hz of the body thump. */
  body: number;
  /** Noise crack band center (Hz). */
  crack: number;
  /** Tail length seconds. */
  tail: number;
  /** Loudness 0..1. */
  power: number;
  /** Mechanical character 0..1 (bolt/cycle clack). */
  mech: number;
}

/** How a weapon lies in the hands. The client swings it by these numbers (engine/handling.ts); what it carries counts in. */
export interface WeaponBuild {
  /** Loaded, kg. */
  mass: number;
  /** From end to end, m. */
  length: number;
  /** From the firing hand to the muzzle, m. */
  reach: number;
  /** Centre of gravity ahead of the firing hand, m. */
  balance: number;
  /** Rests in the shoulder. Without a stock the hands alone hold it. */
  stock: boolean;
}

/** When the hands get where while a weapon is loaded: shares of the time it takes. */
export interface ReloadBeats {
  /** The old magazine leaves its well (0: there is none to take out). */
  out: number;
  /** The new one, or a shell, is in the hand. */
  fetch: number;
  /** It clicks in, and its rounds count. */
  seat: number;
  /** After the last round had been fired: the bolt runs forward (0: it is closed already). */
  bolt: number;
}

export interface WeaponDef {
  id: string;
  name: string;
  nickname: string;
  class: WeaponClass;
  manufacturer: string;
  lore: string;
  fireMode: FireMode;
  burst?: number;
  rpm: number;
  magSize: number;
  reserve: number;
  /** Seconds a reload takes with a round left in the weapon, and from empty. A tube takes its first shell in that time. */
  reloadTime: number;
  reloadEmptyTime: number;
  /** A tube takes one shell after the other: how long each further one takes (s). */
  perShellReload?: number;
  /** What a shot still asks of the hands before they can load (s): the pump comes home first, and the bolt takes its round out of the magazine before that goes. */
  handwork?: number;
  /** When what happens in it, the same for the rules, the picture and the sound. */
  beats: { half: ReloadBeats; empty: ReloadBeats; next?: ReloadBeats };
  pellets: number;
  damage: DamageProfile;
  spread: SpreadProfile;
  recoil: RecoilProfile;
  adsTime: number;
  /** Field of view multiplier while aiming (lower = more zoom). */
  adsZoom: number;
  /** What its glass magnifies; without one there is none, or none that does. */
  glass?: Glass;
  /** Optional scope overlay (sniper). */
  scope?: boolean;
  /**
   * Smart Aim-on-Fire behaviour on touch and touchpad (client input only): 'raise' fires at once
   * while the sights come up, 'scope-first' holds the first shot until the scope is up. Default:
   * 'scope-first' for scoped / sniper weapons, 'raise' for the rest.
   */
  aimOnFire?: 'raise' | 'scope-first';
  moveSpeedMult: number;
  sprintToFire: number;
  equipTime: number;
  range: number;
  /** Penetration power 0..1 for thin surfaces. */
  penetration: number;
  model: string;
  sound: WeaponSound;
  /** 1..5 stats for UI bars. */
  ui: { damage: number; fireRate: number; range: number; accuracy: number; mobility: number; control: number };
  slots: AttachmentSlot[];
  unlockLevel: number;
  build: WeaponBuild;
}

const DEG = Math.PI / 180;

/** How long it takes to get a weapon out of the hands before the next one can come up: what is long and heavy goes on its sling, a pistol drops into its holster (s). */
const STOW: Record<WeaponClass, number> = { BLADE: 0.08, PISTOL: 0.09, SMG: 0.12, AR: 0.15, SHOTGUN: 0.16, DMR: 0.17, SNIPER: 0.2, LMG: 0.21 };
export const stowTime = (d: WeaponDef): number => STOW[d.class];

export const WEAPONS: Record<string, WeaponDef> = {
  kv7: {
    id: 'kv7',
    name: 'KV-7',
    nickname: 'Kestrel',
    class: 'AR',
    manufacturer: 'Halden Arms',
    lore: 'Modular carbine adopted by half the security contractors on the Meridian coast. Honest recoil, honest results.',
    fireMode: 'auto',
    rpm: 720,
    magSize: 30,
    reserve: 120,
    reloadTime: 1.95,
    reloadEmptyTime: 2.45,
    beats: { half: { out: 0.145, fetch: 0.41, seat: 0.68, bolt: 0 }, empty: { out: 0.1, fetch: 0.29, seat: 0.56, bolt: 0.74 } },
    pellets: 1,
    damage: { max: 27, min: 20, rangeStart: 24, rangeEnd: 52, headMult: 1.45, legMult: 0.9 },
    spread: { hip: 2.4 * DEG, ads: 0.08 * DEG, moveAdd: 1.6 * DEG, airAdd: 3.5 * DEG, perShot: 0.32 * DEG, maxBloom: 2.0 * DEG, recovery: 7 },
    recoil: {
      vertical: 0.42 * DEG, horizontal: 0.22 * DEG, bias: 0.25, recovery: 6.5, visualKick: 1, firstShot: 1.2,
      // leans to the right, comes back past the middle, leans right again
      path: [0.1, 0.3, 0.5, 0.7, 0.9, 1, 0.9, 0.6, 0.2, -0.3, -0.7, -1, -1.1, -1, -0.8, -0.4, 0.1, 0.5, 0.9, 1.1, 1, 0.8, 0.4, 0, -0.3, -0.5, -0.4, 0, 0.4, 0.7],
    },
    adsTime: 0.22,
    adsZoom: 0.78,
    moveSpeedMult: 0.96,
    sprintToFire: 0.2,
    equipTime: 0.45,
    range: 220,
    penetration: 0.55,
    model: 'w_kv7',
    sound: { body: 92, crack: 2600, tail: 0.9, power: 0.9, mech: 0.35 },
    ui: { damage: 3, fireRate: 3, range: 4, accuracy: 4, mobility: 3, control: 4 },
    slots: ['optic', 'muzzle', 'barrel', 'underbarrel', 'magazine', 'laser'],
    unlockLevel: 1,
    build: { mass: 3.7, length: 0.84, reach: 0.58, balance: 0.14, stock: true },
  },
  vx9: {
    id: 'vx9',
    name: 'VX-9',
    nickname: 'Vesper',
    class: 'SMG',
    manufacturer: 'Corvane Defense',
    lore: 'Compact, fast, loud. Favoured by close-protection teams inside the casinos of the Strip.',
    fireMode: 'auto',
    rpm: 900,
    magSize: 32,
    reserve: 160,
    reloadTime: 1.65,
    reloadEmptyTime: 2.05,
    beats: { half: { out: 0.135, fetch: 0.4, seat: 0.68, bolt: 0 }, empty: { out: 0.1, fetch: 0.275, seat: 0.5, bolt: 0.715 } },
    pellets: 1,
    damage: { max: 24, min: 15, rangeStart: 12, rangeEnd: 30, headMult: 1.35, legMult: 0.9 },
    spread: { hip: 1.7 * DEG, ads: 0.15 * DEG, moveAdd: 0.8 * DEG, airAdd: 2.2 * DEG, perShot: 0.26 * DEG, maxBloom: 1.8 * DEG, recovery: 9 },
    recoil: {
      vertical: 0.34 * DEG, horizontal: 0.3 * DEG, bias: -0.15, recovery: 8, visualKick: 0.8, firstShot: 1,
      // light and quick: rattles from side to side, a little more to the left
      path: [-0.1, -0.4, -0.7, -0.5, 0.1, 0.7, 0.9, 0.4, -0.4, -1, -1.1, -0.6, 0.2, 0.9, 1, 0.3, -0.5, -1, -0.9, -0.2, 0.6, 1, 0.7, -0.1, -0.8, -1.1, -0.7, 0.1, 0.7, 0.6, -0.1, -0.5],
    },
    adsTime: 0.16,
    adsZoom: 0.85,
    moveSpeedMult: 1.04,
    sprintToFire: 0.14,
    equipTime: 0.35,
    range: 140,
    penetration: 0.35,
    model: 'w_vx9',
    sound: { body: 120, crack: 3400, tail: 0.6, power: 0.75, mech: 0.5 },
    ui: { damage: 2, fireRate: 5, range: 2, accuracy: 3, mobility: 5, control: 3 },
    slots: ['optic', 'muzzle', 'barrel', 'underbarrel', 'magazine', 'laser'],
    unlockLevel: 1,
    build: { mass: 2.6, length: 0.67, reach: 0.405, balance: 0.075, stock: true },
  },
  m12: {
    id: 'm12',
    name: 'M-12',
    nickname: 'Breaker',
    class: 'SHOTGUN',
    manufacturer: 'Stroud & Vale',
    lore: 'Pump-action door opener. Port Meridian SRD calls it "the negotiator".',
    fireMode: 'pump',
    rpm: 72,
    magSize: 7,
    reserve: 28,
    // the first shell with the weapon turned up to the hand; into an empty one it goes through the ejection port, and the pump closes on it
    reloadTime: 0.73,
    reloadEmptyTime: 0.95,
    perShellReload: 0.48,
    handwork: 0.45,
    beats: { half: { out: 0, fetch: 0.34, seat: 0.81, bolt: 0 }, empty: { out: 0, fetch: 0.26, seat: 0.6, bolt: 0.9 }, next: { out: 0, fetch: 0.3, seat: 0.71, bolt: 0 } },
    pellets: 9,
    damage: { max: 17, min: 6, rangeStart: 7, rangeEnd: 18, headMult: 1.2, legMult: 0.9 },
    spread: { hip: 4.6 * DEG, ads: 3.4 * DEG, moveAdd: 0.6 * DEG, airAdd: 1 * DEG, perShot: 0, maxBloom: 0, recovery: 10 },
    recoil: { vertical: 3.2 * DEG, horizontal: 0.8 * DEG, bias: 0.1, recovery: 5, visualKick: 2.4, firstShot: 1 },
    adsTime: 0.24,
    adsZoom: 0.88,
    moveSpeedMult: 0.97,
    sprintToFire: 0.22,
    equipTime: 0.5,
    range: 60,
    penetration: 0.2,
    model: 'w_m12',
    sound: { body: 70, crack: 1600, tail: 1.2, power: 1.0, mech: 0.9 },
    ui: { damage: 5, fireRate: 1, range: 1, accuracy: 2, mobility: 4, control: 2 },
    slots: ['optic', 'muzzle', 'barrel', 'laser'],
    unlockLevel: 3,
    build: { mass: 3.6, length: 1.02, reach: 0.74, balance: 0.21, stock: true },
  },
  lr50: {
    id: 'lr50',
    name: 'LR-50',
    nickname: 'Longreach',
    class: 'SNIPER',
    manufacturer: 'Aurland Precision',
    lore: 'Bolt-action marksman rifle built for the offshore platforms, where the wind never stops.',
    fireMode: 'bolt',
    rpm: 48,
    magSize: 5,
    reserve: 25,
    reloadTime: 2.6,
    reloadEmptyTime: 3.1,
    handwork: 0.35,
    beats: { half: { out: 0.16, fetch: 0.43, seat: 0.685, bolt: 0 }, empty: { out: 0.125, fetch: 0.325, seat: 0.52, bolt: 0.8 } },
    pellets: 1,
    damage: { max: 115, min: 95, rangeStart: 40, rangeEnd: 120, headMult: 1.6, legMult: 0.8 },
    spread: { hip: 6 * DEG, ads: 0.0, moveAdd: 2.5 * DEG, airAdd: 6 * DEG, perShot: 0, maxBloom: 0, recovery: 10 },
    recoil: { vertical: 4.5 * DEG, horizontal: 0.6 * DEG, bias: 0.2, recovery: 4, visualKick: 2.8, firstShot: 1 },
    adsTime: 0.38,
    adsZoom: 0.88,
    scope: true,
    glass: { steps: [4, 8, 12], turns: true },
    moveSpeedMult: 0.9,
    sprintToFire: 0.32,
    equipTime: 0.6,
    range: 400,
    penetration: 0.9,
    model: 'w_lr50',
    sound: { body: 55, crack: 1900, tail: 2.0, power: 1.0, mech: 0.8 },
    ui: { damage: 5, fireRate: 1, range: 5, accuracy: 5, mobility: 1, control: 2 },
    slots: ['optic', 'muzzle', 'barrel', 'magazine'],
    unlockLevel: 5,
    build: { mass: 9.4, length: 1.47, reach: 1.135, balance: 0.27, stock: true },
  },
  sr3: {
    id: 'sr3',
    name: 'SR-3',
    nickname: 'Sentinel',
    class: 'DMR',
    manufacturer: 'Halden Arms',
    lore: 'Semi-automatic designated marksman rifle. Two to the chest, one to the head.',
    fireMode: 'semi',
    rpm: 320,
    magSize: 15,
    reserve: 60,
    reloadTime: 2.2,
    reloadEmptyTime: 2.7,
    beats: { half: { out: 0.155, fetch: 0.43, seat: 0.68, bolt: 0 }, empty: { out: 0.11, fetch: 0.315, seat: 0.525, bolt: 0.75 } },
    pellets: 1,
    damage: { max: 52, min: 44, rangeStart: 35, rangeEnd: 80, headMult: 1.7, legMult: 0.85 },
    spread: { hip: 3.4 * DEG, ads: 0.02 * DEG, moveAdd: 2 * DEG, airAdd: 4 * DEG, perShot: 0.6 * DEG, maxBloom: 1.2 * DEG, recovery: 6 },
    recoil: { vertical: 1.25 * DEG, horizontal: 0.3 * DEG, bias: 0.1, recovery: 6, visualKick: 1.6, firstShot: 1 },
    adsTime: 0.3,
    adsZoom: 0.55,
    moveSpeedMult: 0.93,
    sprintToFire: 0.26,
    equipTime: 0.5,
    range: 300,
    penetration: 0.75,
    model: 'w_sr3',
    sound: { body: 78, crack: 2200, tail: 1.4, power: 0.95, mech: 0.4 },
    ui: { damage: 4, fireRate: 2, range: 5, accuracy: 4, mobility: 2, control: 3 },
    slots: ['optic', 'muzzle', 'barrel', 'underbarrel', 'magazine'],
    unlockLevel: 8,
    build: { mass: 5.2, length: 1.29, reach: 0.97, balance: 0.235, stock: true },
  },
  p9: {
    id: 'p9',
    name: 'P9',
    nickname: 'Warden',
    class: 'PISTOL',
    manufacturer: 'Corvane Defense',
    lore: 'The service pistol of half a dozen agencies. Reliable, light, forgettable – until you need it.',
    fireMode: 'semi',
    rpm: 450,
    magSize: 14,
    reserve: 70,
    reloadTime: 1.35,
    reloadEmptyTime: 1.6,
    beats: { half: { out: 0.15, fetch: 0.415, seat: 0.7, bolt: 0 }, empty: { out: 0.095, fetch: 0.29, seat: 0.55, bolt: 0.725 } },
    pellets: 1,
    damage: { max: 30, min: 18, rangeStart: 10, rangeEnd: 30, headMult: 1.5, legMult: 0.9 },
    spread: { hip: 1.3 * DEG, ads: 0.12 * DEG, moveAdd: 0.6 * DEG, airAdd: 1.5 * DEG, perShot: 0.5 * DEG, maxBloom: 1.4 * DEG, recovery: 9 },
    recoil: { vertical: 0.9 * DEG, horizontal: 0.3 * DEG, bias: 0, recovery: 9, visualKick: 1.2, firstShot: 1 },
    adsTime: 0.14,
    adsZoom: 0.88,
    moveSpeedMult: 1.07,
    sprintToFire: 0.1,
    equipTime: 0.28,
    range: 120,
    penetration: 0.3,
    model: 'w_p9',
    sound: { body: 140, crack: 3000, tail: 0.6, power: 0.6, mech: 0.3 },
    ui: { damage: 2, fireRate: 3, range: 2, accuracy: 3, mobility: 5, control: 4 },
    slots: ['optic', 'muzzle', 'magazine', 'laser'],
    unlockLevel: 1,
    build: { mass: 0.95, length: 0.22, reach: 0.18, balance: 0.02, stock: false },
  },
};

export const PRIMARY_IDS = ['kv7', 'vx9', 'm12', 'sr3', 'lr50'];
export const SECONDARY_IDS = ['p9'];

// ---------------------------------------------------------------- Blades and fists
/** One kind of blow: with a blade, a fist, the butt of a weapon. */
export interface Strike {
  damage: number;
  /** From behind. */
  back: number;
  /** From the eye to the skin of the other (m), and how far to the side (rad). */
  range: number;
  cone: number;
  /** Until the next one (s), and when it meets something: what is seen and heard. */
  rest: number;
  lands: number;
}
/** With empty hands, one after the other. */
export const FIST: Strike = { damage: 34, back: 60, range: 1.75, cone: 0.7, rest: 0.42, lands: 0.13 };

type Edge = Pick<WeaponDef, 'id' | 'name' | 'nickname' | 'manufacturer' | 'lore' | 'moveSpeedMult' | 'equipTime' | 'unlockLevel' | 'ui' | 'build'> & { strike: Strike };
export type BladeDef = WeaponDef & { strike: Strike };
/** A blade is a weapon like any other to whoever carries it, only that nothing of it is ever fired. */
const blade = (e: Edge): BladeDef => ({
  ...e, class: 'BLADE', fireMode: 'semi', rpm: Math.round(60 / e.strike.rest), magSize: 0, reserve: 0, reloadTime: 1, reloadEmptyTime: 1,
  beats: { half: { out: 0, fetch: 0.3, seat: 0.6, bolt: 0 }, empty: { out: 0, fetch: 0.3, seat: 0.6, bolt: 0 } }, pellets: 0,
  damage: { max: e.strike.damage, min: e.strike.damage, rangeStart: e.strike.range, rangeEnd: e.strike.range, headMult: 1, legMult: 1 },
  spread: { hip: 0.9 * DEG, ads: 0.9 * DEG, moveAdd: 0, airAdd: 0, perShot: 0, maxBloom: 0, recovery: 9 },
  recoil: { vertical: 0, horizontal: 0, bias: 0, recovery: 9, visualKick: 0, firstShot: 1 },
  adsTime: 0.2, adsZoom: 1, sprintToFire: 0.05, range: e.strike.range, penetration: 0, model: `blade_${e.id}`, sound: { body: 0, crack: 0, tail: 0, power: 0, mech: 0 }, slots: [],
});

export const BLADES: Record<string, BladeDef> = {
  field: blade({
    id: 'field', name: 'Tarpon', nickname: 'Field Knife', manufacturer: 'Corvane Defense',
    lore: "Opens crates, cuts rope, ends arguments. Every dock worker on the Meridian coast has one like it.",
    strike: { damage: 75, back: 150, range: 1.95, rest: 0.55, lands: 0.14, cone: 0.8 },
    moveSpeedMult: 1.12, equipTime: 0.2, unlockLevel: 1, ui: { damage: 4, fireRate: 3, range: 1, accuracy: 3, mobility: 5, control: 4 },
    build: { mass: 0.32, length: 0.3, reach: 0.24, balance: 0.03, stock: false },
  }),
  claw: blade({
    id: 'claw', name: 'Gannet', nickname: 'Claw Knife', manufacturer: 'Halden Arms',
    lore: "A short hooked blade with a ring for the little finger. Fast, and it does not slip.",
    strike: { damage: 58, back: 140, range: 1.75, rest: 0.4, lands: 0.11, cone: 0.8 },
    moveSpeedMult: 1.13, equipTime: 0.16, unlockLevel: 6, ui: { damage: 3, fireRate: 5, range: 1, accuracy: 3, mobility: 5, control: 5 },
    build: { mass: 0.18, length: 0.2, reach: 0.14, balance: 0.03, stock: false },
  }),
  cane: blade({
    id: 'cane', name: 'Sugarline', nickname: 'Machete', manufacturer: 'Port Meridian Tools',
    lore: "Half a metre of plain steel from the cane fields. Slow, and it reaches further than one thinks.",
    strike: { damage: 100, back: 150, range: 2.35, rest: 0.8, lands: 0.2, cone: 0.8 },
    moveSpeedMult: 1.1, equipTime: 0.3, unlockLevel: 12, ui: { damage: 5, fireRate: 2, range: 2, accuracy: 3, mobility: 4, control: 3 },
    build: { mass: 0.6, length: 0.56, reach: 0.50, balance: 0.03, stock: false },
  }),
};
export const BLADE_IDS = Object.keys(BLADES);
export const isBlade = (id: string | undefined): boolean => !!id && id in BLADES;
/** Everything one can carry in a weapon's place: guns and blades. */
export const ARMS: Record<string, WeaponDef> = { ...WEAPONS, ...BLADES };
/** What somebody strikes with who does not use the butt of a weapon: their blade, their fists. */
export const strikeOf = (id: string, empty: boolean): Strike | null => (empty ? FIST : (BLADES[id]?.strike ?? null));
/** What may be chosen for the second place. */
export const SECOND_IDS = [...SECONDARY_IDS, ...BLADE_IDS];

// ---------------------------------------------------------------- Attachments
/** A glass that brings things closer. `steps`: how many times, from least to most; `turns`: everything between them as well. */
export interface Glass {
  steps: readonly number[];
  turns?: boolean;
  /** Two sights in one, for near and for far: the eye changes from one to the other, nothing is turned. */
  two?: boolean;
}

/** Looking through this takes a steady hand: the breath can be held, and the hands' trembling shows. */
export const magnifies = (w: Pick<WeaponDef, 'glass'>): boolean => !!w.glass && w.glass.steps[w.glass.steps.length - 1]! >= 2;

export type AttachmentSlot = 'optic' | 'muzzle' | 'barrel' | 'underbarrel' | 'magazine' | 'laser';
/** What the places on a weapon are called. */
export const SLOTS: Record<AttachmentSlot, string> = { optic: 'Optic', muzzle: 'Muzzle', barrel: 'Barrel', underbarrel: 'Underbarrel', magazine: 'Magazine', laser: 'Laser' };

export interface StatMods {
  damageRange?: number; // multiplier on rangeStart/rangeEnd
  spreadHip?: number;
  spreadAds?: number;
  recoilV?: number;
  recoilH?: number;
  adsTime?: number;
  moveSpeed?: number;
  magSize?: number; // multiplier
  reloadTime?: number;
  adsZoom?: number;
  /** Hides you from the minimap when firing. */
  suppressed?: boolean;
  sprintToFire?: number;
}

export interface AttachmentDef {
  id: string;
  name: string;
  slot: AttachmentSlot;
  desc: string;
  mods: StatMods;
  /** Which weapon classes can mount it. */
  classes: WeaponClass[];
  model: string;
  glass?: Glass;
  /** Mastery level needed on the weapon. */
  mastery: number;
  /** What has to be paid once, in credits earned by playing, on top of that; it then fits every weapon that is far enough. */
  price?: number;
  /** What it adds to the weapon: kg, and metres at the muzzle. */
  mass: number;
  longer?: number;
}

const ALL_GUNS: WeaponClass[] = ['AR', 'SMG', 'SHOTGUN', 'SNIPER', 'DMR', 'LMG', 'PISTOL'];
const LONG_GUNS: WeaponClass[] = ['AR', 'SMG', 'DMR', 'LMG'];

export const ATTACHMENTS: Record<string, AttachmentDef> = {
  reddot: { id: 'reddot', name: 'Pinpoint Reflex', slot: 'optic', desc: 'Clean red dot. Slightly faster sight picture than iron sights.', mods: { adsTime: 0.95 }, classes: ['AR', 'SMG', 'SHOTGUN', 'DMR', 'LMG', 'PISTOL'], model: 'a_reddot', mastery: 2, mass: 0.11 },
  holo: { id: 'holo', name: 'Halo Holographic', slot: 'optic', desc: 'Wide window, ring reticle. Great for tracking targets up close.', mods: { adsTime: 0.97, adsZoom: 0.98 }, classes: ['AR', 'SMG', 'SHOTGUN', 'DMR', 'LMG'], model: 'a_holo', mastery: 6, mass: 0.34 },
  ranger3x: { id: 'ranger3x', name: 'Ranger 3x', slot: 'optic', desc: 'Magnified optic for mid-range lanes. Slower to aim.', mods: { adsTime: 1.15, moveSpeed: 0.98 }, classes: ['AR', 'DMR', 'LMG'], model: 'a_ranger', glass: { steps: [3] }, mastery: 12, mass: 0.46 },
  closed: { id: 'closed', name: 'Porthole Enclosed', slot: 'optic', desc: 'The same red dot, sealed between two panes. Rain and dirt stay outside.', mods: { adsTime: 0.98 }, classes: ['AR', 'SMG', 'SHOTGUN', 'DMR', 'LMG'], model: 'a_closed', mastery: 4, mass: 0.2 },
  skiff2x: { id: 'skiff2x', name: 'Skiff 2x', slot: 'optic', desc: 'Hardly heavier than a reflex sight, and twice as close.', mods: { adsTime: 1.08, moveSpeed: 0.99 }, classes: ['AR', 'SMG', 'DMR', 'LMG'], model: 'a_skiff', glass: { steps: [2] }, mastery: 8, mass: 0.29 },
  bastion4x: { id: 'bastion4x', name: 'Bastion 4x', slot: 'optic', desc: 'Fixed four-power combat sight. Nothing to turn, nothing to break.', mods: { adsTime: 1.2, moveSpeed: 0.98 }, classes: ['AR', 'DMR', 'LMG'], model: 'a_bastion', glass: { steps: [4] }, mastery: 15, mass: 0.5 },
  tideline: { id: 'tideline', name: 'Tideline 1-4x', slot: 'optic', desc: 'One-power for rooms, four for the street. Turns without steps.', mods: { adsTime: 1.18, moveSpeed: 0.98 }, classes: ['AR', 'DMR', 'LMG'], model: 'a_tideline', glass: { steps: [1, 2, 4], turns: true }, mastery: 13, mass: 0.56 },
  meridian: { id: 'meridian', name: 'Meridian 1-6x', slot: 'optic', desc: 'From one to six. Heavier and slower to the eye.', mods: { adsTime: 1.24, moveSpeed: 0.975 }, classes: ['AR', 'DMR', 'LMG'], model: 'a_meridian', glass: { steps: [1, 3, 6], turns: true }, mastery: 16, mass: 0.64 },
  pilot: { id: 'pilot', name: 'Pilot 1-8x', slot: 'optic', desc: 'The widest range there is on a rifle, and the weight to go with it.', mods: { adsTime: 1.3, moveSpeed: 0.97 }, classes: ['AR', 'DMR', 'LMG'], model: 'a_pilot', glass: { steps: [1, 4, 8], turns: true }, mastery: 19, mass: 0.74 },
  longwatch: { id: 'longwatch', name: 'Longwatch 4-12x', slot: 'optic', desc: 'Turns a marksman rifle into a long rifle. Of no use indoors.', mods: { adsTime: 1.32, moveSpeed: 0.96 }, classes: ['DMR'], model: 'a_longwatch', glass: { steps: [4, 8, 12], turns: true }, mastery: 17, mass: 0.88 },
  horizon: { id: 'horizon', name: 'Horizon 6-18x', slot: 'optic', desc: 'In place of the scope the rifle comes with: for the far end of the map.', mods: { adsTime: 1.12, moveSpeed: 0.98 }, classes: ['SNIPER'], model: 'a_horizon', glass: { steps: [6, 12, 18], turns: true }, mastery: 10, mass: 0.42 },
  latch3x: { id: 'latch3x', name: 'Latch 1-3x', slot: 'optic', desc: 'A holographic sight, and behind it a three-power glass on a hinge. Swing it out for rooms, back in for the street.', mods: { adsTime: 1.14, moveSpeed: 0.98 }, classes: ['AR', 'SMG', 'LMG'], model: 'a_latch', glass: { steps: [1, 3], two: true }, mastery: 10, mass: 0.58 },
  ridge4x: { id: 'ridge4x', name: 'Ridge 4x + Reflex', slot: 'optic', desc: 'Four-power sight with a small open dot on its roof. Lift the head for whoever is close.', mods: { adsTime: 1.22, moveSpeed: 0.98 }, classes: ['AR', 'DMR', 'LMG'], model: 'a_ridge', glass: { steps: [1, 4], two: true }, mastery: 18, mass: 0.57 },
  owl: { id: 'owl', name: 'Owl Night Vision', slot: 'optic', desc: 'Turns starlight into a picture. Washed out by day, and by every lamp it meets.', mods: { adsTime: 1.26, moveSpeed: 0.97 }, classes: ['AR', 'SMG', 'DMR', 'LMG'], model: 'a_owl', glass: { steps: [3] }, mastery: 14, price: 9000, mass: 0.83 },
  ember: { id: 'ember', name: 'Ember Thermal', slot: 'optic', desc: 'Shows what is warm, by day and by night. Coarse, slow to the eye, and blind through smoke.', mods: { adsTime: 1.34, moveSpeed: 0.96 }, classes: ['AR', 'DMR', 'LMG'], model: 'a_ember', glass: { steps: [2, 4] }, mastery: 20, price: 15000, mass: 0.92 },
  comp: { id: 'comp', name: 'Tidewater Compensator', slot: 'muzzle', desc: 'Tames vertical kick at the cost of a bigger flash.', mods: { recoilV: 0.85, recoilH: 1.05 }, classes: LONG_GUNS.concat(['PISTOL']), model: 'a_comp', mastery: 3, mass: 0.1, longer: 0.04 },
  suppressor: { id: 'suppressor', name: 'Hush-9 Suppressor', slot: 'muzzle', desc: 'Keeps you off the radar when firing. Slight range penalty.', mods: { suppressed: true, damageRange: 0.92, adsTime: 1.04 }, classes: ALL_GUNS, model: 'a_suppressor', mastery: 9, mass: 0.48, longer: 0.16 },
  flashhider: { id: 'flashhider', name: 'Gale Flash Hider', slot: 'muzzle', desc: 'Reduces horizontal wander.', mods: { recoilH: 0.8 }, classes: LONG_GUNS, model: 'a_flash', mastery: 5, mass: 0.08, longer: 0.03 },
  longbarrel: { id: 'longbarrel', name: 'Extended Barrel', slot: 'barrel', desc: 'Pushes damage range out. Heavier.', mods: { damageRange: 1.25, adsTime: 1.08, moveSpeed: 0.98 }, classes: ['AR', 'SMG', 'SHOTGUN', 'SNIPER', 'DMR', 'LMG'], model: 'a_longbarrel', mastery: 7, mass: 0.42, longer: 0.09 },
  shortbarrel: { id: 'shortbarrel', name: 'CQB Barrel', slot: 'barrel', desc: 'Faster handling, shorter reach.', mods: { damageRange: 0.85, adsTime: 0.9, moveSpeed: 1.02, sprintToFire: 0.85 }, classes: ['AR', 'SMG', 'SHOTGUN', 'DMR'], model: 'a_shortbarrel', mastery: 10, mass: -0.24, longer: -0.04 },
  vgrip: { id: 'vgrip', name: 'Vertical Grip', slot: 'underbarrel', desc: 'Steadier vertical recoil.', mods: { recoilV: 0.88, adsTime: 1.03 }, classes: LONG_GUNS, model: 'a_vgrip', mastery: 4, mass: 0.13 },
  agrip: { id: 'agrip', name: 'Angled Grip', slot: 'underbarrel', desc: 'Snappier aim-down-sights.', mods: { adsTime: 0.9, recoilV: 0.97 }, classes: LONG_GUNS, model: 'a_agrip', mastery: 8, mass: 0.1 },
  extmag: { id: 'extmag', name: 'Extended Mag', slot: 'magazine', desc: 'More rounds, slower reload.', mods: { magSize: 1.34, reloadTime: 1.12, adsTime: 1.03 }, classes: ['AR', 'SMG', 'DMR', 'LMG', 'PISTOL', 'SNIPER'], model: 'a_extmag', mastery: 11, mass: 0.29 },
  fastmag: { id: 'fastmag', name: 'Quickdraw Mag', slot: 'magazine', desc: 'Faster reloads.', mods: { reloadTime: 0.82 }, classes: ['AR', 'SMG', 'DMR', 'LMG', 'PISTOL', 'SNIPER'], model: 'a_fastmag', mastery: 14, mass: 0.05 },
  laser: { id: 'laser', name: 'Tac Laser', slot: 'laser', desc: 'Tighter hip-fire. Visible beam.', mods: { spreadHip: 0.72 }, classes: ['AR', 'SMG', 'SHOTGUN', 'LMG', 'PISTOL'], model: 'a_laser', mastery: 13, mass: 0.12 },
};

/** How much narrower the view gets while one looks into a magnifying glass. */
const AROUND = 0.88;

export type Loadout = Partial<Record<AttachmentSlot, string>>;

/** Where on the weapon a part hangs, metres ahead of the firing hand. */
const HANGS: Record<AttachmentSlot, (b: WeaponBuild) => number> = {
  optic: (b) => Math.min(0.14, b.reach * 0.25),
  muzzle: (b) => b.reach + 0.05,
  barrel: (b) => b.reach * 0.85,
  underbarrel: (b) => b.reach * 0.55,
  magazine: (b) => (b.stock ? 0.1 : 0),
  laser: (b) => b.reach * 0.65,
};

/** Final weapon stats after attachments. Pure, used by client + server. */
export function applyAttachments(base: WeaponDef, loadout: Loadout | undefined): WeaponDef {
  if (!loadout) return base;
  const w: WeaponDef = {
    ...base,
    damage: { ...base.damage },
    spread: { ...base.spread },
    recoil: { ...base.recoil },
    build: { ...base.build },
  };
  for (const slot of Object.keys(loadout) as AttachmentSlot[]) {
    const id = loadout[slot];
    if (!id) continue;
    const a = ATTACHMENTS[id];
    if (!a || a.slot !== slot || !a.classes.includes(base.class) || !base.slots.includes(slot)) continue;
    const m = a.mods, b = w.build, mass = b.mass + a.mass;
    b.balance = (b.balance * b.mass + HANGS[slot](base.build) * a.mass) / mass;
    b.mass = mass;
    if (a.longer) {
      b.length += a.longer;
      b.reach += a.longer;
    }
    if (m.damageRange) {
      w.damage.rangeStart *= m.damageRange;
      w.damage.rangeEnd *= m.damageRange;
    }
    if (m.spreadHip) w.spread.hip *= m.spreadHip;
    if (m.spreadAds) w.spread.ads *= m.spreadAds;
    if (m.recoilV) w.recoil.vertical *= m.recoilV;
    if (m.recoilH) w.recoil.horizontal *= m.recoilH;
    if (m.adsTime) w.adsTime *= m.adsTime;
    if (m.moveSpeed) w.moveSpeedMult *= m.moveSpeed;
    if (m.magSize) w.magSize = Math.round(w.magSize * m.magSize);
    if (m.reloadTime) {
      w.reloadTime *= m.reloadTime;
      w.reloadEmptyTime *= m.reloadTime;
    }
    if (m.adsZoom) w.adsZoom *= m.adsZoom;
    if (a.glass) {
      w.glass = a.glass;
      // only what is in the glass comes closer; what is around it stays as far away as over any other sight
      w.adsZoom = AROUND;
    }
    if (m.sprintToFire) w.sprintToFire *= m.sprintToFire;
  }
  return w;
}

export function isSuppressed(loadout: Loadout | undefined): boolean {
  return !!loadout?.muzzle && !!ATTACHMENTS[loadout.muzzle]?.mods.suppressed;
}

export function damageAt(w: WeaponDef, dist: number, zone: HitZone): number {
  const d = w.damage;
  let base: number;
  if (dist <= d.rangeStart) base = d.max;
  else if (dist >= d.rangeEnd) base = d.min;
  else base = d.max + (d.min - d.max) * ((dist - d.rangeStart) / (d.rangeEnd - d.rangeStart));
  const mult = zone === 'head' ? d.headMult : zone === 'legs' ? d.legMult : 1;
  return Math.round(base * mult);
}

export function fireInterval(w: WeaponDef): number {
  return 60 / w.rpm;
}

/** Shots-to-kill at a distance (torso) for UI and balance tests. */
export function shotsToKill(w: WeaponDef, dist: number, hp = 100, zone: HitZone = 'torso'): number {
  const per = damageAt(w, dist, zone) * w.pellets;
  return Math.ceil(hp / Math.max(1, per));
}

/** Time-to-kill in ms (torso, all hits) */
export function ttkMs(w: WeaponDef, dist: number, hp = 100): number {
  return (shotsToKill(w, dist, hp) - 1) * fireInterval(w) * 1000;
}
