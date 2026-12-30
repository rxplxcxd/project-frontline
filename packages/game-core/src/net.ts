/**
 * Network protocol shared by client and server.
 * Transport: Colyseus room messages (msgpack) – state is sent as compact snapshots,
 * not schema patches, so prediction/interpolation stays fully under our control.
 */
import type { FlagState } from './flags.js';
import type { HuntState } from './hunt.js';
import type { RoundState } from './rounds.js';
import { GEAR_WIRE, isLampWork, MEDS, PLATE, THROW_RECOVER, type Drop, type MedId, type KitId } from './gear.js';
import type { GameEvent, PlayerInput, PlayerResult, PlayerState } from './match.js';
import type { BreakState } from './destruction/system.js';
import type { Vec3 } from './math.js';
import type { MantleState, ZipState } from './movement.js';

export const PROTOCOL_VERSION = 13;
/** Server simulation rate (Hz); clients predict at the same fixed step. */
export const SERVER_TICK = 60;
export const SNAPSHOT_RATE = 20;
export const INPUT_RATE = 60;
export const INTERP_DELAY = 0.1;
/** A shot is held against where the others were in the shooter's picture, but never further back than this (s): whoever has been behind cover for longer is safe. */
export const MAX_REWIND = 0.4;

/** Client -> server input frame (quantised). */
export interface NetInput {
  s: number; // sequence
  f: number; // fwd *100
  r: number; // right *100
  y: number; // yaw *10000
  p: number; // pitch *10000
  b: number; // button bitmask
  w: number; // weapon slot
  g?: number; // selected grenade + 4 * (medical item + 1); left out when both are the default
  a?: [number, number, number]; // with the trigger pulled: the point under the sights, mm
  m?: number; // where there are trains and lifts: the time they stood at in this step, tenths of a ms
  v?: number; // with the trigger pulled: the server's time at which the others are shown, ms
}

export const Btn = { JUMP: 1, CROUCH: 2, SPRINT: 4, ADS: 8, FIRE: 16, RELOAD: 32, PRONE: 64, MELEE: 128, THROW: 256, HEAL: 512, EQUIP: 1024, TAKE: 2048, LAMP: 4096, EMPTY: 8192, LAMP_FIX: 16384 } as const;
/** Every button bit there is; anything else in an input frame is dropped. */
export const BTN_MASK = Object.values(Btn).reduce((a, b) => a | b, 0);

/** Per-player snapshot entry. */
export interface NetPlayer {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pit: number;
  st: number; // stance
  hp: number;
  al: 0 | 1;
  w: number; // current slot
  mag: number;
  res: number;
  rl: 0 | 1 | 2; // reloading; 2 = from empty
  /** What the weapon is without after a reload that was cut short: 1 its magazine, 2 a round in the chamber (omitted when nothing). */
  lk?: 1 | 2;
  ads: number;
  ack: number; // last processed input seq (only meaningful for the owner)
  gr: 0 | 1; // on ground
  /** On (or getting onto) something that moves: its number + 1. Place and climb are told from there. */
  on?: number;
  sp?: 1; // sprinting
  la?: 1; // their light is on: on the weapon, or in the hand when there is no weapon in it
  em?: 1; // the weapon is put away
  mt: number; // mantle progress (0 = none)
  /** 1 = on a ladder, 2 = riding a zipline (omitted when neither). */
  lz?: 1 | 2;
  /** Getting over something, all of it (packMantle), and the rope somebody rides (cm): others see the same movement, whichever snapshots get lost. */
  mo?: number[];
  zo?: number[];
  /** What the hands do besides the weapon (packDoing; omitted when nothing). */
  gd?: [item: number, phase: 1 | 2 | 3, secs: number];
  /** Only in the owner's copy: item counts in GEAR_WIRE order, then armour. */
  gc?: number[];
  /** Only in the owner's copy: out of breath, under pressure, cold, in half per cent. */
  bd?: [number, number, number];
}

export const packBody = (p: PlayerState): [number, number, number] => [Math.round(p.body.effort * 200), Math.round(p.body.stress * 200), Math.round(p.body.cold * 200)];

