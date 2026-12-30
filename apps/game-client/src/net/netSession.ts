import { Client, CloseCode, type Room } from '@colyseus/sdk';
import {
  emptyPlayerInput,
  beginReload,
  createMoveState,
  ride,
  decodeInput,
  encodeInput,
  eyeHeight,
  mantleAt,
  unpackDoing,
  unpackMantle,
  unpackZip,
  getMap,
  getOperation,
  inputButtons,
  mergeInput,
  fumble,
  Lack,
  newBody,
  refill,
  unpackBody,
  unpackGear,
  smokeRadius,
  THROWS,
  newGear,
  INTERP_DELAY,
  SERVER_TICK,
  Match,
  outcomeOf,
  PROTOCOL_VERSION,
  type Machines,
  holdOn,
  stowTime,
  tallyKill,
  tallyXp,
  type CapturePointState,
  type Flags, type Hill, type Hunt, type Rounds,
  type CollisionWorld,
  type Destruction,
  type DifficultyId,
  type Drop,
  type KitId,
  type Smoke,
  type GameEvent,
  type KcTag,
  type Loadout,
  type MapDef,
  type ModeDef,
  type ModeId,
  type NetInput,
  type NetPlayer,
  type NetResult,
  type NetRoster,
  type NetSnapshot,
  type NetWelcome,
  type PlayerInput,
  type PlayerResult,
  type PlayerState,
  type Scenario,
} from '@frontline/game-core';
import { Own, type Ahead, type Session, type Vec } from '../game/session';

const STEP = 1 / SERVER_TICK;
/** Seconds to wait for the server's account of a match that is over, before this device's own has to do. */
const VERDICT = 2.5;
/**
 * Seconds of silence from the server (it speaks 20 times a second) until the line counts as broken, and until a new one is begun; one that is
 * still being set up gets longer, with a weak signal that takes several goes there and back.
 */
const QUIET = 2.5, ANEW = 4.5, SETUP = 8;
/** Seconds a broken line is worked on: a little longer than the server keeps the place (REJOIN in room.ts). */
const GIVE_UP = 25;
/** Event types the client predicts for its own player (server copies are dropped). */
const PREDICTED = new Set(['shot', 'reload', 'empty', 'swap', 'move', 'pull', 'use', 'used', 'cancel']);

export interface NetJoin {
  map: string;
  mode: ModeId;
  name: string;
  primary: string;
  secondary: string;
  loadouts: Record<string, Loadout>;
  difficulty: DifficultyId;
  look?: number;
  kit?: KitId;
}

interface Pending {
  seq: number;
  inp: PlayerInput;
  /** Movement factor of that step (weapon weight, items in use), for the replay. */
  mult: number;
  sprint: boolean;
  /** Where that step led, told from what one stood on. */
  x: number;
  y: number;
  z: number;
  on: number;
  /** The time at which trains and lifts stood where they did in that step. */
  clock: number;
  /** How far ahead of the match that was. */
  lead: number;
  /** The weapon in the hands after that step: which one, its rounds, and what it is without. */
  arms: Arms;
}

interface Arms {
  slot: number;
  mag: number;
  res: number;
  lack: Lack;
  loading: boolean;
}
const armsOf = (p: PlayerState): Arms => {
  const w = p.weapons[p.current]!;
  return { slot: p.current, mag: w.mag, res: w.reserve, lack: w.lack, loading: w.reloading };
};
/** For so long the own weapon may differ from the server's (s): its clock is not ours, a beat of a reload falls into another step there. */
const DOUBT = 0.4;

/** How long the others go on by themselves in the picture when nothing comes (s). */
const GO_ON = 0.2;

/**
 * Online session: server-authoritative.
 * - Own player: client-side prediction of movement and weapon handling, reconciled
 *   against the server's acknowledged input sequence.
 * - Everyone else: snapshot interpolation 100 ms in the past.
 * - Damage, kills, score, spawns: only from the server.
 */
export class NetSession implements Session {
  /** Battle Royale is played against bots on the own device only, so far. */
  readonly royale = null;
  readonly kind = 'online' as const;
  readonly match: Match;
  readonly id: string;
  readonly localId: string;
  readonly difficulty: DifficultyId;
  private verdict: PlayerResult | null = null;
  private endedAt = 0;
  private snaps: NetSnapshot[] = [];
  private events: GameEvent[] = [];
  private pending: Pending[] = [];
  private outbox: NetInput[] = [];
  private seq = 0;
  private acc = 0;
  private unused: PlayerInput | null = null;
  private pings = new Map<string, number>();
  private dropsNet: Drop[] = [];
  private smokesNet: Smoke[] = [];
  private prevLocal: Vec = { x: 0, y: 0, z: 0 };
  readonly own = new Own();
  private clockOffset: number | null = null;
  private rtt = 0;
  private rttSamples: number[] = [];
  /** Players the server is currently not sending to us (out of sight and earshot). */
  private culled = new Set<string>();
  private pingTimer = 0;
  private recv = 0;
  private recvWindow: number[] = [];
  private score = [0, 0];
  private tagsNet: KcTag[] = [];
  private pointsNet: CapturePointState[] = [];
  private rosterEnded = false;
  private rosterWinner = -1;
  private rosterWinnerId: string | null = null;
  private serverName: string;
  private closed = false;
  private lastSnapAt = 0;
  /** The line is gone for good; `idle`: because nobody was playing at this end. */
  onDisconnect: ((reason: string, idle: boolean) => void) | null = null;
  /** The line broke ('down'), is back again ('up'), or it no longer matters ('over'). */
  onLine: ((is: 'down' | 'up' | 'over') => void) | null = null;
  /** Seconds since the server was last heard, how long the line has been broken, and when that was last looked at (s). */
  private quiet = 0;
  private down = 0;
  private broken = false;
  private lookedAt = 0;
  /** The line in use, and for how long it has brought nothing: each new one starts at 0, whatever was before it. */
  private ws: WebSocket | undefined;
  private idle = 0;

