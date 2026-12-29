/**
 * The sounds of the world: bullets striking, things breaking and coming down, blasts, fire. Layered
 * from CC0 recordings into one file (tools/audio/bank.py; public/audio/world/SOURCE.md). Until that
 * file is decoded, or if it cannot be had, synthesised stand-ins play.
 *
 * A single blast can break forty things at once. So everything is only noted down first, and
 * `update` plays what one would really hear of it: the loudest at the listener's place, not twice
 * the same at once, within a fixed number of voices.
 */
import BANK from '../content/worldSounds.json';
import { getBytes } from '../core/files';

type Vec = { x: number; y: number; z: number };

/** What something is made of, as far as the ear can tell. */
export type SoundFamily = 'glass' | 'ceramic' | 'wood' | 'tree' | 'plaster' | 'stone' | 'metal' | 'plastic' | 'soft' | 'wire' | 'rope';

export interface Emit {
  vol?: number;
  /** Distance (m) up to which it is at full volume; from there it falls off with 1/distance. */
  ref?: number;
  rate?: number;
  maxDist?: number;
  /** Part of the buffer, seconds. */
  from?: number;
  dur?: number;
  loop?: boolean;
  /** How much it matters to be heard among many (1; the steps and shots of others more). */
  weight?: number;
}

export interface Voice {
  gain: GainNode;
  /** Context time at which it is over. */
  end: number;
  move(p: Vec): void;
  /** The way it takes to the ear, asked for again: one of the two has moved, or a wall is gone. */
  again(): void;
  /** How fast it plays: a motor that speeds up. */
  pace(rate: number): void;
  stop(fade?: number): void;
}

/** What the sounds of the world need from the audio engine. */
export interface Stage3d {
  readonly ctx: AudioContext | null;
  readonly ear: Vec;
  emit(b: AudioBuffer, pos: Vec, o?: Emit): Voice | null;
  play3d(key: string, pos: Vec, o?: { vol?: number; ref?: number; rate?: number; maxDist?: number }): void;
  flat(b: AudioBuffer, vol: number, rate: number, from: number, dur: number): void;
}

type Clips = Record<string, [start: number, dur: number][]>;
const CLIPS = (BANK as unknown as { clips: Clips }).clips;

/** What happens to it: it breaks, bits of it land, or it comes down whole. */
export type SoundHow = 'break' | 'bits' | 'drop';

/** Clips of a family: small, middle, large breaking; bits landing; a whole thing coming down. */
const OF: Record<SoundFamily, [string, string, string, string, string]> = {
  glass: ['glass_s', 'glass_m', 'glass_l', 'glass_fall', 'glass_s'],
  ceramic: ['ceramic_s', 'ceramic_m', 'ceramic_m', 'ceramic_s', 'ceramic_s'],
  wood: ['wood_s', 'wood_m', 'wood_l', 'wood_fall', 'wood_drop'],
  tree: ['tree_break', 'tree_break', 'tree_break', 'wood_fall', 'tree_land'],
  plaster: ['plaster_s', 'plaster_m', 'plaster_l', 'plaster_s', 'plaster_m'],
  stone: ['stone_s', 'stone_m', 'stone_l', 'stone_fall', 'stone_drop'],
  metal: ['metal_s', 'metal_m', 'metal_l', 'metal_fall', 'metal_drop'],
  plastic: ['plastic_s', 'plastic_m', 'plastic_m', 'plastic_fall', 'plastic_drop'],
  soft: ['soft_m', 'soft_m', 'soft_m', 'soft_m', 'soft_m'],
  wire: ['wire_m', 'wire_m', 'wire_m', 'wire_m', 'wire_m'],
  rope: ['rope_l', 'rope_l', 'rope_l', 'rope_l', 'rope_l'],
};

/** Which clip belongs to something of a family and a size (0 a bottle, 1 a wall). */
export function clipFor(f: SoundFamily, size: number, how: SoundHow = 'break'): string {
  const o = OF[f];
  return how === 'bits' ? o[3] : how === 'drop' ? o[4] : size < 0.25 ? o[0] : size < 0.62 ? o[1] : o[2];
}

/** How a blast sounds at a distance (m); `size` 1 is a hand grenade. */
export function blastFor(size: number, dist: number): string {
  return dist > 46 * Math.sqrt(size) ? 'blast_far' : size > 1.45 ? 'blast_l' : 'blast';
}

