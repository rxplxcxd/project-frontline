import { clamp, dirFromYawPitch, hashString, rng, vdist, type Vec3 } from './math.js';
import { createMoveState, DEFAULT_TUNING, emptyInput, lies, MoveEvent, PLAYER_RADIUS as PLAYER_R, ride, shove, Stance, stepMovement, STAND_HEIGHT, type MoveInput, type MoveState } from './movement.js';
import { BoxFlag, type CollisionWorld } from './world.js';
import { buildCollision, wade, type CapturePoint, type MapDef, type MapVariant, type SpawnPoint } from './maps/types.js';
import { Destruction, type BreakEvent } from './destruction/system.js';
import type { BlastId } from './destruction/materials.js';
import { damageAt, fireInterval, isSuppressed, stowTime, strikeOf, type HitZone, type Loadout } from './weapons.js';
import { beginReload, fumble, newWeapon, refill, workReload, type WeaponState } from './reload.js';
import { currentSpread, spreadDir, traceShot, type HitTarget, type Impact } from './combat.js';
import { Flags } from './flags.js';
import { Hill } from './hill.js';
import { swims } from './tide.js';
import { Machines, TRAIN } from './machines.js';
import { Deeds } from './deeds.js';
import { inWeather } from './storm.js';
import { Rounds, type RoundEnd } from './rounds.js';
import { Hunt, type HuntEvent } from './hunt.js';
import { Hider } from './hider.js';
import { Horde, type HordeEvent } from './horde.js';
import { Royale, type RoyaleEvent } from './royale.js';
import { Raid, type RaidEvent } from './raid.js';
import { MODES, type ModeDef, type ModeId } from './modes.js';
import { MEDALS } from './medals.js';
import { PLATE, GearSystem, KITS, newGear, type Drop, type GearId, type GearState, type KitId, type HandWork, MedId, type ThrowId } from './gear.js';
import { ducks, NavGrid, type NavData } from './nav.js';
import { BotBrain, type DifficultyId } from './bots.js';
import { weatherFor, type Scenario } from './operations.js';
import { Dark } from './dark.js';
import { Beams, loosen, newTorch, stepTorch, type TorchState } from './lamp.js';
import { NEVER } from './rig.js';
import { blastFright, chillAt, fright, hitFright, nearMiss, newBody, slipChance, stepBody, tire, TOLL, type BodyState } from './body.js';

export interface PlayerInput extends MoveInput {
  fire: boolean;
  reload: boolean;
  /** Quick melee strike (edge-triggered: a new press strikes once). */
  melee?: boolean;
  /** Held: a grenade is readied (a frag cooks); letting go throws it. */
  throwing?: boolean;
  /** Edge-triggered: use a medical item / put on an armour plate; a second press cancels. */
  heal?: boolean;
  equip?: boolean;
  /** Edge-triggered: pick up the pouch within reach. */
  take?: boolean;
  /** The light on the weapon, on or off (not a press: what it should be). Only dark maps have one. */
  lamp?: boolean;
  /** The weapon is put away: both hands are free, or have the lamp. */
  empty?: boolean;
  /** Edge-triggered: see to a lamp that has gone out or runs low (only where there are batteries). */
  lampFix?: boolean;
  /** Selected grenade (index into THROW_IDS) and medical item (index into MED_IDS, -1 = by the wound). */
  nade?: number;
  med?: number;
  /** weapon slot to hold (0 primary, 1 secondary) */
  slot: number;
  seq: number;
  /** Online, where there are trains and lifts: the time they stood at when this step was taken on the player's own device. */
  clock?: number;
  /**
   * With the trigger pulled: the point the sights (or the crosshair) are on in the player's picture. The shot goes there from wherever the
   * eye of the simulation is; the view (`yaw`, `pitch`) only steers. Without it a shot goes along the view.
   */
  at?: Vec3;
  /** The moment of the match (s) at which the others were shown in the picture this was pressed at. Only over a network. */
  seen?: number;
}

/** How far from the view a shot may go at most (cosine): enough for a crosshair seen from over the shoulder with something close in front of it. */
const AIM_OFF = Math.cos(0.65);

/** With nothing in the hands one goes and runs this much faster than the table says; the lightest weapon has 1.07. */
export const EMPTY_PACE = 1.14;

export const emptyPlayerInput = (): PlayerInput => ({ ...emptyInput(), fire: false, reload: false, melee: false, throwing: false, heal: false, equip: false, take: false, nade: 0, med: -1, slot: 0, seq: 0 });

/**
 * Joins an input that no simulation step has used yet with the next one. On screens faster than the
 * simulation some frames run no step; without this a tap that lasts one such frame would be lost.
 */
export function mergeInput(unused: PlayerInput | null, next: PlayerInput): PlayerInput {
  if (!unused) return next;
  return {
    ...next,
    jump: next.jump || unused.jump,
    fire: next.fire || unused.fire,
    reload: next.reload || unused.reload,
    melee: next.melee || unused.melee,
    throwing: next.throwing || unused.throwing,
    heal: next.heal || unused.heal,
    equip: next.equip || unused.equip,
    take: next.take || unused.take,
    at: next.at ?? unused.at,
  };
}

/** Whoever pulls the trigger this little too early (s) still gets the shot: the bolt, the draw or the end of a sprint were almost there. */
const EARLY = 0.15;
/** A shotgun that was being loaded has to come back up before it can fire, and a pull is remembered for a moment longer than that: a tap is enough. */
const BACK_UP = 0.18, EARLY_SHELLS = 0.2;
/** Off a ladder or a wall no weapon is up sooner than this (s), however light it is. */
export const RAISE = 0.19;

/** What experience was given for. */
export type XpSource = 'combat' | 'medals' | 'world' | 'finish' | 'win';

/** How a match ended for one player; `podium`: among the first of a match without teams, which counts as a win. */
export type Outcome = 'win' | 'podium' | 'draw' | 'loss';

export interface PlayerStats {
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  streak: number;
  bestStreak: number;
  headshots: number;
  shots: number;
  hits: number;
  damage: number;
  deathsSinceKill: number;
  longest: number;
  slideKills: number;
  medals: Record<string, number>;
  xp: number;
  captures: number;
  confirms: number;
  /** The same experience by what it was given for, and by weapon; the parts add up to `xp`. */
  xpBy: Record<XpSource, number>;
  weaponXp: Record<string, number>;
  /** Kills by cause: a weapon's id, 'frag', 'melee', 'barrel' … */
  weaponKills: Record<string, number>;
}

export const newStats = (): PlayerStats => ({
  kills: 0, deaths: 0, assists: 0, score: 0, streak: 0, bestStreak: 0, headshots: 0, shots: 0, hits: 0, damage: 0, deathsSinceKill: 0, longest: 0, slideKills: 0, medals: {}, xp: 0, captures: 0, confirms: 0,
  xpBy: { combat: 0, medals: 0, world: 0, finish: 0, win: 0 }, weaponXp: {}, weaponKills: {},
});

const add = (m: Record<string, number>, k: string, n: number): void => {
  m[k] = (m[k] ?? 0) + n;
};

/** Books experience on the match. What the end of it brings goes to the weapon that did most of the work, not to the one that happens to be in the hand. */
export function tallyXp(st: PlayerStats, amount: number, src: XpSource, inHand: string | undefined): void {
  if (!amount) return;
  st.xp += amount;
  st.xpBy[src] += amount;
  const most = Object.entries(st.weaponXp).sort((a, b) => b[1] - a[1])[0]?.[0];
  const gun = src === 'finish' || src === 'win' ? most ?? inHand : inHand;
  if (gun) add(st.weaponXp, gun, amount);
}

export function tallyKill(st: PlayerStats, weapon: string, hs: boolean, dist: number): void {
  st.streak++;
  st.bestStreak = Math.max(st.bestStreak, st.streak);
  if (hs) st.headshots++;
  st.longest = Math.max(st.longest, dist);
  add(st.weaponKills, weapon, 1);
}

/** How many of a match without teams stand on the podium: three, but never more than half of them. */
export const podium = (players: number): number => Math.max(1, Math.min(3, Math.floor(players / 2)));

/** The result for one player; `place` 1 is the best. */
export function outcomeOf(teams: boolean, winner: number, team: number, place: number, players: number): Outcome {
  if (teams) return winner < 0 ? 'draw' : winner === team ? 'win' : 'loss';
  return place === 1 ? 'win' : place <= podium(players) ? 'podium' : 'loss';
}

/** What a match came to for one player. */
export interface PlayerResult {
  outcome: Outcome;
  stats: PlayerStats;
  /** 1 = first of all. */
  place: number;
  /** Seconds from the moment the player first stood in the match to its end. */
  duration: number;
}

