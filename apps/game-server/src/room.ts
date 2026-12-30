import { Room, type Client } from '@colyseus/core';
import {
  ATTACHMENTS,
  botName,
  decodeInput,
  DIFFICULTY_IDS,
  emptyPlayerInput,
  availableMapId,
  getMap,
  INTERP_DELAY,
  Match,
  MODES,
  PRIMARY_IDS,
  PROTOCOL_VERSION,
  RelevanceTracker,
  MAX_REWIND,
  sanitizeInput,
  packDoing,
  packMantle,
  packZip,
  packBody,
  packGear,
  KIT_IDS,
  type KitId,
  sanitizeName,
  SECOND_IDS,
  SERVER_TICK,
  selectScenario,
  SNAPSHOT_RATE,
  ARMS,
  WEAPONS,
  type DifficultyId,
  type GameEvent,
  type Loadout,
  type ModeId,
  type NetInput,
  type NetPlayer,
  type NetResult,
  type NetRoster,
  type NetSnapshot,
  type NetWelcome,
  type PlayerState,
} from '@frontline/game-core';

const TICK = 1 / SERVER_TICK;
const SNAP_EVERY = Math.round(SERVER_TICK / SNAPSHOT_RATE);
/** Humans + bots the server keeps in a room. */
const TARGET_PLAYERS = 8;
const MAX_HUMANS = 8;
/** Half a second of steps that came all at once is still played (a lost packet holds up what is behind it); what is older is dropped. */
const MAX_QUEUE = 30;
const RESTART_AFTER_END = 12;
/** Length of a match in seconds, if it is to differ from what the mode says. */
const MATCH_SECONDS = Number(process.env.MATCH_SECONDS) || 0;
/** How often a reload goes wrong under heavy fire, times the rule of the game: 0 never. Left out: as the mode has it. */
const RELOAD_FUMBLES = process.env.RELOAD_FUMBLES ? Number(process.env.RELOAD_FUMBLES) : undefined;
/** Seconds a player whose connection broke keeps the place (phone changing from Wi-Fi to mobile data). */
const REJOIN = 20;
/** Milliseconds without a word before the slot is given away: in the match, and while still loading the map. */
const IDLE = 60000, LOADING = 180000;

interface Human {
  client: Client;
  id: string;
  queue: NetInput[];
  /** the latest moment of the match this player has been shown when they pulled the trigger */
  seen: number;
  lastSeq: number;
  /** Input budget (anti speed-hack): refills at 60/s, capped. */
  credits: number;
  rtt: number;
  lastMsg: number;
  /** Has loaded the map: only then the player enters the match and gets snapshots. */
  on: boolean;
  /** The connection broke; waiting for this player to come back. */
  away: boolean;
  /** What the last match that ended came to for this player. */
  result: NetResult | null;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * One authoritative match. The server owns every rule: movement, hits, damage, score.
 * Clients only send quantised input frames; they never send positions or hits.
 */
export class FrontlineRoom extends Room {
  override maxClients = MAX_HUMANS;
  override maxMessagesPerSecond = 240;
  override patchRate = null;
  match!: Match;
  private modeId: ModeId = 'tdm';
  private mapId = 'blackwater';
  private difficulty: DifficultyId = 'regular';
  private seed = 1;
  private humans = new Map<string, Human>();
  private evBuf: GameEvent[] = [];
  private relevance!: RelevanceTracker;
  /** Snapshot bytes are dominated by players; count what culling saves (for tests/ops). */
  stats = { sentPlayers: 0, culledPlayers: 0 };
  private tick = 0;
  private endedAt = -1;
  private botSeq = 0;

