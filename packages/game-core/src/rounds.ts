/**
 * Matches in rounds: two roles, one life, a goal on the map. Whoever dies waits for the next round, after half
 * of them the sides change. Search and Destroy is the first mode that is played this way; what other modes
 * need of it (phases, roles, being out until the round is over) does not know about the charge.
 *
 * The match decides, a client on line only shows: it gets `state` with every snapshot and works out for its own
 * player alone what `hands` leaves of an input.
 */
import type { Match, PlayerInput, PlayerState } from './match.js';
import type { SiegeSite } from './maps/types.js';
import { vdist, type Vec3 } from './math.js';

export interface RoundRule {
  /** Rounds to win; after `half` of them the sides change. */
  win: number;
  half: number;
  /** Seconds: standing at the start, until the defenders have held out, between two rounds. */
  prep: number;
  time: number;
  over: number;
  /** Seconds: setting the charge, taking it apart, and until it goes up. */
  arm: number;
  disarm: number;
  fuse: number;
}

export type RoundPhase = 'prep' | 'live' | 'armed' | 'over';
/** Why a round ended: nobody left on the other side, the charge went up or was taken apart, the time ran out. */
export type RoundEnd = 'down' | 'blast' | 'disarm' | 'time';

export interface RoundState {
  /** From 1. */
  n: number;
  phase: RoundPhase;
  /** Match time at which the phase is over. */
  until: number;
  /** The team that attacks. */
  attack: number;
  /** The charge: who carries it, or where it lies; `site` once it is set. */
  carrier: string;
  at: Vec3 | null;
  /** Which way whoever set it was looking. */
  yaw: number;
  site: string;
  /** Who has their hands on it, since when (match time), and where it stands or will stand. */
  work: { id: string; since: number; at: Vec3; yaw: number }[];
  /** Of the round that has just ended. */
  winner: number;
  why: RoundEnd | null;
}

/** From how far away one can pick the charge up, and take it apart (m). */
const PICK = 1.3, REACH = 1.6;

/** Within so many metres on the ground, and not on another floor. */
export const within = (p: Vec3, c: Vec3, r: number, up = 2): boolean => Math.abs(p.y - c.y) < up && Math.hypot(p.x - c.x, p.z - c.z) < r;

export class Rounds {
  state: RoundState = { n: 0, phase: 'over', until: 0, attack: 0, carrier: '', at: null, yaw: 0, site: '', work: [], winner: -1, why: null };
  /** Where the attackers mean to go this round. The bots of that side know it, nobody else does. */
  plan = '';
  /** … and when: so many seconds after the start they go in together. */
  when = 0;
  /** How often each attacker has carried the charge: everybody's turn comes. */
  private carried = new Map<string, number>();
  /** The last firm ground under the charge: over the side it is not lost. */
  private ground: Vec3 | null = null;
  /** The same for a floor that turns. */
  lying(): (Vec3 | null)[] {
    return [this.state.at, this.ground];
  }
  private armedBy = '';

  constructor(private m: Match, readonly rule: RoundRule) {}

  get sites(): SiegeSite[] {
    return this.m.map.siege?.sites ?? [];
  }
  /** The most rounds there can be. */
  get most(): number {
    return this.rule.win * 2 - 1;
  }
  attacks(p: PlayerState): boolean {
    return p.team === this.state.attack;
  }
  /** Whose places on the map this player starts from. */
  side(p: PlayerState): number {
    const from = this.m.map.siege?.attackFrom ?? 0;
    return this.attacks(p) ? from : 1 - from;
  }
  /** Nobody is hurt while they get ready, nor once it is decided. */
  get peace(): boolean {
    return this.state.phase === 'prep' || this.state.phase === 'over';
  }

  /** The site this player could set the charge at right now. */
  siteAt(p: PlayerState): SiegeSite | null {
    return this.sites.find((s) => within(p.move.pos, s.pos, s.radius)) ?? null;
  }

  /** What this player's hands could do here: set the charge, or take it apart. */
  may(p: PlayerState): 'arm' | 'disarm' | null {
    const s = this.state;
    if (!p.alive || !p.move.onGround || p.move.mantle || p.move.zip || p.move.ladder) return null;
    if (s.phase === 'live' && s.carrier === p.id && this.siteAt(p)) return 'arm';
    if (s.phase === 'armed' && !this.attacks(p) && s.at && within(p.move.pos, s.at, REACH)) return 'disarm';
    return null;
  }

