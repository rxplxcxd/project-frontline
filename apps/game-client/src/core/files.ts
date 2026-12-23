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

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function getFile(url: string, o: FileOptions = {}): Promise<Blob> {
  const tries = o.tries ?? 3, quiet = o.quiet ?? 20000;
  for (let n = 1; ; n++) {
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
      if (n >= tries || final) throw new FileLost(url, why instanceof Error ? why.message : String(why), final);
    } finally {
      clearTimeout(timer);
      o.signal?.removeEventListener('abort', stop);
    }
    await wait(400 * n * n);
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
