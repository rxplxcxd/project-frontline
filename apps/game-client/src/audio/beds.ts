/**
 * The bed of sound of a place: sea, wind, rain, birds, the machines of a hall. Every layer is a loop cut from recordings (tools/audio/beds.py;
 * public/audio/beds/SOURCE.md) with a rule how loud it is where the player stands. A map only loads the layers it uses. Until a layer is there,
 * or if it cannot be had, the synthesised loop named beside it plays.
 */
import BANK from '../content/bedSounds.json';
import { getBytes } from '../core/files';
import type { Clips } from './clipBank';

/** What of a place matters for its sounds. */
export interface Place {
  /** A roof over the head. */
  covered: boolean;
  /** Within walls. */
  indoor: boolean;
  /** Metres above the ground most of the map lies on. */
  height: number;
  /** Metres to the nearest sea or lake. */
  shore: number;
}

export interface Layer {
  bed: string;
  /** Synthesised loop that stands in for it. */
  standIn: string | null;
  /** Heard within the walls as it is: rain on the roof, a machine. Everything else is dulled by them. */
  inside?: boolean;
  vol: (p: Place) => number;
}

export interface Weather {
  rain: number;
  wind: number;
  waves: number;
  night: boolean;
  dawn: boolean;
}

const clamp = (v: number): number => Math.max(0, Math.min(1, v));

export type Surroundings = 'sea' | 'land' | 'island' | 'hall' | 'shore' | 'town' | 'snow' | 'desert' | 'heights';

/** The layers of a map in a weather. */
export function layersOf(env: Surroundings, w: Weather): Layer[] {
  const out: Layer[] = [], high = (p: Place) => clamp(p.height / 30), add = (l: Layer) => out.push(l);
  if (env === 'hall') {
    add({ bed: 'room', standIn: 'hum', inside: true, vol: () => 0.16 });
    add({ bed: 'wind', standIn: 'wind', vol: () => 0.1 });
    return out;
  }
  // the wind is stronger the higher one stands, and does not blow within walls
  add(w.wind > 0.7 ? { bed: 'storm', standIn: 'wind', vol: (p) => 0.2 + 0.3 * w.wind + 0.15 * high(p) } : { bed: 'wind', standIn: 'wind', vol: (p) => 0.1 + 0.3 * w.wind + 0.18 * high(p) });
  if (w.rain > 0.05) {
    add({ bed: 'rain', standIn: 'rain', vol: (p) => w.rain ** 0.6 * (p.covered ? 0.3 : 0.6) });
    // on the roof over one's head
    add({ bed: 'roof', standIn: null, inside: true, vol: (p) => (p.covered ? w.rain ** 0.6 * (p.indoor ? 0.3 : 0.42) : 0) });
  }
  if (env === 'sea') add({ bed: w.waves > 0.6 ? 'sea_rough' : 'sea', standIn: 'sea', vol: (p) => (0.3 + 0.25 * w.waves) * (1 - 0.45 * high(p)) });
  if (env === 'island') {
    add({ bed: 'surf', standIn: 'sea', vol: (p) => 0.62 * (0.12 + 0.88 * clamp(1 - p.shore / 140) ** 1.6) });
    add({ bed: 'leaves', standIn: null, vol: (p) => (0.12 + 0.3 * w.wind) * clamp((p.shore - 20) / 90) });
    if (!w.night) add({ bed: 'birds', standIn: null, vol: (p) => 0.4 * clamp((p.shore - 12) / 60) * (1 - 0.6 * high(p)) });
    else add({ bed: 'crickets', standIn: null, vol: (p) => 0.2 * clamp((p.shore - 8) / 40) });
  }
  if (env === 'shore') {
    // the reef a long way out, and the lagoon under the jetties
    add({ bed: w.waves > 0.6 ? 'sea_rough' : 'surf', standIn: 'sea', vol: (p) => 0.16 + 0.34 * w.waves * (1 - 0.4 * high(p)) });
    add({ bed: 'sea', standIn: null, vol: (p) => 0.26 * (1 - clamp((p.height - 1) / 9)) });
    add({ bed: 'leaves', standIn: null, vol: () => 0.1 + 0.26 * w.wind });
    if (!w.night && w.rain < 0.1) {
      add({ bed: 'cicadas', standIn: null, vol: (p) => 0.05 + 0.13 * clamp((p.shore - 6) / 24) });
      add({ bed: 'birds', standIn: null, vol: (p) => 0.05 + 0.14 * clamp((p.shore - 6) / 24) });
    } else if (w.rain < 0.5) add({ bed: 'jungle', standIn: null, vol: (p) => 0.08 + 0.16 * clamp((p.shore - 6) / 24) });
  }
  if (env === 'town') {
    add({ bed: 'yard', standIn: 'yard', vol: () => 0.3 });
    if (w.night) add({ bed: 'crickets', standIn: null, vol: () => 0.06 });
  }
  // nothing but wind, and something that chirps once the ground cools
  if (env === 'desert' && w.night) add({ bed: 'crickets', standIn: null, vol: () => 0.07 });
  // the town far below: a hum that comes up over the edge, less of it behind walls
  if (env === 'heights') add({ bed: 'yard', standIn: 'yard', vol: () => (w.rain > 0.3 ? 0.1 : 0.17) });
  if (env === 'land') {
    add({ bed: 'yard', standIn: 'yard', vol: () => 0.3 });
    if (w.dawn) add({ bed: 'birds', standIn: null, vol: () => 0.26 });
    else if (w.night) add({ bed: 'crickets', standIn: null, vol: () => 0.1 });
  }
  add({ bed: 'room', standIn: 'hum', inside: true, vol: (p) => (p.height < -1 ? 0.24 : p.indoor ? 0.15 : 0) });
  return out;
}