  override onCreate(options: { mode?: string; map?: string; difficulty?: string }): void {
    const m = options?.mode as ModeId;
    this.modeId = m && m in MODES && m !== 'training' && m !== 'nw' && m !== 'sv' ? m : 'tdm';
    this.mapId = availableMapId(typeof options?.map === 'string' ? options.map : null);
    const d = options?.difficulty as DifficultyId;
    this.difficulty = DIFFICULTY_IDS.includes(d) ? d : 'regular';
    this.newMatch();
    void this.setMetadata({ mode: this.modeId, map: this.mapId });

    // which map to load, before the match concerns the client
    this.onMessage('where', (client) => {
      const p = this.match.players.get(this.humans.get(client.sessionId)?.id ?? ''), { operation } = this.match.cfg.scenario;
      client.send('where', { map: this.match.map.id, operation: operation.id, team: p?.team ?? -1, faction: p?.faction ?? operation.factions[0] });
    });
    // the map is loaded (or the client is back after a break): everything it has to know, and into the match
    this.onMessage('ready', (client) => {
      const h = this.humans.get(client.sessionId);
      if (!h) return;
      h.lastMsg = Date.now();
      if (!h.on) {
        h.on = true;
        const p = this.match.players.get(h.id);
        if (p) p.respawnAt = this.match.time + 0.2;
      }
      // the line may have been dead when the match ended: before anything of a new one
      if (h.result) client.send('result', h.result);
      this.sendWelcome(client);
    });
    this.onMessage('in', (client, msg: unknown) => {
      const h = this.humans.get(client.sessionId);
      if (!h) return;
      const list = Array.isArray(msg) ? msg.slice(0, 8) : [msg];
      for (const raw of list) {
        const inp = sanitizeInput(raw);
        if (!inp || inp.s <= h.lastSeq) continue;
        if (h.queue.length && inp.s <= h.queue[h.queue.length - 1]!.s) continue;
        h.queue.push(inp);
      }
      // a client that is far ahead is either lagging badly or cheating: drop the backlog
      if (h.queue.length > MAX_QUEUE) h.queue.splice(0, h.queue.length - MAX_QUEUE);
      h.lastMsg = Date.now();
    });
    this.onMessage('ping', (client, t: unknown) => {
      if (typeof t === 'number' && Number.isFinite(t)) client.send('pong', t);
    });
    this.onMessage('rtt', (client, ms: unknown) => {
      const h = this.humans.get(client.sessionId);
      if (!h || typeof ms !== 'number' || !Number.isFinite(ms)) return;
      h.rtt = Math.max(0, Math.min(1000, ms));
    });
    this.onMessage('loadout', (client, msg: unknown) => {
      const h = this.humans.get(client.sessionId);
      if (!h || !msg || typeof msg !== 'object') return;
      const o = msg as { primary?: unknown; secondary?: unknown; loadouts?: unknown; kit?: unknown };
      const { primary, secondary, loadouts } = validLoadout(o.primary, o.secondary, o.loadouts);
      this.match.setLoadout(h.id, primary, secondary, loadouts, validKit(o.kit));
    });
    this.setSimulationInterval(() => this.step(), 1000 / SERVER_TICK);
  }

  private newMatch(): void {
    this.seed = (Math.random() * 1e9) | 0;
    const scenario = selectScenario(this.mapId, this.modeId);
    this.match = new Match(getMap(this.mapId), { mapId: this.mapId, mode: this.modeId, botDifficulty: this.difficulty, seed: this.seed, scenario, lagCompensation: true, slips: RELOAD_FUMBLES, ...(MATCH_SECONDS > 0 ? { timeLimit: MATCH_SECONDS } : {}) });
    this.relevance = new RelevanceTracker(this.match);
    this.endedAt = -1;
    this.evBuf = [];
    this.botSeq = 0;
  }

  override onJoin(client: Client, options: Record<string, unknown>): void {
    if (Number(options?.protocol) !== PROTOCOL_VERSION) throw new Error(`Protocol mismatch (server ${PROTOCOL_VERSION})`);
    if (this.match.ended && this.humans.size === 0) this.newMatch();
    const { primary, secondary, loadouts } = validLoadout(options?.primary, options?.secondary, options?.loadouts);
    const id = client.sessionId;
    // nobody stands in the match while their device still builds the map: see 'ready'
    this.match.addPlayer({ id, name: sanitizeName(options?.name), team: this.sideFor(), primary, secondary, loadouts, look: Number(options?.look) | 0, kit: validKit(options?.kit) }).respawnAt = Infinity;
    this.humans.set(id, { client, id, queue: [], lastSeq: 0, seen: 0, credits: MAX_QUEUE, rtt: 80, lastMsg: Date.now(), on: false, away: false, result: null });
    this.balanceBots();
    this.broadcastRoster();
    console.log(`[room ${this.roomId}] join ${id} (${this.humans.size} humans)`);
  }

  /**
   * Somebody knocks with their own token while the old line still looks alive (from Wi-Fi to mobile data nobody hangs up): then the old one is
   * over now, and not only when its pings have run out twenty seconds later. The library lets them in as soon as it is gone.
   */
  override hasReservedSeat(sessionId: string, reconnectionToken?: string): boolean {
    const ok = super.hasReservedSeat(sessionId, reconnectionToken), old = this.clients.get(sessionId);
    if (ok && reconnectionToken && old?.reconnectionToken === reconnectionToken) setImmediate(() => (old.ref as unknown as { terminate(): void }).terminate());
    return ok;
  }

