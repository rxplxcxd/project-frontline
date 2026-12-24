import { line } from './files';
import { breath } from './pace';

/** What a match (or the start of the game) is waiting for, in the order it happens. */
export const STEPS = {
  engine: 'Starting the graphics',
  models: 'Weapons and characters',
  hall: 'The hall',
  connect: 'Finding a match',
  plan: 'Drawing up the map',
  clear: 'Clearing the last map',
  materials: 'Materials',
  walls: 'Walls and floors',
  sky: 'Sky and light',
  effects: 'Smoke, fire and debris',
  furniture: 'Furniture',
  crew: 'Both teams',
  shaders: 'Surfaces and shadows',
  look: 'First look around',
  paths: 'Paths for the bots',
  join: 'Joining the match',
} as const;
export type StepId = keyof typeof STEPS;

/** The start of the game, the way back to the menu's hall, the first match, one on another map, and one on the map that stands. */
export const WAYS = {
  start: ['engine', 'models', 'hall', 'shaders'],
  hall: ['clear', 'hall', 'shaders'],
  first: ['plan', 'materials', 'walls', 'sky', 'effects', 'furniture', 'crew', 'shaders', 'look', 'paths'],
  other: ['plan', 'clear', 'materials', 'walls', 'sky', 'furniture', 'crew', 'shaders', 'look', 'paths'],
  same: ['plan', 'sky', 'furniture', 'crew', 'shaders', 'look', 'paths'],
} satisfies Record<string, StepId[]>;

/** The player does not want to wait any longer. */
export class Cancelled extends Error {
  constructor() {
    super('Loading was cancelled');
    this.name = 'Cancelled';
  }
}

export interface LoadState {
  /** All of it, 0 to 1: finished steps and the finished part of the running one, weighed by how long each took the last time. */
  f: number;
  step: StepId;
  label: string;
  /** "12 of 30" where things are counted. */
  count: string;
}

/**
 * One wait from the click to the match. Every number it shows is work that was done; it hears of
 * every sign of life, so whoever watches knows when nothing moves any more.
 */
export class Loading {
  private readonly at = new Map<StepId, number>();
  private readonly total: number;
  private before = 0;
  private current: StepId | null = null;
  private part = 0;
  private had = 0;
  private count = '';
  private since = 0;
  private stopped: Error | null = null;
  private stopping = new AbortController();
  /** When something last moved forward. */
  alive = performance.now();
  /** Seconds each step took. */
  readonly took: Partial<Record<StepId, number>> = {};

  constructor(
    private readonly steps: readonly StepId[],
    private readonly told: (s: LoadState) => void = () => {},
    /** Seconds the steps took the last time on this device; without them all count by a rough guess. */
    seconds: Partial<Record<StepId, number>> = {},
    private readonly entered: (step: StepId) => void = () => {},
  ) {
    let sum = 0;
    for (const s of steps) {
      this.at.set(s, sum);
      sum += Math.max(0.15, seconds[s] ?? GUESS[s]);
    }
    this.total = sum;
    this.weigh = (s) => Math.max(0.15, seconds[s] ?? GUESS[s]);
  }
  private readonly weigh: (s: StepId) => number;

  /** Aborted when the player gives up: open downloads end with it. */
  get signal(): AbortSignal {
    return this.stopping.signal;
  }

  /** The next step begins; everything before it is done. */
  async step(id: StepId): Promise<void> {
    this.close();
    this.current = id;
    this.part = this.had = 0;
    this.count = '';
    this.since = performance.now();
    this.before = this.at.get(id) ?? this.before;
    this.entered(id);
    this.show();
    // the screen shows what is being done before it begins: the next piece of work may take a second
    await breath();
    this.check();
  }

  /** How far the running step is; `of`: that many things in all. */
  readonly done = (n: number, of?: number): void => {
    this.check();
    const part = Math.min(1, of ? n / of : n);
    if (n > this.had) (this.had = n), (this.alive = performance.now());
    // the number of things may grow on the way; the bar never goes back
    this.part = Math.max(this.part, part);
    if (of) this.count = `${Math.min(n, of)} of ${of}`;
    this.show();
  };

  /** Everything is there. */
  finish(): void {
    this.close();
    this.current = null;
    this.before = this.total;
    this.part = 0;
    this.show();
  }

  /** The next step or progress report ends in `Cancelled` (or in `why`). */
  cancel(why: Error = new Cancelled()): void {
    this.stopped ??= why;
    this.stopping.abort(this.stopped);
  }

  check(): void {
    if (this.stopped) throw this.stopped;
  }

  /** What is being done, in words. */
  get label(): string {
    return this.current ? STEPS[this.current] : '';
  }

  /** Waits for something that cannot be interrupted by itself, but stops waiting when the player gives up. */
  async until<T>(p: Promise<T>): Promise<T> {
    this.check();
    let quit: () => void = () => {};
    const end = new Promise<never>((_, no) => {
      quit = () => no(this.stopped!);
      this.signal.addEventListener('abort', quit);
    });
    try {
      return await Promise.race([p, end]);
    } finally {
      this.signal.removeEventListener('abort', quit);
    }
  }

  private close(): void {
    this.alive = performance.now();
    if (this.current) this.took[this.current] = Math.round((this.alive - this.since) / 10) / 100;
  }

  private show(): void {
    const s = this.current ?? this.steps[this.steps.length - 1]!;
    this.told({ f: Math.min(1, (this.before + this.part * (this.current ? this.weigh(s) : 0)) / this.total), step: s, label: STEPS[s], count: this.count });
  }
}

/** Seconds on a phone of the middle range, before anything was measured on this one. */
const GUESS: Record<StepId, number> = { engine: 0.5, models: 3, hall: 3, connect: 0.8, plan: 1, clear: 0.2, materials: 3, walls: 1.5, sky: 2, effects: 1, furniture: 5, crew: 0.5, shaders: 4, look: 1.5, paths: 0.4, join: 0.4 };

/** Seconds without any sign of life until the player is told, and until the wait counts as failed. */
const HINT = 12, GIVE_UP = 90;

/**
 * Keeps an eye on a wait. Once a second `tell` hears what the player should know (nothing as long as
 * things move); where nothing moves for good, the wait ends as failed. Returns what stops it.
 */
export function guard(load: Loading, tell: (hint: string) => void): () => void {
  let quiet = 0, seen = 0, last = performance.now();
  const timer = setInterval(() => {
    const now = performance.now(), alive = Math.max(load.alive, line.heard);
    if (alive > seen) (seen = alive), (quiet = 0);
    // a page in the background is put to sleep, and one long piece of work counts as one second
    else if (!document.hidden) quiet += Math.min(1.5, (now - last) / 1000);
    last = now;
    tell(quiet > HINT ? `Still at "${load.label}". ${navigator.onLine ? 'A slow connection can cause this.' : 'This device is offline.'}` : '');
    if (quiet > GIVE_UP) load.cancel(new Error(`"${load.label}" did not get any further for ${GIVE_UP} seconds.`));
  }, 1000);
  return () => clearInterval(timer);
}
