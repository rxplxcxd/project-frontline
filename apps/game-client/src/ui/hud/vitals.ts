import { MEDS, PLATE, type PlayerState } from '@frontline/game-core';
import { h, setText } from '../dom';
import { icon } from '../icons';

/** What a body tells of itself: from how much on it is shown, below how much it goes again, its sign and its word. */
const SIGNS = [
  { of: 'effort', on: 0.6, off: 0.42, icon: 'b-breath', word: 'Winded' },
  { of: 'stress', on: 0.42, off: 0.28, icon: 'b-heart', word: 'Shaken' },
  { of: 'cold', on: 0.3, off: 0.22, icon: 'b-cold', word: 'Cold' },
] as const;

/** Health bar with loss trail and healing preview, armour segments, and the states that matter now. */
export class Vitals {
  readonly el: HTMLElement;
  private num: HTMLElement;
  private bar = h('i');
  private lag = h('b');
  private gain = h('u');
  private plates: HTMLElement[] = [];
  private armor: HTMLElement;
  private most = 0;
  private notes: HTMLElement;
  private hp = 100;
  private shown = 100;
  private lagHp = 100;
  private lagWait = 0;
  private noteKey = '';
  private readonly signs = SIGNS.map(() => false);

  constructor() {
    this.num = h('span', { class: 'hpn' }, '100');
    for (let i = 0; i < 4; i++) this.plates.push(h('i'));
    this.armor = h('div', { class: 'armor' }, ...this.plates.map((p) => h('span', {}, p)));
    this.notes = h('div', { class: 'notes' });
    this.el = h('div', { class: 'vitals' }, this.notes, h('div', { class: 'vrow' }, this.num, h('div', { class: 'vbars' }, this.armor, h('div', { class: 'hpbar' }, this.lag, this.gain, this.bar))));
  }

  /** Lights the health or armour bar up once. */
  pulse(armor: boolean): void {
    const el = armor ? this.armor : this.bar.parentElement!;
    el.classList.remove('done');
    void el.offsetWidth;
    el.classList.add('done');
  }

  update(me: PlayerState | null, time: number, dt: number, max: number = PLATE.max): void {
    const hp = me?.alive ? Math.max(0, me.hp) : 0;
    if (hp < this.hp - 0.5) this.lagWait = 0.35;
    if (hp > this.lagHp) this.lagHp = hp;
    this.hp = hp;
    // the white bar eases over a tenth of a second, the trail follows later
    this.shown += (hp - this.shown) * Math.min(1, dt * 18);
    if (Math.abs(this.shown - hp) < 0.2) this.shown = hp;
    this.lagWait -= dt;
    if (this.lagWait <= 0 && this.lagHp > hp) this.lagHp = Math.max(hp, this.lagHp - dt * 90);
    setText(this.num, String(Math.ceil(hp)));
    this.bar.style.transform = `scaleX(${(this.shown / 100).toFixed(3)})`;
    this.lag.style.transform = `scaleX(${(this.lagHp / 100).toFixed(3)})`;
    const g = me?.alive ? me.gear : null;
    // what the item being applied will give
    const med = g?.use && g.use.item !== 'plate' ? MEDS[g.use.item] : null;
    const to = med ? Math.min(100, hp + med.heal) : hp;
    this.gain.style.transform = `scaleX(${(to / 100).toFixed(3)})`;
    this.gain.classList.toggle('on', to > hp + 0.5);
    const c = this.el.classList;
    c.toggle('low', hp > 0 && hp < 35);
    c.toggle('hurt', hp >= 35 && hp < 60);
    const armor = g?.armor ?? 0;
    if (max !== this.most) {
      this.most = max;
      this.plates.forEach((p, i) => ((p.parentElement as HTMLElement).style.display = i < max / PLATE.armor ? '' : 'none'));
    }
    c.toggle('has-armor', armor > 0);
    this.plates.forEach((p, i) => (p.style.transform = `scaleX(${Math.max(0, Math.min(1, (armor - i * PLATE.armor) / PLATE.armor)).toFixed(2)})`));
    const boost = g && g.boostUntil > time ? Math.ceil(g.boostUntil - time) : 0;
    const streak = me?.stats.streak ?? 0;
    const body = me?.alive ? me.body : null;
    SIGNS.forEach((s, i) => (this.signs[i] = !!body && body[s.of] > (this.signs[i] ? s.off : s.on)));
    const key = `${boost}|${me?.secondWind ? 1 : 0}|${me?.bounty ? 1 : 0}|${streak}|${this.signs}`;
    if (key !== this.noteKey) {
      this.noteKey = key;
      const n: HTMLElement[] = [];
      if (boost) n.push(h('span', { class: 'note heal' }, icon('m-drink'), `${boost}s`));
      if (me?.secondWind) n.push(h('span', { class: 'note gold' }, h('span', { class: 'lg' }, 'SECOND WIND'), h('b', {}, '2× XP')));
      else if (me?.bounty) n.push(h('span', { class: 'note hot' }, 'BOUNTY', h('b', {}, String(streak))));
      else if (streak >= 2) n.push(h('span', { class: 'note' }, 'STREAK', h('b', {}, String(streak))));
      SIGNS.forEach((s, i) => this.signs[i] && n.push(h('span', { class: `note body ${s.of}` }, icon(s.icon), h('span', { class: 'lg' }, s.word))));
      this.notes.replaceChildren(...n);
    }
  }
}
