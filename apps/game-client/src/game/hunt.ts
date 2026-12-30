import { type Disguise, HUNT, type GameEvent, type Hunt, type PlayerState, type Vec3, vdist } from '@frontline/game-core';
import { type Color3, Quaternion, Vector3 } from '../engine/babylon';
import type { Stage } from '../engine/stage';
import type { PieceCopy } from '../engine/libraryRenderer';
import { audio } from '../audio/audio';
import { h, titleCase } from '../ui/dom';
import { icon } from '../ui/icons';
import type { Hud, HudItems } from '../ui/hud';
import type { PointState } from '../ui/hud/topbar';
import { actionGlyph, type PromptSource, promptKey } from '../ui/hud/prompts';
import type { Action } from './controls';
import type { Goals, Marks } from './goals';
import type { Session } from './session';

const FRIEND = 'var(--h-friend)', ENEMY = 'var(--h-enemy)', ACCENT = 'var(--h-accent)';

/** What a thing is called: the name of its model without shelf marks and sizes. */
const NAMES: Record<string, string> = {
  '110_v_site_transformer': 'Site Transformer', american_side_by_side_fridge_freez: 'Big Fridge', centrifuge_and_analyser_bench: 'Lab Bench', commercial_front_load_washer: 'Washing Machine', close_coupled_wc: 'Toilet',
  eight_tap_keg_font: 'Beer Taps', six_tap_t_bar_font: 'Beer Taps', filing_cabinet_four_drawer: 'Filing Cabinet', combi_oven_ten_grid: 'Combi Oven', heat_pump_tumble_dryer: 'Tumble Dryer', stacked_commercial_tumble_dryer_pa: 'Stacked Dryers',
  shrink_wrapped_pallet_of_cartons: 'Wrapped Pallet', service_drop_off_counter: 'Service Counter', rack_shelf_and_console_unit: 'Console Rack', washer_dryer: 'Washer Dryer', wrapped_garment_a_frame: 'Garment Rack', glazed_cash_desk_display_case: 'Cash Desk',
  freestanding_fridge_freezer: 'Fridge Freezer', classicnightstand: 'Nightstand', rockingchair: 'Rocking Chair', cashregister: 'Cash Register', trashbag: 'Trash Bag', bathroom_wc_unit: 'Toilet', bean_to_cup_coffee_point: 'Coffee Machine', safe_large: 'Large Safe',
};
export const thingName = (d: Disguise): string => {
  const id = d.id.replace(/^(ph|td)_/, '').replace(/_(with|for|on)_.*$/, '').replace(/(_\d+)+(_(v|l|m|litre))?$/, '');
  return NAMES[id] ?? titleCase(id.replace(/_/g, ' '));
};

/** Travelled between two bumps of each gait (m), and what is heard of it, how far (m). */
const GAIT = { hop: [0.75, 'prop_hop', 0.7, 16], roll: [0.9, 'prop_roll', 0.7, 18], slide: [0.8, 'prop_slide', 0.6, 14], shuffle: [0.6, 'prop_shuffle', 0.8, 20] } as const;

/**
 * One thing that is none, or a copy of one. Standing it is furniture like all other (a guest of the library renderer: same light, detail and
 * reach); on its way it is a model of its own that rolls, hops, slides or walks on its corners.
 */
class Thing {
  private guest: { readonly shown: boolean; dispose(): void } | null = null;
  private node: PieceCopy | null = null;
  private litAt = new Vector3(1e9, 0, 0);
  private stood = '';
  private gone = 0;
  private last = new Vector3(NaN, 0, 0);
  private k = 0;
  private turn = 0;
  as = -1;

  constructor(private readonly stage: Stage) {}

