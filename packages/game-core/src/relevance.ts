/**
 * Network relevance ("anti-ESP"): which players and events a given viewer is allowed to
 * know about. The server sends each client only what that client could plausibly see or
 * hear, so a modified client cannot draw enemies through walls.
 *
 * A player is relevant to a viewer when any of these hold:
 *  - it is the viewer, a teammate, dead, or the viewer's killer while the viewer is dead
 *  - it is within NEAR metres (footsteps; avoids pop-in around tight corners)
 *  - there is line of sight from the viewer's eye — or a lean/peek offset of it — to the
 *    other's head or chest, now or a short moment ahead along its velocity
 *  - it fired an audible shot this snapshot window
 *  - the viewer stands before the screens of a security office and a camera that is whole has it in the picture
 * Relevance lingers for LINGER seconds so players do not flicker at cover edges.
 */
import { atScreens, inPicture } from './house.js';
import { HUNT } from './hunt.js';
import type { GameEvent, Match, PlayerState } from './match.js';
import type { Vec3 } from './math.js';
import { BoxFlag, type CollisionWorld } from './world.js';

export const RELEVANCE = {
  near: 10,
  maxView: 170,
  linger: 0.6,
  /** Unsuppressed gunfire is audible across the ship (and pings the minimap anyway). */
  hearShot: Infinity,
  hearSuppressed: 15,
  hearMove: 22,
  seeThrow: 35,
  peek: 0.55,
  lead: 0.25,
};

const SKIP = BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE;

function clearLine(world: CollisionWorld, a: Vec3, b: Vec3): boolean {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.01) return true;
  return !world.raycast(a, { x: dx / len, y: dy / len, z: dz / len }, len, SKIP);
}

export class RelevanceTracker {
  private until = new Map<string, number>();
  /** shooter id → audible shot origin within the current snapshot window */
  private shots = new Map<string, { o: Vec3; sup: boolean }>();

  constructor(private readonly match: Match) {}

  reset(): void {
    this.until.clear();
    this.shots.clear();
  }

  /** Feed every simulation event; call `endWindow()` after each snapshot. */
  observe(e: GameEvent): void {
    if (e.t === 'shot') this.shots.set(e.id, { o: e.o, sup: e.sup });
  }

  endWindow(): void {
    this.shots.clear();
  }

  /** Line of sight with peek margin (eye ± lateral offset → head/chest, now and leading). */
  sees(viewer: PlayerState, other: PlayerState): boolean {
    const m = this.match;
    const eye = m.eyePos(viewer);
    const rx = Math.cos(viewer.yaw), rz = -Math.sin(viewer.yaw);
    const origins: Vec3[] = [
      eye,
      { x: eye.x + rx * RELEVANCE.peek, y: eye.y, z: eye.z + rz * RELEVANCE.peek },
      { x: eye.x - rx * RELEVANCE.peek, y: eye.y, z: eye.z - rz * RELEVANCE.peek },
    ];
    const p = other.move.pos, v = other.move.vel, h = other.move.height;
    const lx = v.x * RELEVANCE.lead, lz = v.z * RELEVANCE.lead;
    const targets: Vec3[] = [
      { x: p.x, y: p.y + h - 0.15, z: p.z },
      { x: p.x, y: p.y + h * 0.6, z: p.z },
      { x: p.x + lx, y: p.y + h - 0.15, z: p.z + lz },
    ];
    for (const t of targets) for (const o of origins) if (clearLine(m.world, o, t)) return true;
    return false;
  }

  /** Ids of players `viewer` may receive this snapshot. */
  visibleTo(viewer: PlayerState): Set<string> {
    const m = this.match;
    const now = m.time;
    const out = new Set<string>();
    for (const o of m.players.values()) {
      if (this.relevantNow(viewer, o)) {
        this.until.set(viewer.id + '|' + o.id, now + RELEVANCE.linger);
        out.add(o.id);
      } else if ((this.until.get(viewer.id + '|' + o.id) ?? -1) > now) out.add(o.id);
    }
    return out;
  }

  private relevantNow(v: PlayerState, o: PlayerState): boolean {
    if (o.id === v.id || !o.alive) return true;
    if (this.match.mode.teams && o.team === v.team) return true;
    if (!v.alive && v.lastKiller === o.id) return true;
    if (this.match.flags?.shown && this.match.flags.carried(o.id)) return true;
    // who is out of the round looks over the shoulders of those who are not
    if (!v.alive && (this.match.rounds || this.match.hunt)) {
      for (const f of this.match.players.values()) if (f.alive && f.team === v.team && this.relevantNow(f, o)) return true;
      return false;
    }
    const d = Math.hypot(o.move.pos.x - v.move.pos.x, o.move.pos.y - v.move.pos.y, o.move.pos.z - v.move.pos.z);
    if (d < RELEVANCE.near) return true;
    const shot = this.shots.get(o.id);
    if (shot && d < (shot.sup ? RELEVANCE.hearSuppressed : RELEVANCE.hearShot)) return true;
    if (this.watched(v, o)) return true;
    if (d > RELEVANCE.maxView) return false;
    return this.sees(v, o);
  }

