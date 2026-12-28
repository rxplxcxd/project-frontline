import { FACTIONS, vdist, type CapturePoint, type Flags, type GameEvent, type Hill, type PlayerState } from '@frontline/game-core';
import { Color3, Vector3 } from '../engine/babylon';
import type { Stage } from '../engine/stage';
import type { CharacterRig } from '../engine/characters';
import type { Carried } from '../engine/flags';
import { audio } from '../audio/audio';
import { fmtTime } from '../ui/dom';
import { SHAPE } from '../ui/emblems';
import type { Hud, WorldTag } from '../ui/hud';
import type { PointState } from '../ui/hud/topbar';
import type { MinimapBlip } from '../ui/hud/minimap';
import type { CompassMark } from '../ui/hud/compass';
import type { Session } from './session';

const FRIEND = 'var(--h-friend)', ENEMY = 'var(--h-enemy)', ACCENT = 'var(--h-accent)';
type Project = (p: Vector3) => { x: number; y: number } | null;
export interface Marks {
  tags: WorldTag[];
  blips: MinimapBlip[];
  marks: CompassMark[];
}

/** What a mode has to show and to say besides kills: the hill, the flags. */
export interface Goals {
  readonly objective: string;
  /** Under the clock, in place of mode and limit. */
  readonly line: string;
  /** Beside the score. */
  readonly chips: PointState[];
  event(ev: GameEvent): void;
  view(dt: number, rigs: ReadonlyMap<string, CharacterRig>, colour: (team: number) => Color3): void;
  marks(project: Project, eye: Vector3, col: { friend: string; enemy: string }): Marks;
  dispose(): void;
}

const metres = (eye: Vector3, p: { x: number; y: number; z: number }): number => vdist({ x: eye.x, y: eye.y, z: eye.z }, p);

/** Between the shoulder blades of a figure: where it is, and how far its back leans forward. */
export function onBack(rig: CharacterRig, yaw: number, off: number): { at: Vector3; yaw: number; lean: number } {
  const a = rig.boneWorld('spine_03'), b = rig.boneWorld('spine_01'), up = a.subtract(b), f = new Vector3(Math.sin(yaw), 0, Math.cos(yaw)), lean = Math.atan2(Vector3.Dot(up, f), Math.max(0.01, up.y));
  return { at: a.add(b).scaleInPlace(0.5).addInPlace(f.scale(-Math.cos(lean) * off).addInPlaceFromFloats(0, Math.sin(lean) * off, 0)), yaw, lean };
}

export class HillPlay implements Goals {
  private readonly hill: Hill;
  private counted = -1;

  constructor(private readonly s: Session, private readonly stage: Stage, private readonly hud: Hud) {
    this.hill = s.hill!;
    stage.objectives.setupBeacons(this.hill.places);
  }

  private get team(): number {
    return this.s.players.get(this.s.localId)?.team ?? 0;
  }
  private get at(): PointState & { until?: number } {
    return this.s.points[0]!;
  }
  private get place(): CapturePoint {
    return this.hill.places.find((p) => p.id === this.at.id) ?? this.hill.places[0]!;
  }
  private get next(): CapturePoint {
    const all = this.hill.places;
    return all[(all.indexOf(this.place) + 1) % all.length]!;
  }
  private get left(): number {
    return Math.max(0, (this.at.until ?? 0) - this.s.time);
  }

  get objective(): string {
    return 'Stand in the hill alone: every second counts';
  }
  get line(): string {
    if (this.hill.wait > 0) return `Opens in ${Math.ceil(this.hill.wait)}`;
    return this.left <= 10 ? `Next: ${this.next.name}` : `Hill ${fmtTime(this.left)}`;
  }
  get chips(): PointState[] {
    return [this.at];
  }

  event(ev: GameEvent): void {
    if (ev.t === 'hill') {
      const p = this.hill.places.find((x) => x.id === ev.id);
      this.hud.callout(p?.name ?? 'New hill', 'The new hill', ACCENT);
      audio.play2d('ui_confirm', 0.6, 1.2, 'ui');
    } else if (ev.t === 'capture') {
      const mine = ev.team === this.team;
      this.hud.callout(mine ? 'The hill is ours' : 'They hold the hill', mine ? 'Keep them out' : `Get into ${this.place.name}`, mine ? FRIEND : ENEMY);
      audio.play2d(mine ? 'ui_confirm' : 'denied', 0.6, 1, 'ui');
    }
  }

