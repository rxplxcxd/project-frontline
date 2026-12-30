import type { Profile } from '@frontline/game-core';
import { said, type Account } from '../core/account';
import type { Pick } from '../core/sync';
import { h, toast } from './dom';
import { modal, setRow } from './widgets';

const STATE = { never: '', busy: 'Saving…', offline: 'No connection. Goes on by itself.', waits: 'Waits for your choice.', failed: 'The account could not be reached. Your progress is safe on this device.' };
const when = (t: number): string => (t ? `Saved ${new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.` : '');
export const stateOf = (a: Account): string => {
  const v = a.view;
  return v.phase === 'guest' ? 'Playing without an account. Your progress is kept on this device only.' : v.phase === 'loading' ? 'Signing in…' : v.synced === 'done' ? when(v.at) : STATE[v.synced];
};

/** The line about the account in the settings, kept up to date while it is shown. */
export function accountRow(a: Account, root: HTMLElement): HTMLElement {
  const b = h('button', { class: 'btn small', id: 'account', onclick: () => root.appendChild(accountDialog(a, root)) }), row = setRow('Account', ' ', b), d = row.querySelector('.ds')!;
  const draw = (): void => {
    if (row.isConnected || !d.textContent!.trim()) {
      d.textContent = a.view.phase === 'in' ? `${a.view.email}. ${stateOf(a)}` : stateOf(a);
      b.textContent = a.view.phase === 'in' ? 'Manage' : 'Sign in';
    }
  };
  draw();
  a.onChange = draw;
  return row;
}

export function accountDialog(a: Account, root: HTMLElement): HTMLElement {
  return a.view.phase === 'in' ? manage(a, root) : sign(a);
}

function sign(a: Account): HTMLElement {
  const mail = h('input', { type: 'email', name: 'email', autocomplete: 'username', inputmode: 'email', placeholder: 'E-mail', 'aria-label': 'E-mail' }) as HTMLInputElement;
  const pass = h('input', { type: 'password', name: 'password', autocomplete: 'current-password', placeholder: 'Password', 'aria-label': 'Password' }) as HTMLInputElement;
  const note = h('p', { class: 'acc-note', role: 'status' });
  let busy = false;
  const run = (what: () => Promise<void>, done: string, shut = true) => async (): Promise<void> => {
    if (busy) return;
    busy = true;
    box.classList.add('busy');
    note.textContent = 'One moment…';
    try {
      await what();
      if (shut) box.remove();
      else note.textContent = done;
      if (shut) toast(done);
    } catch (e) {
      note.textContent = said(e);
    }
    busy = false;
    box.classList.remove('busy');
  };
  const enter = run(() => a.enter(mail.value.trim(), pass.value), 'Signed in');
  const fresh = run(() => (pass.value.length < 8 ? Promise.reject(Object.assign(new Error(), { code: 'auth/weak-password' })) : a.register(mail.value.trim(), pass.value)), 'Account made. A letter to confirm your e-mail is on its way.');
  const google = h('button', { class: 'btn', type: 'button', id: 'acc-google', disabled: true, onclick: () => void run(() => a.google(), 'Signed in')() }, 'Continue with Google') as HTMLButtonElement;
  const form = h('form', { class: 'acc' }, mail, pass,
    h('div', { class: 'acc-row' }, h('button', { class: 'btn primary', type: 'submit', id: 'acc-enter' }, 'Sign in'), h('button', { class: 'btn', type: 'button', id: 'acc-new', onclick: () => void fresh() }, 'New account')),
    h('div', { class: 'acc-row' }, google, h('button', { class: 'btn ghost', type: 'button', id: 'acc-forgot', onclick: () => void run(() => a.forgot(mail.value.trim()), 'If there is an account with this e-mail, a letter with a link is on its way.', false)() }, 'Forgot password')),
    note);
  form.addEventListener('submit', (e) => (e.preventDefault(), void enter()));
  const box = modal('Sign in', [
    h('p', { class: 'fall' }, 'An account takes your progress to every device. You can play without one.'),
    form,
    h('p', { class: 'fall small' }, 'Kept with Google Firebase: your e-mail, callsign, progress and match history. No advertising, nothing is passed on. You can delete all of it here at any time.'),
  ], [['Close', () => true]]);
  a.load().then(() => (google.disabled = false), (e) => (note.textContent = said({ code: 'auth/network-request-failed', e })));
  return box;
}

function manage(a: Account, root: HTMLElement): HTMLElement {
  const state = h('p', { class: 'fall', role: 'status', id: 'acc-state' }, stateOf(a)), was = a.onChange;
  a.onChange = () => (was(), state.isConnected && (state.textContent = stateOf(a)));
  const act = (what: () => Promise<void>, done: string) => () => {
    what().then(() => (box.remove(), toast(done)), (e) => (state.textContent = said(e)));
  };
  const box = modal('Your account', [
    h('p', { class: 'fall' }, h('b', {}, a.view.email), a.view.checked ? '' : ' (not confirmed yet: the letter may be in the spam folder)'),
    state,
    h('div', { class: 'acc-row' },
      h('button', { class: 'btn small', type: 'button', id: 'acc-now', onclick: () => void a.now() }, 'Save now'),
      h('button', { class: 'btn small', type: 'button', id: 'acc-leave', onclick: act(() => a.leave(), 'Signed out. Your progress stays on this device.') }, 'Sign out'),
      h('button', { class: 'btn small', type: 'button', id: 'acc-erase', onclick: () => root.appendChild(modal('Delete the account?', [h('p', { class: 'fall' }, 'E-mail, progress and match history are deleted from the service for good. What is on this device stays.')], [
        ['Cancel', () => true],
        ['Delete', () => (act(() => a.erase(), 'Account deleted')(), true), true],
      ])) }, 'Delete account')),
  ], [['Close', () => true]]);
  return box;
}

/** Progress on this device and in the account that never met: which one goes on? */
export const askWhich = (root: () => HTMLElement) => (mine: Profile, account: Profile, both: boolean): Promise<Pick | null> => new Promise((done) => {
  const n = (v: number) => Math.round(v).toLocaleString('en-US'), row = (l: string, x: string, y: string) => h('tr', {}, h('th', { scope: 'row' }, l), h('td', {}, x), h('td', {}, y));
  const pick = (v: Pick | null) => () => (done(v), true);
  root().appendChild(modal('Which progress goes on?', [
    h('table', { class: 'swap' }, h('tr', {}, h('td'), h('th', { scope: 'col' }, 'This device'), h('th', { scope: 'col' }, 'Account')),
      row('Callsign', mine.name, account.name), row('Level', n(mine.level), n(account.level)), row('Credits', n(mine.credits), n(account.credits)), row('Matches', n(mine.stats.matches), n(account.stats.matches))),
    h('p', { class: 'fall' }, both ? 'Both can be added up: levels, credits, unlocks and matches of both.' : 'The same matches are in both, so they cannot be added up.', ' The profile of now is kept on this device until the next import or reset.'),
  ], [['Later', pick(null)], ['This device', pick('mine')], ['Account', pick('account'), !both], ...(both ? [['Add both up', pick('both'), true] as [string, () => boolean, boolean]] : [])]));
});