  /**
   * `load` builds the map the server plays; the player enters the match only after that. When it is
   * called off on the way (`signal`), or anything goes wrong, the seat is given back.
   */
  static async connect(url: string, opts: NetJoin, load: (map: string, operation: string, team: number, faction: string) => Promise<void>, signal?: AbortSignal): Promise<NetSession> {
    const client = new Client(url);
    const room = await withTimeout(
      client.joinOrCreate('frontline', {
        mode: opts.mode === 'training' ? 'tdm' : opts.mode,
        map: opts.map,
        difficulty: opts.difficulty,
        name: opts.name,
        primary: opts.primary,
        secondary: opts.secondary,
        loadouts: opts.loadouts,
        look: opts.look ?? 0,
        kit: opts.kit ?? 'assault',
        protocol: PROTOCOL_VERSION,
      }),
      9000,
      'Server did not answer',
    );
    // first the map: the server sends no snapshots and spawns nobody until this device is 'ready'
    let gone = false;
    room.onLeave(() => (gone = true));
    const skip = room.onMessage('roster', () => {});
    try {
      signal?.throwIfAborted();
      const where = await withTimeout(
        new Promise<{ map: string; operation: string; team: number; faction: string }>((res) => {
          room.onMessage('where', res);
          room.send('where', {});
        }),
        6000,
        'No answer from the match',
      );
      await load(where.map, where.operation, where.team, where.faction);
      if (gone) throw new Error('Connection to server lost');
      signal?.throwIfAborted();
      skip();
      const early: { type: string; msg: unknown }[] = [];
      const offSnap = room.onMessage('snap', (m: unknown) => early.push({ type: 'snap', msg: m }));
      const offRoster = room.onMessage('roster', (m: unknown) => early.push({ type: 'roster', msg: m }));
      const welcome = await withTimeout(
        new Promise<NetWelcome>((res) => {
          room.onMessage('welcome', (w: NetWelcome) => res(w));
          room.send('ready', {});
        }),
        6000,
        'No welcome from server',
      );
      signal?.throwIfAborted();
      offSnap();
      offRoster();
      const s = new NetSession(room, welcome, opts);
      for (const e of early) if (e.type === 'roster') s.onRoster(e.msg as NetRoster);
      for (const e of early) if (e.type === 'snap') s.onSnap(e.msg as NetSnapshot);
      return s;
    } catch (e) {
      if (!gone) void room.leave(true).catch(() => undefined);
      throw e;
    }
  }

  private constructor(private room: Room, w: NetWelcome, private opts: NetJoin) {
    if (w.protocol !== PROTOCOL_VERSION) throw new Error(`Protocol mismatch (client ${PROTOCOL_VERSION}, server ${w.protocol})`);
    const op = getOperation(w.operation);
    if (!op) throw new Error('Unknown operation ' + w.operation);
    const scenario: Scenario = { operation: op, teamFactions: w.teamFactions };
    this.difficulty = (w.difficulty as DifficultyId) ?? 'regular';
    this.match = new Match(getMap(w.map), { mapId: w.map, mode: w.mode as ModeId, botDifficulty: this.difficulty, seed: w.seed, scenario });
    this.match.time = w.time;
    this.match.authority = false;
    this.dropsNet = w.drops ?? [];
    if (w.broken) this.match.destruction.load(w.broken);
    this.localId = w.you;
    this.id = `${room.roomId}.${w.seed}.${w.you}`;
    this.serverName = w.serverName;
    room.onMessage('result', (r: NetResult) => {
      if (r.id === this.id) this.verdict = r;
    });
    room.onMessage('snap', (m: NetSnapshot) => this.onSnap(m));
    room.onMessage('roster', (m: NetRoster) => this.onRoster(m));
    room.onMessage('welcome', (m: NetWelcome) => {
      // the same match after a broken line: what happened meanwhile; a new match ends this session
      if (m.seed !== w.seed) this.rosterEnded = true;
      else {
        if (m.broken) this.match.destruction.load(m.broken);
        this.dropsNet = m.drops ?? [];
      }
    });
    // back quickly: a phone out of the lift should not wait five seconds for the next go. How long to go on trying is decided in watchLine.
    room.reconnection.maxDelay = 1200;
    room.reconnection.maxRetries = 1000;
    room.onDrop(() => this.lineBroke());
    room.onReconnect(() => {
      this.clockOffset = null;
      this.idle = 0;
      room.send('ready', {});
    });
    room.onMessage('pong', (t: number) => {
      if (typeof t !== 'number' || !Number.isFinite(t)) return;
      // median of the last 5 samples: one long frame (shader compile, tab switch)
      // must not inflate the shown ping or the server's lag-compensation window
      this.rttSamples.push(Math.max(0, performance.now() - t));
      if (this.rttSamples.length > 5) this.rttSamples.shift();
      const sorted = [...this.rttSamples].sort((x, y) => x - y);
      this.rtt = sorted[sorted.length >> 1]!;
      room.send('rtt', Math.round(this.rtt));
    });
    room.onLeave((code: number) => {
      if (this.closed) return; // one's own goodbye is no lost connection
      // the library ends a line that is given up with the same number (4000) the server sends the idle away with
      const idle = code === 4000 && !this.broken;
      if (this.broken) this.onLine?.('over');
      this.broken = false;
      this.closed = true;
      if (!this.rosterEnded) this.onDisconnect?.(idle ? 'Removed for inactivity' : 'Connection to server lost', idle);
    });
  }

