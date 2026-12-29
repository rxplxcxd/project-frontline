/**
 * Night Watch as somebody on the watch sees and hears it. The rules are game-core/horde.ts, boards, machines and the infected
 * engine/world/nightView.ts; here is what they say: prompts, the bar of work, rounds and marks, marks over the boards, sounds.
 */
import { BENCH, NIGHT, PERKS, PERK_MAX, WEAPONS, vdist, type GameEvent, type Horde, type HordeEvent, type Offer, type PlayerState } from '@frontline/game-core';
import { Vector3 } from '../engine/babylon';
import type { Stage } from '../engine/stage';
import { PERK_COLOUR, type NightView } from '../engine/world/nightView';
import { audio } from '../audio/audio';
import type { Hud, InteractInfo, WorldTag } from '../ui/hud';
import { Drone } from './drone';
import type { Goals, Marks } from './goals';
import type { LocalSession } from './session';

const FRIEND = 'var(--h-friend)', ENEMY = 'var(--h-enemy)', ACCENT = 'var(--h-accent)', WARN = 'var(--h-warn)';
type Project = (p: Vector3) => { x: number; y: number } | null;
export type NightAction = InteractInfo & { input: 'take' | null };

const roman = (n: number): string => ['', 'I', 'II', 'III', 'IV', 'V'][n] ?? String(n);

export class NightPlay implements Goals {
  readonly chips = [];
  readonly view3d: NightView;
  private readonly engine = new Drone('loop_power', 5);
  private readonly at = new Vector3();
  private moaned = 0;
  private counted = -1;
  private out = 0;
  private who: string | null = null;
  private wasAt = '';
  /** What the hands could do here: what a machine is good for stands under the clock. */
  private near: Offer | null = null;

  constructor(private readonly s: LocalSession, private readonly stage: Stage, private readonly hud: Hud) {
    this.view3d = stage.night!;
    audio.needNight();
    const w = s.world;
    this.view3d.floor = (x, y, z) => w.groundHeight(x, z, y + 0.6, 4);
    this.view3d.chips = (at, n) => { for (let k = 0; k < 2; k++) stage.effects.smoke(at.add(n.scale(0.1 + k * 0.2)), n, 0.7); };
    hud.el.classList.add('night');
  }

  private get h(): Horde {
    return this.s.match.horde!;
  }
  private get me(): PlayerState | undefined {
    return this.s.players.get(this.s.localId);
  }
  get round(): number {
    return this.h.round;
  }
  get marks0(): number {
    return this.h.of.get(this.s.localId)?.marks ?? 0;
  }
  /** Seconds until the next round; -1 while one is on. */
  get left(): number {
    return this.h.phase === 'pause' ? Math.max(0.01, this.h.until - this.s.time) : -1;
  }
  /** On the ground and waiting for help: seconds left, or 0. */
  get down(): number {
    const d = this.h.of.get(this.s.localId)?.down ?? 0;
    return d > 0 ? Math.max(0.1, d - this.s.time) : 0;
  }

  // ---------------------------------------------------------------- what is said
  get objective(): string {
    const h = this.h;
    const o = this.near;
    if (o?.k === 'perk' && o.no !== 'have' && !this.down) return PERKS[o.what as keyof typeof PERKS].desc;
    if (this.down) return h.of.get(this.s.localId)!.alone > 0 && !this.others() ? 'Hold to get up by yourself' : 'You are down: shoot, crawl, wait for help';
    const hurt = [...this.s.players.values()].find((p) => p.id !== this.s.localId && p.alive && h.downed(p.id));
    if (hurt) return `${hurt.name} is down: help them up`;
    if (h.phase === 'pause') return h.round ? 'Board up, buy, get ready' : 'They come at the windows. Get ready';
    if (!h.power && h.doors.some((d) => d.open)) return 'Bring the power back: relay room under the signal box';
    return h.doors.some((d) => d.open) || this.marks0 < 750 ? 'Hold the shed' : 'You can afford a door';
  }
  get line(): string {
    const h = this.h, d = this.down;
    if (d) return `Down · ${Math.ceil(d)} s`;
    if (h.phase === 'pause') return h.round ? 'Until they come back' : 'Until they come';
    const n = h.left + h.all.length;
    return n > 5 ? `${n} still to come` : n > 1 ? `${n} left` : 'The last one';
  }
  private others(): boolean {
    return this.h.up().some((p) => p.id !== this.s.localId);
  }

