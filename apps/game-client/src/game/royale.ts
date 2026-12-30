/**
 * Battle Royale as somebody playing it sees and hears it. The rules are game-core/royale.ts; the plane, canopies, crates, things on the
 * ground and the wall of the ring are engine/world/royaleView.ts; here is what they say: camera, sounds, prompts, warnings, marks.
 */
import {
  ATTACHMENTS, CALIBRES, DROP, MEDS, PACKS, PLATE, RARITY, RINGS, goodOf, THROWS, VESTS, WEAPONS, gearName, lootName, calibreOf, vdist2d,
  type GameEvent, type LootItem, type LootWhat, type PlayerState, type Royal, type Royale,
} from '@frontline/game-core';
import { Vector3, type FreeCamera } from '../engine/babylon';
import type { Stage } from '../engine/stage';
import { CELL } from '../engine/puffs';
import { RARE, RoyaleView, type Hanging } from '../engine/world/royaleView';
import { audio } from '../audio/audio';
import { fmtTime } from '../ui/dom';
import { itemIcon, type Hud, type InteractInfo, type WorldTag } from '../ui/hud';
import type { MinimapBlip, Circles } from '../ui/hud/minimap';
import type { CompassMark } from '../ui/hud/compass';
import type { AirState } from '../ui/hud/air';
import { Drone } from './drone';
import type { Goals, Marks } from './goals';
import type { Session } from './session';

const WARN = '#ff9a3d', FRIEND = 'var(--h-friend)';
type Project = (p: Vector3) => { x: number; y: number } | null;
export type RoyaleAction = InteractInfo & { input: 'jump' | 'take' | null };

/** The picture of a thing in lists and prompts. */
export function lootIcon(w: LootWhat): string {
  switch (w.k) {
    case 'gun': return `w-${w.id}`;
    case 'ammo': return 'bullet';
    case 'gear': return itemIcon(w.id);
    case 'part': return `x-${w.id}`;
    case 'vest': return 'vest';
    case 'pack': return 'x-pack';
    case 'good': return `good-${w.id}`;
  }
}

/** What it is good for, in a few words. */
export function lootNote(i: Pick<LootItem, 'what' | 'n'>): string {
  const w = i.what;
  switch (w.k) {
    case 'gun': {
      const d = WEAPONS[w.id]!, on = Object.values(w.fit).map((id) => ATTACHMENTS[id!]?.name).filter(Boolean);
      return [`${CALIBRES[calibreOf(d)].short}`, ...on].join(' · ');
    }
    case 'ammo': return `${i.n} rounds · ${Object.values(WEAPONS).filter((d) => calibreOf(d) === w.cal).map((d) => d.name).join(', ')}`;
    case 'gear': return w.id === 'plate' ? `+${PLATE.armor} armour, as far as the carrier holds it` : w.id in MEDS ? MEDS[w.id as keyof typeof MEDS].desc : THROWS[w.id as keyof typeof THROWS].desc;
    case 'part': return ATTACHMENTS[w.id]!.desc;
    case 'vest': return `Holds plates for ${VESTS[w.lv].armor} armour`;
    case 'good': {
      const g = goodOf(w.id);
      return `Worth ${g.value} · ${g.size} of the bag · ${g.kg} kg`;
    }
    case 'pack': return `Room for ${PACKS[w.lv].room} times as much`;
  }
}

const soft = (dt: number, k: number): number => 1 - Math.exp(-dt * k);

export class RoyalePlay implements Goals {
  readonly chips = [];
  readonly view3d: RoyaleView;
  private readonly plane = new Drone('loop_plane', 34);
  private readonly wind = new Drone('loop_fall', 4);
  private readonly sail = new Drone('loop_sail', 4);
  private readonly edge = new Drone('loop_edge', 9);
  private readonly at = new Vector3();
  private dist = 30;
  private lift = 1.2;
  private bank = 0;
  /** So long the picture is still on its way from outside into the eyes (s left). */
  private inward = 0;
  private left = 0;
  private aimedAt: LootItem | null = null;
  private looked = 0;
  private out = 0;
  private who: string | null = null;
  private wasOut = 0;
  private shaken = 0;

