import {
  botName,
  copyMove,
  MoveEvent,
  DIFFICULTY_IDS,
  getMap,
  KIT_IDS,
  Match,
  mergeInput,
  MODES,
  selectScenario,
  type CapturePointState,
  type Kit as RaidKit, type Flags, type Hill, type Hunt, type Machines, type Rounds, type Royale,
  type Drop,
  type KitId,
  type Smoke,
  type CollisionWorld,
  type Destruction,
  type DifficultyId,
  type GameEvent,
  type KcTag,
  type Loadout,
  type MapDef,
  type ModeDef,
  type ModeId,
  type PlayerInput,
  type PlayerResult,
  type PlayerState,
  type Scenario,
} from '@frontline/game-core';
import type { Horde, Infected } from '@frontline/game-core';

export interface Vec {
  x: number;
  y: number;
  z: number;
}
/** Where the eyes of the body will be, how fast it goes and stands by then, and how hard it has come down on the way (m/s; 0: it has not). */
export interface Ahead extends Vec {
  vel: Vec;
  body: PlayerState['move'];
  land: number;
}

const STEP = 1 / 60;

/**
 * The own player at the moment a picture shows, between the last two steps of the simulation. Sixty steps a second are too coarse for a
 * screen that draws 120 times, and pictures that fall unevenly between the steps would let camera and weapon stutter.
 */
export class Own {
  /** Speed (m/s), height of the eyes above the feet (m), aim 0..1, time of the match (s). */
  readonly vel: Vec = { x: 0, y: 0, z: 0 };
  eye = 1.62;
  ads = 0;
  time = 0;
  private body: PlayerState['move'] | null = null;
  private readonly was = { x: 0, y: 0, z: 0, eye: 1.62, ads: 0, eyes: { x: 0, y: 0, z: 0 } };

  /** Before every step. */
  keep(p: PlayerState): void {
    const m = (this.body = p.move);
    Object.assign(this.was, { x: m.vel.x, y: m.vel.y, z: m.vel.z, eye: m.eye, ads: p.adsT, eyes: eyesOf(m) });
  }

  /**
   * Where the eyes will be in the picture that is being worked out: the steps it is about to take, on a copy of the body. A shot has to
   * know that before they are taken. `acc`: the time they have, with what the last picture left over.
   */
  ahead(match: Match, p: PlayerState, acc: number, input: PlayerInput): Ahead {
    const body = copyMove(p.move), mine = p.move === this.body;
    let b = eyesOf(body), a = mine ? this.was.eyes : b, w: Vec = { ...body.vel }, v: Vec = mine ? { x: this.was.x, y: this.was.y, z: this.was.z } : w, land = 0;
    for (let n = 0; acc >= STEP && n < 6; n++, acc -= STEP) {
      a = b;
      v = w;
      if (match.walk(p, input, STEP, body) & MoveEvent.Land) land = Math.max(land, body.landSpeed);
      b = eyesOf(body);
      w = { ...body.vel };
    }
    const k = Math.min(1, acc / STEP);
    const mix = (from: Vec, to: Vec): Vec => ({ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: from.z + (to.z - from.z) * k });
    return { ...mix(a, b), vel: mix(v, w), body, land };
  }

  /** After the steps of a picture; `k` 0..1: how far it lies between the last step but one and the last. */
  at(p: PlayerState, time: number, k: number): void {
    const m = p.move, w = this.was;
    // somebody just back to life has nothing behind them
    if (m !== this.body) k = 1;
    this.vel.x = w.x + (m.vel.x - w.x) * k;
    this.vel.y = w.y + (m.vel.y - w.y) * k;
    this.vel.z = w.z + (m.vel.z - w.z) * k;
    this.eye = w.eye + (m.eye - w.eye) * k;
    this.ads = w.ads + (p.adsT - w.ads) * k;
    this.time = time - STEP * (1 - k);
  }
}

const eyesOf = (m: PlayerState['move']): Vec => ({ x: m.pos.x, y: m.pos.y + m.eye, z: m.pos.z });