  /** Prompt for what the hands could do here; `act` false says why not. */
  context(me: PlayerState): NightAction | null {
    const o = (this.near = this.h.offer(me));
    return o ? this.words(o, me) : null;
  }
  private words(o: Offer, me: PlayerState): NightAction {
    const why: Record<string, string> = { power: 'needs power', marks: `${o.cost} marks`, have: 'yours', most: 'no more than that', full: 'you are full', wait: 'wait', none: 'nobody left to help' };
    const price = o.cost ? ` · ${o.cost} marks` : '', no = o.no ? ` · ${o.no === 'marks' ? `${o.cost} marks, you have ${this.marks0}` : why[o.no] ?? o.no}` : price;
    const say = (label: string, text: string, icon: string): NightAction => ({ label: o.no ? '' : o.cost ? `${label} · ${o.cost}` : label, text: text + no, icon, act: !o.no, input: o.no ? null : 'take' });
    switch (o.k) {
      case 'self': return say('Get up', o.no ? 'You are down' : 'Hold to get up', 'm-medkit');
      case 'up': return say('Help up', `Hold to help ${this.s.players.get(o.whom!)?.name ?? ''} up`, 'm-medkit');
      case 'board': return say('Board up', `Hold to board up · ${this.h.openings[o.i]!.boards} of ${NIGHT.boards}`, 'shield');
      case 'door': return say('Clear', `Clear the ${o.what!.toLowerCase()}`, 'open-the-door');
      case 'gun': {
        const d = WEAPONS[o.what!]!, own = me.weapons.some((w) => w.id === o.what);
        return say(own ? 'Rounds' : 'Buy', own ? `Rounds for the ${d.name}` : `Take the ${d.name} ${d.nickname}`, `w-${o.what}`);
      }
      case 'perk': {
        const p = PERKS[o.what as keyof typeof PERKS];
        return say(p.name, p.name, 'm-drink');
      }
      case 'crate': {
        if (o.what) return say('Take', `Take the ${WEAPONS[o.what]!.name}`, `w-${o.what}`);
        return o.no === 'wait' ? { label: '', text: 'It is still thinking', icon: 'x-closed', act: false, input: null } : say('Open', 'Open the chest: some weapon', 'x-closed');
      }
      case 'bench': {
        const n = this.h.of.get(me.id)!.steps[o.what!] ?? 0, d = WEAPONS[o.what!]!;
        return say('Work', n < BENCH.length ? `Work on the ${d.name}: ${BENCH[n]!.name}, ${BENCH[n]!.mult}× damage` : `The ${d.name} cannot get better`, 'settings-02');
      }
      case 'power': return say('Power', 'Hold to start the generator', 'c-lever');
      case 'kit': return say('Supplies', 'Plates, bandages, grenades', 'plate');
    }
  }

  /** The bar while the hands are busy. */
  get work(): { icon: string; text: string; k: number; left: number } | null {
    const id = this.me?.alive ? this.s.localId : this.who, j = id ? this.h.work.get(id) : undefined;
    const by = id ? [...this.h.work.values()].find((x) => x.k === 'up' && x.whom === id) : undefined, w = j ?? by;
    const key = w ? `${w.k}${w.i}${w.since}` : '';
    if (w && key !== this.wasAt && w === j) {
      if (w.k === 'bench') audio.play2d('bench_work', 0.7);
      else if (w.k === 'power') audio.play2d('chest_open', 0.6, 0.8);
      else if (w.k === 'up' || w.k === 'self') audio.play2d('pouch', 0.6);
    }
    this.wasAt = key;
    if (!w) return null;
    const k = Math.min(1, (this.s.time - w.since) / w.secs), text = w === by ? 'Somebody helps you up' : { board: 'Boarding up', door: 'Clearing the door', gun: 'Taking it', perk: 'It is coming', crate: 'Opening', bench: 'Working on it', power: 'Starting the generator', kit: 'Packing', up: 'Helping up', self: 'Getting up' }[w.k];
    return { icon: { board: 'shield', door: 'open-the-door', gun: 'bullet', perk: 'm-drink', crate: 'x-closed', bench: 'settings-02', power: 'c-lever', kit: 'plate', up: 'm-medkit', self: 'm-medkit' }[w.k], text, k, left: (1 - k) * w.secs };
  }

