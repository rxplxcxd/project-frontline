import { vdist, type GameEvent, type PlayerState, type Rounds, type SiegeSite, type Vec3 } from '@frontline/game-core';
import { Color3, Vector3 } from '../engine/babylon';
import type { Stage } from '../engine/stage';
import { audio } from '../audio/audio';
import type { CharacterRig } from '../engine/characters';
import type { Hud, WorldTag } from '../ui/hud';
import type { MinimapBlip } from '../ui/hud/minimap';
import type { CompassMark } from '../ui/hud/compass';
import type { Grasp, Place } from '../engine/limbs';
import type { Session } from './session';

const FRIEND = 'var(--h-friend)', ENEMY = 'var(--h-enemy)', ACCENT = 'var(--h-accent)';
/** How far the head goes down to the charge, below that of somebody who crouches (m). */
export const DIP = 0.34;
/** After so long one no longer looks at one's own body but over the shoulder of somebody who is still in (s). */
const MOURN = 2.8;

/** The way somebody at `from` who looks along `yaw` reaches for a charge: from where they are, however it was laid. */
export const reach = (from: Vec3, at: Vec3, yaw: number): number => (Math.hypot(at.x - from.x, at.z - from.z) > 0.2 ? Math.atan2(at.x - from.x, at.z - from.z) : yaw);

/** Both hands busy on a charge at `spot`, reaching along `yaw`: they go from strap to strap, one after the other. `on`: 0 at the weapon, 1 there. */
export function handsOn(spot: { at: Vec3; yaw: number }, on: number, t: number): Grasp {
  const sin = Math.sin(spot.yaw), cos = Math.cos(spot.yaw), up = { x: 0, y: 1, z: 0 };
  const place = (across: number, along: number): Place => ({
    p: { x: spot.at.x + cos * across + sin * along, y: spot.at.y + 0.085, z: spot.at.z - sin * across + cos * along }, up,
    // the hands come from the sides, thumbs towards each other
    to: { x: sin * 0.86 - cos * Math.sign(across) * 0.5, y: 0, z: cos * 0.86 + sin * Math.sign(across) * 0.5 }, as: 'ledge',
  });
  const hand = (sign: number, shift: number) => {
    const n = (t + shift) / 0.95, i = Math.floor(n), k = Math.min(1, (n - i) / 0.42), at = (j: number) => place(sign * (0.06 + 0.05 * (((j * 7) % 3) / 2)), -0.05 + 0.07 * (((j * 5) % 4) / 3));
    return { at: at(i), from: at(i - 1), k, on };
  };
  return { R: hand(1, 0), L: hand(-1, 0.5), hang: on, lower: 0 };
}

/**
 * A match in rounds as the player sees it: what is said when a round begins and ends, where the sites and the
 * charge are, what the hands can do there, and whom one watches while one is out.
 */
export class Siege {
  readonly rounds: Rounds;
  private watching: string | null = null;
  private wantNext = false;
  private held = false;
  private prepSaid = -1;

  constructor(private readonly s: Session, private readonly stage: Stage, private readonly hud: Hud) {
    this.rounds = s.rounds!;
    stage.charge.begin(this.rounds.sites);
    stage.charge.onBeep = (at, left) => audio.play3d(left < 8 ? 'charge_beep_fast' : 'charge_beep', at, { vol: 0.85, ref: 5, maxDist: 60 });
    hud.onWatchNext = () => (this.wantNext = true);
  }

  private get me(): PlayerState | undefined {
    return this.s.players.get(this.s.localId);
  }
  private get attacking(): boolean {
    const me = this.me;
    return !!me && this.rounds.attacks(me);
  }
  private site(id: string): SiegeSite | undefined {
    return this.rounds.sites.find((x) => x.id === id);
  }

