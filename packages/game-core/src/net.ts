/**
 * Network protocol shared by client and server.
 * Transport: Colyseus room messages (msgpack) – state is sent as compact snapshots,
 * not schema patches, so prediction/interpolation stays fully under our control.
 */
import { GEAR_WIRE, type Drop, type KitId } from './gear.js';
import type { GameEvent, PlayerInput, PlayerResult, PlayerState } from './match.js';
import type { BreakState } from './destruction/system.js';
import type { Vec3 } from './math.js';

export const PROTOCOL_VERSION = 6;
/** Server simulation rate (Hz); clients predict at the same fixed step. */
export const SERVER_TICK = 60;
export const SNAPSHOT_RATE = 20;
export const INPUT_RATE = 60;
export const INTERP_DELAY = 0.1;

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
}

export const Btn = { JUMP: 1, CROUCH: 2, SPRINT: 4, ADS: 8, FIRE: 16, RELOAD: 32, PRONE: 64, MELEE: 128, THROW: 256, HEAL: 512, EQUIP: 1024, TAKE: 2048 } as const;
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
  mt: number; // mantle progress (0 = none)
  /** 1 = on a ladder, 2 = riding a zipline (omitted when neither). */
  lz?: 1 | 2;
  /** What the hands do besides the weapon: 1 grenade readied, 2 medical item, 3 armour plate (omitted when nothing). */
  gu?: 1 | 2 | 3;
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

export function gearAction(p: PlayerState): 0 | 1 | 2 | 3 {
  return p.gear.ready ? 1 : p.gear.use ? (p.gear.use.item === 'plate' ? 3 : 2) : 0;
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
export function encodeInput(seq: number, fwd: number, right: number, yaw: number, pitch: number, buttons: number, slot: number, nade = 0, med = -1, at?: Vec3): NetInput {
  const g = nade + 4 * (med + 1);
  return { s: seq, f: q(fwd, 100), r: q(right, 100), y: q(yaw, 10000), p: q(pitch, 10000), b: buttons, w: slot, ...(g ? { g } : {}), ...(at ? { a: [q(at.x, 1000), q(at.y, 1000), q(at.z, 1000)] } : {}) };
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
    nade: Math.min(2, (n.g ?? 0) & 3),
    med: ((n.g ?? 0) >> 2) - 1,
    slot: n.w,
    seq: n.s,
    ...(n.a ? { at: { x: n.a[0] / 1000, y: n.a[1] / 1000, z: n.a[2] / 1000 } } : {}),
  };
}

export function inputButtons(i: { jump: boolean; crouch: boolean; sprint: boolean; ads: boolean; fire: boolean; reload: boolean; prone?: boolean; melee?: boolean; throwing?: boolean; heal?: boolean; equip?: boolean; take?: boolean }): number {
  return (i.jump ? Btn.JUMP : 0) | (i.crouch ? Btn.CROUCH : 0) | (i.sprint ? Btn.SPRINT : 0) | (i.ads ? Btn.ADS : 0) | (i.fire ? Btn.FIRE : 0) | (i.reload ? Btn.RELOAD : 0) | (i.prone ? Btn.PRONE : 0) | (i.melee ? Btn.MELEE : 0) | (i.throwing ? Btn.THROW : 0) | (i.heal ? Btn.HEAL : 0) | (i.equip ? Btn.EQUIP : 0) | (i.take ? Btn.TAKE : 0);
}

/** Server-side sanitising of a display name. */
export function sanitizeName(raw: unknown): string {
  const s = typeof raw === 'string' ? raw : '';
  const clean = s.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 16);
  return clean || 'Operator';
}
