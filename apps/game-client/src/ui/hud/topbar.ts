import { fmtTime, h, setText } from '../dom';
import { icon } from '../icons';

export interface PointState {
  id: string;
  owner: number;
  capTeam: number;
  progress: number;
  contested: boolean;
}

export interface ScoreState {
  f: number;
  e: number;
  limit: number;
  timeLeft: number;
  mode: string;
  objective: string;
  /** In place of mode and limit, and whether the time is running out for somebody. */
  line?: string;
  late?: boolean;
  /** Something else is said in its place (a medal, the tip for somebody who fell): the objective gives way. */
  busy?: boolean;
  points: PointState[];
  myTeam: number;
  /** Where the two numbers are not a score: what they are. */
  counts?: [string, string];
}

/** Score, clock and objectives: two slanted team blocks around the clock, lines that fill toward the limit. */
export class TopBar {
  readonly el: HTMLElement;
  private f = h('b', {}, '0');
  private e = h('b', {}, '0');
  private fl = h('i');
  private el2 = h('i');
  private clock = h('span', { class: 'clk' }, '10:00');
  private lim = h('span', { class: 'lim' });
  private names = [h('small'), h('small')];
  private pts = h('div', { class: 'points' });
  private obj = h('div', { class: 'objective' });
  private last = [-1, -1];
  private objT = 0;
  private objText = '';

  constructor(extra: HTMLElement | null = null) {
    this.el = h('div', { class: 'top' },
      h('div', { class: 'score' },
        h('div', { class: 's f' }, this.f, this.names[0]!, h('u', {}, this.fl)),
        h('div', { class: 'clock' }, this.clock, this.lim),
        h('div', { class: 's e' }, this.e, this.names[1]!, h('u', {}, this.el2))),
      extra, this.pts, this.obj);
  }

  update(s: ScoreState, dt: number): void {
    const bump = (el: HTMLElement, v: number, i: number) => {
      if (this.last[i] === v) return;
      const first = this.last[i] === -1;
      this.last[i] = v;
      el.textContent = String(v);
      if (first) return;
      el.classList.remove('bump');
      void el.offsetWidth;
      el.classList.add('bump');
    };
    this.el.classList.toggle('counts', !!s.counts);
    this.names.forEach((n, i) => setText(n, s.counts?.[i] ?? ''));
    bump(this.f, s.f, 0);
    bump(this.e, s.e, 1);
    const k = (v: number) => `scaleX(${s.limit > 0 ? Math.min(1, v / s.limit).toFixed(3) : 0})`;
    this.fl.style.transform = k(s.f);
    this.el2.style.transform = k(s.e);
    setText(this.clock, s.timeLeft > 0 ? fmtTime(s.timeLeft) : s.counts ? '' : 'NO LIMIT');
    this.clock.classList.toggle('none', s.timeLeft <= 0);
    this.clock.classList.toggle('late', s.late ?? (s.timeLeft > 0 && s.timeLeft <= 30));
    setText(this.lim, s.line ? s.line : s.limit > 0 ? `${s.mode} ${s.limit}` : s.mode);
    // the objective line explains the mode for a while, then gets out of the way
    if (s.objective !== this.objText) {
      this.objText = s.objective;
      this.obj.textContent = s.objective;
      this.objT = s.objective ? 12 : 0;
    }
    if (this.objT > 0) this.objT -= s.busy ? this.objT : dt;
    this.obj.classList.toggle('gone', this.objT <= 0);
    if (this.pts.children.length !== s.points.length) this.pts.replaceChildren(...s.points.map((p) => pointChip(p.id)));
    // (another hill is another chip)
    s.points.forEach((p, i) => (this.pts.children[i] as HTMLElement).dataset.id !== p.id && this.pts.replaceChild(pointChip(p.id), this.pts.children[i]!));
    s.points.forEach((p, i) => setPoint(this.pts.children[i] as HTMLElement, p, s.myTeam));
  }
}

const DIA = 'M17 2.5L31.5 17 17 31.5 2.5 17z';
export function pointChip(id: string): HTMLElement {
  const el = h('div', { class: 'point', 'data-id': id, html: `<svg viewBox="0 0 34 34"><path class="bg" d="${DIA}"/><path class="pr" pathLength="100" d="${DIA}"/></svg><b>${/^[A-Za-z0-9]{1,2}$/.test(id) ? id : ''}</b>` });
  if (id.startsWith('flag-')) el.querySelector('b')!.replaceChildren(icon('mode-ctf'));
  return el;
}
export function setPoint(el: HTMLElement, p: PointState, myTeam: number): void {
  const own = p.owner < 0 ? '' : p.owner === myTeam ? ' f' : ' e';
  const cap = p.capTeam < 0 || p.progress <= 0 ? '' : p.capTeam === myTeam ? ' cf' : ' ce';
  const cls = `point${own}${cap}${p.contested ? ' contested' : ''}`;
  if (el.className !== cls) el.className = cls;
  const pr = el.querySelector<SVGPathElement>('.pr');
  if (pr) pr.style.strokeDashoffset = String(Math.round(100 - Math.min(1, p.progress) * 100));
}