  event(ev: GameEvent): void {
    if (ev.t !== 'watch') return;
    const e = ev as HordeEvent, me = this.s.localId;
    switch (e.k) {
      case 'round':
        if (e.phase === 'live') {
          this.hud.callout(`Round ${e.n}`, e.n === 1 ? 'Night Shift' : e.n % 5 === 0 ? 'It will be a long one' : '', ENEMY);
          audio.play2d('watch_on', 0.8, 1, 'ui');
        } else if (e.phase === 'pause') {
          this.hud.callout('It is quiet', `Round ${e.n} is over · ${Math.round(e.secs ?? 0)} seconds`, FRIEND);
          audio.play2d('watch_off', 0.7, 1, 'ui');
        }
        break;
      case 'inf': {
        const at = e.at;
        if (e.is === 'rise') audio.play3d('inf_rise', at, { vol: 0.7, ref: 3, maxDist: 34, weight: 1 });
        else if (e.is === 'swing') audio.play3d('inf_swing', up(at), { vol: 0.9, ref: 2.4, maxDist: 32, weight: 2, rate: 0.92 + Math.random() * 0.16 });
        else if (e.is === 'tear') audio.play3d('board_off', at, { vol: 1, ref: 4, maxDist: 60, weight: 3 });
        else if (e.is === 'climb') audio.play3d('inf_growl', up(at), { vol: 0.8, ref: 3, maxDist: 36, weight: 2 });
        else if (e.is === 'bell') audio.play3d('inf_bell', up(at), { vol: 1, ref: 9, maxDist: 110, weight: 4 });
        else if (e.is === 'burst') {
          audio.play3d('inf_burst', up(at), { vol: 1, ref: 7, maxDist: 80, weight: 4 });
          this.stage.impacts.flesh(new Vector3(at.x, at.y + 1.1, at.z), Vector3.Up(), false);
          for (let n = 0; n < 4; n++) this.stage.effects.smoke(new Vector3(at.x, at.y + 0.5 + n * 0.3, at.z), Vector3.Up(), 1);
        } else if (e.is === 'plate') audio.play3d('armor_break', at, { vol: 1, ref: 4, maxDist: 50, weight: 2 });
        break;
      }
      case 'hit': {
        this.view3d.hurt(e.n, Math.min(1, e.dmg / 90));
        const by = this.s.players.get(e.a), from = by ? new Vector3(e.at.x - by.move.pos.x, 0, e.at.z - by.move.pos.z).normalize() : Vector3.Up();
        this.stage.impacts.flesh(new Vector3(e.at.x, e.at.y, e.at.z), from, !!e.plate);
        audio.play3d('inf_hit', e.at, { vol: 0.5, ref: 2.5, maxDist: 26, weight: 1 });
        if (e.a === me && e.hp > 0) {
          this.hud.hitmarker(e.zone === 'head' ? 'head' : e.plate ? 'armor' : 'hit');
          audio.play2d(e.zone === 'head' ? 'hit_head' : e.plate ? 'hit_armor' : 'hit', 0.7 * this.markerSound, 1, 'ui');
        }
        break;
      }
      case 'down': {
        const by = this.s.players.get(e.a), ahead = by ? Math.sin(e.yaw) * (by.move.pos.x - e.at.x) + Math.cos(e.yaw) * (by.move.pos.z - e.at.z) > 0 : true;
        this.view3d.down(e.n, ahead, e.w === 'm12' || e.w === 'lr50' || e.w === 'frag' || e.w === 'train');
        audio.play3d('inf_die', up(e.at), { vol: 0.9, ref: 2.6, maxDist: 36, weight: 2, rate: 0.93 + Math.random() * 0.14 });
        if (e.a === me) {
          this.hud.hitmarker(e.zone === 'head' ? 'headkill' : 'kill');
          audio.play2d(e.zone === 'head' ? 'kill_head' : 'kill', 0.6 * Math.max(0.35, this.markerSound), 1, 'ui');
        }
        break;
      }
      case 'marks':
        // (every hit pays a little: only what is worth a line gets one)
        if (e.id === me && e.n >= 10) this.hud.xpLine(e.why, e.n);
        break;
      case 'fell':
        if (e.id === me) this.hud.callout('You are down', this.others() ? 'Somebody has to help you up' : 'Hold the action key to get up', ENEMY);
        else this.hud.callout(`${this.name(e.id)} is down`, 'Help them up', WARN);
        audio.play2d('hurt', e.id === me ? 1 : 0.5);
        break;
      case 'up':
        this.hud.callout(e.id === me ? 'Back on your feet' : `${this.name(e.id)} is up again`, '', FRIEND);
        audio.play2d('ui_confirm', 0.6, 1, 'ui');
        break;
      case 'lost':
        this.hud.callout(e.id === me ? 'You bled out' : `${this.name(e.id)} is gone`, 'Back in the next round', ENEMY);
        audio.play2d('denied', 0.6, 1, 'ui');
        if (e.id === me) this.out = 0;
        break;
      case 'back':
        if (e.id === me) this.who = null;
        break;
      case 'done':
        this.done(e, me);
        break;
    }
  }
  /** Set by the game: how loud hits are in the ears. */
  markerSound = 1;