  /** The line went dead without a goodbye: the place is kept for a while, the player stands still. */
  override onDrop(client: Client): void {
    const h = this.humans.get(client.sessionId);
    if (!h) return;
    h.away = true;
    h.queue.length = 0;
    const p = this.match.players.get(h.id);
    if (p) p.input = { ...emptyPlayerInput(), yaw: p.yaw, pitch: p.pitch };
    this.allowReconnection(client, REJOIN);
    console.log(`[room ${this.roomId}] lost ${h.id}`);
  }

  override onReconnect(client: Client): void {
    const h = this.humans.get(client.sessionId);
    if (!h) return;
    h.client = client;
    h.away = false;
    h.lastMsg = Date.now();
    console.log(`[room ${this.roomId}] back ${h.id}`);
  }

  override onLeave(client: Client): void {
    this.humans.delete(client.sessionId);
    this.match.removePlayer(client.sessionId);
    this.balanceBots();
    this.broadcastRoster();
    console.log(`[room ${this.roomId}] leave ${client.sessionId} (${this.humans.size} humans)`);
  }

  private sendWelcome(client: Client): void {
    const sc = this.match.cfg.scenario;
    const w: NetWelcome = {
      protocol: PROTOCOL_VERSION,
      you: client.sessionId,
      mode: this.modeId,
      map: this.match.map.id,
      seed: this.seed,
      operation: sc.operation.id,
      teamFactions: sc.teamFactions,
      difficulty: this.difficulty,
      time: this.match.time,
      serverName: process.env.SERVER_NAME ?? 'FRONTLINE dedicated',
      ...(this.match.destruction.states.size ? { broken: this.match.destruction.snapshot() } : {}),
      ...(this.match.gear.drops.length ? { drops: this.match.gear.drops.map((d) => ({ ...d })) } : {}),
    };
    client.send('welcome', w);
    client.send('roster', this.roster());
  }

  /** People play against people as far as there are any: to the side with fewer of them, a bot makes room there. */
  private sideFor(): number | undefined {
    if (!this.match.mode.teams) return undefined;
    const n = [0, 0];
    for (const h of this.humans.values()) n[this.match.players.get(h.id)?.team ?? 0]!++;
    return n[0]! > n[1]! ? 1 : n[0]! < n[1]! ? 0 : undefined;
  }

  /**
   * Keeps the room at TARGET_PLAYERS with bots; bots leave as humans arrive. Once a round has begun that waits
   * for the next one: nobody wins because a bot was taken off the map, and nobody new comes in on the other side.
   */
  private balanceBots(): void {
    const r = this.match.rounds?.state, h = this.match.hunt?.state;
    if ((r?.n && r.phase !== 'prep') || (h?.n && h.phase !== 'hide')) return;
    const bots = [...this.match.players.values()].filter((p) => p.isBot);
    let total = this.match.players.size;
    const most = Math.min(TARGET_PLAYERS, this.match.mode.maxPlayers);
    while (total > most && bots.length) {
      // remove from the bigger team first
      const t0 = [...this.match.players.values()].filter((p) => p.team === 0).length;
      const t1 = [...this.match.players.values()].filter((p) => p.team === 1).length;
      const team = this.match.mode.teams ? (t0 >= t1 ? 0 : 1) : -1;
      const idx = bots.findIndex((b) => team < 0 || b.team === team);
      const b = bots.splice(idx >= 0 ? idx : 0, 1)[0]!;
      this.match.removePlayer(b.id);
      total--;
    }
    const prim = ['kv7', 'vx9', 'm12', 'lr50', 'sr3'];
    while (total < most) {
      const i = this.botSeq++;
      const taken = new Set([...this.match.players.values()].map((p) => p.name));
      this.match.addPlayer({ id: `bot${i}`, name: botName(i, this.seed, taken), isBot: true, difficulty: this.difficulty, primary: prim[i % prim.length], secondary: 'p9', look: i });
      total++;
    }
  }