  constructor(protected readonly s: Session, protected readonly stage: Stage, protected readonly hud: Hud) {
    this.view3d = stage.royale!;
    this.view3d.light = (p) => stage.sampleLight(p);
    this.view3d.smoke = (p, c) => {
      if (Vector3.DistanceSquared(p, stage.renderer.camera.position) > 700 * 700) return;
      stage.puffs.add({ x: p.x, y: p.y, z: p.z, vx: 0.5, vy: 1.5, vz: 0.3, life: 5.5, s0: 0.5, s1: 4.6, cell: CELL.billow, r: c.r, g: c.g, b: c.b, a: 0.5, drag: 0.5, rise: 0.5 });
    };
    audio.needRoyale();
    this.left = this.r.left();
  }

  get r(): Royale {
    return this.s.royale!;
  }
  protected get me(): PlayerState | undefined {
    return this.s.players.get(this.s.localId);
  }
  protected get mine(): Royal | undefined {
    return this.r.of.get(this.s.localId);
  }
  /** In the plane, falling or under the canopy: seen from outside. */
  get aloft(): boolean {
    const m = this.me;
    return !!m?.alive && this.r.aloft(m.id);
  }
  /** Those in the plane are not drawn: it has walls. */
  aboard(id: string): boolean {
    return this.r.of.get(id)?.stage === 'plane';
  }
  air(id: string, now: number): { canopy: boolean; dive: number; bank: number; t: number } | null {
    const r = this.r.of.get(id);
    return !r || r.stage === 'down' || r.stage === 'plane' ? null : { canopy: r.stage === 'glide', dive: r.dive, bank: r.bank, t: r.stage === 'glide' ? now - r.opened : 9 };
  }

  // ------------------------------------------------------------------ what it says
  get objective(): string {
    const m = this.mine;
    if (!m || !this.me?.alive) return '';
    if (m.stage === 'plane') return this.r.doors ? 'Pick your place on the map and jump' : 'Everybody is aboard. The doors open over the island';
    if (m.stage === 'fall') return 'Look down and push forward to dive';
    if (m.stage === 'glide') return 'Steer with the view · forward is faster and steeper, back brakes';
    if (this.me.weapons.length === 1 && this.me.weapons[0]!.id === 'p9') return 'Find a weapon. Houses, stations and camps have the most';
    return 'Stay inside the ring · the last one standing wins';
  }
  get line(): string {
    const z = this.r.ring;
    if (this.mine?.stage === 'plane' && !this.r.doors && this.r.flown() < this.r.flight.open) return 'Doors open';
    return z.step < 0 ? 'Ring appears' : z.step >= RINGS.length ? 'No ring left' : z.closing ? 'Ring closing' : `Ring ${z.step + 1} closes`;
  }
  /** What the clock counts, and whether it is time to go. */
  get clock(): { left: number; late: boolean } {
    const z = this.r.ring, now = this.s.time, f = this.r.flight;
    if (this.mine?.stage === 'plane' && this.r.flown() < f.open) return { left: Math.max(0, f.start + f.open / DROP.speed - now), late: false };
    const left = Math.max(0, z.until - now);
    return { left: z.step >= RINGS.length ? 0 : left, late: z.closing || (z.step >= 0 && left < 20) };
  }
  get alive(): number {
    return this.r.left();
  }

  /** Height, speed and the canopy, while one is in the air. */
  airState(): AirState | null {
    const m = this.me, r = this.mine;
    if (!m?.alive || !r || r.stage === 'down') return null;
    const v = m.move.vel;
    return { stage: r.stage, high: r.stage === 'plane' ? DROP.alt : Math.max(0, this.r.over(m.move.pos)), top: DROP.alt, auto: DROP.auto, down: r.stage === 'plane' ? 0 : Math.max(0, -v.y), fwd: r.stage === 'plane' ? DROP.speed : Math.hypot(v.x, v.z) };
  }

  /** Metres one is outside, and what that costs a second. */
  outside(): { by: number; hurt: number } | null {
    const m = this.me;
    if (!m?.alive || this.r.ring.step < 0 || this.mine?.stage === 'plane') return null;
    const by = this.r.outside(m.move.pos);
    return by > 0 ? { by, hurt: this.r.hurt } : null;
  }