/** Loops of the file: where each begins and how long it lasts (s). What lies before and after is the loop itself, so a decoder may move it. */
const LOOPS = (BANK as unknown as { loops: Record<string, [start: number, dur: number]> }).loops;

/** Single sounds from far off, strewn over the bed: gulls, a hull that creaks, thunder. In a file of their own. */
export const FAR_CLIPS = (BANK as unknown as { clips: Clips }).clips;

interface Stage {
  readonly ctx: AudioContext | null;
  readonly sampleBase: string;
  loop(key: string): AudioBuffer | null;
}

interface Running {
  layer: Layer;
  src: AudioBufferSourceNode | null;
  gain: GainNode;
  now: number;
}

export class Beds {
  private running: Running[] = [];
  private readonly files = new Map<string, AudioBuffer>();
  private turn = 0;
  /** Rate the files are decoded at (0: the device's own): phones save memory with a lower one. */
  rate = 0;

  constructor(private readonly o: Stage, private readonly outside: () => AudioNode, private readonly within: () => AudioNode) {}

  /** How loud each layer is meant to be right now, and whether its recording plays (read by the tests). */
  get state(): Record<string, { vol: number; recorded: boolean }> {
    return Object.fromEntries(this.running.map((r) => [r.layer.bed, { vol: r.now, recorded: r.src?.buffer === this.files.get(r.layer.bed) && !!r.src }]));
  }

  start(layers: Layer[]): void {
    const ctx = this.o.ctx;
    this.stop();
    if (!ctx) return;
    const turn = ++this.turn;
    delete document.documentElement.dataset.beds;
    // what the last place had and this one has not is given back
    for (const k of [...this.files.keys()]) if (!layers.some((l) => l.bed === k)) this.files.delete(k);
    for (const layer of layers) {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(layer.inside ? this.within() : this.outside());
      const r: Running = { layer, src: null, gain, now: 0 };
      this.running.push(r);
      const there = this.files.get(layer.bed), stand = there ? null : layer.standIn && this.o.loop(layer.standIn);
      if (there) this.play(r, there);
      else if (stand) this.play(r, stand);
    }
    void this.fetch(turn);
  }

  /** One after the other: nothing of this is urgent, and a match is just beginning. */
  private async fetch(turn: number): Promise<void> {
    let bad = 0;
    for (const r of [...this.running]) {
      const ctx = this.o.ctx, bed = r.layer.bed;
      if (!ctx || turn !== this.turn) return;
      if (this.files.has(bed) || !LOOPS[bed]) continue;
      try {
        const data = (await getBytes(`${this.o.sampleBase}audio/beds/${bed}.mp3`)).buffer;
        let b: AudioBuffer | null = null;
        if (this.rate)
          try {
            b = await new OfflineAudioContext(2, 1, this.rate).decodeAudioData(data.slice(0));
          } catch {
            /* a browser that cannot do that decodes at its own rate */
          }
        b ??= await ctx.decodeAudioData(data);
        if (turn !== this.turn) return;
        this.files.set(bed, b);
        this.play(r, b);
      } catch (e) {
        bad++;
        console.warn(`bed of sound "${bed}" unavailable:`, e);
      }
    }
    if (turn === this.turn) document.documentElement.dataset.beds = bad ? 'failed' : String(this.running.length);
  }

  private play(r: Running, b: AudioBuffer): void {
    const ctx = this.o.ctx!, src = ctx.createBufferSource(), t = ctx.currentTime, at = b === this.files.get(r.layer.bed) ? LOOPS[r.layer.bed] : null;
    src.buffer = b;
    src.loop = true;
    if (at) [src.loopStart, src.loopEnd] = [at[0], at[0] + at[1]];
    const old = r.src, was = r.gain;
    if (old) {
      // the recording takes over from its stand-in without a jump
      r.gain = ctx.createGain();
      r.gain.gain.value = 0;
      r.gain.connect(r.layer.inside ? this.within() : this.outside());
      r.gain.gain.setTargetAtTime(r.now, t, 0.8);
      was.gain.setTargetAtTime(0, t, 0.6);
      old.stop(t + 4);
      old.onended = () => was.disconnect();
    }
    r.src = src;
    src.connect(r.gain);
    // not every match begins with the same wave
    src.start(t, at ? at[0] + Math.random() * at[1] : 0);
  }

  update(p: Place): void {
    const ctx = this.o.ctx;
    if (!ctx) return;
    for (const r of this.running) {
      const v = clamp(r.layer.vol(p));
      if (Math.abs(v - r.now) < 0.004) continue;
      r.now = v;
      r.gain.gain.setTargetAtTime(v, ctx.currentTime, 0.45);
    }
  }

  stop(): void {
    this.turn++;
    const ctx = this.o.ctx;
    if (ctx)
      for (const r of this.running) {
        r.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
        const g = r.gain;
        if (r.src) (r.src.onended = () => g.disconnect()), r.src.stop(ctx.currentTime + 2);
        else g.disconnect();
      }
    this.running = [];
  }
}
