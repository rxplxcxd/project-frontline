import { ATTACHMENTS, climb, COSMETICS, FACTIONS, masteryXpForLevel, MAX_MASTERY, MEDALS, PRIMARY_IDS, WEAPONS, type Cosmetic, type Goal, type Profile, type Reward, type RewardKind } from '@frontline/game-core';
import { audio } from '../../audio/audio';
import { saveProfile } from '../../core/store';
import { camoCss, swatchCss } from '../cosmetics';
import { nf } from '../count';
import { h, setText } from '../dom';
import { emblem } from '../emblems';
import { medalEl } from '../hud/medals';
import { icon, ICONS } from '../icons';
import { titleFor, type MatchReport } from './report';

/** How long a line has the stage to itself before the next one comes (ms), by its weight. */
const BEAT = [340, 560, 950, 1600];
/** Nobody waits longer than this for all of them (ms). */
const LIMIT = 9000;
/** This close to the end (share of its height) a list that is scrolled down follows the newest line again. */
const NEAR = 0.35;
/** The match is over a moment ago and the thumb may still be on a button: that long nothing is skipped (ms). */
const CALM = 700;
const NEW: ReadonlySet<RewardKind> = new Set(['attachment', 'weapon', 'camo', 'cosmetic']);
const ICON_OF: Partial<Record<RewardKind, string>> = { credits: 'x-pouch', challenge: 'target', level: 'arrow-up' };
const ICON_OF_XP: Record<string, string> = { combat: 'k-skull', finish: 'flag', win: 'trophy' };

const cosmetic = (id?: string): Cosmetic | undefined => COSMETICS.find((c) => c.id === id);
const pct = (v: number): string => `${(Math.min(1, Math.max(0, v)) * 100).toFixed(2)}%`;

/** A bar with what was there before in steel and what the match added in orange. */
export function gainBar(before: number, after: number, cls = ''): HTMLElement {
  return h('div', { class: `xpb ${cls}` }, h('b', { style: { width: pct(after) } }), h('i', { style: { width: pct(before) } }));
}

/** Lets a list say at its ends that it goes on; how far it still goes down. */
export function edge(l: HTMLElement): number {
  const rest = l.scrollHeight - l.clientHeight - l.scrollTop;
  l.toggleAttribute('data-up', l.scrollTop > 4);
  l.toggleAttribute('data-down', rest > 4);
  return rest;
}

/** The weapon in the colours of a camo. */
function painted(weapon: string, c: Cosmetic): HTMLElement {
  const el = h('span', { class: 'rw-camo' });
  el.style.background = camoCss(c);
  const url = `url("data:image/svg+xml,${encodeURIComponent((ICONS[`w-${weapon}`] ?? '').replace(/opacity="[\d.]+"/g, ''))}")`;
  el.style.setProperty('-webkit-mask-image', url);
  el.style.setProperty('mask-image', url);
  return el;
}