export interface PlayerState {
  id: string;
  name: string;
  team: number;
  isBot: boolean;
  difficulty?: DifficultyId;
  faction: string;
  look: number;
  move: MoveState;
  yaw: number;
  pitch: number;
  hp: number;
  alive: boolean;
  deathTime: number;
  respawnAt: number;
  protectUntil: number;
  weapons: WeaponState[];
  current: number;
  equipEnd: number;
  sprintEnd: number;
  /** The weapon that was being loaded when both hands were needed elsewhere; -1 none. */
  resume: number;
  adsT: number;
  stats: PlayerStats;
  damageLog: { from: string; dmg: number; t: number }[];
  lastDamageTime: number;
  /** Who did it; empty when nobody. */
  lastFoe: string;
  lastKiller: string | null;
  input: PlayerInput;
  lastSeq: number;
  /** server side lag compensation (seconds to rewind) */
  rewind: number;
  lastKillTime: number;
  multi: number;
  bounty: boolean;
  secondWind: boolean;
  /** Visual aim recoil offset (bots) */
  recoilP: number;
  /** Earliest time of the next melee strike, and whether melee was held last frame. */
  meleeNext: number;
  /** Until then the light of one's own muzzle shows where one is. */
  flashUntil: number;
  meleeHeld: boolean;
  /** The light on the weapon is on (lamp.ts). */
  lamp: boolean;
  /** Nothing in the hands but, in the dark, the lamp: the weapon is put away, and one runs faster. */
  empty: boolean;
  /** Batteries and contacts of both lamps. */
  torch: TorchState;
  /** Grenades, medicine, plates and their timers (see gear.ts). */
  gear: GearState;
  kit: KitId;
  /** How out of breath, how much under pressure, how cold (body.ts). */
  body: BodyState;
  /** Match time at which this player first stood in it; -1 before that. */
  since: number;
}

export interface KcTag {
  id: number;
  pos: Vec3;
  team: number;
  victim: string;
  expires: number;
}

export interface CapturePointState {
  id: string;
  owner: number;
  capTeam: number;
  progress: number;
  contested: boolean;
  /** King of the Hill: match time at which another place counts. */
  until?: number;
}

export type GameEvent =
  | RoyaleEvent
  | RaidEvent
  | HordeEvent
  | HuntEvent
  | { t: 'shot'; id: string; w: string; o: Vec3; e: Vec3[]; imp: Impact[]; sup: boolean }
  /** `ab`: damage the armour took, `ar`: armour left (both only when armour was hit). */
  | { t: 'hit'; a: string; v: string; dmg: number; zone: HitZone; hp: number; from: Vec3; ab?: number; ar?: number }
  | { t: 'kill'; k: string; v: string; w: string; hs: boolean; dist: number; assists: string[]; medals: string[]; pos: Vec3 }
  | { t: 'spawn'; id: string }
  /** `slip`: the hands will miss once (see `fumble`). */
  | { t: 'reload'; id: string; slip?: true }
  | { t: 'empty'; id: string }
  /** A weapon was put away for free hands, or taken up again. */
  | { t: 'stow'; id: string; on: boolean }
  /** `medal`: which one it was for. */
  | { t: 'xp'; id: string; amount: number; reason: string; src: XpSource; medal?: string }
  /** `ls`: landing speed (m/s) when `ev` has MoveEvent.Land; later ticks reset the state's own value. */
  | { t: 'move'; id: string; ev: number; ls?: number }
  | { t: 'tag'; tag: KcTag }
  | { t: 'tagTaken'; tagId: number; by: string; confirm: boolean }
  | { t: 'capture'; point: string; team: number; by: string[] }
  /** Another place counts from now on. */
  | { t: 'hill'; id: string }
  /** A lever was thrown, a load sent on its way: to which place or track. */
  | { t: 'machine'; id: string; to: number; by: string }
  /** The flag of `team`; `id`: by whom (empty: it went home by itself). */
  | { t: 'flag'; how: 'taken' | 'dropped' | 'returned' | 'scored'; team: number; id: string; at?: Vec3 }
  /** A round: everybody is at their start, it is on, or it is over (`winner`, `why`). */
  | { t: 'round'; n: number; phase: 'prep' | 'live' | 'over'; winner?: number; why?: RoundEnd }
  /** The charge was picked up, lost, set or taken apart. */
  | { t: 'case'; how: 'taken' | 'lost' | 'armed' | 'disarmed'; id: string; at?: Vec3; site?: string }
  | { t: 'end'; winner: number; winnerId: string | null; reason: 'score' | 'time' }
  | { t: 'swap'; id: string; slot: number }
  /** Melee strike; `v` is the player struck, if any. */
  | { t: 'melee'; id: string; v: string; /** With what: the butt of a weapon if nothing is said. */ by?: string }
  /** Grenade readied, thrown (with its launch state, so clients fly it themselves) and gone off. */
  | { t: 'pull'; id: string; k: ThrowId }
  | { t: 'throw'; id: string; pid: number; k: ThrowId; o: Vec3; v: Vec3; fuse: number }
  | { t: 'boom'; pid: number; k: ThrowId; pos: Vec3; by: string; /** A cloud that is no grenade's: how long it stands (s). */ secs?: number }
  | { t: 'flash'; v: string; by: string; dur: number }
  /** Medical item or plate: started, finished, or put away (also a grenade put away). */
  | { t: 'use'; id: string; item: HandWork; dur: number }
  | { t: 'used'; id: string; item: HandWork }
  /** A lamp in one's own hands: a contact came loose, a blow brought it back, a fresh battery sits. */
  | { t: 'torch'; id: string; k: 'fault' | 'back' | 'fresh' }
  | { t: 'cancel'; id: string }
  /** Pouch of a fallen player: appeared, or gone (`by` empty: it expired). */
  | { t: 'drop'; d: Drop }
  | { t: 'taken'; did: number; by: string; item: GearId; n: number }
  /** Something of the map broke, cracked, was thrown over, fell or went up (destruction/system.ts). */
  | BreakEvent;

export interface MatchConfig {
  mapId: string;
  mode: ModeId;
  scoreLimit?: number;
  timeLimit?: number;
  botDifficulty: DifficultyId;
  seed: number;
  scenario: Scenario;
  lagCompensation?: boolean;
  /** How often reloads go wrong under heavy pressure, as a share of the usual (0 = never); the mode's own word counts if this is left out. */
  slips?: number;
}

export interface AddPlayerOpts {
  id: string;
  name: string;
  team?: number;
  isBot?: boolean;
  difficulty?: DifficultyId;
  primary?: string;
  secondary?: string;
  loadouts?: Record<string, Loadout>;
  look?: number;
  kit?: KitId;
}

/** Trains and lifts are taken where a player's own device had them, up to this far from the server's own time (s). */
const AWRY = 0.25;
const REGEN_DELAY = 4.5;
const REGEN_RATE = 32;
const MAX_HP = 100;
const MULTI_WINDOW = 4.0;
const HISTORY = 1.0;
/** Melee: reach from the eye, half-angle of the strike cone, damage (front / from behind), cooldown. */
export const MELEE = { range: 2.1, cone: 0.95, damage: 55, backstab: 100, cooldown: 0.85, lockout: 0.4 } as const;

const same = (a: Vec3, x: number, y: number, z: number): boolean => a.x === x && a.y === y && a.z === z;

const navCache = new Map<string, NavGrid>();
/** Maps whose grid is being built elsewhere (null) or has arrived (the data). */
const navOutside = new Map<string, NavData | null>();

/**
 * Large maps take seconds to analyse. A client announces that a worker does it (`null`) and hands
 * the result in later; until then bots hold their position instead of freezing the first step.
 * `undefined` takes the announcement back: the grid is then built on first use as usual.
 */
export function provideNav(mapId: string, data: NavData | null | undefined): void {
  if (data === undefined) navOutside.delete(mapId);
  else navOutside.set(mapId, data);
}
export const hasNav = (mapId: string): boolean => navCache.has(mapId) || !!navOutside.get(mapId);

export class Match {
  readonly map: MapDef;
  readonly world: CollisionWorld;
  /** What of the map is broken, and everything that breaks it. */
  readonly destruction: Destruction;
  readonly mode: ModeDef;
  readonly cfg: MatchConfig;
  /** The weather it is played in. */
  readonly weather: MapVariant | undefined;
  /** Who is to be seen at night. */
  readonly dark: Dark;
  readonly beams: Beams;
  readonly players = new Map<string, PlayerState>();
  readonly bots = new Map<string, BotBrain>();
  time = 0;
  teamScore = [0, 0];
  events: GameEvent[] = [];
  ended = false;
  winner = -1;
  winnerId: string | null = null;
  private endedAt = 0;
  tags: KcTag[] = [];
  points: CapturePointState[] = [];
  /** Recent gunshots bots can hear. */
  noises: { pos: Vec3; t: number; id: string; sup: boolean }[] = [];
  scoreLimit: number;
  timeLimit: number;
  private own = true;
  /** False on an online client: health, projectiles, pouches and damage to the map then come from the server only. */
  get authority(): boolean {
    return this.own;
  }
  set authority(v: boolean) {
    this.own = v;
    this.destruction.authority = v;
  }
  readonly gear: GearSystem;
  /** Rounds, roles and the charge; null in modes where everybody comes back. */
  readonly rounds: Rounds | null;
  /** One side is things of the map, the other looks for them (hunt.ts). */
  readonly hunt: Hunt | null;
  private hiders = new Map<string, Hider>();
  readonly hill: Hill | null;
  readonly flags: Flags | null;
  /** The plane, the ring and what lies about; null in every other mode. */
  readonly royale: Royale | null;
  /** A raid for what is worth carrying home (raid.ts); its things are those of `royale`. */
  readonly raid: Raid | null = null;
  /** The dead of the night, and what the watch does against them. */
  horde: Horde | null = null;
  private ticks = 0;
  /** Trains, lifts, cranes, doors. */
  readonly machines: Machines | null;
  /** What working the world has brought to whom. */
  readonly deeds = new Deeds(this);
  private tagSeq = 1;
  private firstBlood = false;
  private domAccum = 0;
  /** pr: body yaw while prone (null standing or crouched); the prone hitbox lies along it */
  private history = new Map<string, { t: number; x: number; y: number; z: number; h: number; pr: number | null; on: number }[]>();
  rand: () => number;
  private navGrid: NavGrid | null = null;
  private shut = '';

