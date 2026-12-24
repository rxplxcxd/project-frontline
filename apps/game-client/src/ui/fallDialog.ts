import { MAP_LIST } from '@frontline/game-core';
import { diary } from '../core/diary';
import { STEPS } from '../core/loading';
import { h, titleCase, toast } from './dom';
import { modal } from './widgets';

/** Puts a report about this visit and the last one on the clipboard. */
export function copyDetails(): void {
  const t = diary.text();
  void (navigator.clipboard?.writeText(t) ?? Promise.reject(new Error('no clipboard'))).then(() => toast('Details copied'), () => {
    // no clipboard without a secure page: shown to be copied by hand
    const box = h('textarea', { readonly: 'true', rows: '12', style: { width: '100%', font: '11px var(--mono)' } }) as HTMLTextAreaElement;
    box.value = t;
    document.getElementById('ui')!.appendChild(modal('Details', [box], [['Close', () => true, true]]));
    box.select();
  });
}

/**
 * The device closed the game in the middle of everything: says what is known about it and offers
 * what helps. `lighter`: takes the next simpler graphics and starts again; null when there are none.
 */
export function fallDialog(host: HTMLElement, lighter: (() => void) | null): void {
  const b = diary.before;
  if (!b) return;
  const map = titleCase(MAP_LIST.find((m) => m.id === b.map)?.name ?? ''), at = Object.values(STEPS).find((s) => s === b.step), end = b.lines[b.lines.length - 1]?.[0] ?? 0;
  const from = b.lines.filter(([, l]) => l.startsWith(b.doing)).pop()?.[0] ?? 0, secs = Math.round(end - from);
  const when = {
    start: `while it was starting${at ? ` ("${at}")` : ''}`,
    loading: `while ${map || 'a map'} was loading${at ? ` ("${at}", after ${secs} s)` : ''}`,
    match: `during a match${map ? ` on ${map}` : ''}`,
    results: 'while the results were shown',
    menu: 'in the menu',
    left: '',
  }[b.doing];
  const again = diary.falls > 1 ? ` That was the ${['', '', 'second', 'third', 'fourth'][Math.min(4, diary.falls)]} time in a row.` : '';
  host.appendChild(modal('The game was closed by your device', [
    h('p', { class: 'fall' }, `It happened ${when}.${again}`),
    h('p', { class: 'fall' }, `The usual cause is that memory ran out. Closing other apps and tabs helps${lighter ? ', and so do lighter graphics' : ''}.`),
  ], [
    ['Copy details', () => (copyDetails(), false)],
    [lighter ? 'Keep my settings' : 'Close', () => true, !lighter],
    ...(lighter ? [['Lighter graphics', () => (lighter(), true), true] as [string, () => boolean, boolean]] : []),
  ]));
}