export function unpackBody(p: PlayerState, bd: readonly number[]): void {
  p.body.effort = (bd[0] ?? 0) / 200;
  p.body.stress = (bd[1] ?? 0) / 200;
  p.body.cold = (bd[2] ?? 0) / 200;
}

const cm = (v: number): number => Math.round(v * 100);
/** All there is to know about getting over something: time in ms, places in cm, shares and angles in hundredths. */
const NOWHERE: Vec3 = { x: 0, y: 0, z: 0 };
/** `o`: where that is what they climb onto. */
export const packMantle = (m: MantleState, o: Vec3 = NOWHERE): number[] => [
  Math.round(m.t * 1000), Math.round(m.dur * 1000), ...[m.fromX - o.x, m.fromY - o.y, m.fromZ - o.z, m.toX - o.x, m.toY - o.y, m.toZ - o.z, m.topY - o.y, m.fromEye, m.near].map(cm), (m.vault ? 1 : 0) + (m.both ? 2 : 0) + (m.off ? 4 : 0),
];
/** `late`: so long ago it was true (s). Goes on with the one that is there if it is the same. */
export function unpackMantle(a: readonly number[], late: number, was: MantleState | null): MantleState {
  const [t, dur, fx, fy, fz, x, y, z, top, eye, near, kind] = a as [number, number, number, number, number, number, number, number, number, number, number, number], d = dur / 1000;
  const m = was && Math.abs(was.dur - d) < 1e-6 && cm(was.fromX) === fx && cm(was.fromZ) === fz && cm(was.toX) === x && cm(was.toZ) === z ? was : {
    t: 0, dur: d, fromX: fx / 100, fromY: fy / 100, fromZ: fz / 100, toX: x / 100, toY: y / 100, toZ: z / 100, topY: top / 100, fromEye: eye / 100, near: near / 100, vault: (kind & 1) > 0, both: (kind & 2) > 0, ...((kind & 4) > 0 ? { off: true } : {}),
  };
  m.t = Math.max(0, Math.min(d, t / 1000 + late));
  return m;
}

export const packZip = (z: ZipState): number[] => [z.ax, z.ay, z.az, z.bx, z.by, z.bz].map(cm);
export function unpackZip(a: readonly number[], was: ZipState | null): ZipState {
  const [ax, ay, az, bx, by, bz] = a.map((v) => v / 100) as [number, number, number, number, number, number];
  return was && was.ax === ax && was.az === az && was.bx === bx ? was : { ax, ay, az, bx, by, bz, d: 0, len: Math.hypot(bx - ax, by - ay, bz - az) };
}

const useTime = (id: string): number => (id === 'plate' ? PLATE.time : (MEDS[id as MedId]?.time ?? 1));

/** What the hands do: which thing, 1 = a grenade held ready, 2 = something being used, 3 = it is done and they go back to the weapon; for how long (ms). */
export function packDoing(p: PlayerState, now: number): NetPlayer['gd'] {
  const { ready, use, changedAt } = p.gear;
  if (ready) return [GEAR_WIRE.indexOf(ready.item), 1, Math.round((now - ready.since) * 1000)];
  if (use && !isLampWork(use.item)) return [GEAR_WIRE.indexOf(use.item), 2, Math.round((now - use.start) * 1000)];
  return now < p.equipEnd && now - changedAt < THROW_RECOVER ? [0, 3, Math.round((now - changedAt) * 1000)] : undefined;
}
export function unpackDoing(p: PlayerState, gd: NetPlayer['gd'], late: number, now: number): void {
  const g = p.gear, was = g.use, from = gd ? now - gd[2] / 1000 - late : 0, item = GEAR_WIRE[gd?.[0] ?? 0]!;
  g.ready = gd?.[1] === 1 ? { item: item as never, since: from } : null;
  g.use = gd?.[1] === 2 ? { item: item as never, start: from, end: from + useTime(item) } : null;
  if (gd?.[1] !== 3) return;
  // (rounded, and seen by a clock of its own: what was in use has worked by then)
  g.changedAt = was ? Math.max(from, was.end) : Math.abs(from - g.changedAt) < 0.1 ? g.changedAt : from;
  p.equipEnd = Math.max(p.equipEnd, g.changedAt + THROW_RECOVER);
}

