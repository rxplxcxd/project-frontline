import { audio } from '../audio/audio';
import { h } from './dom';
import { pushLayer } from './focusNav';

/** Building blocks shared by the main menu, the pause menu and the dialogs. */
export function setRow(label: string, desc: string, ...ctl: (Node | string)[]): HTMLElement {
  return h('div', { class: 'set-row' }, h('div', {}, h('div', { class: 'lb' }, label), desc ? h('div', { class: 'ds' }, desc) : null), h('div', { class: 'ctl' }, ...ctl));
}

export function seg(opts: [string, string][], value: string, onChange: (v: string) => void): HTMLElement {
  const el = h('div', { class: 'seg', role: 'group' });
  for (const [v, label] of opts) {
    const b = h('button', {
      type: 'button',
      class: v === value ? 'on' : '',
      'aria-pressed': String(v === value),
      onclick: () => {
        el.querySelectorAll('button').forEach((x) => {
          x.classList.toggle('on', x === b);
          x.setAttribute('aria-pressed', String(x === b));
        });
        audio.play2d('ui_click', 0.35);
        onChange(v);
      },
    }, label);
    el.appendChild(b);
  }
  return el;
}

export function toggle(on: boolean, onChange: (v: boolean) => void): HTMLElement {
  const el = h('div', { class: `toggle${on ? ' on' : ''}`, role: 'switch', 'aria-checked': String(on), tabindex: '0' });
  const flip = () => {
    const v = !el.classList.contains('on');
    el.classList.toggle('on', v);
    el.setAttribute('aria-checked', String(v));
    audio.play2d('ui_click', 0.35);
    onChange(v);
  };
  el.addEventListener('click', flip);
  el.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      flip();
    }
  });
  return el;
}

/**
 * A question over everything else. The first button is also what Escape and the controller's back button
 * do; a button whose action returns false leaves it open. The caller appends what comes back.
 */
export function modal(title: string, content: Node[], buttons: [string, () => boolean, boolean?][]): HTMLElement {
  const back = h('div', { class: 'modal-back', role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  const row = h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '6px' } });
  let drop = (): void => {};
  const close = (): void => {
    drop();
    back.remove();
  };
  for (const [label, fn, primary] of buttons) row.appendChild(h('button', { class: `btn${primary ? ' primary' : ''}`, type: 'button', onclick: () => fn() && close() }, label));
  back.appendChild(h('div', { class: 'modal panel' }, h('h3', {}, title), ...content, row));
  const from = document.activeElement as HTMLElement | null;
  queueMicrotask(() => {
    if (!back.isConnected) return;
    const off = pushLayer({ el: back, back: () => (buttons.length > 1 && !buttons[0]![1]() ? undefined : close()), first: () => row.querySelector<HTMLElement>('.primary') ?? (row.lastElementChild as HTMLElement) });
    drop = () => {
      off();
      if (from?.isConnected) from.focus({ preventScroll: true });
    };
    if (!back.contains(document.activeElement)) (back.querySelector<HTMLElement>('input, .primary') ?? row.querySelector('button'))?.focus({ preventScroll: true });
  });
  return back;
}