  constructor(map: MapDef, cfg: MatchConfig) {
    this.map = map;
    this.cfg = cfg;
    this.world = buildCollision(map);
    this.mode = MODES[cfg.mode];
    const weather = (this.weather = map.variants[weatherFor(cfg.scenario.operation, map.id)] ?? Object.values(map.variants)[0]);
    this.machines = map.machines?.length ? new Machines(map.machines.map((d) => (d.kind === 'storm' ? inWeather(d, weather?.waves ?? 0) : d.kind === 'flare' && !weather?.dark ? { ...d, first: NEVER } : d.kind === 'gust' && (weather?.rain ?? 0) > 0.5 ? { ...d, every: 40, first: 20 } : d)), this.world) : null;
    this.dark = new Dark(map, this.weather, this.world, this.machines);
    this.beams = new Beams(this.world, (p) => this.eyePos(p));
    if (this.machines) this.machines.pinned = cfg.mode === 'dom' || cfg.mode === 'koth';
    this.scoreLimit = cfg.scoreLimit ?? this.mode.scoreLimit;
    this.timeLimit = cfg.timeLimit ?? this.mode.timeLimit;
    this.rand = rng(cfg.seed);
    this.gear = new GearSystem(this);
    this.rounds = this.mode.rounds && map.siege ? new Rounds(this, this.mode.rounds) : null;
    this.hunt = this.mode.id === 'ph' ? new Hunt(this) : null;
    this.hill = this.mode.id === 'koth' && map.hills?.length ? new Hill(this, map.hills) : null;
    this.flags = this.mode.id === 'ctf' && map.flags ? new Flags(this, map.flags) : null;
    const d = (this.destruction = new Destruction(map, this.world));
    d.emit = (e) => this.events.push(e);
    d.bodies = {
      each: (f) => {
        for (const p of this.players.values()) if (p.alive) f(p.id, p.move.pos, p.move.height);
      },
      crush: (id, dmg, by, from) => {
        const v = this.players.get(id), a = this.players.get(by) ?? null;
        // like an explosion: no friendly fire
        if (!v || (a && a !== v && !this.isEnemy(a, v))) return;
        this.applyDamage(v, a, Math.round(dmg), 'torso', 'debris', a ? Math.hypot(a.move.pos.x - v.move.pos.x, a.move.pos.z - v.move.pos.z) : 0, from, false, false);
      },
    };
    d.onChange = (a, th) => {
      this.dark?.forget();
      if (th?.kind !== 'tree') this.navGrid?.touch(a.min, a.max);
    };
    d.onBurst = (k, at, by) => {
      this.noises.push({ pos: at, t: this.time, id: by, sup: false });
      this.gear.harm({ x: at.x, y: at.y + 0.12, z: at.z }, k, by);
      this.dropRiders();
    };
    this.royale = (this.mode.id === 'br' || (this.mode.id === 'sv' && map.coves?.length)) && map.loot?.length ? new Royale(this) : null;
    if (this.royale?.grounded) this.raid = new Raid(this);
    if (this.mode.id === 'nw' && map.night) this.horde = new Horde(this, map.night);
    if (this.mode.id === 'dom') this.points = map.capture.map((c) => ({ id: c.id, owner: -1, capTeam: -1, progress: 0, contested: false }));
  }

  get nav(): NavGrid {
    if (!this.navGrid) {
      let base = navCache.get(this.map.id);
      if (!base) {
        // built from the map as it was before this match broke anything
        base = this.world.still(() => new NavGrid(this.destruction.states.size ? buildCollision(this.map, true) : this.world, this.map, undefined, navOutside.get(this.map.id) ?? undefined));
        navCache.set(this.map.id, base);
        navOutside.delete(this.map.id);
      }
      const nav = (this.navGrid = base.fork(this.world));
      this.destruction.eachChange((a) => nav.touch(a.min, a.max));
    }
    return this.navGrid;
  }

  /** False while a worker still builds the grid of this map. */
  get navReady(): boolean {
    return this.navGrid !== null || navCache.has(this.map.id) || navOutside.get(this.map.id) !== null;
  }

  // ------------------------------------------------------------------ players
  addPlayer(o: AddPlayerOpts): PlayerState {
    const team = this.horde ? 0 : (o.team ?? (this.mode.teams ? this.smallerTeam() : -1));
    const faction = team >= 0 ? this.cfg.scenario.teamFactions[team]! : this.cfg.scenario.teamFactions[hashString(o.id) % 2]!;
    const p: PlayerState = {
      id: o.id,
      name: o.name,
      team,
      isBot: !!o.isBot,
      difficulty: o.difficulty,
      faction,
      look: o.look ?? hashString(o.id),
      move: createMoveState({ x: 0, y: 0, z: 0 }),
      yaw: 0,
      pitch: 0,
      hp: MAX_HP,
      alive: false,
      deathTime: -10,
      respawnAt: this.time + (this.players.size === 0 ? 0 : 0.2),
      protectUntil: 0,
      weapons: [newWeapon(o.primary ?? 'kv7', o.loadouts), newWeapon(o.secondary ?? 'p9', o.loadouts)],
      current: 0,
      equipEnd: 0,
      sprintEnd: -10,
      resume: -1,
      adsT: 0,
      stats: newStats(),
      damageLog: [],
      lastDamageTime: -10,
      lastFoe: '',
      lastKiller: null,
      input: emptyPlayerInput(),
      lastSeq: 0,
      rewind: 0,
      lastKillTime: -10,
      multi: 0,
      bounty: false,
      secondWind: false,
      recoilP: 0,
      meleeNext: 0,
      flashUntil: 0,
      meleeHeld: false,
      lamp: false,
      empty: false,
      torch: newTorch(),
      gear: newGear(o.kit),
      kit: o.kit ?? 'assault',
      body: newBody(),
      since: -1,
    };
    this.players.set(p.id, p);
    if (p.isBot) this.bots.set(p.id, new BotBrain(p.id, p.difficulty ?? this.cfg.botDifficulty, hashString(p.id) ^ this.cfg.seed));
    return p;
  }

  /** A place that is held or fought for, by the id in `points`. */
  placeOf(id: string): CapturePoint | undefined {
    return (this.hill?.places ?? this.map.capture).find((c) => c.id === id);
  }

  removePlayer(id: string): void {
    const gone = this.players.get(id);
    if (gone) {
      this.rounds?.left(gone);
      this.flags?.fell(gone);
    }
    this.players.delete(id);
    this.hiders.delete(id);
    this.bots.delete(id);
    this.history.delete(id);
  }

  private hider(p: PlayerState): Hider {
    let h = this.hiders.get(p.id);
    if (!h) this.hiders.set(p.id, (h = new Hider(hashString(p.id) ^ this.cfg.seed)));
    return h;
  }

  smallerTeam(): number {
    let a = 0, b = 0;
    for (const p of this.players.values()) {
      if (p.team === 0) a++;
      else if (p.team === 1) b++;
    }
    return a <= b ? 0 : 1;
  }

  isEnemy(a: PlayerState, b: PlayerState): boolean {
    if (a.id === b.id) return false;
    if (this.raid) return this.raid.enemies(a, b);
    if (!this.mode.teams) return true;
    return a.team !== b.team;
  }

  /** New weapons at once; a new kit is handed out at the next spawn. */
  setLoadout(id: string, primary: string, secondary: string, loadouts: Record<string, Loadout>, kit?: KitId): void {
    const p = this.players.get(id);
    if (!p) return;
    if (kit && KITS[kit]) p.kit = kit;
    p.weapons = [newWeapon(primary, loadouts), newWeapon(secondary, loadouts)];
    p.current = 0;
    p.empty = false;
  }