  /** `at`: the foot. `set`: it stands. Returns true when a bump of its gait is due. */
  show(d: Disguise, as: number, at: Vec3, yaw: number, set: boolean, dt: number, flinch: number): boolean {
    const lib = this.stage.mapRenderer.library;
    if (!lib) return false;
    if (as !== this.as) this.clear();
    this.as = as;
    const c = Math.cos(yaw), s = Math.sin(yaw), mx = (d.min.x + d.max.x) / 2, mz = (d.min.z + d.max.z) / 2;
    // (the box a shot meets has the player in its middle; a model has its foot somewhere)
    const x = at.x - (mx * c + mz * s), z = at.z - (-mx * s + mz * c), y = at.y - d.min.y;
    const went = Number.isFinite(this.last.x) ? Math.hypot(at.x - this.last.x, at.z - this.last.z) : 0, step = went < 1 ? went : 0;
    this.last.set(at.x, at.y, at.z);
    this.gone += step;
    const moving = !set || flinch > 0;
    this.k = Math.min(1, Math.max(0, this.k + (step > dt * 0.3 ? dt : -dt) * 7));
    const [stride, , ,] = GAIT[d.gait], bump = this.gone >= stride;
    if (bump) this.gone %= stride;
    const spot = `${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)} ${yaw.toFixed(2)}`;
    if (!moving) {
      if (spot !== this.stood) {
        this.guest?.dispose();
        this.guest = lib.guest(d.piece, { x, y, z }, yaw);
        this.stood = spot;
      }
      if (this.guest!.shown && this.node && this.k <= 0) this.drop();
      if (!this.node) return bump;
    } else if (this.guest && this.node) {
      this.guest.dispose();
      this.guest = null;
      this.stood = '';
    }
    const eye = this.stage.renderer.camera.globalPosition;
    if (Math.hypot(eye.x - x, eye.y - y, eye.z - z) > lib.reach(d.piece, at)) {
      this.drop();
      this.guest?.dispose();
      this.guest = null;
      this.stood = '';
      return bump;
    }
    // the light it carries is that of where it was made: made anew when it has come far
    if (!this.node || Vector3.DistanceSquared(this.litAt, this.last) > 6) {
      const next = lib.actor(d.piece, { x, y, z });
      if (next) {
        this.drop();
        this.node = next;
        this.litAt.copyFrom(this.last);
        lib.onCasters?.(next.meshes, []);
      }
    }
    const n = this.node?.node;
    if (!n) return bump;
    const p = (this.gone / stride) * Math.PI, k = this.k, wide = Math.min(d.max.x - d.min.x, d.max.z - d.min.z) / 2;
    let up = 0, tilt = 0, lean = 0, twist = 0;
    if (d.gait === 'hop') (up = Math.sin(p) * 0.11 * k), (lean = Math.cos(p) * 0.07 * k);
    else if (d.gait === 'slide') (lean = -0.035 * k), (twist = Math.sin(p * 2) * 0.02 * k);
    else if (d.gait === 'shuffle') {
      if (bump) this.turn = this.turn > 0 ? -1 : 1;
      (tilt = Math.sin(p) * 0.06 * k * (this.turn || 1)), (twist = Math.sin(p) * 0.1 * k * (this.turn || 1));
    } else {
      // tipped on its rim and turned along, the way one moves a full drum
      tilt = 0.3 * k;
      this.turn = step ? this.turn + step / Math.max(0.12, wide) : this.turn;
      twist = Math.atan2(Math.sin(this.turn), Math.cos(this.turn)) * k;
    }
    if (flinch > 0) (tilt += Math.sin(flinch * 40) * 0.09 * flinch), (twist += Math.cos(flinch * 33) * 0.07 * flinch);
    // it tips over its edge, not about its middle
    const q = Quaternion.RotationYawPitchRoll(yaw, lean, tilt).multiply(Quaternion.RotationAxis(Vector3.UpReadOnly, twist));
    const off = new Vector3(-mx, -d.min.y, -mz).applyRotationQuaternionInPlace(q);
    up += Math.abs(Math.sin(tilt)) * wide + Math.abs(Math.sin(lean)) * ((d.max.z - d.min.z) / 2);
    n.position.set(at.x + off.x, at.y + up + off.y, at.z + off.z);
    n.rotationQuaternion = q;
    return bump;
  }

  private drop(): void {
    if (!this.node) return;
    this.stage.mapRenderer.library?.onCasters?.([], this.node.meshes);
    this.node.node.dispose(false, false);
    this.node = null;
  }
  clear(): void {
    this.drop();
    this.guest?.dispose();
    this.guest = null;
    this.stood = '';
    this.last.x = NaN;
    this.k = 0;
  }
}

type Trick = { act: Action; ic: string; name: string; n?: number; off?: boolean; on?: boolean };