  private done(e: HordeEvent & { k: 'done' }, me: string): void {
    const mine = e.id === me, def = this.h.def, station = this.h.stations.find((q) => q.k === e.what && q.i === e.i), at = station?.at ?? null;
    const say = (key: string, vol = 0.8) => (mine ? audio.play2d(key, vol) : at && audio.play3d(key, at, { vol, ref: 3, maxDist: 40, weight: 2 }));
    switch (e.what) {
      case 'board': say('board_on', 0.9); break;
      case 'door':
        say('door_clear', 1);
        this.hud.callout(def.doors[e.i]!.name, mine ? 'Open. They can come this way too' : `${this.name(e.id)} opened it`, ACCENT);
        break;
      case 'gun': say('pay'); if (mine) this.hud.picked(WEAPONS[e.name!]?.name ?? '', `w-${e.name}`); break;
      case 'perk': {
        say('perk_out', 0.9);
        const p = PERKS[e.name as keyof typeof PERKS];
        if (mine && p) this.hud.callout(p.name, p.desc, PERK_COLOUR[e.name as keyof typeof PERKS]);
        break;
      }
      case 'crate': say(e.name ? 'pay' : 'chest_open', 0.9); break;
      case 'bench': if (mine) this.hud.callout(WEAPONS[e.name!]?.name ?? '', `${BENCH[(this.h.of.get(me)!.steps[e.name!] ?? 1) - 1]!.name}: hits harder`, 'var(--h-gold)'); say('chest_shut', 0.5); break;
      case 'power':
        this.hud.callout('The power is back', 'Machines and bench are running', ACCENT);
        break;
      case 'kit': say('take_soft', 0.8); say('pay', 0.5); break;
    }
  }
  private name(id: string): string {
    return this.s.players.get(id)?.name ?? '';
  }