  private step(): void {
    const m = this.match;
    // humans: one queued input per tick (two when catching up), bounded by the input budget
    for (const h of this.humans.values()) {
      h.credits = Math.min(MAX_QUEUE, h.credits + 1);
      const p = m.players.get(h.id);
      if (!p) continue;
      // nobody at the keys: the body still falls and comes to rest
      if (h.away) p.input.clock = undefined;
      if (h.away && p.alive && !m.ended) m.stepPlayer(p, p.input, TICK);
      const n = h.queue.length > 3 ? 2 : 1;
      for (let k = 0; k < n && h.queue.length && h.credits >= 1; k++) {
        const ni = h.queue.shift()!;
        h.credits -= 1;
        h.lastSeq = ni.s;
        p.lastSeq = ni.s;
        const inp = decodeInput(ni);
        p.input = inp;
        if (inp.seen !== undefined) {
          // nobody sees the future, and nobody goes back to what they had already seen past
          h.seen = Math.max(h.seen, Math.min(inp.seen, m.time));
          p.rewind = Math.min(MAX_REWIND, m.time - h.seen);
        }
        if (p.alive && !m.ended) m.stepPlayer(p, inp, TICK);
      }
    }
    m.step(TICK, false);
    for (const e of m.drainEvents()) {
      this.evBuf.push(e);
      this.relevance.observe(e);
      if ((e.t === 'round' && e.phase === 'prep') || (e.t === 'hunt' && e.phase === 'hide')) this.balanceBots();
    }
    this.tick++;
    if (this.tick % SNAP_EVERY === 0) this.sendSnapshot();
    if (this.tick % 60 === 0) this.broadcastRoster();
    if (m.ended) {
      if (this.endedAt < 0) {
        this.endedAt = m.time;
        this.broadcastRoster();
        for (const h of this.humans.values()) {
          const r = h.on ? m.result(h.id) : null;
          if (!r) continue;
          h.result = { ...r, id: `${this.roomId}.${this.seed}.${h.id}` };
          if (!h.away) h.client.send('result', h.result);
        }
      } else if (m.time - this.endedAt > RESTART_AFTER_END) {
        // fresh match for whoever stayed
        const keep = [...this.humans.values()];
        const names = new Map(keep.map((h) => [h.id, m.players.get(h.id)]));
        this.newMatch();
        for (const h of keep) {
          const old = names.get(h.id);
          const p = this.match.addPlayer({ id: h.id, name: old?.name ?? 'Operator', primary: old?.weapons[0]?.id, secondary: old?.weapons[1]?.id, loadouts: old ? { [old.weapons[0]!.id]: old.weapons[0]!.loadout, [old.weapons[1]!.id]: old.weapons[1]!.loadout } : {}, kit: old?.kit });
          h.queue.length = 0;
          h.seen = 0;
          if (!h.on) p.respawnAt = Infinity;
          else if (!h.away) this.sendWelcome(h.client);
        }
        this.balanceBots();
        this.broadcastRoster();
      }
    }
    // idle humans are removed to free the slot (those with a broken line leave by themselves)
    const now = Date.now();
    for (const h of this.humans.values()) if (!h.away && now - h.lastMsg > (h.on ? IDLE : LOADING)) h.client.leave(4000);
  }

  /**
   * Per-client snapshots: each client receives only the players and positional events it
   * could plausibly see or hear (see game-core `relevance.ts`), so wallhack data is not on
   * the wire.
   */
  private sendSnapshot(): void {
    const m = this.match;
    const all = new Map<string, NetPlayer>();
    for (const p of m.players.values()) all.set(p.id, netPlayer(p, m.time, m));
    const base = { t: r3(m.time), tick: this.tick, score: [m.teamScore[0] ?? 0, m.teamScore[1] ?? 0] as [number, number] };
    const tags = m.mode.id === 'kc' ? m.tags.map((t) => ({ id: t.id, x: r2(t.pos.x), y: r2(t.pos.y), z: r2(t.pos.z), team: t.team })) : undefined;
    const pts = m.points.length ? m.points.map((p) => ({ ...p, progress: r3(p.progress) })) : undefined;
    for (const h of this.humans.values()) {
      const viewer = m.players.get(h.id);
      if (!viewer || !h.on || h.away) continue;
      const vis = this.relevance.visibleTo(viewer);
      const players: NetPlayer[] = [];
      // item counts, armour and the state of the body are the owner's business only
      for (const [id, np] of all) if (vis.has(id)) players.push(id === h.id ? { ...np, gc: packGear(viewer), ...(viewer.alive ? { bd: packBody(viewer) } : {}) } : np);
      this.stats.sentPlayers += players.length;
      this.stats.culledPlayers += all.size - players.length;
      const snap: NetSnapshot = { ...base, players, ev: this.relevance.filterEvents(viewer, this.evBuf, vis) };
      if (tags) snap.tags = tags;
      if (pts) snap.pts = pts;
      if (m.rounds) snap.rd = m.rounds.known(viewer);
      if (m.hunt) snap.ph = m.hunt.known(viewer, vis);
      if (m.machines) snap.mc = m.machines.wire();
      const hired = m.machines?.hired();
      if (hired?.length) snap.mh = hired;
      if (m.flags) snap.fl = { f: m.flags.state, shown: m.flags.shown };
      h.client.send('snap', snap);
    }
    this.evBuf = [];
    this.relevance.endWindow();
  }

