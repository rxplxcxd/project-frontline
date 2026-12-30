import { climb, FACTIONS, masteryXpForLevel, MAX_MASTERY, personOf, THROWS, ARMS, type ModeDef, type PlayerState, type Profile } from '@frontline/game-core';
import { CAUSES } from './causes';
import { h, setText } from './dom';
import { face } from './face';
import { killIcon } from './hud/feed';
import { icon } from './icons';
import './hud/screens.css';

export interface DeathInfo {
  killer: PlayerState | null;
  weapon: string;
  hs: boolean;
  dist: number;
  /** Damage taken, by whom. */
  dmg: { id: string; name: string; dmg: number; hits: number }[];
  /** Damage the player did to the killer in this life. */
  dealt: { dmg: number; hits: number } | null;
  me: PlayerState;
  profile: Profile;
  currentWeapon: string;
  killerHp: number;
  mode: ModeDef;
  /** The map is a ship: off the deck means into the sea. */
  sea: boolean;
}

/** What to do differently next time. A death is information, not a punishment. */
function tipFor(i: DeathInfo): { k: string; m: string } {
  const w = ARMS[i.weapon];
  const lost = i.me.stats.deathsSinceKill, cause = CAUSES[i.weapon];
  // the first time something of the map does it, that is what there is to learn
  if (cause && (!i.killer || lost < 2)) return cause.tip;
  if (!i.killer) {
    if (i.weapon in THROWS) return { k: 'That one was yours', m: 'A cooked grenade goes off 3.6 seconds after the pin. Watch the bar and let go before it turns red.' };
    return i.sea ? { k: 'Over the side', m: 'Wet steel is slippery. Stay close to the bulwark when you sprint along the edge.' } : { k: 'Long way down', m: 'Look for ladders and ziplines before you jump from a roof.' };
  }
  if (i.me.secondWind) return { k: 'Second Wind is active', m: 'Your next kill earns double XP.' };
  if (lost >= 2) return { k: 'One more and Second Wind kicks in', m: 'After three tough lives you earn double XP until your next kill.' };
  if (i.weapon === 'frag') return { k: 'Grenade', m: 'A red ring on the minimap and the arrow at the edge of the screen show live grenades. Move first, look later.' };
  if (i.killerHp > 0 && i.killerHp < 40) return { k: 'So close', m: `${i.killer.name} has ${i.killerHp} health left. Payback earns bonus XP.` };
  if (w?.class === 'SNIPER' && i.dist > 30) return { k: 'Long sight line', m: 'Cross it behind smoke, or take the way through the buildings.' };
  if (w?.class === 'SHOTGUN' && i.dist < 12) return { k: 'Shotgun at close range', m: 'Keep ten metres between you and it. Aim at the corner before you go around it.' };
  if (i.hs) return { k: 'Headshot', m: 'Crouch or slide as you leave cover: your head is not where they aim.' };
  if (i.me.gear.count.plate > 0 && i.me.gear.armor <= 0) return { k: 'You still had an armour plate', m: 'Put it in as soon as the fight pauses. It takes two seconds.' };
  return { k: 'Payback is open', m: `Take down ${i.killer.name} next and earn bonus XP.` };
}

/** What happened and what comes next: killer, exchange of damage, progress and the way back in. */
export class DeathScreen {
  readonly el = h('div', { class: 'death passthru', style: { display: 'none' } });
  private left = h('b');
  private label = h('span');
  private fill = h('i');
  private visible = false;
  private once = false;
  private lost = false;
  private delay = 3;

  constructor(root: HTMLElement) {
    root.appendChild(this.el);
  }