/** What the renderer/HUD needs from either an offline match or an online connection. */
export interface Session {
  readonly kind: 'offline' | 'online';
  /** Names this match for the books: the profile counts it once (see Profile.booked). */
  readonly id: string;
  readonly map: MapDef;
  readonly mode: ModeDef;
  readonly scenario: Scenario;
  readonly world: CollisionWorld;
  /** What of the map is broken, thrown about or in ruins so far. */
  readonly destruction: Destruction;
  readonly localId: string;
  readonly players: Map<string, PlayerState>;
  readonly time: number;
  readonly timeLimit: number;
  readonly scoreLimit: number;
  readonly teamScore: number[];
  readonly ended: boolean;
  readonly winner: number;
  readonly winnerId: string | null;
  readonly tags: KcTag[];
  readonly points: CapturePointState[];
  /** Rounds, roles and the charge; null in modes without them. Online its state is what the server lets this player know. */
  readonly rounds: Rounds | null;
  /** King of the Hill and Capture the Flag; null in every other mode. */
  readonly hill: Hill | null;
  readonly hunt: Hunt | null;
  readonly machines: Machines | null;
  readonly flags: Flags | null;
  /** Battle Royale: plane, ring, what lies about; null in every other mode. */
  readonly royale: Royale | null;
  /** Pouches on the ground and standing smoke clouds. */
  readonly drops: readonly Drop[];
  readonly smokes: readonly Smoke[];
  readonly difficulty: DifficultyId;
  update(dt: number, input: PlayerInput): void;
  /** Where the own eyes will be after `update` with the same input, if a shot can come of it: from this pull of the trigger, or from one that is still waiting. */
  ahead(dt: number, input: PlayerInput): Ahead | null;
  drainEvents(): GameEvent[];
  isEnemy(a: PlayerState, b: PlayerState): boolean;
  ranking(): PlayerState[];
  /** What the match came to for the local player: null while it runs, and online until the server's word is here (`atOnce`: without waiting for it). */
  result(atOnce?: boolean): PlayerResult | null;
  /** interpolated render position */
  /** The dead of Night Watch, if that is what is played here. */
  readonly horde?: Horde | null;
  renderPos(id: string, out: Vec): Vec;
  /** The rest of the own player at that same moment. */
  readonly own: Own;
  /** False while the server withholds a player from this client (relevance culling). */
  isVisible(id: string): boolean;
  setLoadout(primary: string, secondary: string, loadouts: Record<string, Loadout>, kit?: KitId): void;
  netInfo(): { ping: number; loss: number; server: string } | null;
  /** Round trip of a player in ms; null for bots and in offline matches. */
  pingOf(id: string): number | null;
  dispose(): void;
}

export interface OfflineOptions {
  mapId: string;
  mode: ModeId;
  difficulty: DifficultyId;
  bots: number;
  playerName: string;
  primary: string;
  secondary: string;
  loadouts: Record<string, Loadout>;
  seed?: number;
  mixedDifficulty?: boolean;
  /** Reloads can go wrong under heavy fire (default: as the mode has it). */
  slips?: boolean;
  kit?: KitId;
  look?: number;
  /** Salvage: what one lands with. */
  raid?: RaidKit;
  /** This operation instead of the one whose week it is. */
  scenario?: Scenario;
}

export class LocalSession implements Session {
  readonly kind = 'offline' as const;
  readonly match: Match;
  readonly localId = 'local';
  private acc = 0;
  /** Input of frames that ran no simulation step (screens above 60 Hz). */
  private unused: PlayerInput | null = null;
  private prev = new Map<string, Vec>();
  private readonly prevDead = new Map<number, Vec>();
  readonly own = new Own();
  readonly difficulty: DifficultyId;
  readonly id: string;

  constructor(opts: OfflineOptions) {
    const map = getMap(opts.mapId);
    const seed = opts.seed ?? (Math.random() * 1e9) | 0;
    this.id = `${Date.now().toString(36)}.${((Math.random() * 1e9) | 0).toString(36)}`;
    const scenario = opts.scenario ?? selectScenario(opts.mapId, opts.mode);
    this.difficulty = opts.difficulty;
    this.match = new Match(map, { mapId: opts.mapId, mode: opts.mode, botDifficulty: opts.difficulty, seed, scenario, slips: opts.slips === false ? 0 : undefined });
    const mode = MODES[opts.mode];
    if (this.match.raid) this.match.raid.kit = opts.raid ?? null;
    this.match.addPlayer({ id: this.localId, name: opts.playerName, team: mode.teams ? 0 : undefined, primary: opts.primary, secondary: opts.secondary, loadouts: opts.loadouts, look: opts.look ?? (seed >>> 3) % 3, kit: opts.kit });
    const nBots = opts.bots >= 0 ? opts.bots : mode.defaultBots;
    const primaries = ['kv7', 'vx9', 'm12', 'lr50', 'sr3', 'kv7', 'vx9'];
    for (let i = 0; i < nBots; i++) {
      const diff: DifficultyId = opts.mixedDifficulty ? DIFFICULTY_IDS[Math.max(0, Math.min(4, DIFFICULTY_IDS.indexOf(opts.difficulty) + ((i % 3) - 1)))]! : opts.difficulty;
      this.match.addPlayer({
        id: 'bot' + i,
        name: botName(i, seed, new Set([...this.match.players.values()].map((p) => p.name))),
        isBot: true,
        difficulty: diff,
        primary: primaries[(i + (seed & 7)) % primaries.length],
        secondary: 'p9',
        look: i,
        kit: KIT_IDS[(i + (seed >>> 5)) % KIT_IDS.length],
      });
    }
    this.match.open();
    for (const p of this.match.players.values()) this.prev.set(p.id, { ...p.move.pos });
  }

