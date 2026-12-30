/**
 * Salvage as somebody playing it sees and hears it. The rules are game-core/raid.ts, the things on the ground are those of Battle Royale
 * (royale.ts); here is what a raid adds: what one carries and what it is worth, safes, tasks, the ways out and who is after one.
 */
import { goodOf, kgOf, paceOf, RAID, taskDone, taskText, vdist2d, worthOf, type GameEvent, type GoodId, type PlayerState, type Raid, type Task, type Way } from '@frontline/game-core';
import { Vector3, type FreeCamera } from '../engine/babylon';
import { CELL } from '../engine/puffs';
import type { Stage } from '../engine/stage';
import { SalvageView } from '../engine/world/salvageView';
import { audio } from '../audio/audio';
import { fmtTime } from '../ui/dom';
import type { Hud } from '../ui/hud';
import type { Circles } from '../ui/hud/minimap';
import { Drone } from './drone';
import type { Marks } from './goals';
import { RoyalePlay, type RoyaleAction } from './royale';
import type { Session } from './session';

const FREE = '#5fe08a', PAID = '#ffc833', LATE = '#ff8a4a', WARN = '#ff9a3d';
type Project = (p: Vector3) => { x: number; y: number } | null;
const NAME: Record<Way['kind'], string> = { boat: 'Boat', paid: 'Boatman', ferry: 'Cutter' };
const place = (s: string): string => s.toLowerCase().replace(/(^|[\s-])\w/g, (c) => c.toUpperCase());

export class SalvagePlay extends RoyalePlay {
  readonly scene: SalvageView;
  private readonly motor = new Drone('loop_boat', 9);
  private dial = 0;
  private told = '';
  private ticked = -1;
  /** What the office asked for this time. */
  task: Task | null = null;

  constructor(s: Session, stage: Stage, hud: Hud, private readonly raid: Raid) {
    super(s, stage, hud);
    audio.needSalvage();
    this.scene = new SalvageView(raid, this.view3d, stage.tpl, s.world);
    this.scene.smoke = (p, c) => {
      if (Vector3.DistanceSquared(p, stage.renderer.camera.position) > 420 * 420) return;
      stage.puffs.add({ x: p.x, y: p.y, z: p.z, vx: 0.35, vy: 1.7, vz: 0.2, life: 6, s0: 0.35, s1: 3.6, cell: CELL.billow, r: c.r, g: c.g, b: c.b, a: 0.42, drag: 0.4, rise: 0.6 });
    };
  }

  private get bag(): GoodId[] {
    return this.mine?.bag.goods ?? [];
  }
  get worth(): number {
    return worthOf(this.bag);
  }
  /** Those who have left are not here any more. */
  override aboard(id: string): boolean {
    return this.raid.away.has(id);
  }
  /** On the boat: one looks back at the shore until the match is over. */
  override get aloft(): boolean {
    const a = this.raid.away.get(this.s.localId);
    return !!a && !!this.scene.aboard(a.way);
  }
  private since = 0;
  private from: { p: Vector3; yaw: number; pitch: number } | null = null;
  override camera(dt: number, cam: FreeCamera, yaw: number, pitch: number): number {
    const b = this.scene.aboard(this.raid.away.get(this.s.localId)!.way)!, f = (this.from ??= { p: cam.position.clone(), yaw, pitch }), k = 1 - (1 - Math.min(1, (this.since += dt) / 1.1)) ** 3;
    Vector3.LerpToRef(f.p, b.at, k, cam.position);
    cam.position.y += Math.sin(k * Math.PI) * 0.5;
    cam.rotation.set(f.pitch + (0.08 - f.pitch) * k, f.yaw + Math.atan2(Math.sin(b.yaw - f.yaw), Math.cos(b.yaw - f.yaw)) * k, b.roll * 0.5 * this.shake * k);
    return 1;
  }

  // ------------------------------------------------------------------ what it says
  private wait(): { way: Way; t: number; no?: 'pay' } | null {
    const w = this.raid.waiting.get(this.s.localId);
    return w ? { ...w, way: this.raid.ways[w.way]! } : null;
  }
  override get objective(): string {
    const me = this.me, w = this.wait(), { raid } = this;
    if (!me?.alive) return '';
    if (w?.no) return 'He takes one thing of what you carry. You carry nothing';
    if (w) return w.way.kind === 'paid' ? `He takes: ${goodOf(raid.fee(this.bag)!).name.toLowerCase()}` : 'Stay close to the water';
    const kg = kgOf(this.bag), t = this.task, d = raid.deeds(me.id);
    if (raid.left < RAID.warn) return 'Get to a landing. Who stays loses everything';
    if (t && taskDone(t, this.bag, { safes: d.safes, places: [...d.places], loud: d.loud })) return `Task done: ${taskText(t).name.toLowerCase()}. Get away`;
    if (paceOf(raid.load(me)) < 0.86) return `Heavy: ${Math.round(kg)} kg of goods slow you down`;
    return t ? `${taskText(t).name} · or whatever pays` : 'Search, and be gone before the coast guard comes';
  }
  override get line(): string {
    return this.raid.left < RAID.warn ? 'Coast guard' : 'Until the coast guard';
  }
  override get clock(): { left: number; late: boolean } {
    return { left: this.raid.left, late: this.raid.left < RAID.warn };
  }
  override airState(): null {
    return null;
  }
  override outside(): null {
    return null;
  }