/** Prop Hunt as one sees and hears it: things that are none, the dark while they hide, what the buttons do. */
export class HuntPlay implements Goals {
  readonly hunt: Hunt;
  private readonly things = new Map<string, Thing>();
  private readonly flinch = new Map<string, number>();
  private readonly dark = h('div', { class: 'hunt-dark passthru' });
  private readonly ears = h('div', { class: 'hunt-ears passthru' });
  private readonly strip = h('div', { class: 'hunt-strip passthru' });
  private readonly calls: { at: Vec3; until: number; stray: boolean }[] = [];
  private said = '';
  private darkSaid = '';
  private counted = -1;
  private offered = -1;
  private offerT = 0;
  private listened = false;
  /** Set by the game: which keys, and whether fingers. */
  prompts: PromptSource | null = null;

  constructor(private readonly s: Session, private readonly stage: Stage, private readonly hud: Hud) {
    this.hunt = s.hunt!;
    audio.needHunt();
    // (under everything else the display shows: the clock and what is called out stay readable)
    hud.el.prepend(this.ears, this.dark);
    hud.el.append(this.strip);
  }

  private get me(): PlayerState | undefined {
    return this.s.players.get(this.s.localId);
  }
  /** Somebody of the side that hides: no body, no name, no footsteps. */
  hidden(p: { team: number }): boolean {
    return this.hunt.hides(p);
  }
  /** One is a thing oneself. */
  get hiding(): boolean {
    const me = this.me;
    return !!me && this.hidden(me);
  }
  get own(): Disguise | null {
    const s = this.hiding && this.me!.alive ? this.hunt.shape(this.s.localId) : undefined;
    return s ? this.hunt.what(s) : null;
  }
  /** From behind the shoulder of a thing: how much higher, further out and further back than from behind a person (m). */
  get back(): { up: number; side: number; far: number } {
    const d = this.own;
    if (!d) return { up: 0, side: 0, far: 0 };
    const tall = d.max.y - d.min.y, wide = Math.max(d.max.x - d.min.x, d.max.z - d.min.z) / 2;
    return { up: Math.max(0, tall - 0.75) * 0.8, side: Math.max(0, wide - 0.3), far: wide * 0.6 + tall * 0.35 };
  }
  /** The weapon stays silent: too many shots at things. */
  get calm(): number {
    return Math.max(0, (this.hunt.state.me?.calm ?? this.hunt.hunter(this.s.localId).calm) - this.s.time);
  }

  get objective(): string {
    return this.hiding ? 'Look like you belong here until the time is up' : 'Something here is not what it seems: find it';
  }
  get line(): string {
    const st = this.hunt.state;
    return `Round ${Math.max(1, st.n)}/${HUNT.rounds} · ${st.phase === 'hide' ? 'Hiding' : st.phase === 'hunt' ? `${st.left} of ${st.of} hidden` : 'Round over'}`;
  }
  get clock(): { left: number; late: boolean; line: string } {
    const st = this.hunt.state, left = Math.max(0.01, st.until - this.s.time);
    return { left: st.phase === 'over' ? 0.01 : left, late: st.phase === 'hunt' && left < 20, line: this.line };
  }
  get chips(): PointState[] {
    return [];
  }

