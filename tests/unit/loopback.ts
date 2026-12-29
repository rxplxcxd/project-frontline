/**
 * The real server room and the real online session of the game, talking to each other without a network and in a time of
 * their own: a second of play takes a few milliseconds, and the line is as slow and as uneven as one wants it.
 *
 * A test file that uses it starts with
 *   vi.mock('@colyseus/core', () => import('./loopbackRoom'));
 */
import { vi } from 'vitest';
import { emptyPlayerInput, type GameEvent, type NetRoster, type NetSnapshot, type NetWelcome, type PlayerInput, type PlayerState, PROTOCOL_VERSION } from '@frontline/game-core';
import { NetSession } from '../../apps/game-client/src/net/netSession';
import { FrontlineRoom } from '../../apps/game-server/src/room';
import type { Room as Bare } from './loopbackRoom';

export interface LineOptions {
  /** There and back (ms). */
  ping?: number;
  /** A message takes up to this much longer than it should (ms); none overtakes another. */
  jitter?: number;
  /** Pictures a second on this device. */
  fps?: number;
  primary?: string;
  secondary?: string;
  loadouts?: Record<string, Record<string, string>>;
  kit?: string;
}

/** One player at the other end of the line. */
export class Peer {
  session!: NetSession;
  welcome: NetWelcome | null = null;
  readonly snaps: NetSnapshot[] = [];
  readonly events: GameEvent[] = [];
  /** What is held down; `press` is for one picture. */
  input: PlayerInput = emptyPlayerInput();
  private once: Partial<PlayerInput> = {};
  /** Runs before every picture of this player. */
  play: ((t: number) => void) | null = null;
  /** Until when the line holds everything back (ms). */
  held = 0;
  next = 0;
  private readonly heard = new Map<string, ((msg: never) => void)[]>();
  private readonly due = { up: 0, down: 0 };

  constructor(
    readonly id: string,
    private readonly net: Loopback,
    readonly o: Required<Pick<LineOptions, 'ping' | 'jitter' | 'fps'>>,
  ) {}

  /** The player as this device sees them. */
  get me(): PlayerState {
    return this.session.players.get(this.id)!;
  }
  /** The same player as the server has them. */
  get there(): PlayerState {
    return this.net.room.match.players.get(this.id)!;
  }

  press(p: Partial<PlayerInput>): void {
    Object.assign(this.once, p);
  }

  picture(now: number): void {
    const dt = 1000 / this.o.fps;
    this.play?.(now / 1000);
    this.session.update(dt / 1000, { ...this.input, ...this.once });
    this.once = {};
    this.events.push(...this.session.drainEvents());
    this.next += dt;
  }

  /** When a message sent now gets there. */
  arrives(way: 'up' | 'down', now: number): number {
    const t = Math.max(now + this.o.ping / 2 + this.net.rand() * this.o.jitter, this.held, this.due[way]);
    return (this.due[way] = t);
  }

  hear(type: string, msg: unknown): void {
    if (type === 'snap') this.snaps.push(msg as NetSnapshot);
    for (const f of [...(this.heard.get(type) ?? [])]) f(msg as never);
  }

  /** What the session takes for the room of the network library. */
  readonly line = {
    roomId: 'loop',
    onMessage: (type: string, f: (msg: never) => void) => {
      const l = this.heard.get(type) ?? [];
      this.heard.set(type, [...l, f]);
      return () => this.heard.set(type, (this.heard.get(type) ?? []).filter((x) => x !== f));
    },
    reconnection: { maxDelay: 0, maxRetries: 0 },
    connection: { transport: {} },
    onDrop: () => undefined,
    onReconnect: () => undefined,
    onLeave: () => undefined,
    leave: () => Promise.resolve(),
    send: (type: string, msg?: unknown) => this.net.post(this.arrives('up', this.net.now), () => this.net.say(this.id, type, msg)),
  };
}

export class Loopback {
  /** Milliseconds since the start. */
  now = 0;
  readonly room: FrontlineRoom & Bare;
  readonly peers: Peer[] = [];
  private mail: { at: number; n: number; f: () => void }[] = [];
  private n = 0;
  private tick = 0;
  private dice: number;