  /** The bar while one works at a safe, or waits for the boat to cast off. */
  get work(): { icon: string; text: string; k: number; left: number } | null {
    const me = this.me;
    if (!me?.alive) return null;
    const s = this.raid.working(me.id), w = this.wait();
    if (s) return { icon: 'lock', text: 'Opening the safe', k: s.done / RAID.safe, left: RAID.safe - s.done };
    return w && !w.no ? { icon: 'x-boat', text: `${NAME[w.way.kind]} casts off`, k: w.t / RAID.hold, left: RAID.hold - w.t } : null;
  }

  override context(me: PlayerState): (RoyaleAction & { held?: boolean }) | null {
    const s = this.raid.safeBy(me);
    if (s) return { label: 'Open', text: s.done > 0.2 ? `Hold to go on with the safe · ${Math.ceil(RAID.safe - s.done)} s` : 'Hold to open the safe', icon: 'lock', act: true, input: 'take', sub: `${RAID.safe} seconds, and guards hear it`, held: true };
    return super.context(me);
  }

  // ------------------------------------------------------------------ events
  override event(ev: GameEvent): void {
    const { hud, raid } = this, me = this.s.localId, at = this.me?.move.pos;
    if (ev.t === 'safe') {
      const s = raid.safes[ev.id]!;
      audio.play3d('safe_open', { x: s.pos.x, y: s.pos.y + 0.4, z: s.pos.z }, { vol: 1, ref: 4, maxDist: 55, weight: 2 });
    } else if (ev.t === 'away') {
      const w = raid.ways[ev.way]!, b = this.scene.engine(ev.way)?.at;
      if (b) audio.play3d('boat_off', b, { vol: 1, ref: 14, maxDist: 240, weight: 2 });
      if (ev.id === me) this.scene.cast(ev.way), hud.el.classList.add('away'), document.documentElement.toggleAttribute('data-away', true), hud.callout('You are away', `${NAME[w.kind]} off ${place(w.name)} · goods worth ${ev.worth}`, FREE);
    } else if (ev.t === 'raid') {
      const w = raid.ways[ev.id];
      if (ev.what === 'horn' || ev.what === 'ferry' || ev.what === 'cast') {
        if (ev.what !== 'cast' && w) {
          // from the sea, wherever one is: it is meant to be heard on the whole island
          const c = this.stage.renderer.camera.position, dx = w.at.x - c.x, dz = w.at.z - c.z, d = Math.hypot(dx, dz) || 1, k = Math.min(1, 60 / d);
          audio.play3d('boat_horn', { x: c.x + dx * k, y: c.y + 4, z: c.z + dz * k }, { vol: ev.what === 'horn' ? 0.7 : 1, ref: 40, maxDist: 400, weight: 4 });
        }
        if (ev.what === 'horn') hud.callout('A cutter is coming in', `${place(w!.name)}, in ${RAID.horn} seconds. It stays for one minute`, LATE);
        else if (ev.what === 'ferry') hud.callout('The cutter lies there', `${place(w!.name)} · one minute`, LATE);
        else hud.callout('The cutter has cast off', RAID.ferry.some((t) => t > raid.time) ? 'It comes once more' : 'It does not come again', LATE);
      } else if (ev.what === 'late') hud.callout('Three minutes', 'Then the coast guard clears the shore. Whoever is still here loses everything', WARN), audio.play2d('ring_warn', 0.6, 1, 'ui');
      else if (ev.what === 'alarm') {
        const p = this.s.map.pois?.[ev.id];
        if (p && at && Math.hypot(p.x - at.x, p.z - at.z) < p.r + 150) hud.callout('They heard you', `Guards at ${place(p.name)}`, WARN);
      } else if (ev.what === 'wait' && raid.waiting.has(me) && raid.waiting.get(me)!.way === ev.id) audio.play2d('ui_confirm', 0.4, 1, 'ui');
    } else if (ev.t === 'loot' && ev.what.k === 'good' && ev.by === me) {
      super.event(ev);
      audio.play2d('good_take', 0.7);
    } else super.event(ev);
  }

