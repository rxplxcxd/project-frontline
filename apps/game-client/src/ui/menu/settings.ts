import type { Profile } from '@frontline/game-core';
import { resetProfile } from '../../core/store';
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
      reset: () => m.root.appendChild(modal('Reset the profile?', [h('p', { class: 'fall' }, 'Level, unlocks, credits and statistics on this device are deleted. This cannot be undone.')], [
        ['Cancel', () => true],
        ['Reset', () => {
          this.replaced(resetProfile());
          toast('Profile reset');
          return true;
        }, true],
      ])),
      exportProfile: () => {
        const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(m.profile, null, 2)], { type: 'application/json' })), download: 'frontline-profile.json' });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      },
    });
  }
}
