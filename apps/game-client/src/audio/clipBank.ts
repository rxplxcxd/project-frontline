/** Cuts a file of many recordings (tools/audio/*.py) into its clips. */
import { getBytes } from '../core/files';

export type Clips = Record<string, [start: number, dur: number][]>;

/** The bank cut into its clips, each a buffer of its own. */
export async function loadClips(ctx: AudioContext, url: string, rate: number, clips: Clips): Promise<Map<string, AudioBuffer[]>> {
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
  for (const [key, list] of Object.entries(clips)) {
    out.set(key, list.map(([from, dur]) => {
      const a = Math.round(from * b.sampleRate) + skew, len = Math.max(1, Math.min(x.length - a, Math.round(dur * b.sampleRate)));
      const c = ctx.createBuffer(1, len, b.sampleRate);
      c.copyToChannel(x.slice(a, a + len) as Float32Array<ArrayBuffer>, 0);
      return c;
    }));
  }
  return out;
}