  event(ev: GameEvent): void {
    const st = this.hunt.state, me = this.me;
    if (!me) return;
    if (ev.t === 'hunt') {
      this.calls.length = 0;
      if (ev.phase === 'hide') {
        const hide = this.hiding;
        this.hud.callout(ev.n > 1 ? 'Sides change' : hide ? 'Hide' : 'Hunt', hide ? 'You are a thing now. Find a place where it belongs' : 'They are hiding. You are let in when the time is up', hide ? FRIEND : ACCENT);
        audio.play2d('ui_confirm', 0.5, 1, 'ui');
      } else if (ev.phase === 'hunt') {
        this.hud.callout(this.hiding ? 'They are coming' : 'The hunt is on', this.hiding ? 'Stand still. You whistle by yourself now and then' : 'Every shot at a mere thing costs you health', this.hiding ? ENEMY : FRIEND);
        audio.play2d('round_go', 0.7, 1, 'ui');
      } else {
        const won = ev.winner === me.team, hid = st.hide === me.team;
        const sub = ev.why === 'found' ? (hid ? 'All of you were found' : 'You found them all') : ev.why === 'gone' ? 'Nobody is left to search' : hid ? `${st.left} of you stayed hidden` : `${st.left} of them stayed hidden`;
        this.hud.callout(won ? 'Round won' : 'Round lost', sub, won ? FRIEND : ENEMY);
        audio.play2d(won ? 'medal2' : 'denied', won ? 0.55 : 0.7, 1, 'ui');
      }
    } else if (ev.t === 'whistle') {
      audio.play3d('prop_whistle', { x: ev.at.x, y: ev.at.y + 0.5, z: ev.at.z }, { vol: ev.id === me.id ? 0.5 : 0.9, ref: 5, maxDist: HUNT.hearWhistle, rate: 0.96 + Math.random() * 0.08, weight: 4 });
      if (ev.id && ev.id !== me.id) this.calls.push({ at: ev.at, until: this.s.time + 1.6, stray: false });
    } else if (ev.t === 'shape') {
      audio.play3d('prop_turn', { x: ev.at.x, y: ev.at.y + 0.4, z: ev.at.z }, { vol: 0.7, ref: 3, maxDist: 22, weight: 2 });
      this.puff(ev.at, 0.6);
    } else if (ev.t === 'found') {
      const d = this.hunt.things[ev.as];
      audio.play3d('prop_found', { x: ev.at.x, y: ev.at.y + 0.4, z: ev.at.z }, { vol: 1, ref: 6, maxDist: 60, weight: 4 });
      this.puff(ev.at, 1.4);
      if (ev.by === me.id) this.hud.callout(ev.copy ? 'Only a copy' : 'Found one', ev.copy ? 'Whoever made it is somewhere else' : `The ${d ? thingName(d).toLowerCase() : 'thing'} was ${this.s.players.get(ev.id)?.name ?? 'somebody'}`, ev.copy ? 'var(--h-warn)' : FRIEND);
      else if (ev.copy && ev.id === me.id) this.hud.callout('They took the bait', 'Your copy is gone', FRIEND);
    } else if (ev.t === 'innocent') {
      if (ev.id === me.id) {
        audio.play2d('denied', 0.35, 1.3, 'ui', 0.15);
        if (ev.calm) this.hud.callout('Calm down', 'Too many shots at mere things: your weapon stays silent for a moment', 'var(--h-warn)');
      }
    } else if (ev.t === 'trick') {
      if (ev.k === 'decoy') audio.play3d('prop_turn', ev.at, { vol: 0.6, ref: 3, maxDist: 18 });
      if (ev.id === me.id) audio.play2d(ev.k === 'listen' ? 'ears' : 'ui_confirm', ev.k === 'listen' ? 0.4 : 0.3, 1, 'ui');
    }
  }
  /** Somebody was hit: a thing flinches and squeaks instead of bleeding. */
  struck(p: PlayerState): void {
    this.flinch.set(p.id, 1);
    audio.play3d('prop_hit', { x: p.move.pos.x, y: p.move.pos.y + 0.4, z: p.move.pos.z }, { vol: 1, ref: 5, maxDist: 40, weight: 4 });
  }
  private puff(at: Vec3, k: number): void {
    for (let i = 0; i < 5; i++) this.stage.effects.smoke(new Vector3(at.x + (Math.random() - 0.5) * 0.7, at.y + 0.15 + Math.random() * 0.6, at.z + (Math.random() - 0.5) * 0.7), new Vector3(0, 0.6, 0), k);
  }

