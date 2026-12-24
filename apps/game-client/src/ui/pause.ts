import { saveSettings, type Settings } from '../core/store';
import { h } from './dom';
import { buildSettingsRows } from './settingsRows';
import { modal } from './widgets';
import './hud/screens.css';

const TABS = [['controls', 'Controls'], ['hud', 'HUD'], ['gameplay', 'Gameplay'], ['audio', 'Audio'], ['access', 'Accessibility']] as const;

/** In-match pause overlay. Offline matches freeze; online matches keep running; training ends here and nowhere else. */
export class PauseMenu {
  readonly el: HTMLElement;
  private tab: string = 'controls';
  private rows = h('div', { class: 'p-rows' });

  constructor(
    private root: HTMLElement,
    private settings: Settings,
    kind: 'online' | 'offline' | 'training',
    /** Mode and operation, under the title. */
    where: string,
    private actions: { resume: () => void; leave: () => void; changed: (s: Settings, k: keyof Settings) => void },
  ) {
    const tabs = h('nav', { class: 'p-tabs' });
    for (const [id, label] of TABS) {
      const b = h('button', {
        class: id === this.tab ? 'on' : '',
        onclick: () => {
          for (const x of tabs.children) x.classList.toggle('on', x === b);
          this.tab = id;
          this.renderRows();
          this.rows.scrollTop = 0;
        },
      }, label);
      tabs.appendChild(b);
    }
    this.renderRows();
    const online = kind === 'online', training = kind === 'training';
    const resume = h('button', { class: 'btn primary', onclick: () => this.actions.resume() }, 'Resume');
    const leave = h('button', {
      class: 'btn',
      onclick: () => (training ? this.actions.leave() : this.root.appendChild(modal('Leave the match?', [h('div', { class: 'muted' }, online ? 'You leave the server. An unfinished match does not count towards your progress.' : 'An unfinished match does not count towards your progress.')], [
        ['Stay', () => true],
        ['Leave', () => {
          this.actions.leave();
          return true;
        }, true],
      ]))),
    }, training ? 'End training' : 'Leave match');
    this.el = h('div', { class: 'pause' }, h('div', { class: 'p-box' },
      h('div', { class: 'p-side' },
        h('h2', {}, online ? 'Menu' : 'Paused'),
        h('div', { class: 'p-where' }, where, online ? h('em', {}, 'The match goes on') : null),
        tabs,
        h('div', { class: 'p-act' }, resume, leave)),
      this.rows));
    root.appendChild(this.el);
    resume.focus({ preventScroll: true });
  }

  private renderRows(): void {
    this.rows.innerHTML = '';
    buildSettingsRows(this.rows, this.tab, this.settings, (k, v) => {
      this.settings[k] = v;
      saveSettings(this.settings);
      this.actions.changed(this.settings, k);
    });
  }

  dispose(): void {
    this.el.remove();
  }
}
