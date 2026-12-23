import {
  botName,
  DIFFICULTY_IDS,
  getMap,
  KIT_IDS,
  Match,
  mergeInput,
  MODES,
  selectScenario,
  type CapturePointState,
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

export interface Vec {
  x: number;
  y: number;
  z: number;
}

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
  /** Pouches on the ground and standing smoke clouds. */
  readonly drops: readonly Drop[];
  readonly smokes: readonly Smoke[];
  readonly difficulty: DifficultyId;
  update(dt: number, input: PlayerInput): void;
  drainEvents(): GameEvent[];
  isEnemy(a: PlayerState, b: PlayerState): boolean;
  ranking(): PlayerState[];
  /** What the match came to for the local player: null while it runs, and online until the server's word is here (`atOnce`: without waiting for it). */
  result(atOnce?: boolean): PlayerResult | null;
  /** interpolated render position */
  renderPos(id: string, out: Vec): Vec;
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
  kit?: KitId;
  look?: number;
}

const STEP = 1 / 60;

export class LocalSession implements Session {
  readonly kind = 'offline' as const;
  readonly match: Match;
  readonly localId = 'local';
  private acc = 0;
  /** Input of frames that ran no simulation step (screens above 60 Hz). */
  private unused: PlayerInput | null = null;
  private prev = new Map<string, Vec>();
  readonly difficulty: DifficultyId;
  readonly id: string;

  constructor(opts: OfflineOptions) {
    const map = getMap(opts.mapId);
    const seed = opts.seed ?? (Math.random() * 1e9) | 0;
    this.id = `${Date.now().toString(36)}.${((Math.random() * 1e9) | 0).toString(36)}`;
    const scenario = selectScenario(opts.mapId, opts.mode);
    this.difficulty = opts.difficulty;
    this.match = new Match(map, { mapId: opts.mapId, mode: opts.mode, botDifficulty: opts.difficulty, seed, scenario });
    const mode = MODES[opts.mode];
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
    while (this.acc >= STEP && steps < 6) {
      for (const p of this.match.players.values()) {
        const pv = this.prev.get(p.id);
        if (pv) {
          pv.x = p.move.pos.x;
          pv.y = p.move.pos.y;
          pv.z = p.move.pos.z;
        } else this.prev.set(p.id, { ...p.move.pos });
      }
      this.match.setInput(this.localId, input);
      this.match.step(STEP, true);
      this.acc -= STEP;
      steps++;
      // one-shot buttons only on the first sub-step
      input = { ...input, reload: false };
    }
  }

  isVisible(_id: string): boolean {
    return true;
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
