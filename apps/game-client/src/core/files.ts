/**
 * Files of the game, fetched with the patience a phone network needs: a line that gives nothing for
 * a while is dropped and tried again, so that nothing waits for ever.
 */
export interface FileOptions {
  tries?: number;
  /** Milliseconds without a single byte after which a try counts as failed. */
  quiet?: number;
  signal?: AbortSignal;
}

/** A file that did not arrive. */
export class FileLost extends Error {
  constructor(
    readonly url: string,
    why: string,
    /** The server said no: asking again would change nothing. */
    readonly final: boolean,
  ) {
    super(`${url.split('?')[0]}: ${why}`);
    this.name = 'FileLost';
  }
}

/** The moment anything last came in over the line (performance.now()). */
export const line = { heard: 0 };

/** Milliseconds before the second, third … try. A phone that changes from WLAN to mobile data is without a line for some seconds. */
const PAUSES = [500, 1500, 4000];

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((ok) => {
    const t = setTimeout(done, ms);
    function done(): void {
      clearTimeout(t);
      signal?.removeEventListener('abort', done);
      ok();
    }
    signal?.addEventListener('abort', done);
  });

const page = typeof document === 'undefined' ? null : document;
const gone = (): boolean => !!page?.hidden || (typeof navigator !== 'undefined' && navigator.onLine === false);
/** When the app last was in the background, or the device without any network. */
let lastGone = -1;
if (page) {
  const note = () => (lastGone = performance.now());
  page.addEventListener('visibilitychange', note);
  for (const e of ['online', 'offline']) addEventListener(e, note);
}
const away = (since: number): boolean => gone() || lastGone >= since;

/** Waits, a minute at most, until the app can be seen and the device has a network again. */
async function online(signal?: AbortSignal): Promise<void> {
  for (const end = performance.now() + 60000; gone() && !signal?.aborted && performance.now() < end; ) await wait(250, signal);
}

/** A part of the program that is loaded when it is needed. */
export async function getCode<T>(ask: () => Promise<T>): Promise<T> {
  for (let n = 0; ; n++) {
    try {
      return await ask();
    } catch (e) {
      if (n >= PAUSES.length) throw new FileLost('program', e instanceof Error ? e.message : String(e), false);
      await wait(PAUSES[n]!);
      await online();
    }
  }
}

export async function getFile(url: string, o: FileOptions = {}): Promise<Blob> {
  const tries = o.tries ?? 4, quiet = o.quiet ?? 20000;
  let free = 12;
  for (let n = 1; ; n++) {
    const from0 = performance.now();
    const once = new AbortController(), stop = () => once.abort(o.signal!.reason);
    let timer = 0 as unknown as ReturnType<typeof setTimeout>, final = false;
    const alive = () => {
      line.heard = performance.now();
      clearTimeout(timer);
      timer = setTimeout(() => once.abort(new Error(`no answer for ${Math.round(quiet / 1000)} s`)), quiet);
    };
    o.signal?.addEventListener('abort', stop);
    try {
      o.signal?.throwIfAborted();
      alive();
      const r = await fetch(url, { signal: once.signal });
      if (!r.ok) {
        final = r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429;
        throw new Error(`${r.status} ${r.statusText}`.trim());
      }
      const parts: BlobPart[] = [], from = r.body?.getReader();
      if (!from) return await r.blob();
      for (;;) {
        const { done, value } = await from.read();
        if (done) break;
        alive();
        parts.push(value as Uint8Array<ArrayBuffer>);
      }
      return new Blob(parts, { type: r.headers.get('content-type') ?? '' });
    } catch (e) {
      o.signal?.throwIfAborted();
      const why: unknown = once.signal.aborted ? once.signal.reason : e;
      // nobody could have got through then: that was no try
      if (!final && free > 0 && away(from0)) n--, free--;
      else if (n >= tries || final) throw new FileLost(url, why instanceof Error ? why.message : String(why), final);
    } finally {
      clearTimeout(timer);
      o.signal?.removeEventListener('abort', stop);
    }
    await wait(PAUSES[Math.min(Math.max(n, 1), PAUSES.length) - 1]!, o.signal);
    await online(o.signal);
  }
}

/** The bytes of a file. */
export async function getBytes(url: string, o?: FileOptions): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await (await getFile(url, o)).arrayBuffer());
}

/** The bytes of a file that may be packed; servers unpack some of them on the way. */
export async function getUnpacked(url: string, o?: FileOptions): Promise<Uint8Array<ArrayBuffer>> {
  const b = await getFile(url, o), head = new Uint8Array(await b.slice(0, 2).arrayBuffer());
  const packed = head[0] === 0x1f && head[1] === 0x8b;
  return new Uint8Array(await (packed ? new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))) : b).arrayBuffer());
}
