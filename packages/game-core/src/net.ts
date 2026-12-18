/**
 * Network protocol shared by client and server.
 * Transport: Colyseus room messages (msgpack) – state is sent as compact snapshots,
 * not schema patches, so prediction/interpolation stays fully under our control.
 */
import type { GameEvent } from './match.js';

export const PROTOCOL_VERSION = 1;
export const SERVER_TICK = 30;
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
}

export const Btn = { JUMP: 1, CROUCH: 2, SPRINT: 4, ADS: 8, FIRE: 16, RELOAD: 32 } as const;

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
  rl: 0 | 1; // reloading
  ads: number;
  ack: number; // last processed input seq (only meaningful for the owner)
  gr: 0 | 1; // on ground
  mt: number; // mantle progress (0 = none)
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
  players: { id: string; name: string; team: number; bot: boolean; faction: string; look: number; primary: string; secondary: string; kills: number; deaths: number; assists: number; score: number; ping: number }[];
  mode: string;
  map: string;
  operation: string;
  teamFactions: [string, string];
  timeLeft: number;
  ended: boolean;
  winner: number;
  winnerId: string | null;
}

export interface JoinOptions {
  name: string;
  primary: string;
  secondary: string;
  loadouts: Record<string, Record<string, string>>;
  protocol: number;
  token?: string;
}

const q = (v: number, s: number) => Math.round(v * s);
export function encodeInput(seq: number, fwd: number, right: number, yaw: number, pitch: number, buttons: number, slot: number): NetInput {
  return { s: seq, f: q(fwd, 100), r: q(right, 100), y: q(yaw, 10000), p: q(pitch, 10000), b: buttons, w: slot };
}

/** Validates and clamps an untrusted input frame. Returns null if malformed. */
export function sanitizeInput(raw: unknown): NetInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const num = (k: string) => (typeof o[k] === 'number' && Number.isFinite(o[k] as number) ? (o[k] as number) : NaN);
  const s = num('s'), f = num('f'), r = num('r'), y = num('y'), p = num('p'), b = num('b'), w = num('w');
  if ([s, f, r, y, p, b, w].some((v) => Number.isNaN(v))) return null;
  return {
    s: Math.floor(s),
    f: Math.max(-100, Math.min(100, Math.round(f))),
    r: Math.max(-100, Math.min(100, Math.round(r))),
    y: Math.round(y) % 62832,
    p: Math.max(-14500, Math.min(14500, Math.round(p))),
    b: Math.round(b) & 63,
    w: w === 1 ? 1 : 0,
  };
}