  // ---------------------------------------------------------------- what is said
  event(ev: GameEvent): void {
    const st = this.rounds.state, me = this.me;
    if (!me) return;
    if (ev.t === 'round') {
      if (ev.phase === 'prep') {
        this.watching = null;
        const last = Math.max(...this.s.teamScore) === this.rounds.rule.win - 1, sides = ev.n === this.rounds.rule.half + 1;
        this.hud.callout(sides ? 'Sides change' : last ? 'Match point' : `Round ${ev.n}`, this.attacking ? 'Attack: set the charge at A or B' : 'Defend: keep them away from A and B', this.attacking ? ACCENT : FRIEND);
        audio.play2d('ui_confirm', 0.5, 1, 'ui');
      } else if (ev.phase === 'live') {
        audio.play2d('round_go', 0.7, 1, 'ui');
        if (st.carrier === me.id) this.hud.callout('You have the charge', 'Take it to A or B', ACCENT);
      } else {
        const won = ev.winner === me.team, sub = ev.why === 'down' ? (won ? 'The other side is down' : 'Your side is down')
          : ev.why === 'blast' ? 'The charge went off' : ev.why === 'disarm' ? 'The charge was taken apart' : 'Time ran out';
        this.hud.callout(won ? 'Round won' : 'Round lost', sub, won ? FRIEND : ENEMY);
        audio.play2d(won ? 'medal2' : 'denied', won ? 0.55 : 0.7, 1, 'ui');
      }
      return;
    }
    if (ev.t !== 'case' || !this.rounds.tells(me, ev.how)) return;
    const who = ev.id === me.id ? 'You' : this.s.players.get(ev.id)?.name ?? '';
    if (ev.how === 'taken') {
      if (ev.id === me.id) this.hud.callout('You have the charge', 'Take it to A or B', ACCENT);
      audio.play2d('pouch', ev.id === me.id ? 0.7 : 0.35);
    } else if (ev.how === 'lost') {
      if (st.phase !== 'over') this.hud.callout('The charge is lying on the ground', 'Pick it up', 'var(--h-warn)');
    } else if (ev.how === 'armed') {
      this.hud.callout('Charge set', `${this.site(ev.site ?? '')?.name ?? ''} · ${this.attacking ? 'keep them away from it' : 'take it apart'}`, this.attacking ? FRIEND : ENEMY);
      audio.play2d('charge_set', 0.8, 1, 'ui');
    } else this.hud.callout('Charge taken apart', who, this.attacking ? ENEMY : FRIEND);
  }

  // ---------------------------------------------------------------- what the hands can do
  context(me: PlayerState): { label: string; text: string; icon: string; act: boolean; input: 'take' } | null {
    const may = this.rounds.may(me);
    if (may === 'arm') return { label: 'Set', text: 'Hold to set the charge', icon: 'c-charge', act: true, input: 'take' };
    if (may === 'disarm') return { label: 'Disarm', text: 'Hold to take it apart', icon: 'c-cut', act: true, input: 'take' };
    return null;
  }

  /** The bar while both hands are on it. */
  get work(): { icon: string; text: string; k: number; left: number } | null {
    const st = this.rounds.state, id = this.me?.alive ? this.s.localId : this.watching, on = st.work.some((w) => w.id === id), arming = st.phase === 'live', r = this.rounds.rule;
    if (!on || !id) {
      this.held = false;
      return null;
    }
    if (!this.held) audio.play2d(arming ? 'pouch' : 'clack', 0.6);
    this.held = true;
    const k = this.rounds.progress(id);
    return { icon: arming ? 'c-charge' : 'c-cut', text: arming ? 'Setting the charge' : 'Taking it apart', k, left: (1 - k) * (arming ? r.arm : r.disarm) };
  }

  private k = 0;
  private spot: { at: Vec3; yaw: number } | null = null;
  private aimed = false;
  /** 0..1: how far down on their knees and with their hands on it the player is. */
  get kneel(): number {
    return this.k * this.k * (3 - 2 * this.k);
  }
  /**
   * Before the camera: gets down to it, and back up. Returns by how much to turn the view (yaw, pitch) while the
   * hands go down; whoever looks round afterwards may.
   */
  bend(dt: number, yaw: number, pitch: number): [number, number] {
    const w = this.me?.alive ? this.rounds.state.work.find((x) => x.id === this.s.localId) : undefined;
    if (!w) this.aimed = false;
    else this.spot = { at: w.at, yaw: reach(this.me!.move.pos, w.at, yaw) };
    this.k = Math.min(1, Math.max(0, this.k + (w ? dt / 0.38 : -dt / 0.28)));
    if (!this.me?.alive) this.k = 0;
    if (!w || this.aimed || !this.me) return [0, 0];
    if (this.k >= 1) this.aimed = true;
    const p = this.me.move.pos, dx = w.at.x - p.x, dz = w.at.z - p.z, far = Math.hypot(dx, dz), part = 1 - Math.exp(-dt * 11);
    const turn = far > 0.2 ? Math.atan2(Math.sin(Math.atan2(dx, dz) - yaw), Math.cos(Math.atan2(dx, dz) - yaw)) : 0;
    return [turn * part, (Math.atan2(this.me.move.eye - DIP - 0.1, Math.max(0.35, far)) * 0.86 - pitch) * part];
  }

  /** The hands on the charge; null while they are on the weapon. */
  get grasp(): Grasp | null {
    return this.k > 0 && this.spot ? handsOn(this.spot, this.kneel, this.s.time) : null;
  }