export function packGear(p: PlayerState): number[] {
  return [...GEAR_WIRE.map((id) => p.gear.count[id]), Math.round(p.gear.armor)];
}

export function unpackGear(p: PlayerState, gc: readonly number[]): void {
  GEAR_WIRE.forEach((id, i) => (p.gear.count[id] = gc[i] ?? 0));
  p.gear.armor = gc[GEAR_WIRE.length] ?? 0;
}

export interface NetSnapshot {
  t: number; // server time
  tick: number;
  players: NetPlayer[];
  score: [number, number];
  ev: GameEvent[];
  tags?: { id: number; x: number; y: number; z: number; team: number }[];
  pts?: { id: string; owner: number; capTeam: number; progress: number; contested: boolean }[];
  /** Capture the Flag: both flags, and whether everybody may know where their carriers are. */
  fl?: { f: FlagState[]; shown: boolean };
  /** Trains, lifts, loads: what each of them does (Machines.wire). */
  mc?: number[][];
  /** Who has a hand on which control, since when; left out while nobody has. */
  mh?: [string, number, number, number][];
  /** Modes in rounds: as much of it as this player may know. */
  rd?: RoundState;
  /** Prop Hunt: the round, the things and copies this player may know of. */
  ph?: HuntState;
}

export interface NetRoster {
  players: { id: string; name: string; team: number; bot: boolean; faction: string; look: number; primary: string; secondary: string; kills: number; deaths: number; assists: number; score: number; dmg: number; obj: number; ping: number }[];
  mode: string;
  map: string;
  operation: string;
  teamFactions: [string, string];
  timeLeft: number;
  ended: boolean;
  winner: number;
  winnerId: string | null;
}

/** What a match came to for one player, as the server kept it: sent when it ends, and again to someone who was cut off then. */
export interface NetResult extends PlayerResult {
  /** Names the player's part in this match; the profile books it once. */
  id: string;
}

/** Sent once after the client says 'ready' (and again if the server restarts the match). */
export interface NetWelcome {
  protocol: number;
  you: string;
  mode: string;
  map: string;
  seed: number;
  operation: string;
  teamFactions: [string, string];
  difficulty: string;
  time: number;
  serverName: string;
  /** What of the map is already broken when this client joins. */
  broken?: BreakState;
  /** Pouches lying on the map. */
  drops?: Drop[];
}

export interface JoinOptions {
  name: string;
  primary: string;
  secondary: string;
  loadouts: Record<string, Record<string, string>>;
  protocol: number;
  token?: string;
  mode?: string;
  kit?: KitId;
}

const q = (v: number, s: number) => Math.round(v * s);
export function encodeInput(seq: number, fwd: number, right: number, yaw: number, pitch: number, buttons: number, slot: number, nade = 0, med = -1, at?: Vec3, seen?: number, clock?: number): NetInput {
  const g = nade + 4 * (med + 1);
  return { s: seq, f: q(fwd, 100), r: q(right, 100), y: q(yaw, 10000), p: q(pitch, 10000), b: buttons, w: slot, ...(clock !== undefined ? { m: q(clock, 1e4) } : {}), ...(g ? { g } : {}), ...(at ? { a: [q(at.x, 1000), q(at.y, 1000), q(at.z, 1000)] } : {}), ...(seen !== undefined ? { v: q(seen, 1000) } : {}) };
}