  /** On one of the screens the viewer has before them. */
  private watched(v: PlayerState, o: PlayerState): boolean {
    const m = this.match;
    if (!v.alive) return false;
    for (const h of m.map.machines ?? []) {
      if (h.kind !== 'house' || !h.eyes || !atScreens(h, v.move.pos, v.yaw)) continue;
      const p = o.move.pos, q = { x: p.x, y: p.y + o.move.height * 0.7, z: p.z };
      for (const e of h.eyes) if (inPicture(e, q) && m.world.stands(m.map.boxes[e.lens]!) && clearLine(m.world, e.at, q)) return true;
    }
    return false;
  }

  /**
   * Events for one viewer: positional events about players it may not know about are
   * dropped or stripped. Kill feed, score and objective events always pass.
   */
  filterEvents(viewer: PlayerState, events: readonly GameEvent[], visible: ReadonlySet<string>): GameEvent[] {
    const out: GameEvent[] = [];
    const vp = viewer.move.pos;
    for (const e of events) {
      switch (e.t) {
        case 'shot': {
          if (e.id === viewer.id) break; // predicted locally
          const d = Math.hypot(e.o.x - vp.x, e.o.y - vp.y, e.o.z - vp.z);
          if (visible.has(e.id) || d < (e.sup ? RELEVANCE.hearSuppressed : RELEVANCE.hearShot)) out.push(e);
          break;
        }
        case 'hit': {
          if (e.v === viewer.id || e.a === viewer.id || visible.has(e.a)) out.push(e);
          else {
            // keep the hit (health bars, blood) but not where the attacker stands
            const victim = this.match.players.get(e.v);
            const f = victim ? { x: victim.move.pos.x, y: victim.move.pos.y + 3, z: victim.move.pos.z } : { x: 0, y: 0, z: 0 };
            out.push({ ...e, from: f });
          }
          break;
        }
        case 'move': {
          const o = this.match.players.get(e.id);
          const d = o ? Math.hypot(o.move.pos.x - vp.x, o.move.pos.z - vp.z) : Infinity;
          if (e.id !== viewer.id && (visible.has(e.id) || d < RELEVANCE.hearMove)) out.push(e);
          break;
        }
        case 'throw': {
          // a grenade in the air can be seen by anyone near its path
          const d = Math.hypot(e.o.x - vp.x, e.o.y - vp.y, e.o.z - vp.z);
          if (e.id === viewer.id || visible.has(e.id) || d < RELEVANCE.seeThrow) out.push(e);
          break;
        }
        case 'flash':
          if (e.v === viewer.id || e.by === viewer.id || visible.has(e.v)) out.push(e);
          break;
        case 'reload':
          // one's own is known already, only not that it will go wrong
          if (e.id === viewer.id ? e.slip : visible.has(e.id)) out.push(e);
          break;
        case 'pull':
        case 'use':
        case 'used':
        case 'cancel':
        case 'empty':
        case 'swap':
        case 'stow':
          if (e.id !== viewer.id && visible.has(e.id)) out.push(e);
          break;
        case 'case':
          if (!this.match.rounds || this.match.rounds.tells(viewer, e.how)) out.push(e);
          break;
        case 'whistle': {
          const d = Math.hypot(e.at.x - vp.x, e.at.y - vp.y, e.at.z - vp.z), ours = this.match.players.get(e.id)?.team === viewer.team;
          if (ours || d < HUNT.hearWhistle) out.push(ours ? e : { ...e, id: '' });
          break;
        }
        case 'shape':
          if (this.match.players.get(e.id)?.team === viewer.team || visible.has(e.id)) out.push(e);
          break;
        case 'trick':
          if (this.match.players.get(e.id)?.team === viewer.team) out.push(e);
          break;
        case 'xp':
          if (e.id === viewer.id) out.push(e);
          break;
        case 'break':
        case 'burst':
          // everybody has to know what is broken, not who did it
          out.push(e.by && e.by !== viewer.id && !visible.has(e.by) ? { ...e, by: '' } : e);
          break;
        default:
          out.push(e);
      }
    }
    return out;
  }
}