  // ---------------------------------------------------------------- where things are
  marks(project: Project, eye: Vector3, col: { friend: string; enemy: string }): Marks {
    const out: Marks = { tags: [], blips: [], marks: [] }, h = this.h, me = this.me;
    if (!me) return out;
    const e = { x: eye.x, y: eye.y, z: eye.z };
    // openings that lose their boards: seen from anywhere in the shed
    h.openings.forEach((o, i) => {
      const p = o.def.at, d = vdist(e, p), hot = o.busy > 0;
      out.blips.push({ x: p.x, z: p.z, kind: 'obj', label: '', color: o.boards > 2 ? '#c9d2d6' : o.boards ? '#ffb04a' : col.enemy, a: hot ? 1 : 0.6 });
      if (d < 5 || (!hot && o.boards > 1) || d > 45) return;
      const q = project(this.at.set(p.x, p.y + o.def.top + 0.25, p.z));
      if (q) out.tags.push({ key: `open${i}`, x: q.x, y: q.y, text: String(o.boards), sub: o.def.name, cls: `obj ${o.boards ? '' : 'foe'}${hot ? ' hot' : ''}`, icon: 'shield' } as WorldTag);
    });
    for (const p of this.s.players.values()) {
      if (p === me || !p.alive || !h.downed(p.id)) continue;
      const q = project(this.at.set(p.move.pos.x, p.move.pos.y + 1, p.move.pos.z)), left = Math.ceil(h.of.get(p.id)!.down - this.s.time);
      if (q) out.tags.push({ key: `down${p.id}`, x: q.x, y: q.y, text: `${left}`, sub: p.name, icon: 'm-medkit', cls: 'obj own hot' });
      out.marks.push({ dir: Math.atan2(p.move.pos.x - eye.x, p.move.pos.z - eye.z), color: col.friend, label: '+' });
    }
    const c = h.def.crates[h.crate.at]!;
    if (h.doors.some((d) => d.open)) out.blips.push({ x: c.at.x, z: c.at.z, kind: 'obj', label: '?', color: '#8fd0ff' });
    if (!h.power && h.doors.some((d) => d.open)) {
      const p = h.def.power.at;
      out.marks.push({ dir: Math.atan2(p.x - eye.x, p.z - eye.z), color: '#ffc14d', label: 'P' });
      out.blips.push({ x: p.x, z: p.z, kind: 'obj', label: 'P', color: '#ffc14d' });
    }
    // those one sees behind walls (Tapetum), and whoever is close on the map
    const deep = h.has(me.id, 'tapetum') && !this.down;
    for (const i of h.all) {
      const p = i.move.pos, d = vdist(e, p);
      if (d < (deep ? 14 : 9) || h.left + h.all.length <= 3) out.blips.push({ x: p.x, z: p.z, kind: 'enemy' });
      if (!deep || d > 14) continue;
      const q = project(this.at.set(p.x, p.y + i.move.height * 0.6, p.z));
      if (q) out.tags.push({ key: `inf${i.n}`, x: q.x, y: q.y, text: '', icon: 'k-skull', cls: 'obj foe' });
    }
    return out;
  }

  /** What they wear, for the row of the board. */
  perks(id: string): string {
    const w = this.h.of.get(id);
    return w ? w.perks.map((p) => PERKS[p].name).join(', ') || `${PERK_MAX} free` : '';
  }
  steps(id: string): string {
    return roman(this.h.of.get(this.s.localId)?.steps[id] ?? 0);
  }

  // ---------------------------------------------------------------- pictures and sounds
  view(dt: number): void {
    const h = this.h, eye = this.stage.renderer.camera.position, now = this.s.time;
    this.view3d.update(dt, now, eye, (i) => this.s.renderInfected(i), this.stage.contact);
    const p = h.def.power.at;
    this.engine.set(h.power ? 0.8 : 0, { x: p.x, y: p.y + 0.6, z: p.z }, dt);
    // one voice after the other, the nearer the more often: a crowd is heard before it is seen
    if (now > this.moaned) {
      const near = [...this.view3d.near(eye, 32)];
      this.moaned = now + (near.length ? Math.max(0.35, 2.2 / Math.sqrt(near.length)) * (0.6 + Math.random() * 0.8) : 0.5);
      const s = near[Math.floor(Math.random() * near.length)];
      if (s) audio.play3d(s.speed > 2.6 ? 'inf_growl' : 'inf_moan', { x: s.x, y: s.y + 1.5, z: s.z }, { vol: 0.85, ref: 3, maxDist: 38, weight: 1, rate: (s.i.kind === 'hull' || s.i.kind === 'swollen' ? 0.8 : 0.94) + ((s.i.n * 0.37) % 1) * 0.14 });
    }
    // the last seconds before they come
    const n = Math.ceil(this.left);
    if (this.left > 0 && n <= 3 && n !== this.counted) audio.play2d('ui_tick', 0.5, 1, 'ui');
    this.counted = n;
  }

  /** Whoever bled out looks over the shoulder of somebody who still stands. */
  watched(dt: number, next: boolean): PlayerState | null {
    this.out += dt;
    if (this.out < 2) return null;
    const all = [...this.s.players.values()].filter((p) => p.alive), cur = all.findIndex((p) => p.id === this.who);
    if (!all.length) return null;
    const p = all[cur < 0 ? 0 : next ? (cur + 1) % all.length : cur]!;
    this.who = p.id;
    return p;
  }

  dispose(): void {
    this.engine.stop();
  }
}

const up = (p: { x: number; y: number; z: number }): { x: number; y: number; z: number } => ({ x: p.x, y: p.y + 1.45, z: p.z });