  view(_dt: number, _rigs: ReadonlyMap<string, CharacterRig>, colour: (team: number) => Color3): void {
    const at = this.at, open = this.hill.wait <= 0, soon = this.left < 10 && open;
    // the last seconds are counted out, before it opens and before it moves
    const n = Math.ceil(open ? this.left : this.hill.wait);
    if (n <= 3 && n > 0 && n !== this.counted) audio.play2d('ui_tick', 0.5, 1, 'ui');
    this.counted = n;
    for (const p of this.hill.places) {
      const on = p === this.place, coming = soon && p === this.next;
      this.stage.objectives.showBeacon(p.id, on || coming);
      if (on || coming) this.stage.objectives.setBeacon(p.id, on && at.owner >= 0 ? colour(at.owner) : new Color3(0.9, 0.9, 0.9).scale(coming ? 0.4 : open ? 1 : 0.5), on && at.contested);
    }
  }

  marks(project: Project, eye: Vector3, col: { friend: string; enemy: string }): Marks {
    const out: Marks = { tags: [], blips: [], marks: [] }, at = this.at;
    const one = (p: CapturePoint, next: boolean) => {
      const own = next || at.owner < 0 ? '' : at.owner === this.team ? ' own' : ' foe', c = own === ' own' ? col.friend : own ? col.enemy : '#ffffff', d = metres(eye, p.pos);
      out.blips.push({ x: p.pos.x, z: p.pos.z, kind: 'obj', label: p.id, color: c, a: next ? 0.5 : 1 });
      out.marks.push({ dir: Math.atan2(p.pos.x - eye.x, p.pos.z - eye.z), color: next ? '#8d979e' : c, label: p.id });
      const sp = project(new Vector3(p.pos.x, p.pos.y + 2.4, p.pos.z));
      if (sp && (next || !this.inside)) out.tags.push({ key: 'hill' + p.id, x: sp.x, y: sp.y, text: p.id, sub: next ? 'Next' : `${Math.round(d)} m`, cls: `obj${own}${!next && at.contested ? ' hot' : ''}${next ? ' later' : ''}` });
    };
    one(this.place, false);
    if (this.left < 10 && this.hill.wait <= 0) one(this.next, true);
    return out;
  }
  private get inside(): boolean {
    const me = this.s.players.get(this.s.localId);
    return !!me && this.hill.inside(me);
  }

  dispose(): void {}
}

export class FlagPlay implements Goals {
  private readonly flags: Flags;
  private told = false;