  /** Before the knees of whoever sets it, on the ground and not in a wall. */
  private spot(p: PlayerState): Vec3 {
    const { x, y, z } = p.move.pos, sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    for (const d of [0.62, 0.5, 0.38]) {
      const far = d + 0.24, at = { x: x + sin * d, y, z: z + cos * d }, g = this.m.world.groundHeight(at.x, at.z, y + 0.5, 1);
      if (g === null || Math.abs(g - y) > 0.3 || !this.m.los({ x, y: y + 0.32, z }, { x: x + sin * far, y: g + 0.12, z: z + cos * far })) continue;
      return { ...at, y: g };
    }
    return { x, y, z };
  }

  /** How far this player is with it, 0 to 1. */
  progress(id: string): number {
    const s = this.state, w = s.work.find((x) => x.id === id);
    return w ? Math.min(1, Math.max(0, (this.m.time - w.since) / (s.phase === 'armed' ? this.rule.disarm : this.rule.arm))) : 0;
  }

  /** What is left of an input: before the start everybody stands, and whoever works on the charge kneels and does nothing else. */
  hands(p: PlayerState, inp: PlayerInput): PlayerInput {
    const s = this.state, i = s.work.findIndex((w) => w.id === p.id);
    if (s.phase === 'prep') return { ...inp, fwd: 0, right: 0, jump: false, sprint: false, fire: false, melee: false, throwing: false };
    const can = !!inp.take && !inp.fire && !inp.melee && !inp.throwing && inp.slot === p.current && !this.m.gear.busy(p) && this.may(p);
    if (!can) {
      if (i >= 0) s.work.splice(i, 1);
      return inp;
    }
    if (i < 0) s.work.push(can === 'arm' ? { id: p.id, since: this.m.time, at: this.spot(p), yaw: p.yaw } : { id: p.id, since: this.m.time, at: { ...s.at! }, yaw: s.yaw });
    p.weapons[p.current]!.reloading = false;
    return { ...inp, fwd: 0, right: 0, jump: false, sprint: false, ads: false, reload: false, heal: false, equip: false, crouch: true, prone: false };
  }

  /** The first step of the match: everybody is there before anything is shown. */
  open(): void {
    if (!this.state.n) this.begin();
  }

  private begin(): void {
    const { m, rule } = this, n = this.state.n + 1;
    this.state = { n, phase: 'prep', until: m.time + rule.prep, attack: n > rule.half ? 1 : 0, carrier: '', at: null, yaw: 0, site: '', work: [], winner: -1, why: null };
    this.armedBy = '';
    this.plan = this.sites[Math.floor(m.randomFloat() * this.sites.length)]?.id ?? '';
    this.when = 10 + m.randomFloat() * 20;
    m.gear.clear();
    m.machines?.round(m);
    // everybody out first, so that nobody's old place blocks a new one
    for (const p of m.players.values()) p.alive = false;
    for (const p of m.players.values()) m.respawn(p);
    this.hand();
    m.events.push({ t: 'round', n, phase: 'prep' });
  }

  /** Gives the charge to whoever has carried it least often. */
  private hand(): void {
    const s = this.state, us = [...this.m.players.values()].filter((p) => p.alive && this.attacks(p));
    if (!us.length) return;
    const least = Math.min(...us.map((p) => this.carried.get(p.id) ?? 0)), who = us.filter((p) => (this.carried.get(p.id) ?? 0) === least), p = who[Math.floor(this.m.randomFloat() * who.length)]!;
    this.carried.set(p.id, least + 1);
    s.carrier = p.id;
    s.at = null;
    this.ground = this.m.firm(p.move.pos);
  }

  private put(at: Vec3): void {
    const s = this.state, from = this.m.players.get(s.carrier);
    const y = this.m.world.groundHeight(at.x, at.z, at.y + 0.6, 3), firm = y !== null && y > this.m.map.killY + 1 && y > this.m.map.waterY;
    s.at = firm ? { x: at.x, y, z: at.z } : this.ground ? (this.m.gone(this.ground) ? this.m.ledge(this.ground) : { ...this.ground }) : { ...at };
    s.carrier = '';
    this.m.events.push({ t: 'case', how: 'lost', id: from?.id ?? '', at: s.at });
  }

  /** Somebody died. */
  fell(p: PlayerState): void {
    const s = this.state;
    s.work = s.work.filter((w) => w.id !== p.id);
    if (s.carrier !== p.id || s.phase === 'over') return;
    // before the start nobody has to run back for it: it goes to somebody else
    if (s.phase === 'prep') s.carrier = '';
    else this.put(this.m.firm(p.move.pos));
  }

  /** Somebody has gone for good. */
  left(p: PlayerState): void {
    this.fell(p);
    this.carried.delete(p.id);
  }