  view(dt: number, _rigs?: unknown, _colour?: (team: number) => Color3): void {
    const { s, hunt } = this, st = hunt.state, me = this.me, keep = new Set<string>();
    for (const x of st.shapes) {
      const p = s.players.get(x.id);
      if (!p?.alive || !this.hidden(p) || !s.isVisible(x.id)) continue;
      const f = Math.max(0, (this.flinch.get(x.id) ?? 0) - dt * 3), d = hunt.what(x), pos = s.renderPos(x.id, { x: 0, y: 0, z: 0 });
      this.flinch.set(x.id, f);
      keep.add(x.id);
      let t = this.things.get(x.id);
      if (!t) this.things.set(x.id, (t = new Thing(this.stage)));
      if (t.show(d, x.as, pos, x.yaw, x.set, dt, f) && p.move.onGround) {
        const [, key, vol, far] = GAIT[d.gait], own = x.id === s.localId;
        audio.play3d(key, { x: pos.x, y: pos.y + 0.2, z: pos.z }, { vol: vol * (own ? 0.45 : 1), ref: 3, maxDist: far, rate: 0.93 + Math.random() * 0.14, weight: 2 });
      }
    }
    for (const c of st.decoys) {
      const id = `copy:${c.n}`;
      keep.add(id);
      let t = this.things.get(id);
      if (!t) this.things.set(id, (t = new Thing(this.stage)));
      t.show(hunt.things[c.as]!, c.as, c.at, c.yaw, true, dt, 0);
    }
    for (const [id, t] of this.things) if (!keep.has(id)) t.clear(), this.things.delete(id);

    // the last seconds before they are let in are counted out
    const n = Math.ceil(st.until - s.time);
    if (st.phase === 'hide' && n <= 3 && n > 0 && n !== this.counted) audio.play2d('ui_tick', 0.6, 1, 'ui');
    this.counted = n;
    const listens = !!me?.alive && !this.hiding && hunt.listening(s.localId);
    if (listens !== this.listened) document.documentElement.toggleAttribute('data-listen', (this.listened = listens));
    if (this.hiding && me?.alive && (this.offerT -= dt) <= 0) {
      this.offerT = 0.15;
      this.offered = hunt.offer(me);
    }
    this.cover(!!me && !this.hiding && st.phase === 'hide', n);
    this.lay(me);
    const side = this.hiding ? 'hide' : 'seek';
    if (document.documentElement.dataset.hunt !== side) document.documentElement.dataset.hunt = side;
  }

  /** Whoever hunts sees nothing while the others hide. */
  private cover(on: boolean, n: number): void {
    const key = on ? String(n) : '';
    if (key === this.darkSaid) return;
    if (on && !this.darkSaid) this.dark.replaceChildren(h('b', {}, ''), h('span', {}, 'They are hiding'), h('p', {}, 'Things that whistle, things that were not there before, things that stand where nobody would put them: shoot those. A shot at a mere thing costs health.'));
    this.darkSaid = key;
    this.dark.classList.toggle('on', on);
    if (on) this.dark.firstElementChild!.textContent = key;
  }

  private tricks(me: PlayerState): Trick[] {
    const st = this.hunt.state, x = this.hunt.shape(me.id), now = this.s.time;
    if (!this.hiding) {
      const again = (st.me?.again ?? this.hunt.hunter(me.id).again) - now, on = this.hunt.listening(me.id);
      return st.phase === 'hunt' ? [{ act: 'plate', ic: 'volume', name: on ? 'Listening: what moves is marked' : again > 0 ? `Listen in ${Math.ceil(again)}` : 'Listen', off: again > 0 && !on, on }] : [];
    }
    if (!x || st.phase === 'over') return [];
    const o = this.offered >= 0 ? this.hunt.things[this.offered]! : null, live = st.phase === 'hunt';
    return [
      { act: 'fire', ic: 'switch', name: o && x.swaps ? `Become: ${thingName(o)}` : x.swaps ? 'Look at a thing to become it' : 'No more changes', off: !o || !x.swaps, on: !!o && x.swaps > 0 },
      { act: 'reload', ic: 'refresh', name: 'Something else', n: x.swaps, off: !x.swaps },
      { act: 'ads', ic: 'undo', name: 'Turn on the spot' },
      { act: 'melee', ic: 'volume', name: 'Whistle', off: !live },
      { act: 'throw', ic: 'mode-kc', name: 'Leave a copy', n: x.tricks, off: !live || !x.tricks },
      { act: 'heal', ic: 'location', name: 'Whistle elsewhere', n: x.tricks, off: !live || !x.tricks },
      { act: 'plate', ic: 'g-smoke', name: 'Smoke', n: x.tricks, off: !live || !x.tricks },
    ];
  }

