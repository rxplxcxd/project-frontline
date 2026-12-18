import { applyMatch, FACTIONS, MEDALS, WEAPONS, xpForLevel, masteryXpForLevel, type Profile, type ProgressReport } from '@frontline/game-core';
import { audio } from '../audio/audio';
import { saveProfile } from '../core/store';
import type { MatchSummary } from '../game/game';
import { factionBadge, fmtTime, h, medalSvg } from './dom';

/**
 * Post-match: the reward moment. Everything counts up, every unlock gets its own beat,
 * a loss still shows what moved forward ("progress is never zero").
 */
export class EndScreen {
  readonly el: HTMLElement;
  report: ProgressReport | null = null;
  private timers: number[] = [];

  constructor(
    root: HTMLElement,
    private summary: MatchSummary,
    private profile: Profile,
    private actions: { again: () => void; menu: () => void },
  ) {
    const s = summary.session;
    const me = summary.me;
    const faction = me.faction;
    {
      // Online results also feed the local profile (cosmetic progression only; see SECURITY.md).
      this.report = applyMatch(profile, {
        mode: s.mode.id,
        map: s.map.id,
        operation: s.scenario.operation.id,
        faction,
        won: summary.won,
        draw: summary.draw,
        stats: me.stats,
        weaponKills: summary.weaponKills,
        weaponXp: summary.weaponXp,
        duration: summary.duration,
      });
      saveProfile(profile);
    }
    const r = this.report;
    const resultText = summary.draw ? 'Draw' : summary.won ? 'Victory' : 'Defeat';
    const flavour = summary.won
      ? pick(['The cargo is yours.', 'Clean sweep. Drinks are on the bosun.', 'Textbook. Do it again.'])
      : summary.draw
        ? 'Dead even. Rematch?'
        : pick(['Every round sharpens the edge.', 'Close one — the next one is yours.', 'The storm takes no favourites. Run it back.']);
    audio.sting(summary.won ? 'win' : 'loss');

    const ranking = s.ranking();
    const myRank = ranking.findIndex((p) => p.id === me.id) + 1;
    const kd = me.stats.deaths ? (me.stats.kills / me.stats.deaths).toFixed(2) : me.stats.kills.toFixed(2);
    const acc = me.stats.shots ? Math.round((me.stats.hits / me.stats.shots) * 100) : 0;

    // podium (top 3) for FFA, team strip for team modes
    const podium = h('div', { class: 'podium' });
    if (!s.mode.teams) {
      const order = [1, 0, 2];
      order.forEach((i, k) => {
        const p = ranking[i];
        if (!p) return;
        const el = h('div', { class: `pd p${i + 1}`, style: { animationDelay: `${0.15 * k}s`, borderColor: p.id === me.id ? 'var(--accent)' : '' } },
          h('div', { class: 'rk', style: { color: i === 0 ? 'var(--gold)' : i === 1 ? '#c9d6e3' : '#d79b5a' } }, `#${i + 1}`),
          h('div', { style: { fontWeight: '700', marginTop: '4px' } }, p.name),
          h('div', { class: 'muted', style: { fontSize: '12px' } }, `${p.stats.kills} kills · ${p.stats.score} pts`),
        );
        podium.appendChild(el);
      });
    } else {
      const myTeam = me.team;
      const fac = s.scenario.teamFactions;
      podium.append(
        teamBlock(FACTIONS[fac[0]]!, s.teamScore[0] ?? 0, myTeam === 0, s.winner === 0),
        h('div', { class: 'faint', style: { fontWeight: '800', letterSpacing: '.3em', alignSelf: 'center' } }, 'VS'),
        teamBlock(FACTIONS[fac[1]]!, s.teamScore[1] ?? 0, myTeam === 1, s.winner === 1),
      );
    }

    // personal stats
    const statsBox = h('div', { class: 'panel', style: { padding: '16px' } },
      h('h3', {}, 'Your match'),
      h('div', { class: 'career-grid', style: { gridTemplateColumns: 'repeat(3, 1fr)' } },
        tile(String(me.stats.kills), 'Kills'),
        tile(String(me.stats.deaths), 'Deaths'),
        tile(kd, 'K/D'),
        tile(String(me.stats.assists), 'Assists'),
        tile(`${acc}%`, 'Accuracy'),
        tile(String(me.stats.bestStreak), 'Best streak'),
        tile(String(me.stats.headshots), 'Headshots'),
        tile(me.stats.longest ? `${Math.round(me.stats.longest)} m` : '—', 'Longest'),
        tile(`#${myRank}`, 'Placement'),
      ),
    );
    const medalsRow = h('div', { class: 'row', style: { marginTop: '12px', gap: '8px' } });
    const medalEntries = Object.entries(me.stats.medals).sort((a, b) => (MEDALS[b[0]]?.tier ?? 0) - (MEDALS[a[0]]?.tier ?? 0));
    for (const [id, n] of medalEntries.slice(0, 10)) {
      const m = MEDALS[id];
      if (!m) continue;
      const el = h('div', { title: `${m.name} — ${m.desc}`, style: { position: 'relative' }, html: medalSvg(id, m.tier, 42) });
      if (n > 1) el.appendChild(h('span', { class: 'chip', style: { position: 'absolute', right: '-6px', bottom: '-4px', padding: '0 5px', background: '#111923' } }, `×${n}`));
      medalsRow.appendChild(el);
    }
    if (medalEntries.length) statsBox.appendChild(medalsRow);

    // XP / progression
    const progBox = h('div', { class: 'panel', style: { padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' } });
    if (r) {
      const lv = h('div', { class: 'lv' }, String(r.levelBefore));
      const bar = h('div', { class: 'bar', style: { flex: '1' } }, h('i', { style: { width: `${(r.xpBefore / xpForLevel(r.levelBefore)) * 100}%` } }));
      const xpTxt = h('div', { class: 'muted', style: { fontSize: '12px' } }, `${r.xpBefore} / ${xpForLevel(r.levelBefore)} XP`);
      progBox.append(
        h('h3', {}, 'Progress'),
        h('div', { class: 'lvlbox' }, lv, h('div', { style: { flex: '1' } }, h('div', { style: { fontWeight: '700', marginBottom: '6px' } }, profile.name), bar, xpTxt)),
      );
      // XP breakdown
      const rows: [string, number][] = [];
      const kills = me.stats.kills;
      const medalXp = medalEntries.reduce((a, [id, n]) => a + (MEDALS[id]?.xp ?? 0) * n, 0);
      rows.push(['Combat', Math.max(0, me.stats.xp - medalXp)]);
      if (medalXp) rows.push(['Medals', medalXp]);
      const challengeXp = r.xpGained - me.stats.xp;
      if (challengeXp > 0) rows.push(['Challenges', challengeXp]);
      const xpList = h('div', {});
      rows.forEach(([k, v], i) => xpList.appendChild(h('div', { class: 'xprow', style: { animationDelay: `${0.4 + i * 0.12}s` } }, h('span', {}, k), h('b', {}, `+${v.toLocaleString()} XP`))));
      xpList.appendChild(h('div', { class: 'xprow', style: { animationDelay: `${0.4 + rows.length * 0.12}s` } }, h('span', {}, 'Credits'), h('b', {}, `+${r.creditsGained.toLocaleString()} ¢`)));
      if (!kills && !summary.won) xpList.appendChild(h('div', { class: 'muted', style: { fontSize: '12px', marginTop: '6px' } }, 'Rough match — XP and credits still count toward your next unlock.'));
      progBox.appendChild(xpList);

      // animate level bar (count-up across level-ups)
      this.animateLevel(r, lv, bar.firstChild as HTMLElement, xpTxt);

      // weapon mastery
      for (const m of r.mastery) {
        const w = WEAPONS[m.weapon];
        if (!w) continue;
        const need = masteryXpForLevel(m.levelAfter);
        const up = m.levelAfter > m.levelBefore;
        progBox.appendChild(h('div', { class: 'mastery-row' },
          h('span', {}, h('b', {}, w.name), ' ', h('span', { class: 'muted' }, w.nickname)),
          h('div', { class: 'bar teal' }, h('i', { style: { width: `${(m.after / need) * 100}%` } })),
          h('span', { class: up ? 'chip gold' : 'chip' }, up ? `LV ${m.levelAfter} ↑` : `LV ${m.levelAfter}`),
        ));
      }
      // challenges moved
      const moved = r.challengeUpdates.filter((c) => c.after > c.before);
      if (moved.length) {
        progBox.appendChild(h('h3', { style: { marginTop: '6px' } }, 'Challenges'));
        for (const c of moved.slice(0, 4)) {
          progBox.appendChild(h('div', { class: `ch-row${c.done ? ' done' : ''}` },
            h('span', {}, c.text),
            h('span', { class: 'rw' }, c.done ? 'COMPLETE' : `${c.after}/${c.target}`),
            h('div', { class: 'bar' }, h('b', { style: { width: `${(c.before / c.target) * 100}%` } }), h('i', { style: { width: `${(c.after / c.target) * 100}%`, opacity: '.85' } })),
          ));
        }
      }
    } else {
      progBox.append(h('h3', {}, 'Progress'), h('div', { class: 'muted' }, 'Online matches are recorded by the server.'));
    }

    // rewards (each with its own beat)
    const rewards = h('div', { class: 'col', style: { width: 'min(980px, 96vw)', gap: '8px' } });
    if (r?.rewards.length) {
      r.rewards.forEach((rw, i) => {
        const delay = 1.6 + i * 0.45;
        const el = h('div', { class: 'reward', style: { animationDelay: `${delay}s` } },
          h('span', { style: { fontSize: '18px' } }, rw.kind === 'level' ? '⬆' : rw.kind === 'mastery' ? '⚙' : rw.kind === 'challenge' ? '✓' : rw.kind === 'rep' ? '⚑' : '★'),
          h('span', { class: 'rt' }, rw.title),
          h('span', { class: 'muted', style: { marginLeft: 'auto' } }, rw.detail),
        );
        rewards.appendChild(el);
        this.timers.push(window.setTimeout(() => audio.play2d(rw.kind === 'level' ? 'levelup' : 'medal2', 0.7), delay * 1000));
      });
    }

    const nextGoal = this.nextGoal(profile);
    const again = h('button', { class: 'btn primary big', onclick: () => { audio.play2d('ui_confirm', 0.6); this.actions.again(); } }, 'Play again');
    const menu = h('button', { class: 'btn', onclick: () => { audio.play2d('ui_click', 0.5); this.actions.menu(); } }, 'Main menu');

    this.el = h('div', { class: 'endscreen' },
      h('div', { class: 'row', style: { gap: '10px' } }, h('span', { class: 'chip accent' }, s.scenario.operation.codename), h('span', { class: 'chip' }, s.mode.name), h('span', { class: 'chip' }, fmtTime(summary.duration))),
      h('div', { class: `result ${summary.won ? 'win' : 'loss'}` }, resultText),
      h('div', { class: 'muted', style: { marginTop: '-10px' } }, flavour),
      podium,
      h('div', { class: 'grid2' }, statsBox, progBox),
      rewards,
      nextGoal ? h('div', { class: 'shop-note', style: { width: 'min(980px, 96vw)' } }, nextGoal) : null,
      h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '4px' } }, again, menu),
    );
    root.appendChild(this.el);
    this.el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') again.click();
    });
    again.focus({ preventScroll: true });
  }

  private animateLevel(r: ProgressReport, lv: HTMLElement, fill: HTMLElement, txt: HTMLElement): void {
    // Walk from (levelBefore, xpBefore) to (levelAfter, xpAfter), level by level.
    const steps: { level: number; from: number; to: number; need: number }[] = [];
    let level = r.levelBefore;
    let from = r.xpBefore;
    while (level < r.levelAfter) {
      const need = xpForLevel(level);
      steps.push({ level, from, to: need, need });
      level++;
      from = 0;
    }
    steps.push({ level, from, to: r.xpAfter, need: xpForLevel(level) });
    let t = 700;
    for (const st of steps) {
      this.timers.push(window.setTimeout(() => {
        lv.textContent = String(st.level);
        fill.style.transition = 'none';
        fill.style.width = `${(st.from / st.need) * 100}%`;
        void fill.offsetWidth;
        fill.style.transition = 'width .9s cubic-bezier(.2,.8,.2,1)';
        fill.style.width = `${Math.min(100, (st.to / st.need) * 100)}%`;
        txt.textContent = `${st.to.toLocaleString()} / ${st.need.toLocaleString()} XP`;
        if (st.level > r.levelBefore) {
          lv.classList.add('up');
          audio.play2d('levelup', 0.8);
        }
      }, t));
      t += 1000;
    }
  }

  /** A concrete "next thing" so the player always has a reason to queue again. */
  private nextGoal(p: Profile): string | null {
    const lockedWeapon = Object.values(WEAPONS).filter((w) => w.unlockLevel > p.level).sort((a, b) => a.unlockLevel - b.unlockLevel)[0];
    const toLevel = xpForLevel(p.level) - p.xp;
    if (lockedWeapon) return `Next up: ${lockedWeapon.name} “${lockedWeapon.nickname}” unlocks at level ${lockedWeapon.unlockLevel} — ${toLevel.toLocaleString()} XP to level ${p.level + 1}.`;
    const open = p.challenges.filter((c) => !c.done).sort((a, b) => b.progress / b.target - a.progress / a.target)[0];
    if (open) return `Closest challenge: ${open.text} (${open.progress}/${open.target}) — +${open.reward} credits.`;
    return null;
  }

  dispose(): void {
    for (const t of this.timers) clearTimeout(t);
    this.el.remove();
  }
}

function tile(v: string, k: string): HTMLElement {
  return h('div', { class: 'stat-tile' }, h('div', { class: 'v' }, v), h('div', { class: 'k' }, k));
}

function teamBlock(f: (typeof FACTIONS)[string], score: number, mine: boolean, won: boolean): HTMLElement {
  return h('div', { class: 'pd', title: f.name, style: { width: '200px', borderColor: won ? 'var(--gold)' : mine ? 'var(--friend)' : '' } },
    factionBadge(f),
    h('div', { class: 'rk', style: { marginTop: '8px', color: won ? 'var(--gold)' : '' } }, String(score)),
    h('div', { class: 'muted', style: { fontSize: '11px', letterSpacing: '.14em' } }, mine ? 'YOUR TEAM' : 'OPPOSITION'),
    f.name !== f.short ? h('div', { class: 'muted', style: { fontSize: '11px', marginTop: '2px', opacity: '.7' } }, f.name) : null,
  );
}

function pick<T>(a: T[]): T {
  return a[Math.floor(Math.random() * a.length)]!;
}
