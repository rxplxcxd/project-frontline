import { FileLost } from '../core/files';
import { guard, type Loading, type LoadState } from '../core/loading';
import { h, setText } from './dom';

export interface Ways {
  /** The player does not want to wait. */
  cancel(): void;
  again(): void;
  menu(): void;
}

/**
 * The card between the click and the match: what is being loaded, how far it is, and a way out.
 * Nothing on it moves by itself: a bar that stands still means that nothing moves, and after a
 * while the card says so.
 */
export class LoadingScreen {
  readonly el: HTMLElement;
  private readonly name = h('b', {});
  private readonly place = h('span', { class: 'place' });
  private readonly brief = h('p', { class: 'brief' });
  private readonly plan = h('img', { class: 'plan', alt: '', 'aria-hidden': 'true' });
  private readonly fill = h('i', {});
  private readonly bar = h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': 'Loading' }, this.fill);
  private readonly label = h('span', { class: 'what' });
  private readonly percent = h('span', { class: 'pct' });
  private readonly hint = h('div', { class: 'hint', role: 'status' });
  private readonly buttons = h('div', { class: 'ways' });
  private stop: () => void = () => {};
  private state: 'busy' | 'failed' | 'closing' = 'closing';

  constructor(host: HTMLElement, private readonly ways: Ways) {
    this.el = h('div', { class: 'deploying' }, this.plan,
      h('img', { class: 'deploy-mark', src: `${import.meta.env.BASE_URL}brand/frontline-wordmark-640.webp`, alt: 'FRONTLINE' }),
      this.name, this.place, this.brief, this.bar, h('div', { class: 'dl' }, this.label, this.percent), this.hint, this.buttons);
    host.appendChild(this.el);
    addEventListener('keydown', this.onKey);
  }

  /** `brief`: what it is about, to be read while waiting. `plan`: a picture of the place. */
  title(name: string, place: string, brief = '', plan = ''): void {
    setText(this.name, name);
    setText(this.place, place);
    setText(this.brief, brief);
    this.plan.hidden = !plan;
    if (plan) this.plan.src = plan;
  }

  /** A wait begins, the first or another one. `cancel`: the player may call it off. */
  begin(load: Loading, cancel = true): void {
    this.state = 'busy';
    this.el.classList.remove('failed');
    this.el.removeAttribute('role');
    this.fill.style.width = '0%';
    this.buttons.replaceChildren();
    // while the mouse belongs to the game, Escape is the only way to the button
    if (cancel) this.way(['Cancel', matchMedia('(pointer: coarse)').matches ? null : h('span', { class: 'kbd' }, 'Esc')], () => this.ways.cancel(), 'quiet');
    this.stop();
    this.stop = guard(load, (t) => setText(this.hint, t));
  }

  readonly show = (s: LoadState): void => {
    if (this.state !== 'busy') return;
    const pct = Math.floor(s.f * 100);
    this.fill.style.width = `${pct}%`;
    this.bar.setAttribute('aria-valuenow', String(pct));
    setText(this.percent, `${pct} %`);
    setText(this.label, s.count ? `${s.label}: ${s.count}` : s.label);
  };

  /** What went wrong and what can be done about it. */
  fail(what: string, why: string): void {
    this.closing();
    this.state = 'failed';
    this.el.classList.add('failed');
    this.el.setAttribute('role', 'alertdialog');
    this.title(what, why);
    this.way(['Back to menu'], () => this.ways.menu());
    this.way(['Try again'], () => this.ways.again(), 'primary').focus();
  }

  /** Escape, or the mouse taken back with it. */
  escape(): void {
    if (this.state === 'failed') this.ways.menu();
    else if (this.state === 'busy' && this.buttons.firstElementChild) this.ways.cancel();
  }

  /** Nothing can be called off any more. */
  closing(): void {
    this.state = 'closing';
    this.stop();
    this.buttons.replaceChildren();
    setText(this.hint, '');
  }

  /** Gone: at once, or fading out over the match. */
  lift(fade: boolean): void {
    this.closing();
    removeEventListener('keydown', this.onKey);
    if (!fade) return this.el.remove();
    this.el.classList.add('gone');
    setTimeout(() => this.el.remove(), 300);
  }

  private way(label: (string | Node | null)[], go: () => void, cls = ''): HTMLButtonElement {
    const b = h('button', { class: `btn ${cls}`, type: 'button', onclick: go }, ...label);
    this.buttons.appendChild(b);
    return b;
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.code !== 'Escape') return;
    e.preventDefault();
    this.escape();
  };
}

/** An error in the words of somebody who only wants to play. */
export function plainly(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/webgl/i.test(m)) return 'This browser or device could not start the 3D graphics (WebGL2). A current Chrome, Edge, Firefox or Safari with hardware acceleration switched on can.';
  if (e instanceof RangeError || /allocation|out of memory|memory access|invalid array (buffer )?length/i.test(m)) return 'There was not enough memory. Closing other apps and tabs helps, and so do lighter graphics in the settings.';
  if ((e instanceof FileLost && e.final) || /dynamically imported module|importing a module script/i.test(m)) return 'A file is missing on the server. After an update of the game, closing it and opening it again usually helps.';
  if (!navigator.onLine) return 'This device is offline. What was never loaded before needs a connection.';
  if (e instanceof FileLost || /failed to fetch|load failed|networkerror/i.test(m)) return 'The connection broke off while files were on their way.';
  return `The game reported: "${m}".`;
}