/** Synthesised sound to play as long as the recordings are not there. */
function standIn(clip: string): string {
  if (clip === 'blast_far') return 'frag_far';
  if (clip.startsWith('blast')) return 'frag';
  if (clip === 'hit_water') return 'imp_water';
  return /metal|sheet|wire|ricochet/.test(clip) ? 'imp_metal' : 'imp_soft';
}

interface Wish extends Emit {
  clip: string;
  at: Vec;
  /** How loud it arrives, and from how far. */
  loud: number;
  far: number;
  /** Only one of a group within `GAP`. */
  group: string;
}

/** Shortest time between two sounds of one group (s), and new sounds in one frame. */
const GAP = 0.05;
const PER_FRAME = 4;
/** Quieter than this at the listener is not played at all. */
const HUSH = 0.012;

export class WorldSounds {
  private bank: AudioBuffer | null = null;
  /** What the decoder put in front of the first sound (s). */
  private skew = 0;
  private loading = false;
  private wishes: Wish[] = [];
  private voices: { v: Voice; loud: number }[] = [];
  private last = new Map<string, number>();
  private fires = new Map<object, { v: Voice; seen: boolean; asked: number }>();
  /** Voices at once; phones get fewer. */
  most = 16;
  /** Rate the file is decoded at (0: the device's own): phones save memory with a lower one. */
  rate = 0;
  /** How often each clip was played (read by the tests). */
  readonly played = new Map<string, number>();

  constructor(private readonly o: Stage3d) {}

  get ready(): boolean {
    return !!this.bank;
  }

  async load(url: string): Promise<void> {
    const ctx = this.o.ctx;
    if (!ctx || this.loading || this.bank) return;
    this.loading = true;
    try {
      const data = (await getBytes(url)).buffer;
      let b: AudioBuffer | null = null;
      if (this.rate)
        try {
          b = await new OfflineAudioContext(1, 1, this.rate).decodeAudioData(data.slice(0));
        } catch {
          /* a browser that cannot do that decodes at its own rate */
        }
      b ??= await ctx.decodeAudioData(data);
      // the file starts with a click: it tells how far this decoder moved everything
      const x = b.getChannelData(0), n = Math.min(x.length, Math.round(b.sampleRate * 0.09));
      let at = 0;
      for (let i = 1; i < n; i++) if (Math.abs(x[i]!) > Math.abs(x[at]!)) at = i;
      this.skew = at / b.sampleRate;
      this.bank = b;
      document.documentElement.dataset.worldSounds = String(Object.values(CLIPS).reduce((s, c) => s + c.length, 0));
    } catch (e) {
      console.warn('world sounds unavailable, synthesised ones play instead:', e);
      document.documentElement.dataset.worldSounds = 'failed';
    }
    this.loading = false;
  }

  private wish(clip: string, at: Vec, group: string, o: Emit): void {
    const e = this.o.ear, d = Math.hypot(at.x - e.x, at.y - e.y, at.z - e.z), ref = o.ref ?? 4;
    if (d > (o.maxDist ?? 400)) return;
    const loud = ((o.vol ?? 1) * ref) / Math.max(ref, d);
    if (loud > HUSH) this.wishes.push({ ...o, clip, at: { x: at.x, y: at.y, z: at.z }, loud, far: d, group });
  }

  /** A sound of one's own body or hands; false if there is no recording of it (yet). */
  inner(clip: string, vol: number, rate = 1): boolean {
    const list = CLIPS[clip];
    if (!this.bank || !list) return false;
    const [from, dur] = list[Math.floor(Math.random() * list.length)]!;
    this.played.set(clip, (this.played.get(clip) ?? 0) + 1);
    this.o.flat(this.bank, vol, rate, from + this.skew, dur);
    return true;
  }

  /** What somebody else does with hands and body. `who`: each of them is heard. */
  other(key: string, who: string, at: Vec, vol: number, rate: number, maxDist: number): void {
    if (this.bank && CLIPS[`own_${key}`]) this.wish(`own_${key}`, at, `body ${who} ${key}`, { vol, rate, ref: 1.6, maxDist });
  }

  /** A bullet strikes. `flat` 0..1: how flat it came in (1 = along the surface). */
  strike(surface: string, at: Vec, cal: number, flat: number): void {
    const k = Math.min(1.3, 0.75 + cal * 0.25);
    this.wish(`hit_${surface}`, at, 'hit', { vol: 0.8 * k, ref: 3, rate: 1.06 - 0.06 * cal, maxDist: 90 });
    if (flat > 0.55 && Math.random() < 0.55 && (surface === 'stone' || surface === 'metal' || surface === 'sheet')) this.wish('ricochet', at, 'ricochet', { vol: 0.75, ref: 4, rate: 0.9 + Math.random() * 0.25, maxDist: 80 });
  }