/** A picture of what is new. */
function picture(rw: Pick<Reward, 'kind' | 'weapon' | 'item'>): HTMLElement {
  const c = cosmetic(rw.item);
  if (rw.kind === 'attachment') return icon(`x-${rw.item}`);
  if (rw.kind === 'weapon') return icon(`w-${rw.weapon}`);
  if (rw.kind === 'camo' && c && rw.weapon) return painted(rw.weapon, c);
  if (c?.kind === 'title') return h('span', { class: 'rw-title' }, c.name.replace(/"/g, ''));
  const el = h('span', { class: 'rw-sw' });
  if (c) el.style.background = swatchCss(c);
  return el;
}

/** Puts on what was just earned; null for what cannot be worn. */
function wear(p: Profile, rw: Reward): { on: () => boolean; put: () => void } | null {
  const w = rw.weapon ?? '', id = rw.item ?? '', slot = ATTACHMENTS[id]?.slot, c = cosmetic(id);
  if (rw.kind === 'attachment' && slot) return { on: () => p.loadouts[w]?.[slot] === id, put: () => { p.loadouts[w] = { ...p.loadouts[w], [slot]: id }; } };
  if (rw.kind === 'camo') return { on: () => p.camos[w] === id, put: () => { p.camos[w] = id; } };
  if (rw.kind === 'weapon') {
    const hand = PRIMARY_IDS.includes(w) ? 'primary' : 'secondary';
    return { on: () => p[hand] === w, put: () => { p[hand] = w; } };
  }
  if (c?.kind === 'card') return { on: () => p.equippedCard === id, put: () => { p.equippedCard = id; } };
  if (c?.kind === 'title') return { on: () => p.equippedTitle === id, put: () => { p.equippedTitle = id; } };
  return null;
}

interface Line {
  el: HTMLElement;
  rw: Reward;
  wait: number;
}

/**
 * What the match brought: one line after the other, in the order of the books. The list follows the
 * newest line until the player takes it in hand; it is never longer than what can be scrolled to,
 * and a line is heard only when it is there to be seen. The bar and the sums above add up exactly
 * what the lines below say.
 */
export class RewardPanel {
  readonly el: HTMLElement;
  /** Everything is on the table. */
  onDone: (() => void) | null = null;
  /** The level the bar has reached, whenever it is another one. */
  onLevel: ((level: number) => void) | null = null;
  /** Something was put on. */
  onWear: (() => void) | null = null;

  private lines: Line[];
  private next = 0;
  private due = 0;
  private born = performance.now();
  private raf = 0;
  private last = 0;
  private follow = true;
  private top = 0;
  /** Seconds the newest line has to itself. */
  private beat = 1;
  /** What the lines so far come to, and what the numbers show of it. */
  private sum = { xp: 0, credits: 0 };
  private shown = { xp: 0, credits: 0 };

  private lv = h('b', { class: 'rw-lv' });
  private lvName = h('span', { class: 'rw-n' });
  private lvText = h('span', { class: 'v' });
  private had = h('i');
  private got = h('b');
  private xpEl = h('b');
  private crEl = h('b');
  private count = h('span', { class: 'rw-count' });
  private skip = h('button', { class: 'rw-more rw-skip', type: 'button', onclick: () => this.all() }, 'Show all');
  private above = h('button', { class: 'rw-more', type: 'button', tabindex: '-1' });
  private below = h('button', { class: 'rw-more down', type: 'button', tabindex: '-1' });
  private goals: HTMLElement | null = null;
  readonly list = h('div', { class: 'rw-list', 'data-list': '', tabindex: '0', role: 'log', 'aria-label': 'Rewards of this match' });

  constructor(private r: MatchReport, private profile: Profile, private o: { review: boolean; reduced: boolean }) {
    this.lines = r.progress.rewards.map((rw) => ({ rw, el: this.line(rw), wait: BEAT[rw.weight]! + (rw.kind === 'medals' ? Object.keys(r.stats.medals).length * 60 : 0) }));
    const all = this.lines.reduce((n, l) => n + l.wait, 0), fast = Math.min(1, LIMIT / Math.max(1, all));
    for (const l of this.lines) l.wait *= fast;
    this.el = h('section', { class: 'r-p rw', 'data-p': 'rewards' },
      h('header', { class: 'rw-head' }, h('h3', {}, 'Rewards'),
        h('div', { class: 'rw-lvl' }, this.lv, h('div', {}, this.lvName, this.lvText, h('div', { class: 'xpb' }, this.got, this.had))),
        h('div', { class: 'rw-sums' }, h('div', {}, this.xpEl, h('span', {}, 'XP')), h('div', {}, h('i', { class: 'coin' }), this.crEl, h('span', {}, 'credits')))),
      this.list, h('footer', { class: 'rw-bar' }, this.above, this.count, this.skip, this.below));
    this.list.addEventListener('scroll', this.edges, { passive: true });
    for (const e of ['wheel', 'touchmove', 'pointerdown', 'userscroll']) this.list.addEventListener(e, this.taken, { passive: true });
    for (const [b, way] of [[this.above, -1], [this.below, 1]] as const) b.addEventListener('click', () => {
      this.follow = false;
      this.list.scrollBy({ top: this.list.clientHeight * 0.8 * way, behavior: this.o.reduced ? 'auto' : 'smooth' });
    });
    this.write();
    if (o.review || o.reduced || !this.lines.length) this.all();
  }

  /** Lines are still coming. */
  get busy(): boolean {
    return this.next < this.lines.length;
  }

  /** The button that ends the waiting. */
  get skipper(): HTMLElement {
    return this.skip;
  }

  /** From the moment the screen can be seen. */
  start(): void {
    if (!this.busy) return;
    this.born = this.last = performance.now();
    this.due = this.born + 450;
    this.raf = requestAnimationFrame(this.tick);
  }

  /** No more waiting: everything is there at once, and the list stays where the player is reading. */
  all(): void {
    if (this.busy && !this.o.review && !this.o.reduced && performance.now() - this.born < CALM) return;
    const came = this.busy;
    while (this.busy) this.put(this.lines[this.next++]!, false);
    this.shown = { ...this.sum };
    this.write();
    this.finish();
    this.follow = false;
    if (came) this.edges();
    cancelAnimationFrame(this.raf);
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.raf = -1;
  }

  // ---------------------------------------------------------------- the run
  private tick = (now: number): void => {
    if (this.raf < 0) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.busy && now >= this.due) {
      const l = this.lines[this.next++]!;
      this.put(l, true);
      this.beat = l.wait / 1000;
      if (this.sees(l.el)) this.sound(l.rw);
      this.due = now + l.wait;
      if (!this.busy) this.finish();
    }
    // the numbers run after their goal and are there before the next line comes
    let moving = false;
    for (const k of ['xp', 'credits'] as const) {
      const d = this.sum[k] - this.shown[k];
      if (!d) continue;
      this.shown[k] = Math.abs(d) < 1 ? this.sum[k] : this.shown[k] + d * (1 - Math.exp(-dt * 9));
      moving = true;
    }
    if (moving) this.write();
    if (this.follow) {
      const d = this.goal() - this.list.scrollTop;
      if (d > 0.5) {
        // there before the next line comes, however fast they come
        this.list.scrollTop += Math.max(1, d * (1 - Math.exp(-dt * Math.max(11, 4.5 / this.beat))));
        // its own steps are not the player's
        this.top = this.list.scrollTop;
        moving = true;
      }
    }
    if (this.busy || moving) this.raf = requestAnimationFrame(this.tick);
    else this.edges();
  };

  /** The player sees this line, or is about to because the list is on its way there. */
  private sees(el: HTMLElement): boolean {
    const l = this.list;
    return l.clientHeight > 0 && (this.follow || (el.offsetTop < l.scrollTop + l.clientHeight && el.offsetTop + el.offsetHeight > l.scrollTop));
  }

  /** Where the list has to stand for the newest line to be seen whole. */
  private goal(): number {
    const e = this.lines[this.next - 1]?.el, l = this.list;
    return e ? Math.min(l.scrollHeight - l.clientHeight, e.offsetTop + e.offsetHeight + 10 - l.clientHeight) : 0;
  }

  private put(l: Line, seen: boolean): void {
    this.sum.xp += l.rw.xp ?? 0;
    this.sum.credits += l.rw.credits ?? 0;
    l.el.classList.toggle('in', seen);
    if (NEW.has(l.rw.kind) && !this.list.querySelector('.rw-sec')) this.list.append(h('h4', { class: 'rw-sec' }, 'Unlocked'));
    this.list.append(l.el);
    setText(this.count, this.busy ? `${this.next} of ${this.lines.length}` : '');
    if (seen && !this.follow) this.edges();
  }

  private finish(): void {
    this.el.classList.add('done');
    this.skip.tabIndex = -1;
    if (this.r.goals.length && !this.goals) this.list.append((this.goals = h('div', { class: 'rw-next' }, h('h4', { class: 'rw-sec' }, 'Next up'), ...this.r.goals.map(goalRow))));
    if (!this.lines.length) this.list.prepend(h('p', { class: 'rw-none' }, 'Nothing was earned in this match.'));
    this.onDone?.();
  }

  private sound(rw: Reward): void {
    const [key, vol] = ({
      xp: ['ui_tick', 0.6], medals: ['medal1', 0.55], challenge: ['medal3', 0.5], credits: ['pouch', 0.5], level: ['levelup', 0.75], mastery: rw.weight ? ['medal1', 0.5] : ['ui_tick', 0.6],
      attachment: ['medal2', 0.55], weapon: ['medal3', 0.7], camo: ['medal2', 0.55], cosmetic: ['medal2', 0.6], rep: ['ui_confirm', 0.5],
    } as Record<RewardKind, [string, number]>)[rw.kind];
    audio.play2d(key, vol, 1, 'ui');
    if (rw.kind === 'weapon') audio.play2d('bolt', 0.6, 1, 'ui');
  }

  /** The bar and the sums, from what is shown so far. */
  private write(): void {
    const p = this.r.progress, at = climb(p.levelBefore, p.xpBefore, Math.round(this.shown.xp));
    if (this.lv.textContent !== String(at.level)) {
      const up = this.lv.textContent !== '';
      setText(this.lv, String(at.level));
      setText(this.lvName, `Level ${at.level}`);
      this.onLevel?.(at.level);
      this.lv.classList.toggle('up', at.level > p.levelBefore);
      if (up && !this.o.reduced) this.lv.animate([{ transform: 'scale(1.35)' }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
    setText(this.lvText, at.need ? `${nf(at.xp)} / ${nf(at.need)} XP` : 'Highest level');
    this.got.style.width = pct(at.need ? at.xp / at.need : 1);
    this.had.style.width = pct(at.level > p.levelBefore || !at.need ? 0 : p.xpBefore / at.need);
    setText(this.xpEl, `+${nf(this.shown.xp)}`);
    setText(this.crEl, `+${nf(this.shown.credits)}`);
  }

  // ---------------------------------------------------------------- the list in the player's hands
  private taken = (e: Event): void => {
    const l = this.list;
    // whoever turns the wheel on towards the end wants just that
    if (e instanceof WheelEvent && e.deltaY > 0 && l.scrollHeight - l.clientHeight - l.scrollTop < l.clientHeight * NEAR) return;
    this.follow = false;
    if (this.busy) this.edges();
  };

  /** Which way there is more, and how much of it. */
  private edges = (): void => {
    const l = this.list, top = l.scrollTop, end = top + l.clientHeight, rest = edge(l), onward = top > this.top;
    this.top = top;
    // on the way down and as good as at the end, while more keeps coming: it goes on by itself again
    if (this.busy && onward && rest < l.clientHeight * NEAR) this.follow = true;
    // while it runs by itself nobody has to be told where to look
    const own = this.busy && this.follow ? [] : this.lines.slice(0, this.next).map((x) => ({ at: x.el.offsetTop, h: x.el.offsetHeight }));
    const up = own.filter((x) => x.at + x.h * 0.4 < top).length, down = own.filter((x) => x.at + x.h * 0.6 > end).length;
    const say = (el: HTMLElement, text: string, arrow: string) => {
      el.toggleAttribute('data-on', !!text);
      if (text && el.textContent !== text) el.replaceChildren(text, icon(arrow));
    };
    say(this.above, up ? `${up} above` : '', 'arrow-up');
    say(this.below, down ? `${down} more` : this.goals && own.length && rest > 24 ? 'Next up' : '', 'arrow-down');
  };

  /** The panel has another size or has just come into sight. */
  measure(): void {
    this.edges();
  }

  // ---------------------------------------------------------------- the lines
  private line(rw: Reward): HTMLElement {
    const gain = h('div', { class: 'rw-v' }, rw.xp ? h('b', {}, `+${nf(rw.xp)}`, h('span', {}, ' XP')) : null, rw.credits ? h('b', { class: 'cr' }, `+${nf(rw.credits)}`, h('i', { class: 'coin' })) : null);
    const cls = `rw-l k-${rw.kind} w${rw.weight}`;
    if (rw.kind === 'medals') {
      const own = Object.entries(this.r.stats.medals).filter(([id]) => MEDALS[id]).sort((a, b) => MEDALS[b[0]]!.tier - MEDALS[a[0]]!.tier || b[1] - a[1]);
      return h('div', { class: cls }, h('div', { class: 'rw-t' }, h('b', {}, rw.title)), gain,
        h('div', { class: 'rw-medals' }, ...own.map(([id, n], i) => {
          const m = MEDALS[id]!, el = medalEl(id, m.tier, 40);
          el.title = `${m.name}: ${m.desc}`;
          el.style.animationDelay = `${i * 60}ms`;
          if (n > 1) el.append(h('i', {}, String(n)));
          return el;
        })));
    }
    if (rw.kind === 'mastery') {
      const m = this.r.progress.mastery.find((x) => x.weapon === rw.weapon), up = !!m && m.levelAfter > m.levelBefore, need = m && m.levelAfter < MAX_MASTERY ? masteryXpForLevel(m.levelAfter) : 0;
      return h('div', { class: cls }, icon(`w-${rw.weapon}`), h('div', { class: 'rw-t' }, h('b', {}, rw.title), h('span', {}, up ? `Level ${m.levelBefore} to ${m.levelAfter}` : `Level ${rw.level}`)),
        h('div', { class: 'rw-v' }, m ? h('b', {}, `+${nf(m.gained)}`, h('span', {}, ' XP')) : null), m ? gainBar(up || !need ? 0 : m.before / need, need ? m.after / need : 1) : null);
    }
    if (NEW.has(rw.kind)) {
      const c = cosmetic(rw.item), w = wear(this.profile, rw);
      const what = rw.kind === 'attachment' ? `Attachment for the ${rw.detail}` : rw.kind === 'camo' ? `Camo for the ${rw.detail}` : rw.kind === 'weapon' ? `New weapon, ${rw.detail.toLowerCase()}` : rw.detail;
      const el = h('div', { class: `${cls} rw-new` }, h('div', { class: 'rw-pic' }, picture(rw)), h('div', { class: 'rw-t' }, h('b', {}, rw.title.replace(/"/g, '')), h('span', {}, what)));
      if (c) el.dataset.rare = c.rarity;
      if (w && !this.o.review) {
        const b = h('button', { class: 'btn small', type: 'button' }, w.on() ? 'Equipped' : 'Equip');
        b.disabled = w.on();
        b.addEventListener('click', () => {
          w.put();
          saveProfile(this.profile);
          audio.play2d('ui_select', 0.6, 1, 'ui');
          b.textContent = 'Equipped';
          b.classList.add('on');
          b.setAttribute('aria-disabled', 'true');
          this.onWear?.();
        });
        el.append(b);
      }
      return el;
    }
    const f = rw.kind === 'rep' ? FACTIONS[rw.item ?? ''] : undefined;
    const mark = f ? emblem(f) : rw.kind === 'level' ? h('b', { class: 'rw-lv up' }, String(rw.level)) : icon(rw.kind === 'xp' ? ICON_OF_XP[rw.item ?? ''] ?? 'arrow-up' : ICON_OF[rw.kind] ?? 'arrow-up');
    return h('div', { class: cls }, mark, h('div', { class: 'rw-t' }, h('b', {}, titleFor(rw.title)), rw.kind === 'level' || rw.detail ? h('span', {}, rw.detail || 'Level up') : null), gain);
  }
}

/** Something within reach: what it is, when it comes and how far that is. */
function goalRow(g: Goal): HTMLElement {
  const pic = g.kind === 'level' ? h('b', { class: 'rw-lv' }, g.title.replace('Level ', '')) : g.kind === 'challenge' ? icon('target') : picture({ kind: g.kind as RewardKind, weapon: g.weapon, item: g.item });
  const left = `${nf(g.have)} / ${nf(g.need)}${g.unit ? ' XP' : ''}`;
  return h('div', { class: `rw-g g-${g.kind}` }, h('div', { class: 'rw-pic' }, pic), h('div', { class: 'rw-t' }, h('b', {}, titleFor(g.title).replace(/"/g, '')), h('span', {}, g.kind === 'level' ? 'Next level' : g.at)), h('span', { class: 'v' }, left), h('div', { class: 'xpb' }, h('i', { style: { width: pct(g.have / g.need) } })));
}