/** Validates and clamps an untrusted input frame. Returns null if malformed. */
export function sanitizeInput(raw: unknown): NetInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const num = (k: string) => (typeof o[k] === 'number' && Number.isFinite(o[k] as number) ? (o[k] as number) : NaN);
  const s = num('s'), f = num('f'), r = num('r'), y = num('y'), p = num('p'), b = num('b'), w = num('w');
  if ([s, f, r, y, p, b, w].some((v) => Number.isNaN(v))) return null;
  const g = Math.round(num('g')) || 0;
  const a = Array.isArray(o.a) && o.a.length === 3 && o.a.every((v) => typeof v === 'number' && Math.abs(v) < 1e7) ? (o.a as number[]).map(Math.round) as [number, number, number] : null;
  return {
    s: Math.floor(s),
    f: Math.max(-100, Math.min(100, Math.round(f))),
    r: Math.max(-100, Math.min(100, Math.round(r))),
    y: Math.round(y) % 62832,
    p: Math.max(-14500, Math.min(14500, Math.round(p))),
    b: Math.round(b) & BTN_MASK,
    w: w === 1 ? 1 : 0,
    ...(g > 0 && g < 24 ? { g } : {}),
    ...(a ? { a } : {}),
    ...(num('m') >= 0 && num('m') < 1e9 ? { m: Math.round(num('m')) } : {}),
    ...(num('v') >= 0 && num('v') < 1e9 ? { v: Math.round(num('v')) } : {}),
  };
}

/** Inverse of encodeInput. Client prediction must use the decoded (quantised) values so it matches the server bit for bit. */
export function decodeInput(n: NetInput): PlayerInput {
  return {
    fwd: n.f / 100,
    right: n.r / 100,
    yaw: n.y / 10000,
    pitch: n.p / 10000,
    jump: (n.b & Btn.JUMP) !== 0,
    crouch: (n.b & Btn.CROUCH) !== 0,
    sprint: (n.b & Btn.SPRINT) !== 0,
    ads: (n.b & Btn.ADS) !== 0,
    fire: (n.b & Btn.FIRE) !== 0,
    reload: (n.b & Btn.RELOAD) !== 0,
    prone: (n.b & Btn.PRONE) !== 0,
    melee: (n.b & Btn.MELEE) !== 0,
    throwing: (n.b & Btn.THROW) !== 0,
    heal: (n.b & Btn.HEAL) !== 0,
    equip: (n.b & Btn.EQUIP) !== 0,
    take: (n.b & Btn.TAKE) !== 0,
    lamp: (n.b & Btn.LAMP) !== 0,
    empty: (n.b & Btn.EMPTY) !== 0,
    lampFix: (n.b & Btn.LAMP_FIX) !== 0,
    nade: Math.min(2, (n.g ?? 0) & 3),
    med: ((n.g ?? 0) >> 2) - 1,
    slot: n.w,
    seq: n.s,
    ...(n.a ? { at: { x: n.a[0] / 1000, y: n.a[1] / 1000, z: n.a[2] / 1000 } } : {}),
    ...(n.m !== undefined ? { clock: n.m / 1e4 } : {}),
    ...(n.v !== undefined ? { seen: n.v / 1000 } : {}),
  };
}

export function inputButtons(i: { jump: boolean; crouch: boolean; sprint: boolean; ads: boolean; fire: boolean; reload: boolean; prone?: boolean; melee?: boolean; throwing?: boolean; heal?: boolean; equip?: boolean; take?: boolean; lamp?: boolean; empty?: boolean; lampFix?: boolean }): number {
  return (i.jump ? Btn.JUMP : 0) | (i.crouch ? Btn.CROUCH : 0) | (i.sprint ? Btn.SPRINT : 0) | (i.ads ? Btn.ADS : 0) | (i.fire ? Btn.FIRE : 0) | (i.reload ? Btn.RELOAD : 0) | (i.prone ? Btn.PRONE : 0) | (i.melee ? Btn.MELEE : 0) | (i.throwing ? Btn.THROW : 0) | (i.heal ? Btn.HEAL : 0) | (i.equip ? Btn.EQUIP : 0) | (i.take ? Btn.TAKE : 0) | (i.lamp ? Btn.LAMP : 0) | (i.empty ? Btn.EMPTY : 0) | (i.lampFix ? Btn.LAMP_FIX : 0);
}

/** Server-side sanitising of a display name. */
export function sanitizeName(raw: unknown): string {
  const s = typeof raw === 'string' ? raw : '';
  const clean = s.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 16);
  return clean || 'Operator';
}