  // ------------------------------------------------------------------ Session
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
  /** The largest correction of the own place so far (m), for the tests. */
  corrected = 0;

  /** One clock for everything (weapon timers, death cam, match clock): the local
   *  simulation clock, continuously steered towards the server's. */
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
    return this.score;
  }
  get ended(): boolean {
    return this.rosterEnded;
  }
  get winner(): number {
    return this.rosterWinner;
  }
  get winnerId(): string | null {
    return this.rosterWinnerId;
  }
  get tags(): KcTag[] {
    return this.tagsNet;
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
  get points(): CapturePointState[] {
    return this.pointsNet;
  }
  get drops(): readonly Drop[] {
    return this.dropsNet;
  }
  get smokes(): readonly Smoke[] {
    return this.smokesNet;
  }

  /** The server's account; if that never comes (the line broke for good), what this device has seen of the match. */
  result(atOnce = false): PlayerResult | null {
    if (this.verdict) return this.verdict;
    const me = this.match.players.get(this.localId);
    if (!me || !this.ended) return null;
    this.endedAt ||= performance.now();
    if (!atOnce && !this.closed && performance.now() - this.endedAt < VERDICT * 1000) return null;
    const all = this.ranking(), place = all.indexOf(me) + 1;
    return { outcome: outcomeOf(this.mode.teams, this.winner, me.team, place, all.length), stats: me.stats, place, duration: me.since < 0 ? 0 : Math.max(0, this.match.time - me.since) };
  }

  private serverNow(): number {
    return this.clockOffset === null ? this.match.time : performance.now() / 1000 + this.clockOffset;
  }

  private lineBroke(): void {
    if (this.broken || this.closed || this.rosterEnded) return;
    this.broken = true;
    this.down = 0;
    this.onLine?.('down');
  }

  /**
   * Most lines do not break, they fall silent: in a lift, or from Wi-Fi to mobile data nobody hangs up, and the browser hears of it after a
   * minute at best. So it is the silence that counts. Time in which this page itself stood still (in the background) is no silence.
   */
  private watchLine(): void {
    const now = performance.now() / 1000, gone = this.lookedAt ? Math.min(1, now - this.lookedAt) : 0;
    this.lookedAt = now;
    if (this.rosterEnded) return;
    this.quiet += gone;
    if (this.broken) this.down += gone;
    if (this.quiet > QUIET) this.lineBroke();
    const { connection } = this.room, ws = (connection.transport as { ws?: WebSocket }).ws;
    const over = this.down > GIVE_UP;
    if (ws !== this.ws) (this.ws = ws), (this.idle = 0);
    else this.idle += gone;
    if (ws && ws.readyState <= WebSocket.OPEN && (over || this.idle > (ws.readyState === WebSocket.OPEN ? ANEW : SETUP))) {
      // not a goodbye: the server keeps the place, and the library begins a new line at once
      connection.close(CloseCode.MAY_TRY_RECONNECT);
    }
    if (over) void this.room.leave(true).catch(reportError);
  }

  update(dt: number, input: PlayerInput): void {
    if (this.closed) return;
    this.watchLine();
    if (this.closed) return;
    // whoever nobody hears stands still, there as here: otherwise they would be thrown back by as far as they walked meanwhile
    if (this.broken) input = { ...emptyPlayerInput(), yaw: input.yaw, pitch: input.pitch };
    const me = this.match.players.get(this.localId);
    this.acc += Math.min(dt, 0.1);
    input = mergeInput(this.unused, input);
    this.unused = this.acc >= STEP ? null : input;
    if (this.smokesNet.length) this.smokesNet = this.smokesNet.filter((s) => smokeRadius(s, this.match.time) > 0);
    let steps = 0;
    let first = true;
    while (this.acc >= STEP && steps < 6) {
      this.acc -= STEP;
      steps++;
      const ni = encodeInput(++this.seq, input.fwd, input.right, input.yaw, input.pitch, inputButtons({ ...input, reload: input.reload && first }), input.slot, input.nade, input.med, input.at, input.fire || input.melee ? this.shown : undefined, this.machines && this.clock > 0 ? this.clock : undefined);
      first = false;
      this.outbox.push(ni);
      const inp = decodeInput(ni);
      if (me) {
        this.prevLocal.x = me.move.pos.x;
        this.prevLocal.y = me.move.pos.y;
        this.prevLocal.z = me.move.pos.z;
        this.own.keep(me);
        const clock = inp.clock ?? this.clock;
        this.machines?.place(clock);
        this.machines?.spin([...this.dropsNet, ...this.smokesNet].map((q) => q.pos));
        if (me.alive && !this.ended) this.match.stepPlayer(me, inp, STEP);
        else if (!me.alive) ride(me.move, this.match.world);
        const busy = this.match.gear.busy(me);
        this.pending.push({ seq: ni.s, inp, mult: me.weapons[me.current]!.def.moveSpeedMult * this.match.gear.speed(me), sprint: inp.sprint && !inp.fire && !busy, ...this.placeOf(me), clock, lead: this.lead, arms: armsOf(me) });
        if (this.pending.length > 120) this.pending.shift();
      }
      this.match.time += STEP;
      for (const e of this.match.drainEvents()) {
        // keep only predicted, own-player events; everything else is the server's call
        if (PREDICTED.has(e.t) && 'id' in e && e.id === this.localId) this.events.push(e);
      }
    }
    this.syncClock();
    // (the step before the last one is what is shown at the start of the way to the next)
    this.machines?.look(this.clock - STEP * (2 - Math.min(1, this.acc / STEP)));
    if (me) this.own.at(me, this.match.time, Math.min(1, this.acc / STEP));
    if (this.outbox.length) {
      this.room.send('in', this.outbox);
      this.outbox = [];
    }
    this.interpolateRemotes();
    this.pingTimer -= dt;
    if (this.pingTimer <= 0) {
      this.pingTimer = 1;
      this.room.send('ping', performance.now());
    }
  }

  /**
   * What moves is where it will be when the server gets this very input: only so does one stand on a train over there
   * as one does here. So much later than the clock of the match (s), measured on every answer.
   */
  private lead = 0;
  private led = false;
  private get clock(): number {
    return this.match.time + this.lead;
  }
  private placeOf(me: PlayerState): { on: number; x: number; y: number; z: number } {
    const on = me.move.mantle ? me.move.mantle.on ?? -1 : me.move.on;
    return { on, ...(this.machines?.local(on, me.move.pos) ?? { x: me.move.pos.x, y: me.move.pos.y, z: me.move.pos.z }) };
  }

  ahead(dt: number, input: PlayerInput): Ahead | null {
    const me = this.match.players.get(this.localId);
    input = mergeInput(this.unused, input);
    return me && this.match.mayFire(me, input) ? this.own.ahead(this.match, me, this.acc + Math.min(dt, 0.1), input) : null;
  }

  private syncClock(): void {
    if (this.clockOffset === null) return;
    const diff = this.serverNow() - this.match.time;
    if (Math.abs(diff) > 0.75) {
      // hard resync: shift every timer that lives on this clock
      this.match.time += diff;
      for (const p of this.match.players.values()) {
        p.equipEnd += diff;
        p.sprintEnd += diff;
        p.meleeNext += diff;
        p.deathTime += diff;
        p.respawnAt += diff;
        p.lastDamageTime += diff;
        if (p.id === this.localId) p.protectUntil += diff;
        const g = p.gear;
        if (g.use) g.use = { ...g.use, start: g.use.start + diff, end: g.use.end + diff };
        if (g.ready) g.ready = { ...g.ready, since: g.ready.since + diff };
        g.changedAt += diff;
        g.boostUntil += diff;
        g.flashUntil += diff;
        for (const w of p.weapons) {
          w.nextFire += diff;
          w.reloadFrom += diff;
          w.reloadEnd += diff;
          if (w.slipTo) {
            w.slipFrom += diff;
            w.slipTo += diff;
          }
        }
      }
    } else this.match.time += diff * 0.02;
  }

  // ------------------------------------------------------------------ network in
  private onRoster(r: NetRoster): void {
    const seen = new Set<string>();
    for (const rp of r.players) {
      seen.add(rp.id);
      let p = this.match.players.get(rp.id);
      if (!p) {
        const mine = rp.id === this.localId;
        p = this.match.addPlayer({
          id: rp.id,
          name: rp.name,
          team: rp.team,
          isBot: rp.bot,
          primary: rp.primary,
          secondary: rp.secondary,
          loadouts: mine ? this.opts.loadouts : undefined,
          look: rp.look,
          kit: mine ? this.opts.kit : undefined,
        });
        p.alive = false;
        p.respawnAt = Infinity;
        p.faction = rp.faction;
        if (!mine) p.protectUntil = Infinity; // predicted shots never deal damage locally
      }
      p.name = rp.name;
      p.stats.kills = rp.kills;
      p.stats.deaths = rp.deaths;
      p.stats.assists = rp.assists;
      p.stats.score = rp.score;
      if (rp.id !== this.localId) {
        p.stats.damage = rp.dmg;
        p.stats.captures = rp.obj;
      }
      if (rp.bot) this.pings.delete(rp.id);
      else this.pings.set(rp.id, rp.ping);
    }
    for (const id of [...this.match.players.keys()]) if (!seen.has(id)) this.match.removePlayer(id);
    if (r.ended && !this.rosterEnded) {
      this.rosterEnded = true;
      this.rosterWinner = r.winner;
      this.rosterWinnerId = r.winnerId;
    }
    if (r.timeLeft > 0 && this.clockOffset !== null) {
      // keep the local clock honest against the server's
      const est = this.match.timeLimit - r.timeLeft;
      if (Math.abs(est - this.serverNow()) > 1) this.clockOffset = est - performance.now() / 1000;
    }
  }

  private onSnap(s: NetSnapshot): void {
    const now = performance.now() / 1000;
    const off = s.t - now;
    // (what was held up on the way says little about the clock)
    this.clockOffset = this.clockOffset === null ? off : this.clockOffset + (off - this.clockOffset) * (off < this.clockOffset - 0.08 ? 0.02 : 0.08);
    this.snaps.push(s);
    while (this.snaps.length > 30) this.snaps.shift();
    this.score = [s.score[0], s.score[1]];
    this.recv++;
    this.recvWindow.push(now);
    while (this.recvWindow.length && this.recvWindow[0]! < now - 2) this.recvWindow.shift();
    this.lastSnapAt = now;
    this.quiet = this.idle = 0;
    if (this.broken) {
      this.broken = false;
      this.onLine?.('up');
    }
    if (s.tags) this.tagsNet = s.tags.map((t) => ({ id: t.id, pos: { x: t.x, y: t.y, z: t.z }, team: t.team, victim: '', expires: Infinity }));
    if (s.pts) this.pointsNet = this.match.points = s.pts;
    if (s.mc) this.machines?.read(s.mc);
    if (s.mc) this.machines?.hire(s.mh ?? [], this.localId);
    if (s.fl && this.match.flags) {
      this.match.flags.state = s.fl.f;
      this.match.flags.shown = s.fl.shown;
    }
    if (s.rd && this.match.rounds) this.match.rounds.state = s.rd;
    if (s.ph && this.match.hunt) {
      // (how one's own thing is turned is known here first)
      const own = this.match.hunt.shape(this.localId), now = s.ph.shapes.find((x) => x.id === this.localId);
      if (own && now && own.as === now.as && s.ph.n === this.match.hunt.state.n) (now.yaw = own.yaw), (now.set = own.set);
      this.match.hunt.state = s.ph;
    }
    const me = this.match.players.get(this.localId);
    for (const e of s.ev) {
      if (PREDICTED.has(e.t) && 'id' in e && e.id === this.localId) {
        // the hands will miss: only the server knows, and says so while the magazine is still on its way
        if (e.t === 'reload' && e.slip && me) fumble(me.weapons[me.current]!);
        continue;
      }
      if (e.t === 'shot') {
        const sh = this.match.players.get(e.id);
        const w = sh?.weapons[sh.current];
        if (w) w.nextFire = this.match.time + 0.07;
      } else if (e.t === 'kill') {
        const v = this.match.players.get(e.v);
        if (v) {
          v.alive = false;
          v.hp = 0;
          v.deathTime = this.match.time;
          v.respawnAt = this.match.rounds || this.match.hunt ? Infinity : this.match.time + this.match.mode.respawnDelay;
          v.lastKiller = e.k || null;
        }
        if (me && e.k === this.localId && e.v !== e.k) tallyKill(me.stats, e.w, e.hs, e.dist);
        if (v && v.id === this.localId) {
          v.stats.streak = 0;
          v.stats.deathsSinceKill++;
        }
      } else if (e.t === 'hit') {
        const v = this.match.players.get(e.v);
        if (v) v.hp = e.hp;
        // (that the shot hit is counted where it is predicted)
        if (e.a === this.localId && me) me.stats.damage += e.dmg;
      } else if (e.t === 'xp' && e.id === this.localId && me) {
        tallyXp(me.stats, e.amount, e.src, me.weapons[me.current]?.id);
        if (e.medal) me.stats.medals[e.medal] = (me.stats.medals[e.medal] ?? 0) + 1;
      } else if (e.t === 'tagTaken' && e.by === this.localId && me) {
        me.stats.confirms++;
      } else if (e.t === 'break' || e.t === 'moved' || e.t === 'rubble') {
        this.match.destruction.apply(e);
      } else if (e.t === 'boom' && e.k === 'smoke') {
        this.smokesNet.push({ pid: e.pid, pos: e.pos, start: this.match.time, until: this.match.time + (e.secs ?? THROWS.smoke.duration!) });
      } else if (e.t === 'flash') {
        const v = this.match.players.get(e.v);
        if (v) {
          v.gear.flashUntil = this.match.time + e.dur;
          v.gear.flashDur = e.dur;
        }
      } else if (e.t === 'drop') {
        this.dropsNet.push(e.d);
      } else if (e.t === 'taken') {
        this.dropsNet = this.dropsNet.filter((d) => d.did !== e.did);
      } else if (e.t === 'end') {
        this.rosterEnded = true;
        this.endedAt ||= performance.now();
        this.rosterWinner = e.winner;
        this.rosterWinnerId = e.winnerId;
      }
      this.events.push(e);
    }
    // own player: authority on life, health and (when we drift) position
    const np = s.players.find((p) => p.id === this.localId);
    if (np && me) this.reconcile(me, np, s.t);
  }

  private reconcile(me: PlayerState, np: NetPlayer, sent: number): void {
    me.hp = np.hp;
    // own counts are predicted: older snapshots must not bring a thrown grenade back for a moment
    if (np.gc && this.match.time - me.gear.changedAt > 0.4 + this.rtt / 1000) unpackGear(me, np.gc);
    else if (np.gc) me.gear.armor = np.gc[np.gc.length - 1] ?? 0;
    if (np.bd) unpackBody(me, np.bd);
    if (np.al && !me.alive) {
      if (me.since < 0) me.since = this.match.time;
      // (re)spawn: take the server state wholesale
      me.alive = true;
      me.move = createMoveState(this.machines?.world3((np.on ?? 0) - 1, np) ?? { x: np.x, y: np.y, z: np.z });
      me.move.onGround = true;
      me.yaw = np.yaw;
      me.pitch = 0;
      me.current = 0;
      me.gear = newGear(me.kit);
      me.body = newBody();
      me.equipEnd = this.match.time + 0.35;
      me.weapons.forEach(refill);
      this.pending.length = 0;
      this.events.push({ t: 'spawn', id: me.id });
      return;
    }
    if (!np.al) {
      if (me.alive) {
        me.alive = false;
        me.deathTime = this.match.time;
        me.respawnAt = this.match.rounds || this.match.hunt ? Infinity : this.match.time + this.match.mode.respawnDelay;
      }
      this.pending.length = 0;
      return;
    }
    // drop acknowledged inputs; compare our prediction at that input with the server
    let at: Pending | undefined;
    while (this.pending.length && this.pending[0]!.seq <= np.ack) at = this.pending.shift();
    if (!at) return;
    this.count(me, np, at.arms);
    const mc = this.machines, on = (np.on ?? 0) - 1;
    if (mc) {
      // (the step before the one the snapshot tells of was the last that input met)
      // What the lead should have been then, not how much was missing: answers to inputs from before it was put right
      // would add the same again and again until it runs away.
      const late = sent - STEP - at.clock + at.lead - this.lead;
      this.lead += this.led && Math.abs(late) < 0.25 ? late * 0.06 : late;
      this.led = true;
      if (on !== at.on) mc.place(at.clock);
    }
    const then = mc && on !== at.on ? mc.world3(at.on, at) : at, there = mc && on !== at.on ? mc.world3(on, np) : np;
    const err = Math.hypot(then.x - there.x, then.y - there.y, then.z - there.z);
    const mantling = !!me.move.mantle || np.mt > 0 || !!me.move.zip || !!np.lz;
    if (err < 0.06 || (mantling && err < 1.5)) {
      if (mc && on !== at.on) mc.place(this.clock);
      return;
    }
    // rewind to the server state and replay everything it has not seen yet
    this.corrected = Math.max(this.corrected, err);
    if (mc) {
      mc.place(at.clock);
      Object.assign(me.move.pos, mc.world3(on, np));
      me.move.on = on;
      holdOn(me.move, this.match.world);
    } else Object.assign(me.move.pos, { x: np.x, y: np.y, z: np.z });
    me.move.vel.x = np.vx;
    me.move.vel.y = np.vy;
    me.move.vel.z = np.vz;
    me.move.onGround = np.gr === 1;
    me.move.stance = np.st;
    if (!np.mt) me.move.mantle = null;
    if (np.lz !== 2) me.move.zip = null;
    me.move.ladder = np.lz === 1;
    // (the eyes went through these steps before: they stay where they are)
    const { eye, eyeV } = me.move;
    for (const p of this.pending) {
      mc?.place(p.clock);
      this.match.tread(me.move, { ...p.inp, sprint: p.sprint }, STEP, p.mult);
      Object.assign(p, this.placeOf(me));
    }
    Object.assign(me.move, { eye, eyeV });
  }

  /**
   * The rounds in the own weapon are reckoned here at once; the server has the last word. When both have stood apart for a while (a blow fell into
   * the very step in which a magazine clicked in) its count is taken over, together with what has happened since.
   */
  private count(me: PlayerState, np: NetPlayer, then: Arms): void {
    const w = me.weapons[np.w];
    if (!w || np.ack <= this.agreed) return;
    const lack = np.lk ?? Lack.Nothing, loading = np.rl > 0, now = this.match.time;
    const apart = then.slot !== np.w ? '' : then.loading !== loading ? 'hands' : then.mag !== np.mag || then.res !== np.res || then.lack !== lack ? [then.mag, then.res, then.lack, np.mag, np.res, lack].join() : '';
    if (apart !== this.apart) {
      this.apart = apart;
      this.since = now;
    }
    if (!apart || now - this.since < DOUBT) return;
    w.mag = Math.max(0, Math.min(w.def.magSize, w.mag + np.mag - then.mag));
    w.reserve = Math.max(0, w.reserve + np.res - then.res);
    w.lack = lack;
    // (what is still to be done goes on by itself, as it does there)
    if (!loading) w.reloading = false;
    else if (!w.reloading && !lack && w.mag < w.def.magSize && me.current === np.w) beginReload(w, now);
    this.apart = '';
    this.agreed = this.seq;
  }
  /** How the own weapon and the server's differ, since when, and up to which input that is settled. */
  private apart = '';
  private since = 0;
  private agreed = 0;

  /** The moment of the match the others are shown at in the picture there is. */
  private shown = 0;

  private drawnAt = 0;
  /** Where the others were shown last, and how far that was from where they are said to be: made up for over a few pictures. */
  private readonly carried = new Map<string, { x: number; z: number; dx: number; dz: number; gap: boolean }>();

  private carry(p: PlayerState, s: NetSnapshot['players'][number], ahead: number, dt: number, jump: boolean): void {
    const at = p.move.pos;
    let c = this.carried.get(p.id);
    if (!c) this.carried.set(p.id, (c = { x: at.x, z: at.z, dx: 0, dz: 0, gap: false }));
    if (jump || !s.al || s.on) c.dx = c.dz = 0, (c.gap = false);
    else if (ahead > 0) {
      const v = Math.hypot(s.vx, s.vz);
      // (not through a wall)
      if (v > 0.3) {
        const d = { x: s.vx / v, y: 0, z: s.vz / v }, hit = this.match.world.raycast({ x: at.x, y: at.y + 0.9, z: at.z }, d, v * ahead + 0.35), far = Math.min(v * ahead, hit ? Math.max(0, hit.t - 0.35) : Infinity);
        at.x += d.x * far;
        at.z += d.z * far;
      }
      at.x += c.dx;
      at.z += c.dz;
      c.gap = true;
    } else {
      if (c.gap) {
        c.gap = false;
        c.dx = c.x - at.x;
        c.dz = c.z - at.z;
        if (Math.hypot(c.dx, c.dz) > 4) c.dx = c.dz = 0;
      }
      const f = Math.exp(-dt / 0.07);
      at.x += c.dx *= f;
      at.z += c.dz *= f;
    }
    c.x = at.x;
    c.z = at.z;
  }

  private interpolateRemotes(): void {
    if (this.snaps.length === 0) return;
    const rt = this.serverNow() - INTERP_DELAY;
    let a = this.snaps[0]!;
    let b = a;
    for (let i = this.snaps.length - 1; i >= 0; i--) {
      if (this.snaps[i]!.t <= rt) {
        a = this.snaps[i]!;
        b = this.snaps[Math.min(i + 1, this.snaps.length - 1)]!;
        break;
      }
    }
    const span = b.t - a.t;
    const k = span > 0 ? Math.max(0, Math.min(1, (rt - a.t) / span)) : 1;
    // nothing newer came: they go on the way they went, for a moment
    const ahead = Math.max(0, Math.min(GO_ON, rt - b.t)), ran = performance.now() / 1000, dt = Math.min(0.1, ran - this.drawnAt);
    this.drawnAt = ran;
    this.shown = a.t + span * k + ahead;
    const amap = new Map(a.players.map((p) => [p.id, p]));
    const present = new Set(b.players.map((p) => p.id));
    for (const id of this.match.players.keys()) {
      if (id === this.localId) continue;
      if (present.has(id)) this.culled.delete(id);
      else this.culled.add(id);
    }
    for (const nb of b.players) {
      if (nb.id === this.localId) continue;
      const p = this.match.players.get(nb.id);
      if (!p) continue;
      const na = amap.get(nb.id) ?? nb;
      const mc = this.machines, pa = mc?.world3((na.on ?? 0) - 1, na, true) ?? na, pb = mc?.world3((nb.on ?? 0) - 1, nb, true) ?? nb;
      const jump = na.al !== nb.al || Math.abs(pa.x - pb.x) + Math.abs(pa.z - pb.z) > 5;
      const t = jump ? 1 : k;
      p.move.pos.x = pa.x + (pb.x - pa.x) * t;
      p.move.pos.y = pa.y + (pb.y - pa.y) * t;
      p.move.pos.z = pa.z + (pb.z - pa.z) * t;
      this.carry(p, nb, ahead, dt, jump);
      p.move.vel.x = nb.vx;
      p.move.vel.y = nb.vy;
      p.move.vel.z = nb.vz;
      p.yaw = lerpAngle(na.yaw, nb.yaw, t);
      p.pitch = na.pit + (nb.pit - na.pit) * t;
      const src = t < 0.5 ? na : nb;
      p.move.stance = src.st;
      p.move.height = src.st === 0 ? 1.8 : src.st === 1 ? 1.25 : 1.0;
      p.move.onGround = src.gr === 1;
      p.move.sprinting = src.sp === 1;
      p.lamp = !!src.la;
      if (p.empty !== !!src.em) {
        p.empty = !!src.em;
        if (!p.empty && p.current === src.w) p.equipEnd = this.match.time + p.weapons[p.current]!.def.equipTime;
        this.events.push({ t: 'stow', id: p.id, on: p.empty });
      }
      // what goes on is told whole, so it runs on by the clock between two snapshots, and is right after one that got lost
      const late = rt - (src === na ? a.t : b.t);
      const from = src.on ? mc?.movers[src.on - 1]?.show : undefined;
      p.move.mantle = src.mo ? unpackMantle(src.mo, late, from ? null : p.move.mantle) : null;
      if (p.move.mantle && from) for (const [k, d] of [['fromX', 'x'], ['fromY', 'y'], ['fromZ', 'z'], ['toX', 'x'], ['toY', 'y'], ['toZ', 'z'], ['topY', 'y']] as const) p.move.mantle[k] += from[d];
      p.move.on = (src.on ?? 0) - 1;
      p.move.ladder = src.lz === 1;
      p.move.zip = src.zo ? unpackZip(src.zo, p.move.zip) : null;
      p.move.eye = p.move.mantle ? mantleAt(p.move.mantle, p.move.mantle.t / p.move.mantle.dur).eye : eyeHeight(src.st);
      p.adsT = src.ads;
      // what the hands do besides the weapon (for the third-person pose)
      unpackDoing(p, src.gd, late, this.match.time);
      if (src.al && !p.alive) {
        p.alive = true;
        p.hp = src.hp;
      } else if (!src.al) p.alive = false;
      if (p.alive) p.hp = src.hp;
      if (p.current !== src.w && src.w < p.weapons.length) {
        p.equipEnd = this.match.time + stowTime(p.weapons[p.current]!.def) + p.weapons[src.w]!.def.equipTime;
        p.current = src.w;
        this.events.push({ t: 'swap', id: p.id, slot: p.current });
      }
      const w = p.weapons[p.current]!;
      w.mag = src.mag;
      w.reserve = src.res;
      w.lack = src.lk ?? Lack.Nothing;
      // (a tube is loaded shell by shell)
      if (!src.rl) w.reloading = false;
      else if (!w.reloading) beginReload(w, this.match.time, src.rl === 2 ? 'empty' : 'half');
      else if (w.def.perShellReload && this.match.time >= w.reloadEnd) beginReload(w, w.reloadEnd, w.way === 'empty' ? 'half' : 'next');
    }
  }

  drainEvents(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  isEnemy(a: PlayerState, b: PlayerState): boolean {
    return this.match.isEnemy(a, b);
  }

  ranking(): PlayerState[] {
    return this.match.ranking();
  }

  isVisible(id: string): boolean {
    return !this.culled.has(id);
  }

  renderPos(id: string, out: Vec): Vec {
    const p = this.match.players.get(id);
    if (!p) return out;
    if (id === this.localId && p.alive) {
      const a = this.prevLocal;
      const k = this.acc / STEP;
      if (Math.abs(a.x - p.move.pos.x) + Math.abs(a.z - p.move.pos.z) < 3) {
        out.x = a.x + (p.move.pos.x - a.x) * k;
        out.y = a.y + (p.move.pos.y - a.y) * k;
        out.z = a.z + (p.move.pos.z - a.z) * k;
        return out;
      }
    }
    out.x = p.move.pos.x;
    out.y = p.move.pos.y;
    out.z = p.move.pos.z;
    return out;
  }

  setLoadout(primary: string, secondary: string, loadouts: Record<string, Loadout>, kit?: KitId): void {
    this.match.setLoadout(this.localId, primary, secondary, loadouts, kit);
    this.room.send('loadout', { primary, secondary, loadouts, kit });
  }

  pingOf(id: string): number | null {
    return this.pings.get(id) ?? null;
  }
  netInfo(): { ping: number; loss: number; server: string } {
    const expected = 2 * 20;
    const got = this.recvWindow.length;
    const stale = performance.now() / 1000 - this.lastSnapAt > 1;
    return { ping: Math.round(this.rtt), loss: stale ? 1 : Math.max(0, Math.min(1, 1 - got / expected)), server: this.serverName };
  }

  dispose(): void {
    if (this.broken) this.onLine?.('over');
    this.broken = false;
    if (this.closed) return;
    this.closed = true;
    void this.room.leave(true).catch(() => undefined);
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function withTimeout<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  return new Promise<T>((res, rej) => {
    const t = setTimeout(() => rej(new Error(msg)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        res(v);
      },
      (e) => {
        clearTimeout(t);
        rej(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

