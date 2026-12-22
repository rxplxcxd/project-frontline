import { saveSettings, type Settings } from '../core/store';
import { buildSettingsRows, modal } from './menu';
import { h } from './dom';

/** In-match pause overlay. Offline matches freeze; online matches keep running. */
export class PauseMenu {
  readonly el: HTMLElement;
  private tab = 'controls';
  private rows: HTMLElement;

  constructor(
    private root: HTMLElement,
    private settings: Settings,
    online: boolean,
    private actions: { resume: () => void; leave: () => void; changed: (s: Settings, k: keyof Settings) => void },
  ) {
    this.rows = h('div', { class: 'scroll', style: { maxHeight: '40vh' } });
    const tabs = h('div', { class: 'seg' });
    for (const [id, label] of [['controls', 'Controls'], ['hud', 'HUD'], ['gameplay', 'Gameplay'], ['audio', 'Audio'], ['access', 'Access']] as const) {
      const b = h('button', {
        class: id === this.tab ? 'on' : '',
        onclick: () => {
          tabs.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
          b.classList.add('on');
          this.tab = id;
          this.renderRows();
        },
      }, label);
      tabs.appendChild(b);
    }
    this.renderRows();
    const resume = h('button', { class: 'btn primary', onclick: () => this.actions.resume() }, 'Resume');
    const leave = h('button', {
      class: 'btn',
      onclick: () => {
        const m = modal('Leave match?', [h('div', { class: 'muted' }, online ? 'You will leave the server. Progress from an unfinished match is not saved.' : 'Progress from this match will not be saved.')], [
          ['Stay', () => true],
          ['Leave', () => {
            this.actions.leave();
            return true;
          }, true],
        ]);
        this.root.appendChild(m);
      },
    }, 'Leave match');
    this.el = h('div', { class: 'pause' }, h('div', { class: 'box panel', style: { width: 'min(620px, 94vw)' } },
      h('h2', {}, online ? 'Menu' : 'Paused'),
      online ? h('div', { class: 'muted', style: { fontSize: '12px' } }, 'The match continues while this menu is open.') : null,
      h('div', { class: 'row' }, resume, leave),
      tabs,
      this.rows,
    ));
    root.appendChild(this.el);
    resume.focus();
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
