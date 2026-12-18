import { FACTIONS, masteryXpForLevel, WEAPONS, xpForLevel, type ModeDef, type PlayerState, type Profile } from '@frontline/game-core';
import { clear, h, setText } from './dom';

export interface DeathInfo {
  killer: PlayerState | null;
  weapon: string;
  hs: boolean;
  dist: number;
  dmg: { name: string; dmg: number; hits: number; weapon: string }[];
  me: PlayerState;
  profile: Profile;
  matchXp: number;
  weaponXp: Record<string, number>;
  currentWeapon: string;
  killerHp: number;
  mode: ModeDef;
}

/** Tips are framed positively: a death is information, not a punishment. */
function tipFor(i: DeathInfo): { k: string; m: string } {
  const w = WEAPONS[i.weapon];
  const streak = i.me.stats.deathsSinceKill;
  if (!i.killer) return { k: 'Man overboard', m: 'The bow taper is slippery in a storm. Hug the bulwark when you sprint the outer walkways.' };
  if (streak >= 2 && !i.me.secondWind) return { k: 'One more and Second Wind kicks in', m: 'After three tough lives you earn double XP until your next kill. Keep pushing.' };
  if (i.me.secondWind) return { k: 'Second Wind active', m: 'Double XP is waiting on your next kill. Your next spawn is a fresh start.' };
  if (w?.class === 'SNIPER' && i.dist > 30) return { k: 'Long lane spotted', m: 'Snipers own the bay lanes. Cut through the container tunnels or the hold to flank.' };
  if (w?.class === 'SHOTGUN') return { k: 'Close quarters', m: 'Shotguns rule the hold. Keep distance on deck and pre-aim corners when you go below.' };
  if (i.hs) return { k: 'Headshot', m: 'They had the angle. Crouch-peeking or sliding across gaps changes your head height.' };
  if (i.killerHp > 0 && i.killerHp < 40) return { k: 'So close', m: `${i.killer.name} is on ${i.killerHp} HP. Payback grants bonus XP if you get them next.` };
  return { k: 'Payback is available', m: `Take down ${i.killer.name} for a Payback medal. Their tag lights up when you have line of sight.` };
}

export class DeathScreen {
  readonly el: HTMLElement;
  private respawnEl: HTMLElement;
  private visible = false;

  constructor(root: HTMLElement) {
    this.el = h('div', { class: 'death passthru', style: { display: 'none' } });
    this.respawnEl = h('div', { class: 'respawn' });
    root.appendChild(this.el);
  }

  show(i: DeathInfo): void {
    clear(this.el);
    this.visible = true;
    this.el.style.display = '';
    const k = i.killer;
    const fac = k ? FACTIONS[k.faction] : undefined;
    const w = WEAPONS[i.weapon];
    const t = tipFor(i);
    this.el.appendChild(h('div', { class: 'tip' }, h('div', { class: 'k' }, t.k), h('div', { class: 'm' }, t.m)));
    const card = h(
      'div',
      { class: 'killer panel' },
      h('div', { class: 'av', style: { background: fac ? `linear-gradient(135deg, ${fac.colors.primary}, ${fac.colors.accent}66)` : '#333' } }, fac?.emblem.glyph ?? '≈'),
      h('div', {}, h('div', { class: 'who' }, k ? k.name : 'The sea'), h('div', { class: 'how' }, k ? `${w?.name ?? i.weapon} ${w?.nickname ?? ''} · ${Math.round(i.dist)} m${i.hs ? ' · headshot' : ''}` : 'Fell overboard')),
      k ? h('div', { class: 'khp' }, 'Their HP', h('b', {}, String(i.killerHp))) : h('div'),
      i.dmg.length
        ? h('div', { class: 'dmglist' }, ...i.dmg.sort((a, b) => b.dmg - a.dmg).map((d) => h('span', {}, `${d.name}: ${Math.round(d.dmg)} dmg · ${d.hits} hit${d.hits === 1 ? '' : 's'}`)))
        : null,
    );
    this.el.appendChild(card);
    // progress: always show something moving forward
    const p = i.profile;
    const lvlNeed = xpForLevel(p.level);
    const lvlFrac = Math.min(1, (p.xp + i.matchXp) / lvlNeed);
    const lvlBase = Math.min(1, p.xp / lvlNeed);
    const wid = i.currentWeapon;
    const m = p.mastery[wid] ?? { level: 1, xp: 0, kills: 0 };
    const mNeed = masteryXpForLevel(m.level);
    const mFrac = Math.min(1, (m.xp + (i.weaponXp[wid] ?? 0)) / mNeed);
    const mBase = Math.min(1, m.xp / mNeed);
    const bar = (base: number, now: number) => h('div', { class: 'bar' }, h('b', { style: { width: `${now * 100}%` } }), h('i', { style: { width: `${base * 100}%` } }));
    this.el.appendChild(
      h(
        'div',
        { class: 'progress' },
        h('div', { class: 'pi' }, `Level ${p.level} → ${p.level + 1} · +${i.matchXp} XP this match`, bar(lvlBase, lvlFrac)),
        h('div', { class: 'pi' }, `${WEAPONS[wid]?.name ?? wid} mastery ${m.level}`, bar(mBase, mFrac)),
      ),
    );
    this.el.appendChild(this.respawnEl);
  }

  update(time: number, respawnAt: number): void {
    if (!this.visible) return;
    const left = respawnAt - time;
    setText(this.respawnEl, left > 0 ? `Redeploying in ${left.toFixed(1)}` : 'Redeploying…');
  }

  hide(): void {
    this.visible = false;
    this.el.style.display = 'none';
  }

  dispose(): void {
    this.el.remove();
  }
}