  context(me: PlayerState): RoyaleAction | null {
    const r = this.mine;
    if (!r) return null;
    if (r.stage === 'plane') return this.r.doors ? { label: 'Jump', text: 'Jump', icon: 'arrow-down', act: true, input: 'jump', key: 'jump' } : null;
    if (r.stage !== 'down') {
      const high = this.r.over(me.move.pos);
      if (r.stage === 'fall') return high > DROP.least ? { label: 'Open', text: 'Open the parachute', icon: 'x-parachute', act: true, input: 'jump', key: 'jump' } : null;
      return high > DROP.auto + 15 || high < 5.5 ? { label: 'Cut loose', text: high < 5.5 ? 'Let go and drop' : 'Cut the parachute loose', icon: 'c-cut', act: true, input: 'jump', key: 'jump' } : null;
    }
    const i = this.aimedAt;
    if (!i || !this.r.items.has(i.id)) return null;
    const name = lootName(i, gearName), w = i.what, icon = lootIcon(w), sub = lootNote(i), tone = RARE[i.rarity];
    if (w.k === 'good' && this.r.free(r) < goodOf(w.id).size) return { label: '', text: `${name}: no room in the bag`, icon, act: false, input: null, sub, tone };
    const full = (w.k === 'ammo' && r.bag.ammo[w.cal] >= this.r.ammoCap(r, w.cal)) || (w.k === 'gear' && me.gear.count[w.id] >= this.r.cap(r, w.id));
    if (full) return { label: '', text: `${name}: you cannot carry more`, icon, act: false, input: null, sub, tone };
    const swap = w.k === 'gun' && me.weapons.length > 1 ? me.weapons.find((x) => x.id === 'p9' && w.id !== 'p9') ?? me.weapons[me.current]! : null;
    return { label: 'Take', text: swap ? `Swap ${swap.def.name} for ${name}` : `Take ${name}${i.n > 1 ? ` ×${i.n}` : ''}`, icon, act: true, input: 'take', sub: `${RARITY[i.rarity]} · ${sub}`, tone };
  }

  // ------------------------------------------------------------------ events
  event(ev: GameEvent): void {
    const { s, hud } = this, mine = s.localId;
    switch (ev.t) {
      case 'drop_stage': {
        const p = s.players.get(ev.id);
        if (!p) return;
        const key = ev.to === 'fall' ? (this.r.of.get(ev.id)!.opened >= 0 ? 'canopy_cut' : 'leap') : ev.to === 'glide' ? 'canopy_open' : '';
        if (ev.id === mine) {
          if (key) audio.play2d(key, ev.to === 'glide' ? 0.95 : 0.6);
          if (ev.to === 'glide') this.shaken = 1;
          if (ev.to === 'down') this.inward = 0.38;
        } else if (key === 'canopy_open') audio.play3d(key, p.move.pos, { vol: 0.7, ref: 12, maxDist: 190 });
        break;
      }
      case 'ring': {
        const z = this.r.ring, secs = fmtTime(Math.max(0, z.until - s.time));
        if (ev.what === 'next') hud.callout(ev.step === 0 ? 'The ring is set' : `Ring ${ev.step + 1}`, `It closes in ${secs} · the white circle on the map is safe`, WARN), audio.play2d('ring_set', 0.5, 1, 'ui');
        else if (ev.what === 'warn') hud.callout('Ring closes in 20 seconds', this.r.outside(this.me?.move.pos ?? { x: 0, y: 0, z: 0 }, z.next) > 0 ? 'You are outside the white circle' : 'You are inside', WARN), audio.play2d('ring_warn', 0.6, 1, 'ui');
        else if (ev.what === 'close') hud.callout('The ring is closing', 'Whoever is outside loses health', WARN), audio.play2d('ring_close', 0.75, 1, 'ui');
        else hud.callout('Nowhere left to go', 'Finish it', WARN);
        break;
      }
      case 'loot': {
        const w = ev.what, p = s.players.get(ev.by);
        if (!p) return;
        const key = w.k === 'gun' ? 'take_gun' : w.k === 'ammo' ? 'take_ammo' : w.k === 'part' ? 'take_part' : 'take_soft';
        if (ev.by === mine) {
          audio.play2d(key, 0.55);
          hud.picked(`${lootName({ what: w }, gearName)}${ev.n > 1 ? ` ×${ev.n}` : ''}`, lootIcon(w));
          this.looked = 0;
        } else audio.play3d(key, p.move.pos, { vol: 0.5, ref: 2.5, maxDist: 26 });
        break;
      }
      case 'crate':
        if (ev.how === 'away') hud.callout('Supply crate', 'It comes down with orange smoke. The best things on the island are in it', '#ffd15a'), audio.play2d('ring_set', 0.45, 1.25, 'ui');
        else {
          const c = this.r.crates.find((x) => x.id === ev.id);
          if (c) audio.play3d('crate_down', { x: c.at.x, y: c.ground, z: c.at.z }, { vol: 1, ref: 14, maxDist: 260, weight: 2 });
        }
        break;
    }
  }

