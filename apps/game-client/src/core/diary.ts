/**
 * What the game was doing, kept in the browser: no phone tells a page why it was closed, but the
 * next start can read how far the last one came, and help.
 */
const KEY = 'frontline.diary.v1', LINES = 48;

export type Doing = 'start' | 'menu' | 'loading' | 'match' | 'results' | 'left';

export interface Visit {
  version: string;
  /** Clock time the page was opened. */
  at: number;
  device: string;
  quality: string;
  doing: Doing;
  map: string;
  step: string;
  /** Seconds after the start, and what happened. */
  lines: [number, string][];
  /** The page was in front when it was last heard of. */
  seen: boolean;
  /** Why the game restarted itself, if it did. */
  restart?: string;
  /** Kept from visit to visit: how often in a row the page ended without a word, and when the last time was. */
  falls: number;
  fell?: number;
  /** Clock times of the last restarts the game made by itself. */
  restarts: number[];
  /** Seconds the steps of loading took the last time, per map. */
  took: Record<string, Record<string, number>>;
}

const read = (): Visit | null => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Visit | null;
    return v && Array.isArray(v.lines) && typeof v.at === 'number' ? v : null;
  } catch {
    return null;
  }
};

class Diary {
  /** The visit before this one. */
  readonly before: Visit | null = read();
  /** The last visit ended in the middle of everything, with the game on the screen. */
  readonly fell: boolean;
  private readonly now: Visit;
  private readonly t0 = performance.now();

  constructor() {
    const b = this.before;
    this.fell = !!b && b.doing !== 'left' && b.seen && !b.restart;
    // a fall long ago says nothing about today
    const recent = b?.fell !== undefined && Date.now() - b.fell < 30 * 60000;
    this.now = {
      version: '', at: Date.now(), device: '', quality: '', doing: 'start', map: '', step: '', lines: [], seen: !document.hidden,
      falls: (recent ? b!.falls : 0) + (this.fell ? 1 : 0),
      fell: this.fell ? Date.now() : b?.fell,
      restarts: (b?.restarts ?? []).filter((t) => Date.now() - t < 10 * 60000),
      took: b?.took ?? {},
    };
    if (this.fell) this.now.lines.push([0, `the visit before ended during "${b!.doing}${b!.step ? `: ${b!.step}` : ''}"${b!.map ? ` on ${b!.map}` : ''}`]);
    this.save();
    document.addEventListener('visibilitychange', () => {
      this.now.seen = !document.hidden;
      this.save();
    });
    addEventListener('pagehide', () => {
      this.now.seen = false;
      if (this.now.doing !== 'left') this.was = this.now.doing;
      this.now.doing = 'left';
      this.save();
    });
    // back from the browser's memory of pages: the game goes on where it was
    addEventListener('pageshow', (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      this.now.doing = this.was;
      this.now.seen = !document.hidden;
      this.save();
    });
  }
  private was: Doing = 'menu';

  about(v: Partial<Pick<Visit, 'version' | 'device' | 'quality'>>): void {
    Object.assign(this.now, v);
    this.save();
  }

  doing(what: Doing, map = this.now.map, step = ''): void {
    Object.assign(this.now, { doing: what, map, step });
    this.note(`${what}${map ? ` ${map}` : ''}${step ? `: ${step}` : ''}`);
  }

  /** One more thing that happened. */
  note(line: string): void {
    const { lines } = this.now;
    lines.push([Math.round((performance.now() - this.t0) / 100) / 10, line]);
    // the first lines say how it started, the last ones how it ended
    if (lines.length > LINES) lines.splice(LINES >> 1, 1);
    this.save();
  }

  private sharps = 0;
  /** The picture changed its size. The first dozen is enough to see whether it does so all the time. */
  sharp(line: string): void {
    if (++this.sharps <= 12) this.note(`sharpness ${line}`);
  }

  step(label: string): void {
    this.now.step = label;
    this.note(label);
  }

  /** How long the steps took: the next wait is weighed by it. */
  timed(map: string, took: Record<string, number>): void {
    this.now.took = { ...this.now.took, [map]: { ...this.now.took[map], ...took } };
    this.save();
  }
  last(map: string): Record<string, number> {
    return this.now.took[map] ?? {};
  }

  /** The game is about to start over by itself. */
  restarting(why: string): void {
    this.now.restart = why;
    this.now.restarts.push(Date.now());
    this.note(`restart: ${why}`);
  }
  /** Restarts of the last ten minutes. */
  get restarts(): number {
    return this.now.restarts.length;
  }

  /** Falls in a row, this visit's included. */
  get falls(): number {
    return this.now.falls;
  }
  /** Everything went well for a while. */
  calm(): void {
    if (!this.now.falls) return;
    this.now.falls = 0;
    this.save();
  }

  /** For a report: this visit and the one before. */
  text(): string {
    const one = (v: Visit) => [`version ${v.version} | ${new Date(v.at).toISOString()} | ${v.quality} | ${v.device}`, ...v.lines.map(([t, l]) => `${t.toFixed(1).padStart(7)} s  ${l}`), `ended: ${v.restart ?? (v.doing === 'left' ? 'closed' : v.seen ? `cut off during ${v.doing} ${v.step}` : 'closed in the background')}`].join('\n');
    return [this.before && `BEFORE\n${one(this.before)}`, `NOW\n${one(this.now)}`].filter(Boolean).join('\n\n');
  }

  private save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.now));
    } catch {
      /* private mode or a full store: the game does without */
    }
  }
}

export const diary = new Diary();