  // ------------------------------------------------------------------ each picture
  override view(dt: number): void {
    const eye = this.stage.renderer.camera.position, me = this.me;
    if (this.mine) this.mine.auto = this.words;
    this.look(dt);
    this.scene.update(dt, eye);
    // the nearest engine
    let near: { at: Vector3; k: number } | null = null, least = 160;
    for (const w of this.raid.ways) {
      const e = this.scene.engine(w.id), d = e ? Vector3.Distance(e.at, eye) : 999;
      if (e && d < least) (least = d), (near = e);
    }
    this.motor.set(near ? 0.35 + 0.5 * near.k : 0, near?.at ?? null, dt, near && near.k > 0.5 ? 1.25 : 0.85);
    // whoever works at a safe is heard turning the dial
    if ((this.dial -= dt) <= 0) {
      for (const p of this.s.players.values()) {
        const s = p.alive ? this.raid.working(p.id) : null;
        if (!s) continue;
        this.dial = 0.85;
        audio.play3d('safe_dial', { x: s.pos.x, y: s.pos.y + 0.4, z: s.pos.z }, { vol: 0.9, ref: 2.2, maxDist: 30, weight: 1 });
      }
    }
    const w = this.wait(), n = w && !w.no ? Math.ceil(RAID.hold - w.t) : -1;
    if (n >= 1 && n <= 5 && n !== this.ticked) audio.play2d('ui_tick', 0.5, 1, 'ui');
    this.ticked = n;
    // done with what was asked for: said once
    const t = this.task, d = me?.alive ? this.raid.deeds(me.id) : null, done = t && d && taskDone(t, this.bag, { safes: d.safes, places: [...d.places], loud: d.loud }) ? taskText(t).name : '';
    if (done && !this.told) this.hud.callout('That is what they asked for', 'Now bring yourself home', FREE), audio.play2d('ui_confirm', 0.6, 1, 'ui');
    this.told = done || (t?.kind === 'bring' || t?.kind === 'worth' ? '' : this.told);
  }

  override watched(): PlayerState | null {
    return null;
  }
  override leave(): void {}

  // ------------------------------------------------------------------ marks
  private sign(w: Way): { col: string; sub: string; on: boolean } {
    if (w.kind === 'ferry') {
      const on = this.raid.open(w), s = this.raid.ferryIn();
      return { col: LATE, on, sub: on ? `gone in ${fmtTime(RAID.lies - (this.raid.time - RAID.ferry.find((t) => this.raid.time < t + RAID.lies)!))}` : s === null ? 'gone' : `in ${fmtTime(s)}` };
    }
    return w.kind === 'paid' ? { col: PAID, sub: 'for a share', on: true } : { col: FREE, sub: '', on: true };
  }
  override circles(): Circles {
    return { now: null, next: null, way: null, crates: [], exits: this.raid.ways.filter((w) => w.kind !== 'ferry' || this.raid.ferryIn() !== null).map((w) => ({ x: w.at.x, z: w.at.z, color: this.sign(w).col, label: NAME[w.kind], sub: this.sign(w).sub })) };
  }
  override marks(project: Project, eye: Vector3): Marks {
    const out = super.marks(project, eye), me = this.me;
    if (!me?.alive) return out;
    for (const w of this.raid.ways) {
      const d = vdist2d(w.at, me.move.pos), s = this.sign(w);
      if (w.kind === 'ferry' && !s.on && (this.raid.ferryIn() ?? 999) > RAID.horn) continue;
      out.marks.push({ dir: Math.atan2(w.at.x - me.move.pos.x, w.at.z - me.move.pos.z), color: s.col, label: `${Math.round(d)} m` });
      if (d < RAID.near || d > 320) continue;
      const q = project(new Vector3(w.at.x, w.at.y + 1.7, w.at.z));
      if (q) out.tags.push({ key: `way${w.id}`, x: q.x, y: q.y, text: '', icon: 'x-boat', sub: `${NAME[w.kind]} · ${Math.round(d)} m${s.sub ? ` · ${s.sub}` : ''}`, cls: `obj ${w.kind}` });
    }
    // a task that asks for a place shows where it is, until one has been there
    const goal = this.task?.kind === 'place' && !this.raid.deeds(me.id).places.has(this.task.what!) ? this.s.map.pois?.find((p) => p.name === this.task!.what) : null;
    if (goal) {
      const d = vdist2d({ x: goal.x, y: 0, z: goal.z }, me.move.pos), q = project(new Vector3(goal.x, (this.s.map.terrain?.heightAt(goal.x, goal.z) ?? 0) + 6, goal.z));
      out.blips.push({ x: goal.x, z: goal.z, kind: 'obj', label: '!', color: '#ffd15a' });
      out.marks.push({ dir: Math.atan2(goal.x - me.move.pos.x, goal.z - me.move.pos.z), color: '#ffd15a' });
      if (q) out.tags.push({ key: 'task', x: q.x, y: q.y, text: '!', sub: `Task · ${Math.round(d)} m`, cls: 'obj pay' });
    }
    // a safe one stands near to
    for (const s of this.raid.safes) {
      const d = vdist2d(s.pos, me.move.pos);
      if (s.open || d > 6 || d < 2.2 || Math.abs(s.pos.y - me.move.pos.y) > 1.6) continue;
      const q = project(new Vector3(s.pos.x, s.pos.y + 0.85, s.pos.z));
      if (q) out.tags.push({ key: `safe${s.id}`, x: q.x, y: q.y, text: '', icon: 'lock', sub: d < 4 ? 'Safe' : undefined, cls: 'obj' });
    }
    return out;
  }

  override dispose(): void {
    this.motor.stop(0.4);
    this.hud.el.classList.remove('away');
    document.documentElement.removeAttribute('data-away');
    this.scene.dispose();
    super.dispose();
  }
}