  private finish(winner: number, why: RoundEnd): void {
    const { m } = this, s = this.state, us = [...m.players.values()].filter((p) => p.team === winner);
    s.phase = 'over';
    s.until = m.time + this.rule.over;
    s.winner = winner;
    s.why = why;
    s.work = [];
    m.teamScore[winner]!++;
    for (const p of us) m.grantXp(p, 75, 'Round won', 'win');
    // the last one of their side, and it was enough
    const up = us.filter((p) => p.alive);
    if (up.length === 1 && us.length > 2) m.awardMedal(up[0]!, 'last_stand');
    m.events.push({ t: 'round', n: s.n, phase: 'over', winner, why });
  }

  tick(): void {
    const { m, rule } = this, s = this.state, now = m.time;
    if (!m.authority) return;
    if (!s.n) return this.begin();
    if (s.phase === 'over') {
      if (now >= s.until && !m.ended) this.begin();
      return;
    }
    if (s.phase === 'prep') {
      // whoever comes in now is still in time
      for (const p of m.players.values()) if (!p.alive) m.respawn(p);
      if (!s.carrier && !s.at) this.hand();
      if (now < s.until) return;
      s.phase = 'live';
      s.until = now + rule.time;
      m.events.push({ t: 'round', n: s.n, phase: 'live' });
      return;
    }

    const carrier = m.players.get(s.carrier);
    if (carrier?.alive && carrier.move.onGround && carrier.move.pos.y > m.map.waterY) this.ground = m.firm(carrier.move.pos);
    // what lay on the bridge is found again at its end
    if (s.phase === 'live' && s.at && m.gone(s.at)) {
      s.at = m.ledge(s.at);
      m.events.push({ t: 'case', how: 'lost', id: '', at: s.at });
    }
    if (s.phase === 'live' && s.at) {
      for (const p of m.players.values()) {
        if (!p.alive || !this.attacks(p) || !within(p.move.pos, s.at, PICK, 1.6)) continue;
        s.carrier = p.id;
        s.at = null;
        m.events.push({ t: 'case', how: 'taken', id: p.id });
        break;
      }
    }

    // hands that are done
    for (const w of s.work) {
      const p = m.players.get(w.id), what = p && this.may(p);
      if (!p || !what || now - w.since < (what === 'arm' ? rule.arm : rule.disarm)) continue;
      p.stats.captures++;
      if (what === 'arm') {
        const site = this.siteAt(p)!;
        m.awardMedal(p, 'charge_set');
        Object.assign(s, { phase: 'armed', until: now + rule.fuse, carrier: '', site: site.id, work: [], at: { ...w.at }, yaw: w.yaw });
        m.machines?.alarm(m);
        this.armedBy = p.id;
        m.events.push({ t: 'case', how: 'armed', id: p.id, at: s.at!, site: site.id });
      } else {
        m.awardMedal(p, 'charge_cut');
        m.events.push({ t: 'case', how: 'disarmed', id: p.id, at: s.at!, site: s.site });
        this.finish(p.team, 'disarm');
      }
      return;
    }

    const up = [0, 0];
    for (const p of m.players.values()) if (p.alive && p.team >= 0) up[p.team]!++;
    const a = s.attack, d = 1 - a;
    if (s.phase === 'armed' && now >= s.until) {
      const at = s.at!;
      // first what it does, then the peace after it
      m.explode('charge', { x: at.x, y: at.y + 0.3, z: at.z }, this.armedBy);
      this.finish(a, 'blast');
    } else if (!up[d]) this.finish(a, 'down');
    // once it is set the attackers need not be there any more
    else if (!up[a] && s.phase === 'live') this.finish(d, 'down');
    else if (s.phase === 'live' && now >= s.until && !s.work.length) this.finish(d, 'time');
  }

  /**
   * The round as this player may know it: where the charge is, who has it and who is at work on it is the attackers'
   * business until it is set, unless somebody of the other side can see it lie there. Both the server and the
   * display of a game against bots go by this.
   */
  known(p: PlayerState): RoundState {
    const s = this.state;
    if (s.phase === 'over' || s.phase === 'armed' || this.attacks(p)) return s;
    // it is seen on the back of whoever carries it
    const c = this.m.players.get(s.carrier), seen = !!c?.alive && s.phase === 'live' && this.spotted(p.team, { ...c.move.pos, y: c.move.pos.y + 0.9 });
    return { ...s, carrier: seen ? s.carrier : '', work: seen ? s.work : [], at: s.at && this.spotted(p.team, s.at) ? s.at : null };
  }

  private spotted(team: number, at: Vec3): boolean {
    for (const p of this.m.players.values()) if (p.alive && p.team === team && vdist(p.move.pos, at) < 30 && this.m.los(this.m.eyePos(p), { x: at.x, y: at.y + 0.3, z: at.z })) return true;
    return false;
  }

  /** Whether this player hears of what happened to the charge. */
  tells(p: PlayerState, how: 'taken' | 'lost' | 'armed' | 'disarmed'): boolean {
    return how === 'armed' || how === 'disarmed' || this.attacks(p);
  }
}
