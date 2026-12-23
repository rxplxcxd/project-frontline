import { h } from '../ui/dom';
import { diary } from './diary';

/** The page is about to start over: nothing else needs to be reported or repaired any more. */
export let leaving = false;

/**
 * The game cannot go on as it is and starts over. Used when the system has taken the graphics
 * memory away (phones do that when another app needs it) and after an error nothing recovers from.
 * Keeping a second copy of everything for such a case would double what the game needs, and make
 * it happen more often.
 */
export function startOver(why: string, what: string, detail: string): void {
  if (leaving) return;
  leaving = true;
  diary.restarting(why);
  // over and over again helps nobody: after the second time the player decides
  const own = diary.restarts <= 2, go = () => location.reload();
  document.body.appendChild(h('div', { class: 'deploying failed over', role: 'alertdialog' },
    h('b', {}, what),
    h('span', { class: 'place' }, `${detail} ${own ? 'The game starts again in a moment.' : 'This has happened several times in a row: closing other apps and tabs helps, and so do lighter graphics in the settings.'}`),
    h('div', { class: 'ways' }, h('button', { class: 'btn primary', type: 'button', onclick: go }, 'Start again'))));
  if (document.pointerLockElement) document.exitPointerLock();
  if (!own) return;
  // in the background the memory would only be taken away again
  const when = () => {
    if (document.hidden) return;
    document.removeEventListener('visibilitychange', when);
    setTimeout(go, 1500);
  };
  document.addEventListener('visibilitychange', when);
  when();
}
