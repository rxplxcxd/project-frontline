/**
 * Long work in short stretches: between two of them the browser draws the loading bar and answers
 * the player. A page that works for seconds without a pause looks dead, to the player and to a phone.
 */
export class Pace {
  private since = performance.now();
  private at = 0;

  /** `told`: hears how far the work has come, 0 to 1. */
  constructor(private readonly told: (f: number) => void = () => {}, private readonly stretch = 24) {}

  /** True once it is time for a pause. */
  get due(): boolean {
    return performance.now() - this.since > this.stretch;
  }

  /** How far the work has come. */
  done(f: number): void {
    this.at = Math.max(this.at, Math.min(1, f));
  }

  /** Lets the browser do its own work. */
  async pause(f?: number): Promise<void> {
    if (f !== undefined) this.done(f);
    this.told(this.at);
    await breath();
    this.since = performance.now();
  }
}

let channel: MessageChannel | null = null;
const waiting: (() => void)[] = [];
/** The next free moment. Unlike a timer it also comes in time while the page is in the background. */
export function breath(): Promise<void> {
  if (typeof MessageChannel === 'undefined') return new Promise((r) => setTimeout(r));
  if (!channel) {
    channel = new MessageChannel();
    channel.port1.onmessage = () => waiting.shift()?.();
  }
  return new Promise((r) => {
    waiting.push(r);
    channel!.port2.postMessage(0);
  });
}