  constructor(o: { mode?: string; map?: string; seed?: number; bots?: boolean; slips?: number; date?: number } = {}) {
    this.dice = o.seed ?? 7;
    vi.spyOn(performance, 'now').mockImplementation(() => 1000 + this.now);
    vi.spyOn(Date, 'now').mockImplementation(() => (o.date ?? 1.7e12) + this.now);
    vi.spyOn(Math, 'random').mockImplementation(() => this.rand());
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    this.room = new (FrontlineRoom as unknown as new () => FrontlineRoom & Bare)();
    if (!o.bots) (this.room as unknown as { balanceBots: () => void }).balanceBots = () => undefined;
    this.room.onCreate({ mode: o.mode ?? 'tdm', map: o.map ?? 'blackwater', difficulty: 'regular' });
    if (o.slips !== undefined) this.room.match.cfg.slips = o.slips;
  }

  rand(): number {
    this.dice = (Math.imul(this.dice, 1103515245) + 12345) & 0x7fffffff;
    return this.dice / 0x80000000;
  }

  post(at: number, f: () => void): void {
    this.mail.push({ at, n: this.n++, f });
  }

  say(id: string, type: string, msg: unknown): void {
    const c = this.room.clients.find((x) => x.sessionId === id);
    if (c) this.room.heard.get(type)?.(c, structuredClone(msg));
  }

  join(id: string, o: LineOptions = {}): Peer {
    const p = new Peer(id, this, { ping: o.ping ?? 60, jitter: o.jitter ?? 0, fps: o.fps ?? 60 });
    const client = { sessionId: id, send: (type: string, msg: unknown) => { const m = structuredClone(msg); this.post(p.arrives('down', this.now), () => p.hear(type, m)); } };
    this.room.clients.push(client);
    const opts = { name: id, primary: o.primary ?? 'kv7', secondary: o.secondary ?? 'p9', loadouts: o.loadouts ?? {}, kit: o.kit ?? 'assault', look: 0 };
    this.room.onJoin(client as never, { ...opts, protocol: PROTOCOL_VERSION });
    // the way of `NetSession.connect`: the map is there, tell the server, keep what comes before the session is made
    const early: { type: string; msg: unknown }[] = [], off = [p.line.onMessage('snap', (msg: never) => early.push({ type: 'snap', msg })), p.line.onMessage('roster', (msg: never) => early.push({ type: 'roster', msg }))];
    p.line.onMessage('welcome', (w: never) => (p.welcome = w));
    p.line.send('ready', {});
    for (let i = 0; i < 3000 && !p.welcome; i++) this.step();
    for (const f of off) f();
    p.session = Reflect.construct(NetSession, [p.line, p.welcome, opts]) as NetSession;
    const s = p.session as unknown as { onRoster(r: NetRoster): void; onSnap(s: NetSnapshot): void };
    for (const e of early) if (e.type === 'roster') s.onRoster(e.msg as NetRoster);
    for (const e of early) if (e.type === 'snap') s.onSnap(e.msg as NetSnapshot);
    p.next = this.now;
    this.peers.push(p);
    return p;
  }

  /** A millisecond goes by. */
  private step(): void {
    this.now++;
    if (this.mail.some((m) => m.at <= this.now)) {
      const due = this.mail.filter((m) => m.at <= this.now).sort((a, b) => a.at - b.at || a.n - b.n);
      this.mail = this.mail.filter((m) => m.at > this.now);
      for (const m of due) m.f();
    }
    while (this.tick * (1000 / 60) <= this.now) {
      this.tick++;
      this.room.simulate();
    }
    for (const p of this.peers) while (p.next <= this.now) p.picture(this.now);
  }

  /** Plays on for so many seconds, or until something is the case. Answers whether it was. */
  run(seconds: number, until?: () => boolean): boolean {
    for (const end = this.now + seconds * 1000; this.now < end; ) {
      this.step();
      if (until?.()) return true;
    }
    return !until;
  }

  close(): void {
    vi.restoreAllMocks();
  }
}