  // ------------------------------------------------------------------ each picture
  /** Whoever hangs in the air, where this picture shows them. */
  private hanging(): Hanging[] {
    const out: Hanging[] = [], eye = this.stage.renderer.camera.position;
    for (const p of this.s.players.values()) {
      const r = this.r.of.get(p.id);
      if (r?.stage !== 'glide' || !p.alive) continue;
      const pos = this.s.renderPos(p.id, { x: 0, y: 0, z: 0 });
      if ((pos.x - eye.x) ** 2 + (pos.z - eye.z) ** 2 > 1200 * 1200) continue;
      out.push({ id: p.id, pos, yaw: p.yaw, dive: r.dive, bank: r.bank });
    }
    return out;
  }

  /** What lies about, and which of it one looks at. */
  protected look(dt: number): void {
    const { r, me } = this;
    if ((this.looked -= dt) <= 0) {
      this.looked = 0.08;
      this.aimedAt = me?.alive && this.mine?.stage === 'down' ? r.aimed(me) : null;
    }
    this.view3d.update(dt, r, this.hanging(), this.stage.renderer.camera.position, this.aimedAt);
  }

  view(dt: number): void {
    // on a phone small things that fit come along by themselves; whoever has a key for it decides each time
    if (this.mine) this.mine.auto = this.words;
    const { s, r } = this, cam = this.stage.renderer.camera.position, me = this.me, m = this.mine;
    this.look(dt);
    // the engines: all round one inside, passing over whoever is already out
    const s0 = r.flown(), over = r.planeAt(), inside = m?.stage === 'plane' && !!me?.alive;
    const near = inside ? cam : { x: over.x, y: over.y, z: over.z };
    this.plane.set(s0 > r.flight.length + 900 ? 0 : inside ? 0.6 : 0.95, near, dt, inside ? 1 : s0 > 0 ? 0.97 : 1);
    const v = me ? Math.hypot(me.move.vel.x, me.move.vel.y, me.move.vel.z) : 0, fall = me?.alive && m?.stage === 'fall', glide = me?.alive && m?.stage === 'glide';
    this.wind.set(fall ? 0.35 + 0.65 * Math.min(1, v / DROP.dive) : glide ? 0.14 + 0.02 * v : 0, cam, dt, fall ? 0.82 + 0.4 * Math.min(1, v / DROP.dive) : 0.75);
    this.sail.set(glide ? 0.34 : 0, cam, dt, 0.9 + 0.012 * v);
    // the wall hums where one stands close to it
    const z = r.ring.now, dx = cam.x - z.x, dz = cam.z - z.z, d = Math.hypot(dx, dz) || 1, off = Math.abs(d - z.r);
    this.edge.set(r.ring.step >= 0 && z.r > 1 && off < 90 ? 0.75 : 0, { x: z.x + (dx / d) * z.r, y: cam.y, z: z.z + (dz / d) * z.r }, dt, r.ring.closing ? 1.08 : 1);
    // outside: a line under the compass says so as long as it lasts (ui/hud.ts), here the warning tone at the first moment
    const o = this.outside();
    if (o && !this.wasOut) audio.play2d('ring_warn', 0.5, 0.8, 'ui');
    this.wasOut = o ? 3 : Math.max(0, this.wasOut - dt);
    const n = r.left();
    if (n !== this.left) {
      for (const k of [25, 10, 5, 3, 2]) if (this.left > k && n <= k && me?.alive) this.hud.callout(k === 2 ? 'One against one' : `${n} left`, k === 2 ? 'Only one of you leaves this place' : '', FRIEND);
      this.left = n;
    }
  }