  // ---------------------------------------------------------------- where things are
  get clock(): { left: number; late: boolean; line: string } {
    const st = this.rounds.state, left = Math.max(0.01, st.until - this.s.time);
    // the last seconds before the start are counted out
    const n = Math.ceil(left);
    if (st.phase === 'prep' && n <= 3 && n !== this.prepSaid) audio.play2d('ui_tick', 0.6, 1, 'ui');
    this.prepSaid = st.phase === 'prep' ? n : -1;
    return { left: st.phase === 'over' ? 0.01 : left, late: st.phase === 'armed' || (st.phase === 'live' && left < 20), line: st.phase === 'prep' ? 'Get ready' : st.phase === 'armed' ? `Charge at ${st.site}` : `Round ${st.n}` };
  }
  get objective(): string {
    return this.attacking ? 'Attack: set the charge at A or B, or take them all out' : 'Defend: no charge at A or B, or take it apart in time';
  }

  marks(project: (p: Vector3) => { x: number; y: number } | null, eye: Vector3, col: { friend: string; enemy: string }): { tags: WorldTag[]; blips: MinimapBlip[]; marks: CompassMark[] } {
    const st = this.rounds.state, me = this.me, out = { tags: [] as WorldTag[], blips: [] as MinimapBlip[], marks: [] as CompassMark[] };
    if (!me) return out;
    const at = this.s.players.get(this.watching ?? '')?.move.pos ?? me.move.pos;
    for (const x of this.rounds.sites) {
      if (st.phase === 'armed' && x.id !== st.site) continue;
      const hot = st.phase === 'armed', own = this.attacking !== hot, c = own ? col.enemy : col.friend;
      out.blips.push({ x: x.pos.x, z: x.pos.z, kind: 'obj', label: x.id, color: c });
      out.marks.push({ dir: Math.atan2(x.pos.x - at.x, x.pos.z - at.z), color: c, label: x.id });
      const sp = project(new Vector3(x.pos.x, x.pos.y + 2.3, x.pos.z)), d = vdist({ x: eye.x, y: eye.y, z: eye.z }, x.pos);
      if (sp && d > 5) out.tags.push({ key: 'site' + x.id, x: sp.x, y: sp.y, text: x.id, sub: `${Math.round(d)} m`, cls: `obj ${own ? 'foe' : 'own'}${hot ? ' hot' : ''}` });
    }
    // the charge itself: over a teammate who carries it, or where it lies
    const carrier = this.attacking && st.carrier && st.carrier !== me.id ? this.s.players.get(st.carrier) : null;
    const p = st.phase !== 'armed' && st.at ? new Vector3(st.at.x, st.at.y + 0.55, st.at.z) : carrier?.alive ? new Vector3(carrier.move.pos.x, carrier.move.pos.y + carrier.move.height + 0.75, carrier.move.pos.z) : null;
    if (p) {
      const sp = project(p);
      out.blips.push({ x: p.x, z: p.z, kind: 'drop' });
      if (sp) out.tags.push({ key: 'charge', x: sp.x, y: sp.y, text: '', icon: 'c-charge', cls: 'drop charge' });
    }
    return out;
  }

  view(dt: number, rigs: ReadonlyMap<string, CharacterRig>, colour: (team: number) => Color3): void {
    const st = this.rounds.state, me = this.me, p = st.carrier && st.carrier !== this.s.localId ? this.s.players.get(st.carrier) : null, rig = p?.alive && this.s.isVisible(p.id) ? rigs.get(p.id) : null;
    let back: { at: Vector3; yaw: number; lean: number } | null = null;
    if (rig && p) {
      const a = rig.boneWorld('spine_03'), b = rig.boneWorld('spine_01'), up = a.subtract(b), f = new Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw)), lean = Math.atan2(Vector3.Dot(up, f), Math.max(0.01, up.y));
      const off = f.scale(-Math.cos(lean) * 0.2).addInPlaceFromFloats(0, Math.sin(lean) * 0.2, 0);
      back = { at: a.add(b).scaleInPlace(0.5).addInPlace(off), yaw: p.yaw, lean };
    }
    const mine = me?.team ?? 0;
    this.stage.charge.update(dt, st, st.until - this.s.time, this.rounds.rule.fuse, back, () => colour(st.phase === 'armed' ? st.attack : 1 - st.attack === mine ? mine : 1 - mine));
  }

  // ---------------------------------------------------------------- out of the round
  /** Whom to look at now; null while one is in, or nobody of one's own is left. */
  watched(next: boolean): PlayerState | null {
    const me = this.me;
    if (!me || me.alive) return (this.watching = null);
    if (this.s.time - me.deathTime < MOURN && me.stats.deaths > 0) return null;
    const mates = [...this.s.players.values()].filter((p) => p.alive && p.team === me.team && p.id !== me.id), now = mates.findIndex((p) => p.id === this.watching);
    const step = next || this.wantNext;
    this.wantNext = false;
    if (!mates.length) return (this.watching = null);
    const p = mates[now < 0 ? 0 : step ? (now + 1) % mates.length : now]!;
    this.watching = p.id;
    return p;
  }

  dispose(): void {
    this.stage.charge.clear();
    this.stage.charge.onBeep = () => {};
    this.hud.onWatchNext = null;
  }
}