  // ------------------------------------------------------------------ spawning
  private chooseSpawn(p: PlayerState): SpawnPoint {
    const early = this.time < 4 || !!this.rounds || !!this.hunt || !!this.flags, side = this.rounds?.side(p) ?? p.team;
    let cands = this.map.spawns.filter((s) => (this.mode.teams ? (early ? s.team === side : s.team === side || s.team === -1) : true));
    if (!cands.length) cands = this.map.spawns;
    let best = cands[0]!;
    let bestScore = -Infinity;
    for (const s of cands) {
      let minEnemy = 999;
      let mates = 0;
      let seen = 0;
      for (const o of this.players.values()) {
        if (!o.alive || o.id === p.id) continue;
        const d = vdist(o.move.pos, s.pos);
        if (this.isEnemy(p, o)) {
          minEnemy = Math.min(minEnemy, d);
          if (d < 45) {
            const eye = { x: o.move.pos.x, y: o.move.pos.y + 1.6, z: o.move.pos.z };
            const tgt = { x: s.pos.x, y: s.pos.y + 1.4, z: s.pos.z };
            const dir = { x: tgt.x - eye.x, y: tgt.y - eye.y, z: tgt.z - eye.z };
            const len = Math.hypot(dir.x, dir.y, dir.z);
            const hit = this.world.raycast(eye, { x: dir.x / len, y: dir.y / len, z: dir.z / len }, len, BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE);
            if (!hit) seen++;
          }
        } else if (d < 22) mates++;
      }
      // occupied?
      let blocked = false;
      for (const o of this.players.values()) if (o.alive && vdist(o.move.pos, s.pos) < 1.2) blocked = true;
      if (blocked || this.machines?.danger(s.pos, 12)) continue;
      const score = Math.min(minEnemy, 40) * 1.0 - seen * 30 + mates * 4 + this.rand() * 6 + (s.team === side ? 3 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    return best;
  }

  /** Back in the match, or into the next round. */
  respawn(p: PlayerState): void {
    if (p.since < 0) p.since = this.time;
    if (!this.royale && !this.horde) {
      const s = this.chooseSpawn(p);
      p.move = createMoveState(s.pos);
      p.move.onGround = true;
      p.yaw = s.yaw;
    }
    p.pitch = 0;
    p.hp = MAX_HP;
    p.alive = true;
    p.protectUntil = this.time + 1.6;
    p.damageLog = [];
    p.current = 0;
    p.empty = false;
    p.gear = newGear(p.kit);
    p.body = newBody();
    p.equipEnd = this.time + 0.35;
    if (this.royale) this.royale.board(p);
    else if (this.horde) this.horde.board(p);
    else p.weapons.forEach(refill);
    this.history.set(p.id, []);
    this.events.push({ t: 'spawn', id: p.id });
    this.bots.get(p.id)?.onSpawn(this, p);
  }

  // ------------------------------------------------------------------ simulation
  setInput(id: string, input: PlayerInput): void {
    const p = this.players.get(id);
    if (!p) return;
    p.input = input;
  }

  /** Lets in at once whoever is due, before the first step: what stands around them has to be loaded by then. */
  open(): void {
    if (this.rounds) return this.rounds.open();
    if (this.hunt) return this.hunt.open();
    for (const p of this.players.values()) if (!p.alive && this.time >= p.respawnAt) this.respawn(p);
  }

  /** Full fixed step: bots think, every player moves/fires, mode logic runs. */
  step(dt: number, stepHumans = true): void {
    if (this.ended) {
      this.time += dt;
      return;
    }
    this.time += dt;
    if (this.machines) {
      this.machines.place(this.time);
      const l = this.machines.leapt(this.time - dt, this.time);
      if (l) this.gear.leap(l);
      // (online every side reckons it for itself: that is less than to send it all the time)
      this.machines.spin([...(this.flags?.lying() ?? []), ...(this.rounds?.lying() ?? [])]);
    }
    this.ticks++;
    while (this.noises.length && this.noises[0]!.t < this.time - 1.0) this.noises.shift();
    for (const p of this.players.values()) {
      if (!p.alive) {
        if (!this.rounds && !this.hunt && !((this.royale || this.horde) && p.since >= 0) && this.time >= p.respawnAt) this.respawn(p);
        // (whoever fell on a wagon goes along with it)
        else if (this.machines) ride(p.move, this.world);
        continue;
      }
      if (p.isBot) {
        const brain = this.bots.get(p.id), pace = this.royale ? this.royale.pace(p) : 1, long = dt * pace;
        // (far from everybody who looks: seldom, but as far each time)
        if (pace > 1 && (this.ticks + (this.royale!.of.get(p.id)?.seat ?? 0)) % pace) continue;
        const mate = this.horde?.mates.get(p.id);
        if (mate) mate.update(this, this.horde!, p, dt);
        else if (this.hunt?.hides(p)) this.hider(p).update(this, this.hunt, p, dt);
        else if (brain) {
          brain.update(this, p, long);
          // through what is too low to stand up in
          if ((this.map.low && ducks(this.map, p.move.pos)) || this.machines?.duck(p.move.pos)) (p.input.crouch = true), (p.input.sprint = p.input.jump = false);
        }
        // (thinking may be seldom, walking not: in one long stride somebody ends up inside a crate, and stays there)
        for (let k = Math.ceil(pace / 2), i = 0; i < k && p.alive; i++) this.stepPlayer(p, p.input, long / k);
      } else if (stepHumans) {
        this.stepPlayer(p, p.input, dt);
      } else if (this.machines) ride(p.move, this.world);
    }
    this.gear.tick(dt);
    this.destruction.tick(dt);
    if (this.own && this.navGrid) {
      this.world.still(() => this.navGrid!.refresh());
      if (this.machines) {
        const z = this.machines.zones();
        if (z.key !== this.shut) (this.shut = z.key), (this.navGrid.sea = this.machines.tide()?.level ?? -Infinity), this.navGrid.shut(z.list);
      }
    }
    if (this.own) this.machines?.tick(this);
    this.tickMode(dt);
    this.recordHistory();
    this.checkEnd();
  }

  /** How much armour the plates can add up to. */
  armorMax(id: string): number {
    return this.royale ? this.royale.armorMax(id) : PLATE.max;
  }

  /** One step of movement the way this player can move right now; with `body`, a copy, only to see where it leads. */
  walk(p: PlayerState, inp: PlayerInput, dt: number, body = p.move): number {
    const busy = this.gear.busy(p);
    const slow = this.hunt?.pace(p) ?? null, thing = slow !== null && this.hunt!.hides(p);
    const ev = this.tread(body, { ...inp, ads: inp.ads && !busy, sprint: inp.sprint && !inp.fire && !busy }, dt, thing ? slow / DEFAULT_TUNING.crouchSpeed : (this.free(p, inp) ? EMPTY_PACE : p.weapons[p.current]!.def.moveSpeedMult) * (slow ?? 1) * (this.raid?.pace(p) ?? 1) * this.gear.speed(p) * (this.horde?.slow(p, inp) ?? 1));
    this.hunt?.shoulder(p, body);
    return ev;
  }

  /** One step of these feet, with what the ship does to them: a wave that pushes, water one wades through. */
  tread(body: MoveState, inp: MoveInput, dt: number, mult: number): number {
    const w = this.machines && (this.machines.storm >= 0 || this.machines.jet >= 0 || this.machines.wind >= 0) ? this.machines.weather(body.pos, body.height) : null;
    if (w && (w.push || w.side) && !body.mantle && !body.zip && !body.ladder) shove(body, this.world, (w.side ?? 0) * dt, w.push * dt);
    return stepMovement(body, inp, dt, this.world, mult * (w?.slow ?? 1) * wade(this.map, body.pos));
  }

  /** Can a shot come of this input: from the trigger as it is now, or from a pull that is still waiting? */
  mayFire(p: PlayerState, inp: PlayerInput): boolean {
    return inp.fire || p.weapons[p.current]!.pull > 0;
  }

  /** Has this moment come? A clock that adds up steps misses a round number by a hair, and a hair is a whole step. */
  private due(t: number): boolean {
    return this.time + 1e-6 >= t;
  }

  /** Advances one player by one input frame (used by server for queued inputs and by offline step). */
  stepPlayer(p: PlayerState, inp: PlayerInput, dt: number): void {
    if (!p.alive) return;
    if (!this.own || !this.machines || inp.clock === undefined) return this.act(p, inp, dt);
    // Trains and lifts stand for this step where they stood on the player's own device, or nobody could jump onto one
    // there without being put right here. Not by more than a line may be uneven.
    this.machines.place(clamp(inp.clock, this.time - AWRY, this.time + AWRY));
    this.act(p, inp, dt);
    this.machines.place(this.time);
    ride(p.move, this.world);
  }

  /** Is this somebody who has put their weapon away and wants it to stay there? Told by the input alone: a device that looks ahead comes to the same. */
  private free(p: PlayerState, inp: PlayerInput): boolean {
    return !!inp.empty && !inp.ads && !inp.reload && inp.slot === p.current && !this.horde?.downed(p.id);
  }

  /** The weapon goes away or comes up again. */
  private hold(p: PlayerState, inp: PlayerInput): void {
    const want = this.free(p, inp), w = p.weapons[p.current]!;
    if (want === p.empty) return;
    p.empty = want;
    if (want) {
      // (what the hands were at with it goes on when it is back)
      if (w.reloading) (w.reloading = false), (p.resume = p.current);
      w.pull = 0;
    } else if (inp.slot === p.current) p.equipEnd = Math.max(p.equipEnd, this.time + w.def.equipTime);
    this.events.push({ t: 'stow', id: p.id, on: want });
  }

  private act(p: PlayerState, inp: PlayerInput, dt: number): void {
    if (this.rounds) inp = this.rounds.hands(p, inp);
    if (this.royale) {
      if (this.royale.fly(p, inp, dt)) return;
      // (what the last step loaded came out of the bag)
      this.royale.drain(p);
      this.royale.hands(p, inp);
      if (this.raid) inp = this.raid.hands(p, inp, dt);
    }
    if (this.horde) inp = this.horde.hands(p, inp);
    if (this.hunt) inp = this.hunt.hands(p, inp, dt);
    if (this.machines && !this.hunt && !this.rounds?.may(p) && !this.horde?.offer(p)) inp = this.machines.hands(p, inp, this);
    p.yaw = inp.yaw;
    p.pitch = clamp(inp.pitch, -1.45, 1.45);
    const free = p.empty;
    this.hold(p, inp);
    stepTorch(this, p, inp, dt);
    this.gear.step(p, inp, dt);
    if (p.empty && (inp.ads || inp.reload)) inp = { ...inp, ads: false, reload: false };
    const blade = strikeOf(p.weapons[p.current]!.id, p.empty);
    // whoever has no gun in the hands strikes with them: on and on as long as the finger is down
    if (blade && inp.fire) p.meleeHeld = false;
    if (blade && (inp.fire || inp.ads)) inp = { ...inp, fire: false, ads: false, melee: !!inp.fire || inp.melee };
    const busy = this.gear.busy(p);
    if (busy && (inp.fire || inp.ads || inp.reload)) inp = { ...inp, fire: false, ads: false, reload: false };
    const w = p.weapons[p.current]!;
    // weapon swap
    if (inp.slot !== p.current && inp.slot >= 0 && inp.slot < p.weapons.length) {
      p.current = inp.slot;
      const nw = p.weapons[p.current]!;
      w.reloading = false;
      p.equipEnd = this.time + (free ? 0 : stowTime(w.def)) + nw.def.equipTime;
      this.events.push({ t: 'swap', id: p.id, slot: p.current });
    }
    const cw = p.weapons[p.current]!;
    const adsTarget = inp.ads && p.move.stance !== Stance.Slide && !p.move.mantle ? 1 : 0;
    this.feel(p, dt);
    p.adsT = clamp(p.adsT + (adsTarget ? dt / cw.def.adsTime : -dt / (cw.def.adsTime * 0.8)), 0, 1);
    const vx = p.move.vel.x, vz = p.move.vel.z, before = Math.hypot(vx, vz);
    const ev = this.walk(p, inp, dt);
    // stopped dead by something light: a pane, a cardboard box, a thin fence
    if (before > 4.6 && this.own && (p.move.vel.x * vx + p.move.vel.z * vz) / before < before * 0.6 && this.destruction.bump(p.move.pos, p.move.height, vx / before, vz / before, before, p.id)) {
      p.move.vel.x = vx * 0.85;
      p.move.vel.z = vz * 0.85;
    }
    if (ev & MoveEvent.Jump) tire(p.body, TOLL.jump);
    if (ev & MoveEvent.Mantle) tire(p.body, TOLL.climb);
    if (ev) this.events.push(ev & MoveEvent.Land ? { t: 'move', id: p.id, ev, ls: Math.round(p.move.landSpeed * 10) / 10 } : { t: 'move', id: p.id, ev });
    if (ev & MoveEvent.Struck && this.own) {
      const under = p.move.struck === 2;
      this.applyDamage(p, null, under ? TRAIN.under : TRAIN.aside, 'torso', 'train', 0, { x: p.move.pos.x, y: p.move.pos.y + 1, z: p.move.pos.z }, false, false);
      for (const id of this.machines?.senders() ?? []) this.deeds.effect(id, p, 'Caught by your train');
      if (!p.alive) return;
    }
    // hands that ran, hung on a wall or a ladder have to bring the weapon up first
    const climbs = p.move.ladder || !!p.move.mantle?.both || swims(this.map, this.world, p.move);
    if (p.move.sprinting) p.sprintEnd = this.time;
    else if (climbs) p.sprintEnd = this.time + Math.max(0, RAISE - cw.def.sprintToFire);
    // no hand is left for a magazine: loading waits, and goes on by itself afterwards
    if ((climbs || p.move.mantle || p.move.zip) && cw.reloading) {
      cw.reloading = false;
      p.resume = p.current;
    }

    // death by falling overboard
    if (p.move.pos.y < this.map.killY) {
      this.applyDamage(p, null, 999, 'torso', 'fall', 0, { x: p.move.pos.x, y: p.move.pos.y + 5, z: p.move.pos.z }, false, false);
      return;
    }

    // a pull of the trigger waits a moment for what is almost ready
    const shells = cw.def.perShellReload !== undefined, early = shells ? EARLY_SHELLS : EARLY;
    if (inp.fire && !cw.triggerHeld) cw.pull = this.time + early;
    cw.triggerHeld = inp.fire;

    // loading
    if (cw.reloading) {
      workReload(cw, this.time);
      if (this.due(cw.reloadEnd)) {
        cw.reloading = false;
        // after the one through the port the weapon has to be turned over first
        if (shells && cw.mag < cw.def.magSize && cw.reserve > 0) beginReload(cw, cw.reloadEnd, cw.way === 'empty' ? 'half' : 'next');
        else if (shells) cw.nextFire = Math.max(cw.nextFire, cw.reloadEnd + BACK_UP);
      }
    }
    if (cw.reloading) {
      // a finger that rests on the trigger while the magazine is changed does not fire the first round of the new one, a pull just before the end does
      if (!shells) {
        if (this.due(cw.pull)) cw.pull = 0;
      } else if (cw.pull > 0) {
        // one shell in the chamber is enough: whoever pulls and stays on the trigger gets the shot as soon as there is one
        if (inp.fire) cw.pull = this.time + early;
        if (cw.mag > 0 && !cw.lack) {
          cw.reloading = false;
          cw.nextFire = Math.max(cw.nextFire, this.time + BACK_UP);
          cw.pull = this.time + early;
        }
      }
    }
    // the magazine will not go in: another press drives it home at once
    if (cw.reloading && inp.reload && this.time >= cw.slipFrom && this.time < cw.slipTo - 0.12) {
      const now = Math.max(this.time + 0.12, cw.slipFrom + 0.22), won = cw.slipTo - now;
      if (won > 0) {
        cw.slipTo -= won;
        cw.reloadEnd -= won;
      }
    }
    if (!cw.reloading && !p.empty && this.due(p.equipEnd)) {
      const free = !climbs && !p.move.mantle && !p.move.zip, again = free && !busy && !inp.fire && p.resume === p.current;
      const wants = free && (inp.reload || again || (cw.mag === 0 && inp.fire)) && cw.mag < cw.def.magSize && cw.reserve > 0;
      if (free) p.resume = -1;
      // what a blow, a grenade or the other weapon interrupted goes on by itself as soon as the hands are free
      if (wants || (cw.lack && free && !busy && this.due(cw.nextFire))) this.load(p, cw, this.time);
    }

    // bloom recovery
    cw.bloom = Math.max(0, cw.bloom - cw.def.spread.recovery * cw.bloom * dt - 0.002 * dt);

    // fire
    if (!inp.fire && this.due(cw.pull)) cw.pull = 0;
    if ((cw.pull > 0 || (cw.def.fireMode === 'auto' && inp.fire)) && !cw.reloading && this.due(cw.nextFire) && this.due(p.equipEnd) && !p.move.mantle && !p.move.ladder && this.due(p.sprintEnd + cw.def.sprintToFire)) {
      if (cw.mag > 0) this.fire(p, cw, inp.at);
      else if (cw.reserve === 0) {
        cw.nextFire = this.time + 0.3;
        this.events.push({ t: 'empty', id: p.id });
      }
      cw.pull = 0;
    }

    // melee: a new press strikes once; cancels a reload and briefly blocks firing
    const meleePressed = !!inp.melee && !p.meleeHeld;
    p.meleeHeld = !!inp.melee;
    if (meleePressed && this.due(p.meleeNext) && this.due(p.equipEnd) && !p.move.mantle && !p.move.zip && !p.move.ladder) this.melee(p, cw);

    // regen (on the island what heals is what one carries)
    const full = this.horde?.maxHp(p.id) ?? MAX_HP;
    if (!this.royale && !this.hunt && p.hp < full && !this.horde?.downed(p.id) && this.time - p.lastDamageTime > REGEN_DELAY) p.hp = Math.min(full, p.hp + REGEN_RATE * dt);
  }

  /** Begins to load at `from`, or when the hands are through with the last shot. Under heavy pressure they may miss once (body.ts); who has the say decides that now and tells everybody. */
  private load(p: PlayerState, w: WeaponState, from: number): void {
    beginReload(w, Math.max(from, w.nextFire - fireInterval(w.def) + (w.def.handwork ?? 0)));
    // the pull that found the weapon empty does not fire the first shell of the new ones
    w.pull = 0;
    const chance = this.own && !w.loaded ? slipChance(p.body, this.time) * (this.cfg.slips ?? this.mode.slips ?? 1) : 0, slip = chance > 0 && this.rand() < chance;
    if (slip) {
      p.body.slipped = this.time;
      fumble(w);
    }
    this.events.push(slip ? { t: 'reload', id: p.id, slip } : { t: 'reload', id: p.id });
  }

  /** What running, rest, quiet and the air around do to a player's body in this step. */
  private feel(p: PlayerState, dt: number): void {
    const b = p.body, v = p.move, speed = Math.hypot(v.vel.x, v.vel.z);
    if (this.time - b.looked > 0.5) {
      b.looked = this.time;
      b.chill = chillAt(this.map, this.weather, this.world, v.pos, this.machines);
    }
    stepBody(b, { sprinting: v.sprinting && speed > 3, speed, hard: v.ladder && Math.abs(v.vel.y) > 0.5, resting: speed < 0.5 || v.stance === Stance.Prone, load: p.empty ? 0 : p.weapons[p.current]!.def.build.mass, hp: p.hp }, this.time, dt);
  }

  /** A shot of `by` went from `o` to `e`: whose head did it pass so close that it was felt? */
  private felt(by: PlayerState, o: Vec3, e: Vec3, struck: ReadonlyMap<string, unknown>): void {
    const dx = e.x - o.x, dy = e.y - o.y, dz = e.z - o.z, len2 = dx * dx + dy * dy + dz * dz || 1e-6;
    for (const v of this.players.values()) {
      if (!v.alive || struck.has(v.id) || !this.isEnemy(by, v)) continue;
      const x = v.move.pos.x - o.x, y = v.move.pos.y + v.move.eye - o.y, z = v.move.pos.z - o.z, k = clamp((x * dx + y * dy + z * dz) / len2, 0, 1);
      nearMiss(v.body, Math.hypot(x - dx * k, y - dy * k, z - dz * k), this.time);
    }
  }

  /** Something went up at `at`; it hurts up to `r` metres and is felt further than that, friend or foe. */
  shake(at: Vec3, r: number): void {
    if (!this.own) return;
    for (const v of this.players.values()) {
      if (!v.alive) continue;
      const by = blastFright(Math.hypot(v.move.pos.x - at.x, v.move.pos.y + v.move.height * 0.5 - at.y, v.move.pos.z - at.z), r);
      // (behind a wall it is a thud and trembling ground)
      if (by > 0) fright(v.body, this.los(at, this.eyePos(v)) ? by : by * 0.45, this.time);
    }
  }

  eyePos(p: PlayerState): Vec3 {
    return { x: p.move.pos.x, y: p.move.pos.y + p.move.eye, z: p.move.pos.z };
  }

  /** Strikes the nearest enemy in a short cone in front of the eye, if nothing solid is between: with the blade, the fist, or the butt of the weapon. */
  private melee(p: PlayerState, w: WeaponState): void {
    const own = strikeOf(w.id, p.empty), by = p.empty ? 'fists' : own ? w.id : 'melee', S = own ?? { damage: MELEE.damage, back: MELEE.backstab, range: MELEE.range, cone: MELEE.cone, rest: MELEE.cooldown };
    p.meleeNext = this.time + S.rest;
    tire(p.body, TOLL.strike);
    w.reloading = false;
    w.nextFire = Math.max(w.nextFire, this.time + MELEE.lockout);
    p.protectUntil = 0;
    const eye = this.eyePos(p);
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    let best: PlayerState | null = null;
    let bestD = Infinity;
    // (like a shot: against where the others were in the picture)
    let dead = '';
    for (const seen of this.hitTargets(p)) {
      const v = this.players.get(seen.id);
      if (v && !this.isEnemy(p, v)) continue;
      const cy = seen.pos.y + seen.height * 0.6;
      const dx = seen.pos.x - eye.x, dy = cy - eye.y, dz = seen.pos.z - eye.z;
      const flat = Math.hypot(dx, dz);
      if (flat - PLAYER_R > S.range || dy > 0.9 || dy < -1.7) continue;
      if (flat > 0.25 && (dx * fx + dz * fz) / flat < Math.cos(S.cone)) continue;
      const d = Math.hypot(flat, dy);
      const hit = this.world.raycast(eye, { x: dx / d, y: dy / d, z: dz / d }, Math.max(0, d - PLAYER_R), BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE);
      if (hit) continue;
      if (d < bestD) {
        bestD = d;
        best = v ?? null;
        dead = v ? '' : seen.id;
      }
    }
    this.events.push({ t: 'melee', id: p.id, v: best?.id ?? dead, ...(own && { by }) });
    this.noises.push({ pos: eye, t: this.time, id: p.id, sup: true });
    if (dead) {
      p.stats.shots++;
      p.stats.hits++;
      if (this.hunt) return void (this.own && this.hunt.breaks(dead, p));
      this.horde!.harm(this.horde!.get(dead)!, p, S.damage * 1.7, 'torso', by, eye);
      return;
    }
    if (!best) {
      const thing = this.own && this.hunt ? this.hunt.thingOn(eye, dirFromYawPitch(p.yaw, p.pitch), S.range) : null;
      if (thing) this.hunt!.innocent(p, thing);
      if (this.own && this.destruction.strike(eye, dirFromYawPitch(p.yaw, p.pitch), S.range, S.damage, p.id)) this.dropRiders();
      return;
    }
    // from behind (the victim faces away from the attacker): one strike is enough
    const behind = Math.sin(best.yaw) * fx + Math.cos(best.yaw) * fz > 0.55;
    p.stats.shots++;
    p.stats.hits++;
    this.applyDamage(best, p, behind ? S.back : S.damage, 'torso', by, bestD, eye, false, true);
  }

  /** From `eye` to what the player's sights are on. A point that lies nowhere near the view counts for nothing. */
  private lineTo(p: PlayerState, eye: Vec3, at: Vec3 | undefined): { yaw: number; pitch: number } {
    if (at) {
      const x = at.x - eye.x, y = at.y - eye.y, z = at.z - eye.z, flat = Math.hypot(x, z), len = Math.hypot(flat, y), v = dirFromYawPitch(p.yaw, p.pitch);
      if (len > 0.05 && (x * v.x + y * v.y + z * v.z) / len > AIM_OFF) return { yaw: Math.atan2(x, z), pitch: -Math.atan2(y, flat) };
    }
    return { yaw: p.yaw, pitch: p.pitch };
  }

  private fire(p: PlayerState, w: WeaponState, at?: Vec3): void {
    w.mag--;
    w.shots++;
    p.stats.shots++;
    // a shot that comes late, because the steps are coarser than the rate of fire, does not put off the next one
    w.nextFire = (this.time - w.nextFire < 0.05 ? w.nextFire : this.time) + fireInterval(w.def);
    p.protectUntil = 0;
    const origin = this.eyePos(p), line = this.lineTo(p, origin, at);
    const sp2 = Math.hypot(p.move.vel.x, p.move.vel.z);
    const spread = currentSpread(w.def, {
      ads: p.adsT,
      moving: clamp(sp2 / 6, 0, 1),
      airborne: !p.move.onGround,
      bloom: w.bloom,
      crouch: p.move.stance === Stance.Crouch,
      prone: lies(p.move),
      sliding: p.move.stance === Stance.Slide,
    });
    w.bloom = Math.min(w.def.spread.maxBloom, w.bloom + w.def.spread.perShot);
    const targets = this.hitTargets(p);
    const ends: Vec3[] = [];
    const imps: Impact[] = [];
    const seedA = hashString(p.id);
    const kills: string[] = [];
    const dmgByVictim = new Map<string, { dmg: number; zone: HitZone; dist: number; pen: boolean }>();
    let thing: Vec3 | null = null;
    if (this.own) this.destruction.begin();
    for (let k = 0; k < w.def.pellets; k++) {
      const dir = spreadDir(line.yaw, line.pitch, spread, seedA, w.shots + p.stats.shots * 7, k);
      const tr = traceShot(this.world, origin, dir, w.def.range, targets, p.id, w.def.penetration);
      ends.push(tr.end);
      if (k < 3) imps.push(...tr.impacts);
      if (this.hunt && !thing && !tr.hit) thing = tr.struck.find((q) => (q.box as { piece?: number }).piece !== undefined)?.point ?? null;
      if (this.own) this.destruction.shot(origin, dir, Math.hypot(tr.end.x - origin.x, tr.end.y - origin.y, tr.end.z - origin.z), tr.struck, tr.passed, damageAt(w.def, tr.dist, 'torso') * (k === 0 ? 1 : 0.8), w.def.penetration);
      const met = tr.hit ? [{ hit: tr.hit, mult: tr.damageMult, dist: tr.dist, wall: tr.damageMult < 1 }] : [];
      if (tr.behind) met.push({ ...tr.behind, wall: tr.impacts.some((i) => i.pen) });
      for (const h of met) {
        const dmg = damageAt(w.def, h.dist, h.hit.zone) * h.mult;
        const prev = dmgByVictim.get(h.hit.id);
        if (prev) {
          prev.dmg += dmg;
          if (h.hit.zone === 'head') prev.zone = 'head';
        } else dmgByVictim.set(h.hit.id, { dmg, zone: h.hit.zone, dist: h.dist, pen: h.wall });
      }
    }
    if (this.own) {
      this.destruction.end('shot', origin, dirFromYawPitch(line.yaw, line.pitch), p.id);
      this.dropRiders();
    }
    if (this.own) for (let k = 0; k < Math.min(3, ends.length); k++) this.felt(p, origin, ends[k]!, dmgByVictim);
    const sup = isSuppressed(w.loadout);
    if (!sup) p.flashUntil = this.time + 0.7;
    this.events.push({ t: 'shot', id: p.id, w: w.id, o: origin, e: ends, imp: imps, sup });
    this.noises.push({ pos: origin, t: this.time, id: p.id, sup });
    let hitAny = false;
    for (const [vid, d] of dmgByVictim) {
      const z = this.horde?.get(vid);
      if (z) {
        hitAny = true;
        this.horde!.harm(z, p, d.dmg, d.zone, w.id, origin);
        continue;
      }
      if (this.own && this.hunt?.breaks(vid, p)) {
        hitAny = true;
        continue;
      }
      const v = this.players.get(vid);
      if (!v || !v.alive) continue;
      if (!this.isEnemy(p, v)) continue; // no friendly fire
      hitAny = true;
      const killed = this.applyDamage(v, p, Math.round(d.dmg), d.zone, w.id, d.dist, origin, d.pen, true);
      if (killed) kills.push(vid);
    }
    if (thing && this.own && !dmgByVictim.size) this.hunt!.innocent(p, thing);
    if (hitAny) p.stats.hits++;
    if (kills.length >= 2) this.awardMedal(p, 'collateral');
    // auto reload after a short beat
    if (w.mag === 0 && w.reserve > 0) this.load(p, w, this.time + fireInterval(w.def));
  }

  private hitTargets(shooter: PlayerState): HitTarget[] {
    const out: HitTarget[] = [];
    const rewindT = this.cfg.lagCompensation && !shooter.isBot ? this.time - shooter.rewind : this.time;
    for (const o of this.players.values()) {
      if (!o.alive || o.id === shooter.id) continue;
      let pos = o.move.pos;
      let h = o.move.height;
      let prone: number | null = o.move.stance === Stance.Prone ? o.yaw : null;
      if (rewindT < this.time - 0.001) {
        const hp = this.historyAt(o.id, rewindT);
        if (hp) {
          pos = hp.pos;
          h = hp.h;
          prone = hp.prone;
        }
      }
      out.push({ id: o.id, pos, height: h, alive: true, prone });
    }
    this.horde?.targets(out, Math.max(0, this.time - rewindT));
    this.hunt?.targets(shooter, out);
    return out;
  }

  private lifted(p: Vec3): Vec3 {
    const at = this.firm(p);
    return { x: at.x, y: at.y + 0.9, z: at.z };
  }
  /** Where one finds again what was lost here (see Machines.ledge), and whether what it lies on is gone. */
  ledge(p: Vec3): Vec3 {
    return this.machines?.ledge(p) ?? { ...p };
  }
  gone(p: Vec3): boolean {
    return !!this.machines?.gone(p);
  }
  /** Where something that falls here stays: beside what drives, not on it. */
  firm(p: Vec3): Vec3 {
    return this.machines?.firm(p) ?? { ...p };
  }

  private recordHistory(): void {
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      let h = this.history.get(p.id);
      if (!h) this.history.set(p.id, (h = []));
      // on something that moves: told from there, and it is where it is in the shooter's picture as well
      const on = p.move.mantle?.on ?? p.move.on, at = on >= 0 ? this.machines!.local(on, p.move.pos) : p.move.pos;
      h.push({ t: this.time, x: at.x, y: at.y, z: at.z, h: p.move.height, pr: p.move.stance === Stance.Prone ? p.yaw : null, on });
      while (h.length > 2 && h[0]!.t < this.time - HISTORY) h.shift();
    }
  }

  historyAt(id: string, t: number): { pos: Vec3; h: number; prone: number | null } | null {
    const h = this.history.get(id);
    if (!h || !h.length) return null;
    const at = (e: (typeof h)[number]): Vec3 => (e.on >= 0 ? this.machines!.world3(e.on, e) : { x: e.x, y: e.y, z: e.z });
    if (t <= h[0]!.t) return { pos: at(h[0]!), h: h[0]!.h, prone: h[0]!.pr };
    for (let i = h.length - 1; i > 0; i--) {
      const a = h[i - 1]!, b = h[i]!;
      if (a.t <= t && t <= b.t) {
        const k = (t - a.t) / Math.max(1e-6, b.t - a.t), p = at(a), q = at(b);
        return { pos: { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, z: p.z + (q.z - p.z) * k }, h: b.h, prone: b.pr };
      }
    }
    const l = h[h.length - 1]!;
    return { pos: at(l), h: l.h, prone: l.pr };
  }

  /** Returns true if the victim died. */
  applyDamage(v: PlayerState, a: PlayerState | null, dmg: number, zone: HitZone, weapon: string, dist: number, from: Vec3, pen: boolean, countHit: boolean): boolean {
    if (!v.alive) return false;
    if (a && (this.time < v.protectUntil || this.rounds?.peace || this.hunt?.peace)) return false;
    if (this.hunt) dmg = this.hunt.dent(v, dmg);
    if (this.own) {
      fright(v.body, hitFright(dmg), this.time);
      // a fight one wins is one all the same
      if (a && a !== v && a.body.stress < 0.4) fright(a.body, 0.02, this.time);
    }
    const ab = this.gear.absorb(v, dmg, zone === 'head');
    dmg -= ab;
    v.hp -= dmg;
    v.lastDamageTime = this.time;
    loosen(this, v, dmg);
    v.lastFoe = a?.id ?? '';
    if (a) {
      v.damageLog.push({ from: a.id, dmg, t: this.time });
      a.stats.damage += Math.min(dmg, v.hp + dmg);
      if (countHit) this.bots.get(v.id)?.onDamaged(this, v, a);
    }
    this.events.push({ t: 'hit', a: a?.id ?? '', v: v.id, dmg, zone, hp: Math.max(0, Math.round(v.hp)), from, ...(ab ? { ab, ar: v.gear.armor } : {}) });
    if (v.hp > 0) return false;
    if (this.horde?.falls(v)) return false;
    this.kill(v, a, weapon, zone === 'head', dist, pen);
    return true;
  }

  private kill(v: PlayerState, k: PlayerState | null, weapon: string, hs: boolean, dist: number, pen: boolean): void {
    // (a wardrobe has no head)
    if (this.hunt) hs = false;
    v.alive = false;
    v.hp = 0;
    const bore = !!this.flags?.carried(v.id);
    v.deathTime = this.time;
    v.respawnAt = this.rounds || this.hunt || this.royale ? Infinity : this.time + this.mode.respawnDelay;
    this.rounds?.fell(v);
    this.hunt?.fell(v, k);
    this.flags?.fell(v);
    v.stats.deaths++;
    v.stats.deathsSinceKill++;
    const victimStreak = v.stats.streak;
    const victimBounty = v.bounty;
    v.stats.streak = 0;
    v.bounty = false;
    v.lastKiller = k && k.id !== v.id ? k.id : null;
    if (v.stats.deathsSinceKill >= 3 && !v.secondWind) {
      v.secondWind = true;
      this.awardMedal(v, 'second_wind');
    }
    const medals: string[] = [];
    const assists: string[] = [];
    if (k && k.id !== v.id) {
      k.stats.kills++;
      tallyKill(k.stats, weapon, hs, dist);
      if (this.time - k.lastKillTime < MULTI_WINDOW) k.multi++;
      else k.multi = 1;
      k.lastKillTime = this.time;
      let base = 100;
      if (k.secondWind) {
        base *= 2;
        k.secondWind = false;
      }
      this.grantXp(k, base, this.hunt ? 'Found' : 'Kill');
      if (!this.firstBlood) {
        this.firstBlood = true;
        medals.push('first_blood');
      }
      if (hs) medals.push('headshot');
      if (k.multi === 2) medals.push('double');
      else if (k.multi === 3) medals.push('triple');
      else if (k.multi === 4) medals.push('fury');
      else if (k.multi >= 5) medals.push('frenzy');
      if (k.stats.streak === 3) medals.push('streak3');
      if (k.stats.streak === 5) {
        medals.push('streak5');
        k.bounty = !this.hunt;
      }
      if (k.stats.streak === 10) medals.push('streak10');
      if (dist >= 40) medals.push('longshot');
      if (dist > 0 && dist < 3) medals.push('point_blank');
      if (k.lastKiller === v.id) {
        medals.push('payback');
        k.lastKiller = null;
      }
      if (k.stats.deathsSinceKill >= 3) medals.push('comeback');
      if (k.hp <= 25) medals.push('survivor');
      if (!k.move.onGround && k.move.airTime > 0.15) medals.push('airborne');
      if (k.move.stance === Stance.Slide) {
        medals.push('slide');
        k.stats.slideKills++;
      }
      if (victimBounty) medals.push('bounty');
      else if (victimStreak >= 3) medals.push('buzzkill');
      if (pen) medals.push('wallbang');
      if (weapon === 'p9') medals.push('pistol');
      if (weapon === 'frag') medals.push('frag_out');
      if (weapon === 'debris') medals.push('house_down');
      else if (weapon === 'barrel' || weapon === 'cylinder' || weapon === 'tank' || weapon === 'vehicle') medals.push('fire_hazard');
      // avenger: victim recently killed one of k's teammates
      if (this.mode.teams) {
        for (const o of this.players.values()) {
          if (o.team === k.team && o.id !== k.id && !o.alive && o.lastKiller === v.id && this.time - o.deathTime < 3) {
            medals.push('avenger');
            break;
          }
        }
        for (const cp of this.points) {
          const def = this.placeOf(cp.id)!;
          if (cp.owner === k.team && vdist(def.pos, v.move.pos) < def.radius * 2.5) {
            medals.push('defender');
            break;
          }
        }
        if (bore) medals.push('flag_stop');
      }
      k.stats.deathsSinceKill = 0;
      // finding is no fight: the medals of one are not for it
      if (this.hunt) medals.length = 0;
      for (const m of medals) this.awardMedal(k, m);
      // assists
      const seen = new Set<string>();
      for (const d of v.damageLog) {
        if (d.from === k.id || seen.has(d.from) || this.time - d.t > 8) continue;
        seen.add(d.from);
        const ap = this.players.get(d.from);
        if (ap) {
          ap.stats.assists++;
          this.grantXp(ap, d.dmg >= 50 ? 50 : 25, 'Assist');
          assists.push(ap.id);
        }
      }
      // scoring
      if (this.mode.id === 'tdm' || this.mode.id === 'training') {
        if (k.team >= 0) this.teamScore[k.team]!++;
      }
      if (this.mode.id === 'ffa') k.stats.score += 0;
    }
    // somebody falls right next to their own people
    if (this.own && this.mode.teams && k && k.team !== v.team) for (const o of this.players.values()) if (o.alive && o.team === v.team && vdist(o.move.pos, v.move.pos) < 10) fright(o.body, 0.1, this.time);
    if (this.royale) this.royale.fell(v);
    else if (!this.hunt) this.gear.drop(v, this.rand());
    if (this.mode.id === 'kc') {
      const tag: KcTag = { id: this.tagSeq++, pos: this.lifted(v.move.pos), team: v.team, victim: v.id, expires: this.time + 30 };
      this.tags.push(tag);
      this.events.push({ t: 'tag', tag });
    }
    this.events.push({ t: 'kill', k: k?.id ?? '', v: v.id, w: weapon, hs, dist, assists, medals, pos: { ...v.move.pos } });
  }

  grantXp(p: PlayerState, amount: number, reason: string, src: XpSource = 'combat', medal?: string): void {
    const a = Math.round(amount * this.mode.xpMult);
    tallyXp(p.stats, a, src, p.weapons[p.current]?.id);
    // the score is what a player did; what the end of the match adds is experience only, so the places stay as they are
    if (src === 'combat' || src === 'medals') p.stats.score += a;
    this.events.push({ t: 'xp', id: p.id, amount: a, reason, src, ...(medal ? { medal } : {}) });
  }

  awardMedal(p: PlayerState, id: string): void {
    const m = MEDALS[id];
    if (!m) return;
    p.stats.medals[id] = (p.stats.medals[id] ?? 0) + 1;
    this.grantXp(p, m.xp, m.name, 'medals', id);
  }

  private tickMode(dt: number): void {
    this.rounds?.tick();
    this.hunt?.tick(dt);
    this.hill?.tick(dt);
    this.flags?.tick();
    this.royale?.tick(dt);
    this.raid?.tick(dt);
    this.horde?.tick(dt);
    if (this.mode.id === 'kc') {
      for (let i = this.tags.length - 1; i >= 0; i--) {
        const tag = this.tags[i]!;
        if (this.time > tag.expires || this.gone(tag.pos)) {
          this.tags.splice(i, 1);
          this.events.push({ t: 'tagTaken', tagId: tag.id, by: '', confirm: false });
          continue;
        }
        for (const p of this.players.values()) {
          if (!p.alive) continue;
          const dx = p.move.pos.x - tag.pos.x, dz = p.move.pos.z - tag.pos.z, dy = tag.pos.y - p.move.pos.y;
          if (dx * dx + dz * dz < 1.4 * 1.4 && dy > -0.5 && dy < 2.0) {
            const confirm = p.team !== tag.team;
            if (confirm) {
              this.teamScore[p.team]!++;
              p.stats.confirms++;
              this.awardMedal(p, 'confirm');
            } else this.awardMedal(p, 'deny');
            this.tags.splice(i, 1);
            this.events.push({ t: 'tagTaken', tagId: tag.id, by: p.id, confirm });
            break;
          }
        }
      }
    }
    if (this.mode.id === 'dom') {
      for (const cp of this.points) {
        const def = this.map.capture.find((c) => c.id === cp.id)!;
        const count = [0, 0];
        const present: PlayerState[][] = [[], []];
        for (const p of this.players.values()) {
          if (!p.alive || p.team < 0) continue;
          const dx = p.move.pos.x - def.pos.x, dz = p.move.pos.z - def.pos.z, dy = p.move.pos.y - def.pos.y;
          if (dx * dx + dz * dz < def.radius * def.radius && Math.abs(dy) < 2.5) {
            count[p.team]!++;
            present[p.team]!.push(p);
          }
        }
        cp.contested = count[0]! > 0 && count[1]! > 0;
        if (cp.contested) continue;
        const team = count[0]! > 0 ? 0 : count[1]! > 0 ? 1 : -1;
        if (team < 0) continue;
        if (cp.owner === team && cp.capTeam === team) {
          cp.progress = 1;
          continue;
        }
        const rate = (1 / 7) * Math.min(1 + (count[team]! - 1) * 0.5, 2);
        if (cp.capTeam !== team && cp.progress > 0) {
          cp.progress -= rate * dt;
          if (cp.progress <= 0) {
            cp.progress = 0;
            cp.capTeam = team;
            if (cp.owner !== team) cp.owner = -1;
          }
        } else {
          cp.capTeam = team;
          cp.progress += rate * dt;
          if (cp.progress >= 1) {
            cp.progress = 1;
            cp.owner = team;
            for (const p of present[team]!) {
              p.stats.captures++;
              this.awardMedal(p, 'capture');
            }
            this.events.push({ t: 'capture', point: cp.id, team, by: present[team]!.map((p) => p.id) });
          }
        }
      }
      this.domAccum += dt;
      while (this.domAccum >= 2) {
        this.domAccum -= 2;
        for (const cp of this.points) if (cp.owner >= 0) this.teamScore[cp.owner]! += 1;
      }
    }
  }

  private checkEnd(): void {
    if (this.mode.id === 'training') return;
    // the last round is seen to its end
    if (this.rounds && this.time < this.rounds.state.until - 2) return;
    let winner = -1;
    let winnerId: string | null = null;
    let reason: 'score' | 'time' | null = null;
    const last = this.raid ? (this.raid.over() ? null : undefined) : this.royale?.last();
    if (last !== undefined) (winnerId = last?.id ?? this.ranking()[0]?.id ?? null), (reason = 'score');
    else if (this.royale) return;
    if (this.hunt) {
      const w = this.hunt.won();
      if (w === null) return;
      winner = w;
      reason = 'score';
    }
    if (this.horde) {
      if (!this.horde.lost() || !this.players.size) return;
      winner = 1;
      reason = 'score';
    }
    if (this.mode.teams) {
      for (const t of [0, 1]) if (this.scoreLimit > 0 && this.teamScore[t]! >= this.scoreLimit) {
        winner = t;
        reason = 'score';
      }
    } else {
      for (const p of this.players.values())
        if (this.scoreLimit > 0 && p.stats.kills >= this.scoreLimit) {
          winnerId = p.id;
          reason = 'score';
        }
    }
    if (!reason && this.timeLimit > 0 && this.time >= this.timeLimit) {
      reason = 'time';
      if (this.mode.teams) winner = this.teamScore[0]! > this.teamScore[1]! ? 0 : this.teamScore[1]! > this.teamScore[0]! ? 1 : -1;
      else winnerId = this.ranking()[0]?.id ?? null;
    }
    if (reason) {
      this.ended = true;
      this.endedAt = this.time;
      this.winner = winner;
      this.winnerId = winnerId;
      this.ranking().forEach((p, i, all) => {
        const how = this.raid ? (this.raid.away.has(p.id) ? 'win' : 'loss') : outcomeOf(this.mode.teams, winner, p.team, i + 1, all.length);
        // where one is out for good, the place counts: whoever only jumps to be out again has nothing of it
        const stay = this.raid ? Math.min(350, Math.round((this.raid.away.get(p.id)?.worth ?? 0) / 12)) : this.royale ? Math.round(10 + 340 * (1 - i / Math.max(1, all.length - 1))) : this.horde ? 0 : 250;
        // (a night has paid at the end of every round)
        if (stay) this.grantXp(p, stay, this.raid ? 'Brought out' : this.royale ? `Place ${i + 1}` : 'Match Complete', 'finish');
        if (!this.raid && (how === 'win' || how === 'podium')) this.grantXp(p, 500, how === 'win' ? 'Victory' : 'Podium', 'win');
      });
      this.events.push({ t: 'end', winner, winnerId, reason });
    }
  }

  ranking(): PlayerState[] {
    if (this.royale) return [...this.players.values()].sort((a, b) => this.royale!.order(a, b));
    return [...this.players.values()].sort((a, b) => (this.mode.id === 'ffa' ? b.stats.kills - a.stats.kills || b.stats.score - a.stats.score : b.stats.score - a.stats.score));
  }

  /** What the match came to for one player; null while it runs. */
  result(id: string): PlayerResult | null {
    const all = this.ranking(), i = all.findIndex((p) => p.id === id), p = all[i];
    if (!p || !this.ended) return null;
    return { outcome: this.raid ? (this.raid.away.has(p.id) ? 'win' : 'loss') : outcomeOf(this.mode.teams, this.winner, p.team, i + 1, all.length), stats: p.stats, place: i + 1, duration: p.since < 0 ? 0 : this.endedAt - p.since };
  }

  /** An explosion at a place: what it does to people and to the map. */
  explode(kind: BlastId, at: Vec3, by: string): void {
    if (this.own) this.destruction.burst(kind, at, by);
  }

  /** Whoever hangs on a cable that was shot through falls. */
  dropRiders(): void {
    for (const p of this.players.values()) {
      const z = p.move.zip;
      if (z && !this.world.volumes.some((v) => v.kind === 'zipline' && v.a && v.b && (same(v.a, z.ax, z.ay, z.az) || same(v.b, z.ax, z.ay, z.az)))) p.move.zip = null;
    }
  }

  drainEvents(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  /** Line of sight between two points (shoot-through surfaces don't block sight). */
  los(a: Vec3, b: Vec3): boolean {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.01) return true;
    const hit = this.world.raycast(a, { x: dx / len, y: dy / len, z: dz / len }, len, BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE);
    return !hit;
  }

  /** Line of sight that smoke clouds block too (what a bot can see). */
  sight(a: Vec3, b: Vec3): boolean {
    return this.los(a, b) && !this.gear.blocks(a, b) && !(this.machines && this.machines.heating >= 0 && this.machines.veiled(a, b));
  }

  aimDir(p: PlayerState): Vec3 {
    return dirFromYawPitch(p.yaw, p.pitch);
  }

  get standHeight(): number {
    return STAND_HEIGHT;
  }

  randomFloat(): number {
    return this.rand();
  }
}

export { MoveEvent };
