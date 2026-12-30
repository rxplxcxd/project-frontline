import type { Profile } from '@frontline/game-core';
import { formerProfile, fromFile, profileFile, replaceProfile, resetProfile, saveState } from '../../core/store';
import { accountRow } from '../accountDialog';
import { h, toast } from '../dom';
import { buildSettingsRows } from '../settingsRows';
import { modal } from '../widgets';
import { list, tabs, type Page, type Shell } from './page';

type TabId = 'gameplay' | 'controls' | 'graphics' | 'hud' | 'audio' | 'access' | 'data' | 'credits';
const TABS: [TabId, string][] = [['gameplay', 'Gameplay'], ['controls', 'Controls'], ['graphics', 'Graphics'], ['hud', 'HUD'], ['audio', 'Audio'], ['access', 'Accessibility'], ['data', 'Profile data'], ['credits', 'Credits']];
let last: TabId = 'gameplay';

/** The control room. */
export class SettingsPage implements Page {
  readonly el = h('div', { class: 'mn-page p-settings' });
  private rows = list('mn-rows');
  private bar = tabs(TABS, last, (id) => this.show(id));

  constructor(private readonly m: Shell, private readonly replaced: (p: Profile) => void) {
    this.el.append(h('section', { class: 'mn-p a-main', 'aria-label': 'Settings' }, this.bar.el, this.rows), h('div', { class: 'mn-free', 'data-free': '' }));
    this.bar.pick(last);
  }

  first(): HTMLElement | null {
    return this.bar.el.querySelector<HTMLElement>('.on');
  }
  scroller(): HTMLElement | null {
    return this.rows;
  }

  private show(id: TabId): void {
    last = id;
    this.rows.replaceChildren();
    this.rows.scrollTop = 0;
    const m = this.m;
    buildSettingsRows(this.rows, id, m.settings, (k, v) => m.set(k, v), {
      profile: m.profile,
      stage: m.stage,
      reset: () => m.root.appendChild(modal('Reset the profile?', [h('p', { class: 'fall' }, 'Level, unlocks, credits and statistics on this device are replaced by a new start. The old profile is kept on this device until the next reset or import.')], [
        ['Cancel', () => true],
        ['Reset', () => {
          this.replaced(resetProfile(m.profile));
          toast('Profile reset');
          this.show('data');
          return true;
        }, true],
      ])),
      account: m.account && (() => accountRow(m.account!, m.root)),
      kept: saveState().kept,
      exportProfile: () => void this.give(),
      importProfile: () => this.take(),
      former: formerProfile(),
      bringBack: (p) => this.offer('Bring back the old profile?', p, 'Profile brought back'),
    });
  }

  /** As a file: into the downloads, or on phones to wherever its owner sends it. */
  private async give(): Promise<void> {
    const name = `frontline-${this.m.profile.name}-${new Date().toISOString().slice(0, 10)}.json`.replace(/ /g, '-');
    const file = new File([profileFile(this.m.profile)], name, { type: 'application/json' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'FRONTLINE profile' });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    const a = h('a', { href: URL.createObjectURL(file), download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }

  private take(): void {
    const pick = h('input', { type: 'file', accept: '.json,application/json,text/plain' }) as HTMLInputElement;
    pick.addEventListener('change', async () => {
      const f = pick.files?.[0];
      if (!f) return;
      const p = f.size < 4e6 ? fromFile(await f.text().catch(() => '')) : null;
      if (!p) return void toast('This file holds no FRONTLINE profile. Nothing was changed.', '', 6000);
      this.offer('Import this profile?', p, 'Profile imported');
    });
    pick.click();
  }

  private offer(title: string, p: Profile, done: string): void {
    const row = (l: string, a: string, b: string) => h('tr', {}, h('th', { scope: 'row' }, l), h('td', {}, a), h('td', {}, b)), n = (v: number) => Math.round(v).toLocaleString('en-US'), now = this.m.profile;
    this.m.root.appendChild(modal(title, [
      h('table', { class: 'swap' }, h('tr', {}, h('td'), h('th', { scope: 'col' }, 'Now'), h('th', { scope: 'col' }, 'Then')),
        row('Callsign', now.name, p.name), row('Level', n(now.level), n(p.level)), row('Credits', n(now.credits), n(p.credits)), row('Matches', n(now.stats.matches), n(p.stats.matches))),
      h('p', { class: 'fall' }, 'The profile of now is kept on this device until the next reset or import.'),
    ], [
      ['Cancel', () => true],
      ['Replace', () => {
        this.replaced(replaceProfile(now, p));
        toast(done);
        this.show('data');
        return true;
      }, true],
    ]));
  }
}