  /** Something breaks or comes down. `size` 0 (a bottle) to 1 (a wall). */
  crash(f: SoundFamily, at: Vec, size: number, how: SoundHow = 'break'): void {
    const s = Math.max(0, Math.min(1, size)), clip = clipFor(f, s, how), bits = how === 'bits';
    // a tree always fills the whole neighbourhood
    const big = f === 'tree' ? 1 : s;
    this.wish(clip, at, clip, { vol: bits ? 0.22 + s * 0.6 : how === 'drop' ? 0.5 + big * 0.5 : 0.7 + big * 0.7, ref: bits ? 2 + s * 3 : 3 + big * 8, rate: 1.07 - 0.13 * s, maxDist: 50 + big * 250 });
  }

  /** Something blows up. `size` 1 is a hand grenade; close by it is a little louder than one's own rifle. */
  blast(at: Vec, size: number): void {
    const e = this.o.ear, d = Math.hypot(at.x - e.x, at.y - e.y, at.z - e.z), clip = blastFor(size, d);
    this.wish(clip, at, 'blast', { vol: 1.9 + size * 0.35, ref: 11 * size, rate: size < 1 ? 1.08 : 1, maxDist: 650 * size });
    // further off one hears the front and the roll behind it
    if (clip !== 'blast_far' && d > 22 * size) this.wish('blast_far', at, 'blast_far', { vol: 0.9, ref: 14 * size, maxDist: 650 * size });
  }

  /** A fire burns on at a place; to be told every frame while it does. */
  burn(id: object, at: Vec, power: number): void {
    if (!this.bank || power <= 0.02) return;
    let f = this.fires.get(id);
    if (!f) {
      const [from, dur] = CLIPS.fire![0]!, v = this.o.emit(this.bank, at, { vol: 0, ref: 3.5, from: from + this.skew + 0.01, dur: dur - 0.02, loop: true, maxDist: 70 });
      if (!v) return;
      this.fires.set(id, (f = { v, seen: true, asked: this.o.ctx!.currentTime }));
    }
    f.seen = true;
    f.v.move(at);
    if (this.o.ctx!.currentTime - f.asked > 0.3) (f.asked = this.o.ctx!.currentTime), f.v.again();
    f.v.gain.gain.setTargetAtTime(Math.min(1.4, power * 1.3), this.o.ctx!.currentTime, 0.25);
  }

  /** Plays what was asked for in this frame. */
  update(): void {
    const ctx = this.o.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const [id, f] of this.fires) {
      if (f.seen) f.seen = false;
      else {
        f.v.stop(0.4);
        this.fires.delete(id);
      }
    }
    if (!this.wishes.length) return;
    this.voices = this.voices.filter((x) => x.v.end > now);
    this.wishes.sort((a, b) => b.loud - a.loud || a.far - b.far);
    let n = 0;
    for (const w of this.wishes) {
      const big = w.group.startsWith('blast');
      if (n >= PER_FRAME && !big) continue;
      if (now - (this.last.get(w.group) ?? -1) < GAP) continue;
      this.last.set(w.group, now);
      n++;
      this.played.set(w.clip, (this.played.get(w.clip) ?? 0) + 1);
      const list = CLIPS[w.clip];
      if (!this.bank || !list) {
        this.o.play3d(standIn(w.clip), w.at, { vol: w.vol! * 0.7, ref: w.ref!, maxDist: w.maxDist! });
        continue;
      }
      if (this.voices.length >= this.most) {
        const q = this.voices.reduce((a, b) => (b.loud < a.loud ? b : a));
        if (q.loud > w.loud) continue;
        q.v.stop(0.05);
        this.voices.splice(this.voices.indexOf(q), 1);
      }
      const [from, dur] = list[Math.floor(Math.random() * list.length)]!;
      const v = this.o.emit(this.bank, w.at, { ...w, from: from + this.skew, dur });
      if (v) this.voices.push({ v, loud: w.loud });
    }
    this.wishes.length = 0;
  }

  /** The match is over: everything falls silent. */
  clear(): void {
    this.wishes.length = 0;
    for (const f of this.fires.values()) f.v.stop(0.3);
    this.fires.clear();
    for (const x of this.voices) x.v.stop(0.3);
    this.voices.length = 0;
  }
}
