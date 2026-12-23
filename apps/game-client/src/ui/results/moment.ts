import { audio } from '../../audio/audio';
import { run } from '../count';
import { h, titleCase } from '../dom';
import { isWin, type MatchReport } from './report';
import { outcomeTitle, scorePlates } from './title';
import './moment.css';

/** How long it stands before it closes (ms); a defeat takes less of anyone's time. */
const LONG = { win: 3000, loss: 2600 };
/** From then on a key, a tap or a button of the controller ends it (ms): not the shot that was still being fired. */
const FIRM = 800;
/** The dark closes over everything (ms, as in moment.css). */
const CLOSE = 420;

/**
 * The moment a match is decided, over the picture in which it stopped. A victory cuts in, a defeat
 * settles. It ends in the dark, under which the scene can change; `done` is called then, and what is
 * returned takes the dark away.
 */
export function playMoment(root: HTMLElement, canvas: HTMLElement, r: MatchReport, reduced: boolean, done: () => void): () => void {
  const won = isWin(r.outcome), plates = scorePlates(r);
  const el = h('div', { class: `moment ${won ? 'won' : r.outcome === 'draw' ? 'even' : 'lost'}`, role: 'status' },
    h('div', { class: 'mo-shade' }), h('div', { class: 'mo-band' }), h('i', { class: 'mo-cut' }),
    h('div', { class: 'mo-box' },
      h('div', { class: 'mo-out' }, h('b', {}, outcomeTitle(r))),
      h('div', { class: 'mo-where' }, [r.mode.name, titleCase(r.map.name), !r.teams.length && `${r.rows.length} players`].filter(Boolean).join(' · ')),
      plates, r.line ? h('div', { class: 'mo-line' }, h('b', {}, r.line.who), h('span', {}, r.line.text)) : null),
    h('div', { class: 'mo-dark' }));
  root.appendChild(el);
  canvas.classList.add('mo-still', won ? 'mo-warm' : 'mo-cold');
  audio.sting(r.outcome === 'win' ? 'win' : r.outcome === 'podium' ? 'podium' : r.outcome === 'draw' ? 'draw' : 'loss');

  const stops = [...(plates?.querySelectorAll<HTMLElement>('[data-n]') ?? [])].map((b) => {
    const n = Number(b.dataset.n);
    let stop: () => void = () => {};
    b.textContent = reduced ? String(n) : '0';
    const t = setTimeout(() => (stop = run(0, n, reduced ? 0 : 900, (v) => (b.textContent = String(Math.round(v))))), reduced ? 0 : 650);
    return () => {
      clearTimeout(t);
      stop();
    };
  });

  const born = performance.now();
  let closed = false, poll = 0, held: boolean[] | null = null;
  const close = (): void => {
    if (closed) return;
    closed = true;
    clearTimeout(end);
    cancelAnimationFrame(poll);
    removeEventListener('keydown', key, true);
    removeEventListener('pointerdown', tap, true);
    el.classList.add('out');
    // under the dark: the numbers may stop now
    setTimeout(() => {
      stops.forEach((f) => f());
      done();
    }, reduced ? 200 : CLOSE);
  };
  const skip = (): void => {
    if (performance.now() - born > FIRM) close();
  };
  const key = (e: KeyboardEvent): void => {
    if (e.repeat || /^(Meta|Control|Alt|Shift|F\d+)/.test(e.key)) return;
    // Enter must not press a button that comes to stand under it
    e.preventDefault();
    e.stopPropagation();
    skip();
  };
  const tap = (): void => skip();
  const pads = (): void => {
    poll = requestAnimationFrame(pads);
    const now = (navigator.getGamepads?.() ?? []).flatMap((p) => p?.buttons.map((b) => b.pressed) ?? []);
    if (held && now.some((b, i) => b && !held![i])) skip();
    held = now;
  };
  addEventListener('keydown', key, true);
  addEventListener('pointerdown', tap, true);
  poll = requestAnimationFrame(pads);
  const end = setTimeout(close, won ? LONG.win : LONG.loss);
  return () => {
    closed = true;
    clearTimeout(end);
    cancelAnimationFrame(poll);
    removeEventListener('keydown', key, true);
    removeEventListener('pointerdown', tap, true);
    stops.forEach((f) => f());
    canvas.classList.remove('mo-still', 'mo-warm', 'mo-cold');
    el.remove();
  };
}