  /** From outside while in the air. Returns how much wider the picture is. */
  camera(dt: number, cam: FreeCamera, yaw: number, pitch: number): number {
    const me = this.me!, r = this.mine!, s = this.s;
    let p = s.renderPos(me.id, { x: 0, y: 0, z: 0 });
    const plane = r.stage === 'plane', fall = r.stage === 'fall';
    if (plane) p = this.view3d.at;
    const dist = plane ? 31 : fall ? 4.4 + 1.2 * r.dive : 11.2, lift = plane ? 3.4 : fall ? 0.9 : 3.1;
    if (this.fresh) (this.dist = dist), (this.lift = lift), (this.fresh = false);
    this.dist += (dist - this.dist) * soft(dt, plane ? 3 : 2.4);
    this.lift += (lift - this.lift) * soft(dt, 2.4);
    this.bank += ((plane ? 0 : r.bank) - this.bank) * soft(dt, 3);
    const down = Math.max(plane ? -0.35 : -1.2, Math.min(1.35, pitch)), dir = new Vector3(Math.sin(yaw) * Math.cos(down), -Math.sin(down), Math.cos(yaw) * Math.cos(down)), from = new Vector3(p.x, p.y + this.lift, p.z);
    let far = this.dist;
    if (!plane) {
      const hit = s.world.raycast(from, dir.scale(-1), far + 0.3, 1 | 2);
      if (hit) far = Math.max(0.8, hit.t - 0.3);
    }
    const v = Math.hypot(me.move.vel.x, me.move.vel.y, me.move.vel.z), k = this.shake * (fall ? Math.min(1, v / DROP.dive) : 0);
    this.look3 += dt;
    this.shaken = Math.max(0, this.shaken - dt * 1.5);
    const jolt = this.shaken ** 2 * 0.06 * this.shake;
    cam.position.set(from.x - dir.x * far, from.y - dir.y * far - this.shaken ** 2 * 0.5, from.z - dir.z * far);
    const t = s.world.terrain;
    if (t) cam.position.y = Math.max(cam.position.y, t.heightAt(cam.position.x, cam.position.z) + 0.5);
    cam.rotation.set(down + k * 0.0045 * Math.sin(this.look3 * 31) + jolt * Math.sin(this.look3 * 40), yaw + k * 0.004 * Math.sin(this.look3 * 27 + 1), -this.bank * 0.05 * this.shake + k * 0.003 * Math.sin(this.look3 * 23));
    this.at.copyFrom(cam.position);
    return plane ? 1 : 1 + 0.14 * (fall ? Math.min(1, v / DROP.dive) : 0.25);
  }
  private fresh = true;
  private look3 = 0;
  /** On a screen one touches the prompt has no room for what a thing is good for: it stands under its name. */
  words = false;
  /** How much the picture may move by itself (settings). */
  shake = 1;

  /** Feet on the ground: from outside back into the eyes, quickly and without a jump. */
  settle(dt: number, cam: FreeCamera): void {
    if (this.inward <= 0) return;
    this.inward -= dt;
    const k = 1 - Math.max(0, this.inward) / 0.38, e = 1 - (1 - k) ** 3;
    Vector3.LerpToRef(this.at, cam.position, e, cam.position);
  }

