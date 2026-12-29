/**
 * Capture the Flag: each side has a flag at its place. Touching the other one takes it on the back; brought to
 * one's own, while that one is at home, it counts. Whoever falls loses it where they stood; one's own is back
 * home at a touch, or by itself after a while.
 *
 * The match decides, a client on line only shows. Who carries a flag everybody knows, where they are only
 * those who see them (relevance.ts) – unless both flags are away for long: then both carriers can be seen by all.
 */
import type { Match, PlayerState } from './match.js';
import type { FlagStand } from './maps/types.js';
import type { Vec3 } from './math.js';
import { within } from './rounds.js';

export const FLAG = {
  /** From how far away it is taken, brought back and handed in (m). */
  touch: 1.4,
  /** Seconds: lying about until it is back by itself, and both away until the carriers show. */
  lies: 25,
  standoff: 45,
};

export interface FlagState {
  /** Whose it is. */
  team: number;
  home: boolean;
  /** Who has it on their back, or where it stands or lies. */
  carrier: string;
  at: Vec3 | null;
  /** Lying about: match time at which it is back by itself. */
  until: number;
}

export class Flags {
  state: FlagState[];
  /** Both have been away for so long that everybody knows where. */
  shown = false;
  private bothSince = -1;
  private ground = new Map<string, Vec3>();
  /** What lies about and what would, for a floor that turns. */
  lying(): (Vec3 | null)[] {
    return [...this.state.map((f) => (f.home ? null : f.at)), ...this.ground.values()];
  }

  constructor(private readonly m: Match, readonly stands: readonly FlagStand[]) {
    this.state = [0, 1].map((t) => this.atHome(t));
  }

  private atHome(team: number): FlagState {
    return { team, home: true, carrier: '', at: { ...this.stand(team).pos }, until: 0 };
  }

  stand(team: number): FlagStand {
    return this.stands.find((s) => s.team === team)!;
  }
  /** The flag this one has on their back. */
  carried(id: string): FlagState | undefined {
    return id ? this.state.find((f) => f.carrier === id) : undefined;
  }

  /** Dead or gone: it stays where they last had ground under their feet. */
  fell(p: PlayerState): void {
    const f = this.carried(p.id), { m } = this;
    if (!f || !m.authority) return;
    const last = this.ground.get(p.id) ?? p.move.pos, at = m.gone(last) ? m.ledge(last) : last;
    this.ground.delete(p.id);
    Object.assign(f, { carrier: '', at: { ...at }, until: m.time + FLAG.lies });
    m.events.push({ t: 'flag', how: 'dropped', team: f.team, id: p.id, at: { ...at } });
  }

  private back(f: FlagState, how: 'returned' | 'scored', id: string): void {
    Object.assign(f, this.atHome(f.team));
    this.m.events.push({ t: 'flag', how, team: f.team, id });
  }

  tick(): void {
    const { m } = this;
    if (!m.authority) return;
    for (const f of this.state) {
      const c = f.carrier ? m.players.get(f.carrier) : undefined;
      if (f.carrier) {
        if (!c?.alive) {
          if (c) this.fell(c);
          else this.back(f, 'returned', '');
          continue;
        }
        if (c.move.onGround && c.move.pos.y > m.map.waterY + 0.2) this.ground.set(c.id, m.firm(c.move.pos));
        const own = this.state[c.team]!;
        if (!own.home || !within(c.move.pos, this.stand(c.team).pos, FLAG.touch + 0.4)) continue;
        m.teamScore[c.team]!++;
        c.stats.captures++;
        this.ground.delete(c.id);
        m.awardMedal(c, 'flag_home');
        for (const p of m.players.values()) if (p.team === c.team && p !== c) m.grantXp(p, 50, 'Flag brought home');
        this.back(f, 'scored', c.id);
        continue;
      }
      // (one that lay on the bridge comes back at once: nobody could get at it)
      if (!f.home && (m.time >= f.until || (f.at && m.gone(f.at)))) {
        this.back(f, 'returned', '');
        continue;
      }
      for (const p of m.players.values()) {
        if (!p.alive || p.team < 0 || !within(p.move.pos, f.at!, FLAG.touch, 1.8)) continue;
        if (p.team === f.team) {
          if (f.home) continue;
          m.awardMedal(p, 'flag_back');
          this.back(f, 'returned', p.id);
        } else {
          // from its place it is worth something, off the ground it only goes on
          if (f.home) m.grantXp(p, 75, 'Flag taken');
          Object.assign(f, { home: false, carrier: p.id, at: null, until: 0 });
          this.ground.set(p.id, m.firm(p.move.pos));
          p.protectUntil = Math.min(p.protectUntil, m.time);
          m.events.push({ t: 'flag', how: 'taken', team: f.team, id: p.id });
        }
        break;
      }
    }
    const both = this.state.every((f) => f.carrier);
    if (!both) this.bothSince = -1;
    else if (this.bothSince < 0) this.bothSince = m.time;
    this.shown = both && m.time - this.bothSince >= FLAG.standoff;
  }
}