  constructor(private readonly s: Session, private readonly stage: Stage, private readonly hud: Hud) {
    this.flags = s.flags!;
    stage.flags.begin(this.flags.stands, [0, 1].map((t) => {
      const f = FACTIONS[s.scenario.operation.factions[t]!]!;
      return { ground: f.colors.primary, band: f.colors.secondary, sign: f.colors.accent, emblem: [...SHAPE[f.emblem.shape].matchAll(/<path([^>]*?) ?d="([^"]+)"/g)].map((m) => ({ d: m[2]!, cut: m[1]!.includes('class="k"') })) };
    }));
  }

  private get me(): PlayerState | undefined {
    return this.s.players.get(this.s.localId);
  }
  private get team(): number {
    return this.me?.team ?? 0;
  }

  get objective(): string {
    const mine = this.flags.carried(this.s.localId), own = this.flags.state[this.team]!;
    if (mine) return own.home ? 'You have their flag: bring it home' : 'You have their flag. It counts once yours is back';
    return 'Take their flag and bring it to yours';
  }
  get line(): string {
    const own = this.flags.state[this.team]!, mine = this.flags.carried(this.s.localId);
    if (mine) return own.home ? 'Bring it home' : 'Hold on to it';
    if (own.home) return `First to ${this.s.scoreLimit}`;
    return own.carrier ? 'Our flag is taken' : `Our flag lies ${Math.max(1, Math.ceil(own.until - this.s.time))}`;
  }
  get chips(): PointState[] {
    const us = this.team;
    return [us, 1 - us].map((t) => ({ id: t === us ? 'flag-own' : 'flag-foe', owner: t, capTeam: t, progress: 1, contested: !this.flags.state[t]!.home }));
  }

  event(ev: GameEvent): void {
    if (ev.t !== 'flag') return;
    const ours = ev.team === this.team, by = this.s.players.get(ev.id), self = ev.id === this.s.localId, who = self ? 'You' : by?.name ?? '';
    // what happens to our own flag is bad news when it is touched and good news when it is back
    const say: Record<typeof ev.how, [string, string]> = {
      taken: ours ? ['Our flag is taken', who ? `${who} has it` : ''] : [self ? 'You have their flag' : 'We have their flag', self ? 'Bring it home' : `Cover ${who}`],
      dropped: ours ? ['Our flag is down', 'Touch it to bring it back'] : ['Their flag is down', 'Pick it up'],
      returned: ours ? ['Our flag is back', self ? 'Well done' : who] : ['Their flag is back', 'Get it again'],
      scored: ours ? ['They brought our flag home', who] : ['Flag brought home', self ? 'That one was yours' : who],
    };
    const good = ev.how === 'taken' || ev.how === 'scored' ? !ours : ours;
    this.hud.callout(say[ev.how][0], say[ev.how][1], good ? FRIEND : ENEMY);
    audio.play2d(good ? 'ui_confirm' : 'denied', ev.how === 'scored' ? 0.8 : 0.6, 1, 'ui');
    const at = ev.how === 'scored' || ev.how === 'returned' ? this.flags.stand(ev.team).pos : ev.at ?? by?.move.pos;
    if (at) audio.play3d('own_cloth', new Vector3(at.x, at.y + 1.2, at.z), { vol: 0.8, ref: 3, maxDist: 30 });
  }

  view(dt: number, rigs: ReadonlyMap<string, CharacterRig>, colour: (team: number) => Color3): void {
    if (this.flags.shown && !this.told) this.hud.callout('Stand-off', 'Both carriers can be seen', ACCENT);
    this.told = this.flags.shown;
    this.stage.flags.update(dt, this.flags.state, (team) => {
      const id = this.flags.state[team]!.carrier, p = this.s.players.get(id), rig = p?.alive && this.s.isVisible(id) ? rigs.get(id) : null;
      if (!rig || !p || !rig.visible) return null;
      const b: Carried = onBack(rig, p.yaw, 0.17);
      // the lower end of the pole is at the hips, a little to one side
      const right = new Vector3(Math.cos(b.yaw), 0, -Math.sin(b.yaw));
      return { ...b, at: b.at.add(right.scale(0.07)).addInPlaceFromFloats(-Math.sin(b.yaw) * Math.sin(b.lean) * 0.62, -0.62 * Math.cos(b.lean), -Math.cos(b.yaw) * Math.sin(b.lean) * 0.62) };
    }, colour);
  }

  marks(project: Project, eye: Vector3, col: { friend: string; enemy: string }): Marks {
    const out: Marks = { tags: [], blips: [], marks: [] }, us = this.team;
    for (const f of this.flags.state) {
      const own = f.team === us, c = own ? col.friend : col.enemy, p = f.carrier ? this.s.players.get(f.carrier) : undefined;
      const stand = this.flags.stand(f.team).pos;
      // whoever carries it is marked when they are of one's own side, or can be seen, or both are away for long
      const known = p?.alive && f.carrier !== this.s.localId && (p.team === us || this.flags.shown);
      const at = f.carrier ? (known ? { x: p!.move.pos.x, y: p!.move.pos.y + p!.move.height + 0.8, z: p!.move.pos.z } : null) : { x: f.at!.x, y: f.at!.y + (f.home ? 2.6 : 1.5), z: f.at!.z };
      const mark = (q: { x: number; y: number; z: number }, key: string, sub: string, cls: string, icon: string, dim = 1) => {
        out.blips.push({ x: q.x, z: q.z, kind: 'obj', flag: true, color: c, a: dim });
        out.marks.push({ dir: Math.atan2(q.x - eye.x, q.z - eye.z), color: c });
        const sp = project(new Vector3(q.x, q.y, q.z));
        if (sp && metres(eye, q) > 3.5) out.tags.push({ key, x: sp.x, y: sp.y, text: '', icon, sub, cls });
      };
      if (at) mark(at, 'flag' + f.team, f.carrier ? (own ? 'Stop them' : 'Cover') : f.home ? `${Math.round(metres(eye, at))} m` : own ? 'Bring back' : 'Pick up', `obj flag ${own ? 'own' : 'foe'}${f.home ? '' : ' hot'}`, 'mode-ctf');
      // home is where one has to go with theirs
      if (own && !f.home && this.flags.carried(this.s.localId)) mark({ x: stand.x, y: stand.y + 2, z: stand.z }, 'flaghome', 'Home', 'obj flag own later', 'mode-ctf', 0.5);
    }
    return out;
  }

  dispose(): void {
    this.stage.flags.clear();
  }
}

/** For the mode of this match, or null where kills are all there is. */
export const goalsOf = (s: Session, stage: Stage, hud: Hud): Goals | null => (s.hill ? new HillPlay(s, stage, hud) : s.flags ? new FlagPlay(s, stage, hud) : null);
