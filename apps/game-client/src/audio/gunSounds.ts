/**
 * The sounds of the weapons, cut and layered from recordings of real ones into one file (tools/audio/guns.py; public/audio/guns/SOURCE.md).
 * Every clip takes the place of the synthesised stand-in with the same name in the bank of the audio engine: `shot_kv7`, `far_kv7`,
 * `sup_kv7`, `magin_kv7` ... Until the file is there, or if it cannot be had, the stand-ins play.
 */
import BANK from '../content/gunSounds.json';
import { getBytes } from '../core/files';

type Clips = Record<string, [start: number, dur: number][]>;
export const GUN_CLIPS = (BANK as unknown as { clips: Clips }).clips;

/** The bank cut into its clips, each a buffer of its own. */
export async function loadGuns(ctx: AudioContext, url: string, rate: number): Promise<Map<string, AudioBuffer[]>> {
  const data = (await getBytes(url)).buffer;
  let b: AudioBuffer | null = null;
  if (rate)
    try {
      b = await new OfflineAudioContext(1, 1, rate).decodeAudioData(data.slice(0));
    } catch {
      /* a browser that cannot do that decodes at its own rate */
    }
  b ??= await ctx.decodeAudioData(data);
  // the file starts with a click: it tells how far this decoder moved everything
  const x = b.getChannelData(0), n = Math.min(x.length, Math.round(b.sampleRate * 0.09));
  let skew = 0;
  for (let i = 1; i < n; i++) if (Math.abs(x[i]!) > Math.abs(x[skew]!)) skew = i;
  const out = new Map<string, AudioBuffer[]>();
  for (const [key, list] of Object.entries(GUN_CLIPS)) {
    out.set(key, list.map(([from, dur]) => {
      const a = Math.round(from * b.sampleRate) + skew, len = Math.max(1, Math.min(x.length - a, Math.round(dur * b.sampleRate)));
      const c = ctx.createBuffer(1, len, b.sampleRate);
      c.copyToChannel(x.slice(a, a + len) as Float32Array<ArrayBuffer>, 0);
      return c;
    }));
  }
  return out;
}

/** How much of the near and of the far recording one hears at a distance (m): the crack dies away first, the rumble stays. */
export function nearFar(dist: number, from = 28, to = 95): [near: number, far: number] {
  const k = Math.max(0, Math.min(1, (dist - from) / (to - from)));
  return [Math.cos((k * Math.PI) / 2), Math.sin((k * Math.PI) / 2)];
}
