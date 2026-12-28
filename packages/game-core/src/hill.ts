/**
 * King of the Hill: one place counts at a time. Whoever stands in it alone holds it and scores for every second;
 * with both sides in it nobody does. After a while the next place counts, for both sides at once and in the same order.
 * The place is `match.points[0]`, with its id and the match time at which it moves on.
 */
import type { CapturePointState, Match, PlayerState } from './match.js';
import type { CapturePoint } from './maps/types.js';
import { within } from './rounds.js';

export const HILL = {
  /** Seconds before the first hill counts, and how long one lasts. */
  opens: 10,
  stays: 60,
  /** Everybody in a hill that scores is paid that often (s), and so much. */
  pay: 5,
  xp: 25,
};

export class Hill {
  private last = -1;
  private at = 0;
  private second = 0;
  private stood = new Map<string, number>();

  constructor(private readonly m: Match, readonly places: CapturePoint[]) {
    m.points = [this.fresh(0, HILL.opens + HILL.stays)];
  }

  private fresh(i: number, until: number): CapturePointState {
    return { id: this.places[i]!.id, owner: -1, capTeam: -1, progress: 0, contested: false, until };
  }

  get state(): CapturePointState {
    return this.m.points[0]!;
  }
  get place(): CapturePoint {
    return this.places.find((p) => p.id === this.state.id) ?? this.places[0]!;
  }
  /** The one after this one. */
  get next(): CapturePoint {
    return this.places[(this.places.indexOf(this.place) + 1) % this.places.length]!;
  }
  /** Seconds until the first one counts, 0 from then on. */
  get wait(): number {
    return Math.max(0, HILL.opens - this.m.time);
  }
  inside(p: PlayerState): boolean {
    return p.alive && within(p.move.pos, this.place.pos, this.place.radius, 2.4);
  }

  tick(dt: number): void {
    const { m } = this;
    if (!m.authority || this.wait > 0) return;
    if (m.time >= this.state.until!) {
      this.at = (this.at + 1) % this.places.length;
      m.points = [this.fresh(this.at, m.time + HILL.stays)];
      this.last = -1;
      this.second = 0;
      this.stood.clear();
      m.events.push({ t: 'hill', id: this.state.id });
    }
    const s = this.state, here = [...m.players.values()].filter((p) => p.team >= 0 && this.inside(p)), us = [0, 1].map((t) => here.filter((p) => p.team === t));
    s.contested = !!us[0]!.length && !!us[1]!.length;
    // with both in it, it stays whose it was, and counts for nobody
    if (s.contested) return;
    const team = us[0]!.length ? 0 : us[1]!.length ? 1 : -1;
    if (team !== s.owner) {
      this.second = 0;
      s.owner = s.capTeam = team;
      s.progress = team < 0 ? 0 : 1;
      // taken: from nobody at first, later only from the others (stepping out and in again takes nothing)
      if (team >= 0 && team !== this.last) {
        for (const p of us[team]!) {
          p.stats.captures++;
          m.awardMedal(p, 'hill');
        }
        m.events.push({ t: 'capture', point: s.id, team, by: us[team]!.map((p) => p.id) });
        this.last = team;
      }
    }
    if (team < 0) return;
    for (this.second += dt; this.second >= 1; this.second--) m.teamScore[team]!++;
    for (const p of us[team]!) {
      const t = (this.stood.get(p.id) ?? 0) + dt;
      this.stood.set(p.id, t % HILL.pay);
      if (t >= HILL.pay) m.grantXp(p, HILL.xp, 'Hill held');
    }
  }
}