  get map(): MapDef {
    return this.match.map;
  }
  get mode(): ModeDef {
    return this.match.mode;
  }
  get scenario(): Scenario {
    return this.match.cfg.scenario;
  }
  get destruction(): Destruction {
    return this.match.destruction;
  }
  get world(): CollisionWorld {
    return this.match.world;
  }
  get players(): Map<string, PlayerState> {
    return this.match.players;
  }
  get time(): number {
    return this.match.time;
  }
  get timeLimit(): number {
    return this.match.timeLimit;
  }
  get scoreLimit(): number {
    return this.match.scoreLimit;
  }
  get teamScore(): number[] {
    return this.match.teamScore;
  }
  get ended(): boolean {
    return this.match.ended;
  }
  get winner(): number {
    return this.match.winner;
  }
  get winnerId(): string | null {
    return this.match.winnerId;
  }
  get tags(): KcTag[] {
    return this.match.tags;
  }
  get rounds(): Rounds | null {
    return this.match.rounds;
  }
  get hunt(): Hunt | null {
    return this.match.hunt;
  }
  get hill(): Hill | null {
    return this.match.hill;
  }
  get machines(): Machines | null {
    return this.match.machines;
  }
  get flags(): Flags | null {
    return this.match.flags;
  }
  get horde(): Horde | null {
    return this.match.horde;
  }
  get royale(): Royale | null {
    return this.match.royale;
  }
  get points(): CapturePointState[] {
    return this.match.points;
  }

  get drops(): readonly Drop[] {
    return this.match.gear.drops;
  }
  get smokes(): readonly Smoke[] {
    return this.match.gear.smokes;
  }

  update(dt: number, input: PlayerInput): void {
    this.acc += Math.min(dt, 0.1);
    input = mergeInput(this.unused, input);
    this.unused = this.acc >= STEP ? null : input;
    let steps = 0;
    const me = this.match.players.get(this.localId);
    while (this.acc >= STEP && steps < 6) {
      if (me) this.own.keep(me);
      for (const p of this.match.players.values()) {
        const pv = this.prev.get(p.id);
        if (pv) {
          pv.x = p.move.pos.x;
          pv.y = p.move.pos.y;
          pv.z = p.move.pos.z;
        } else this.prev.set(p.id, { ...p.move.pos });
      }
      if (this.match.horde) {
        this.prevDead.clear();
        for (const i of this.match.horde.all) this.prevDead.set(i.n, { ...i.move.pos });
      }
      this.match.setInput(this.localId, input);
      this.match.step(STEP, true);
      this.acc -= STEP;
      steps++;
      // one-shot buttons only on the first sub-step
      input = { ...input, reload: false };
    }
    this.match.machines?.look(this.match.time - STEP * (1 - Math.min(1, this.acc / STEP)));
    if (me) this.own.at(me, this.match.time, Math.min(1, this.acc / STEP));
  }

  ahead(dt: number, input: PlayerInput): Ahead | null {
    const me = this.match.players.get(this.localId);
    input = mergeInput(this.unused, input);
    return me && this.match.mayFire(me, input) ? this.own.ahead(this.match, me, this.acc + Math.min(dt, 0.1), input) : null;
  }

  isVisible(_id: string): boolean {
    return true;
  }

  /** Where one of the infected is between two steps. */
  renderInfected(i: Infected): Vec {
    const a = this.prevDead.get(i.n), b = i.move.pos, k = Math.min(1, this.acc / STEP);
    return !a || Math.abs(a.x - b.x) + Math.abs(a.z - b.z) > 2 ? b : { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k };
  }

  renderPos(id: string, out: Vec): Vec {
    const p = this.match.players.get(id);
    if (!p) return out;
    const a = this.prev.get(id);
    const k = this.acc / STEP;
    if (!a || !p.alive) {
      out.x = p.move.pos.x;
      out.y = p.move.pos.y;
      out.z = p.move.pos.z;
      return out;
    }
    // teleports (spawns) snap
    if (Math.abs(a.x - p.move.pos.x) + Math.abs(a.z - p.move.pos.z) > 3) {
      out.x = p.move.pos.x;
      out.y = p.move.pos.y;
      out.z = p.move.pos.z;
      return out;
    }
    out.x = a.x + (p.move.pos.x - a.x) * k;
    out.y = a.y + (p.move.pos.y - a.y) * k;
    out.z = a.z + (p.move.pos.z - a.z) * k;
    return out;
  }

  drainEvents(): GameEvent[] {
    return this.match.drainEvents();
  }
  isEnemy(a: PlayerState, b: PlayerState): boolean {
    return this.match.isEnemy(a, b);
  }
  ranking(): PlayerState[] {
    return this.match.ranking();
  }

  result(): PlayerResult | null {
    return this.match.result(this.localId);
  }
  setLoadout(primary: string, secondary: string, loadouts: Record<string, Loadout>, kit?: KitId): void {
    this.match.setLoadout(this.localId, primary, secondary, loadouts, kit);
  }
  netInfo(): null {
    return null;
  }
  pingOf(_id: string): null {
    return null;
  }
  dispose(): void {
    /* nothing */
  }
}