  private roster(): NetRoster {
    const m = this.match;
    return {
      players: [...m.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        team: p.team,
        bot: p.isBot,
        faction: p.faction,
        look: p.look,
        primary: p.weapons[0]!.id,
        secondary: p.weapons[1]!.id,
        kills: p.stats.kills,
        deaths: p.stats.deaths,
        assists: p.stats.assists,
        score: p.stats.score,
        dmg: Math.round(p.stats.damage),
        obj: p.stats.captures + p.stats.confirms,
        ping: this.humans.get(p.id)?.rtt ?? 0,
      })),
      mode: this.modeId,
      map: m.map.id,
      operation: m.cfg.scenario.operation.id,
      teamFactions: m.cfg.scenario.teamFactions,
      timeLeft: m.timeLimit > 0 ? Math.max(0, m.timeLimit - m.time) : 0,
      ended: m.ended,
      winner: m.winner,
      winnerId: m.winnerId,
    };
  }

  private broadcastRoster(): void {
    this.broadcast('roster', this.roster());
  }
}

function netPlayer(p: PlayerState, now: number, m: Match): NetPlayer {
  // whoever rides is told from what carries them: it is the same place whenever the picture is drawn
  const on = p.move.mantle ? p.move.mantle.on ?? -1 : p.move.on, at = m.machines && on >= 0 ? m.machines.local(on, p.move.pos) : p.move.pos;
  const doing = p.alive ? packDoing(p, now) : undefined;
  const w = p.weapons[p.current]!;
  return {
    id: p.id,
    x: r3(at.x),
    y: r3(at.y),
    z: r3(at.z),
    ...(on >= 0 ? { on: on + 1 } : {}),
    vx: r2(p.move.vel.x),
    vy: r2(p.move.vel.y),
    vz: r2(p.move.vel.z),
    yaw: r3(p.yaw),
    pit: r3(p.pitch),
    st: p.move.stance,
    hp: Math.round(p.hp),
    al: p.alive ? 1 : 0,
    w: p.current,
    mag: w.mag,
    res: w.reserve,
    rl: w.reloading ? (w.way === 'empty' ? 2 : 1) : 0,
    ...(w.lack ? { lk: w.lack } : {}),
    ads: r2(p.adsT),
    ack: p.lastSeq,
    gr: p.move.onGround ? 1 : 0,
    ...(p.move.sprinting ? { sp: 1 as const } : {}),
    ...(p.lamp ? { la: 1 as const } : {}),
    ...(p.empty ? { em: 1 as const } : {}),
    mt: p.move.mantle ? r2(p.move.mantle.t / Math.max(0.01, p.move.mantle.dur)) || 0.01 : 0,
    ...(p.move.zip ? { lz: 2 as const } : p.move.ladder ? { lz: 1 as const } : {}),
    ...(p.move.mantle ? { mo: packMantle(p.move.mantle, m.world.movers[on]?.at) } : {}),
    ...(p.move.zip ? { zo: packZip(p.move.zip) } : {}),
    ...(doing ? { gd: doing } : {}),
  };
}

function validKit(k: unknown): KitId {
  return typeof k === 'string' && (KIT_IDS as readonly string[]).includes(k) ? (k as KitId) : 'assault';
}

/** Never trust a client loadout: unknown weapons/attachments are dropped. */
function validLoadout(primary: unknown, secondary: unknown, loadouts: unknown): { primary: string; secondary: string; loadouts: Record<string, Loadout> } {
  const pr = typeof primary === 'string' && PRIMARY_IDS.includes(primary) ? primary : 'kv7';
  const se = typeof secondary === 'string' && SECOND_IDS.includes(secondary) ? secondary : 'p9';
  const out: Record<string, Loadout> = {};
  if (loadouts && typeof loadouts === 'object') {
    for (const wid of [pr, se]) {
      const lo = (loadouts as Record<string, unknown>)[wid];
      if (!lo || typeof lo !== 'object') continue;
      const def = ARMS[wid]!;
      const clean: Loadout = {};
      for (const [slot, aid] of Object.entries(lo as Record<string, unknown>)) {
        const a = typeof aid === 'string' ? ATTACHMENTS[aid] : undefined;
        if (a && a.slot === slot && def.slots.includes(a.slot) && a.classes.includes(def.class)) clean[a.slot] = a.id;
      }
      out[wid] = clean;
    }
  }
  return { primary: pr, secondary: se, loadouts: out };
}