  // ------------------------------------------------------------------ out of it
  /** Seconds since one was out. */
  get outFor(): number {
    return this.out;
  }
  /** Whoever one looks over the shoulder of: the one who did it, then whoever is still there. */
  watched(dt: number, next: boolean, killer: string | null): PlayerState | null {
    this.out += dt;
    if (this.out < 3.6 && !next) return null;
    if (this.out < 0.9) return null;
    this.out = Math.max(this.out, 3.6);
    const all = [...this.s.players.values()].filter((p) => p.alive && !this.r.aloft(p.id));
    if (!all.length) return null;
    const cur = all.findIndex((p) => p.id === this.who);
    if (cur < 0) this.who = (all.find((p) => p.id === killer) ?? all.sort((a, b) => b.stats.kills - a.stats.kills)[0]!).id;
    else if (next) this.who = all[(cur + 1) % all.length]!.id;
    const p = this.s.players.get(this.who!)!;
    this.r.eye = p.move.pos;
    return p;
  }
  get place(): number {
    return this.mine?.place ?? 0;
  }
  /** Does not want to watch: the rest is settled at once. */
  leave(): void {
    if (!this.me?.alive) this.r.settle();
  }

  // ------------------------------------------------------------------ marks
  circles(): Circles {
    const z = this.r.ring, f = this.r.flight, t = this.r.flown();
    return {
      now: z.step >= 0 ? z.now : null,
      next: z.step >= 0 && z.step < RINGS.length ? z.next : null,
      way: t < f.shut + 300 ? { a: { x: f.from.x + f.dir.x * f.open, z: f.from.z + f.dir.z * f.open }, b: { x: f.from.x + f.dir.x * f.shut, z: f.from.z + f.dir.z * f.shut }, at: this.r.planeAt(), yaw: f.yaw } : null,
      crates: this.r.crates.filter((c) => this.s.time >= c.t0 && this.r.sinceDown(c) < 150).map((c) => ({ x: c.at.x, z: c.at.z })),
    };
  }

  marks(project: Project, eye: Vector3): Marks {
    const tags: WorldTag[] = [], blips: MinimapBlip[] = [], marks: CompassMark[] = [], me = this.me, z = this.r.ring;
    for (const c of this.circles().crates) {
      blips.push({ x: c.x, z: c.z, kind: 'obj', label: '▼', color: '#ffd15a' });
      if (me?.alive) marks.push({ dir: Math.atan2(c.x - me.move.pos.x, c.z - me.move.pos.z), color: '#ffd15a' });
    }
    // which way to the safe place, for whoever is not in it
    if (me?.alive && z.step >= 0 && z.step < RINGS.length && this.mine?.stage !== 'plane') {
      const by = this.r.outside(me.move.pos, z.next);
      if (by > 0) marks.push({ dir: Math.atan2(z.next.x - me.move.pos.x, z.next.z - me.move.pos.z), color: '#ffffff', label: `${Math.round(by)} m` });
    }
    const i = this.aimedAt;
    if (i && this.r.items.has(i.id)) {
      const sp = project(new Vector3(i.pos.x, i.pos.y + (i.what.k === 'pack' ? 0.62 : 0.3), i.pos.z));
      if (sp) tags.push({ key: 'thing', x: sp.x, y: sp.y, text: lootName(i, gearName), icon: lootIcon(i.what), sub: this.words ? lootNote(i) : undefined, cls: `loot r${i.rarity}` });
    }
    // what else lies within a few steps: a sign without words
    if (me?.alive && this.mine?.stage === 'down') {
      for (const o of this.r.near(me.move.pos, 7, this.around)) {
        if (o === i || Math.abs(o.pos.y - me.move.pos.y) > 2 || !this.r.wants(me, o) || vdist2d(o.pos, me.move.pos) < 0.2) continue;
        const sp = project(new Vector3(o.pos.x, o.pos.y + 0.26, o.pos.z));
        if (sp && tags.length < 9) tags.push({ key: `th${o.id}`, x: sp.x, y: sp.y, text: '', icon: lootIcon(o.what), cls: `loot far r${o.rarity}` });
      }
    }
    void eye;
    return { tags, blips, marks };
  }
  private readonly around: LootItem[] = [];

  dispose(): void {
    for (const d of [this.plane, this.wind, this.sail, this.edge]) d.stop(0.4);
    this.view3d.empty();
  }
}