  show(i: DeathInfo): void {
    this.visible = true;
    this.delay = Math.max(0.5, i.mode.respawnDelay);
    this.once = i.mode.id === 'br' || i.mode.id === 'sv';
    this.lost = i.mode.id === 'sv';
    const k = i.killer, w = ARMS[i.weapon], t = tipFor(i), cause = CAUSES[i.weapon];
    const fac = k ? FACTIONS[k.faction] : undefined;
    const how = w ? w.name : i.weapon in THROWS ? THROWS[i.weapon as 'frag'].name : i.weapon === 'melee' ? 'Weapon butt' : i.weapon === 'fists' ? 'Fists' : cause && k ? cause.name : '';
    const took = k ? i.dmg.find((d) => d.id === k.id) : undefined;
    const others = i.dmg.filter((d) => d !== took).sort((a, b) => b.dmg - a.dmg).slice(0, 2);

    // where the match so far has led: it is on the books only when it ends
    const p = i.profile, wid = i.currentWeapon, m = p.mastery[wid] ?? { level: 1, xp: 0, kills: 0 }, xp = i.me.stats.xp, wxp = i.me.stats.weaponXp[wid] ?? 0;
    const pct = (v: number) => `${Math.min(100, Math.max(0, v * 100)).toFixed(1)}%`;
    const progress = (what: string, level: number, base: number, add: number, now: ReturnType<typeof climb>) => h('div', {},
      h('span', {}, `${what} ${now.level}`, now.level > level ? h('em', {}, 'Level up') : null), h('span', { class: 'v' }, gained(add)),
      h('div', { class: 'xpb' }, h('b', { style: { width: pct(now.need ? now.xp / now.need : 1) } }), h('i', { style: { width: pct(now.level > level || !now.need ? 0 : base / now.need) } })));

    this.el.replaceChildren(
      h('div', { class: 'd-tip' }, h('b', {}, t.k), h('span', {}, t.m)),
      h('div', { class: 'd-low' },
        h('div', { class: `d-card fr f2${k ? '' : ' solo'}` },
          k ? face(personOf(k.faction, k.look)) : h('div', { class: 'd-ic' }, icon(killIcon(i.weapon) || 'k-skull')),
          h('div', { class: 'd-who' },
            h('div', { class: 'n' }, k ? k.name : i.weapon in THROWS ? 'Your own grenade' : cause ? cause.alone : i.sea ? 'Lost at sea' : 'A long fall'),
            h('div', { class: 'h' }, k ? icon(killIcon(i.weapon) || 'k-skull') : null, how, k ? h('span', {}, `${Math.round(i.dist)} m`) : null, i.hs ? h('span', { class: 'hs' }, icon('k-headshot'), 'Headshot') : null, fac ? h('span', { class: 'fa' }, fac.short) : null)),
          k ? h('div', { class: 'd-hp' }, h('b', {}, i.killerHp > 0 ? String(i.killerHp) : 'Down'), h('span', {}, i.killerHp > 0 ? 'health left' : 'they fell too'), h('div', { class: 'hpb' }, h('i', { style: { width: pct(i.killerHp / 100) } }))) : null,
          h('div', { class: 'd-ex' },
            took ? h('span', {}, 'Took ', h('b', {}, String(Math.round(took.dmg))), ` in ${took.hits} hit${took.hits === 1 ? '' : 's'}`) : null,
            k ? h('span', { class: 'f' }, 'Dealt ', h('b', {}, String(Math.round(i.dealt?.dmg ?? 0))), i.dealt ? ` in ${i.dealt.hits} hit${i.dealt.hits === 1 ? '' : 's'}` : '') : null,
            ...others.map((d) => h('span', { class: 'o' }, `${d.name} `, h('b', {}, String(Math.round(d.dmg))))))),
        h('div', { class: 'd-pro' },
          progress('Level', p.level, p.xp, xp, climb(p.level, p.xp, xp)),
          progress(`${ARMS[wid]?.name ?? wid} mastery`, m.level, m.xp, wxp, climb(m.level, m.xp, wxp, masteryXpForLevel, MAX_MASTERY))),
        h('div', { class: 'd-re' }, this.label, this.left, h('div', { class: 'reb' }, this.fill))));
    this.el.style.display = '';
  }

  update(time: number, respawnAt: number): void {
    if (!this.visible) return;
    const left = respawnAt - time, out = !Number.isFinite(left);
    if (out) {
      // rounds: nobody comes back before the next one
      setText(this.label, this.once ? this.lost ? 'What you had on you stays here' : 'That was your only life' : 'Back with the next round');
      setText(this.left, '');
      this.fill.style.transform = 'scaleX(0)';
      return;
    }
    setText(this.label, left > 0 ? 'Back in' : 'Deploying');
    setText(this.left, left > 0 ? left.toFixed(1) : '');
    this.fill.style.transform = `scaleX(${Math.min(1, Math.max(0, 1 - left / this.delay)).toFixed(3)})`;
  }

  hide(): void {
    this.visible = false;
    this.el.style.display = 'none';
  }

  dispose(): void {
    this.el.remove();
  }
}

/** XP earned so far; nothing is written while there is none. */
function gained(xp: number): string {
  return xp >= 1 ? `+${Math.round(xp).toLocaleString('en-US')} XP` : '';
}