  /** What each button does here; with fingers only what they offer now, the buttons themselves carry the rest. */
  private lay(me: PlayerState | undefined): void {
    const src = this.prompts, all = me?.alive && src ? this.tricks(me) : [], list = src?.device === 'touch' ? all.filter((t) => t.on || t.act === 'plate' && !this.hiding).slice(0, 1) : all, d = this.own;
    const calm = !this.hiding && me?.alive ? Math.ceil(this.calm) : 0;
    const key = `${src ? promptKey(src) : ''}|${d?.id ?? ''}|${calm}|${list.map((t) => `${t.name}${t.n ?? ''}${t.off ? 0 : 1}`).join()}`;
    if (key === this.said) return;
    this.said = key;
    this.strip.replaceChildren(
      ...(d ? [h('div', { class: 'hs-own' }, h('small', {}, 'You are'), h('b', {}, thingName(d)))] : []),
      ...(calm ? [h('div', { class: 'hs-own calm' }, h('small', {}, 'Calm down'), h('b', {}, `Weapon silent: ${calm}`))] : []),
      ...list.map((t) => h('div', { class: `hs-t${t.off ? ' off' : ''}${t.on ? ' on' : ''}`, 'data-act': t.act }, (src && actionGlyph(t.act, src)) ?? icon(t.ic), h('span', {}, t.name), ...(t.n !== undefined ? [h('b', {}, String(t.n))] : []))),
    );
  }

  /** Touch: what the fighting buttons are while one is a thing. */
  static readonly BUTTONS = { fire: 'switch', reload: 'refresh', ads: 'undo', melee: 'volume' } as const;

  /** Touch: what the item buttons are while one hides, and for whoever hunts. */
  items(): HudItems {
    const none = { icon: '', count: 0 }, me = this.me, x = me && this.hiding ? this.hunt.shape(me.id) : undefined, off = this.hunt.state.phase !== 'hunt';
    if (x) return { nade: { icon: 'mode-kc', count: x.tricks, off }, med: { icon: 'location', count: x.tricks, off }, plate: { icon: 'g-smoke', count: x.tricks, off } };
    const again = me ? (this.hunt.state.me?.again ?? this.hunt.hunter(me.id).again) - this.s.time : 0;
    return { nade: none, med: none, plate: { icon: 'volume', count: 1, active: !!me && this.hunt.listening(me.id), off: off || again > 0, use: again > 0 ? 1 - again / HUNT.again : 0 } };
  }

  marks(project: (p: Vector3) => { x: number; y: number } | null, eye: Vector3, col: { friend: string; enemy: string }): Marks {
    const out: Marks = { tags: [], blips: [], marks: [] }, { s, hunt } = this, st = hunt.state, me = this.me, from = { x: eye.x, y: eye.y, z: eye.z };
    if (!me) return out;
    for (const x of st.shapes) {
      const p = s.players.get(x.id);
      if (!p?.alive || x.id === me.id || !s.isVisible(x.id) || (!this.hiding && st.phase !== 'over')) continue;
      const at = new Vector3(p.move.pos.x, p.move.pos.y + hunt.what(x).max.y + 0.3, p.move.pos.z), sp = project(at);
      if (sp && vdist(from, at) < 60) out.tags.push({ key: 'thing' + x.id, x: sp.x, y: sp.y, text: p.name, sub: thingName(hunt.what(x)), cls: this.hiding ? 'f' : 'e' });
    }
    // listening: the way to what moves, not what it is
    if (!this.hiding && hunt.listening(me.id)) for (const [i, p] of (st.me?.pings ?? hunt.hunter(me.id).pings).entries()) {
      out.marks.push({ dir: Math.atan2(p.x - eye.x, p.z - eye.z), color: col.enemy, label: '!' });
      out.blips.push({ x: p.x, z: p.z, kind: 'enemy', a: 0.8 });
      const sp = project(new Vector3(p.x, p.y + 0.5, p.z));
      if (sp) out.tags.push({ key: `ping${i}`, x: sp.x, y: sp.y, text: '', icon: 'volume', cls: 'drop' });
    }
    return out;
  }

  /** Out of this round: over the shoulder of somebody of one's own side. */
  private mate: string | null = null;
  watched(next: boolean): PlayerState | null {
    const me = this.me, all = [...this.s.players.values()].filter((p) => p.alive && p.id !== me?.id && p.team === me?.team);
    if (!me || !all.length) return null;
    const i = all.findIndex((p) => p.id === this.mate);
    const p = all[i < 0 ? 0 : next ? (i + 1) % all.length : i]!;
    this.mate = p.id;
    return p;
  }

  dispose(): void {
    for (const t of this.things.values()) t.clear();
    this.things.clear();
    this.dark.remove();
    this.ears.remove();
    this.strip.remove();
    delete document.documentElement.dataset.hunt;
    document.documentElement.removeAttribute('data-listen');
  }
}
