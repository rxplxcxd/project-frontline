import { audio } from '../audio/audio';
import type { Settings } from '../core/store';
import {
  ACTIONS,
  DEFAULT_BINDS,
  detectProfile,
  keyLabel,
  PAD_BINDS,
  padLabel,
  PROFILE_LABEL,
  PROFILES,
  rebind,
  rebindPad,
  resolveBinds,
  resolvePadBinds,
  type Action,
  type AimPrefs,
  type InputProfile,
} from '../game/controls';
import { h, toast } from './dom';
import { icon } from './icons';
import { seg, setRow, toggle } from './widgets';
import { LAYOUT_SLOTS, normalizeSlots } from './touchLayout';
import { openTouchEditor } from './touchEditor';

/**
 * Settings → Controls (directive: mobile control system): input profile, Smart Aim-on-Fire per
 * profile, sensitivities, movement, touch layouts and the layout editor, key and controller
 * bindings. Sections keep the list short on a phone.
 */

type Section = 'general' | 'aim' | 'move' | 'touch' | 'keys' | 'pad';
const SECTIONS: [Section, string][] = [['general', 'General'], ['aim', 'Aiming'], ['move', 'Movement'], ['touch', 'Touch'], ['keys', 'Keyboard'], ['pad', 'Controller']];
let section: Section = 'general';
let aimProfile: InputProfile | null = null;
let keyProfile: 'kbm' | 'touchpad' = 'kbm';
/** the running key / button capture, so leaving the tab ends it */
let stopCapture: (() => void) | null = null;

export interface ControlsContext {
  /** the profile in use right now (Auto resolves to the device last touched) */
  activeProfile?: InputProfile;
}

export function buildControlsRows(rows: HTMLElement, st: Settings, set: <K extends keyof Settings>(k: K, v: Settings[K]) => void, ctx: ControlsContext = {}): void {
  stopCapture?.();
  ctx.activeProfile ??= (document.documentElement.dataset.input as InputProfile | undefined) || (st.inputProfile !== 'auto' ? st.inputProfile : detectProfile({
    coarse: matchMedia('(pointer: coarse)').matches,
    touchPoints: navigator.maxTouchPoints || 0,
    mobileUA: /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent),
    padActive: false,
  }));
  const rerender = () => {
    rows.replaceChildren();
    buildControlsRows(rows, st, set, ctx);
  };
  const tabs = seg(SECTIONS, section, (v) => {
    section = v as Section;
    rerender();
  });
  tabs.classList.add('ctl-sections');
  rows.appendChild(tabs);

  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const x2 = (v: number) => v.toFixed(2);
  const slider = (k: keyof Settings, label: string, desc: string, min: number, max: number, step: number, fmt: (v: number) => string) => {
    const out = h('output', {}, fmt(st[k] as number));
    const r = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(st[k]), 'aria-label': label }) as HTMLInputElement;
    r.addEventListener('input', () => {
      out.textContent = fmt(Number(r.value));
      set(k, Number(r.value) as never);
    });
    rows.appendChild(setRow(label, desc, r, out));
  };
  const tog = (k: keyof Settings, label: string, desc: string) => rows.appendChild(setRow(label, desc, toggle(!!st[k], (v) => set(k, v as never))));
  const head = (t: string, note = '') => rows.appendChild(h('div', { class: 'ctl-head' }, h('b', {}, t), note ? h('span', {}, note) : null));

  switch (section) {
    case 'general': {
      const opts: [string, string][] = [['auto', 'Auto'], ...PROFILES.map((p) => [p, PROFILE_LABEL[p]] as [string, string])];
      const row = setRow('Input profile',
        `Auto follows the device you used last${ctx.activeProfile ? ` (now: ${PROFILE_LABEL[ctx.activeProfile]})` : ''}. Pick Touchpad on a laptop without a mouse: a browser cannot tell a touchpad from a mouse.`,
        seg(opts, st.inputProfile, (v) => set('inputProfile', v as Settings['inputProfile'])));
      row.classList.add('stack');
      rows.appendChild(row);
      slider('sens', 'Look sensitivity', 'Mouse, touchpad, touch and stick.', 0.1, 3, 0.05, x2);
      slider('sensX', 'Horizontal look', 'Multiplies left / right turning only.', 0.5, 1.5, 0.05, pct);
      slider('sensY', 'Vertical look', 'Multiplies up / down only.', 0.5, 1.5, 0.05, pct);
      tog('invertY', 'Invert vertical look', '');
      tog('haptics', 'Vibration', 'Short buzz on hits, kills and damage (Android; iPhone browsers cannot vibrate).');
      tog('uiSounds', 'Interface sounds', 'Soft clicks on buttons, toggles and in the layout editor.');
      break;
    }
    case 'aim': {
      const p = aimProfile ?? ctx.activeProfile ?? 'touch';
      const row = setRow('Settings for', 'Each input has its own aiming behaviour.', seg(PROFILES.map((q) => [q, PROFILE_LABEL[q]] as [string, string]), p, (v) => {
        aimProfile = v as InputProfile;
        rerender();
      }));
      row.classList.add('stack');
      rows.appendChild(row);
      const prefs = st.aim[p];
      const put = (patch: Partial<AimPrefs>) => set('aim', { ...st.aim, [p]: { ...prefs, ...patch } });
      rows.appendChild(setRow('Aim-on-Fire',
        'Pressing fire raises the sights before the first shot. It never turns your view or locks onto anyone: you still aim yourself.',
        toggle(prefs.aimOnFire, (v) => put({ aimOnFire: v }))));
      const stack = (r: HTMLElement) => (r.classList.add('stack'), rows.appendChild(r));
      stack(setRow('Aim button', 'Hold: aim while held. Toggle: tap on, tap off. While firing: aim only as long as you shoot.',
        seg([['hold', 'Hold'], ['toggle', 'Toggle'], ['fire', 'While firing']], prefs.adsMode, (v) => put({ adsMode: v as AimPrefs['adsMode'] }))));
      stack(setRow('After firing', 'What Aim-on-Fire does when you let go of fire. Sights you raised yourself always stay up.',
        seg([['hip', 'Back to hip'], ['stay', 'Stay aimed'], ['previous', 'As before']], prefs.afterFire, (v) => put({ afterFire: v as AimPrefs['afterFire'] }))));
      stack(setRow('Scoped rifles', 'The fire control raises the telescope first. Then: hold it to look through and let go to shoot, or shoot as soon as the picture is there. A short tap always shoots at once.',
        seg([['release', 'Let go to shoot'], ['ready', 'Shoot when up']], prefs.scopeFire, (v) => put({ scopeFire: v as AimPrefs['scopeFire'] }))));
      stack(setRow('Aim transition', 'How the camera zooms in. The time to steady the sights is the same for everyone.',
        seg([['fast', 'Fast'], ['normal', 'Normal'], ['smooth', 'Smooth']], prefs.adsSpeed, (v) => put({ adsSpeed: v as AimPrefs['adsSpeed'] }))));
      slider('adsSens', 'Aim sensitivity', 'Multiplier while aiming down sights (also scaled by the zoom).', 0.3, 1.5, 0.05, x2);
      slider('scopeSens', 'Scope sensitivity', 'Multiplier through magnified scopes (sniper rifles).', 0.3, 1.5, 0.05, x2);
      rows.appendChild(h('div', { class: 'note' }, 'All other weapons fire at once, while the sights still rise.'));
      break;
    }
    case 'move':
      tog('toggleCrouch', 'Toggle crouch', 'Keyboard and controller: tap to crouch instead of hold. Touch buttons always toggle.');
      tog('autoSprint', 'Auto sprint', 'Always sprint when moving forward.');
      rows.appendChild(h('div', { class: 'note' }, 'Touch: push the stick past its ring to sprint; push further up and let go to keep sprinting (the lock icon lights). Stick size, dead zone and sensitivity are part of each touch layout (Touch → Edit layout).'));
      break;
    case 'touch': {
      const slots = normalizeSlots(st.touchLayouts);
      const row = setRow('Layout in use', 'Five saved layouts. Edit one, then pick it here.', seg(slots.map((s, i) => [String(i), s.name] as [string, string]), String(st.touchSlot), (v) => set('touchSlot', Number(v))));
      row.classList.add('stack');
      rows.appendChild(row);
      rows.appendChild(setRow('Edit layout', 'Drag, resize, hide and test buttons; presets for 2 to 5 fingers.',
        h('button', {
          class: 'btn small',
          onclick: () => openTouchEditor(st, (r) => {
            set('touchLayouts', r.slots);
            set('touchSlot', r.slot);
            set('touchLayout', r.size);
            set('touchOpacity', r.opacity);
            toast(`Saved · ${r.slots[r.slot]!.name} in use`);
          }, rerender),
        }, icon('cursor-move'), 'Edit layout')));
      slider('touchLayout', 'Button size', 'Scales every on-screen button; nothing goes below 44 px.', 0.7, 1.4, 0.05, pct);
      slider('touchOpacity', 'Button opacity', '', 0.3, 1, 0.05, pct);
      slider('touchSens', 'Touch look speed', 'Speed of a finger dragged on the screen.', 0.4, 2.5, 0.05, x2);
      tog('fireLook', 'Drag fire to aim', 'Sliding a finger on the fire button also turns the view.');
      tog('touchLabels', 'Button names', 'Small names under the touch buttons.');
      tog('buttonHaptics', 'Button vibration', 'A tick on each button press (Android).');
      rows.appendChild(h('div', { class: 'note' }, `Up to five fingers at once. Slots: ${LAYOUT_SLOTS}. The screen edges keep clear of the notch, Dynamic Island and home indicator.`));
      break;
    }
    case 'keys': {
      const row = setRow('Bindings for', '', seg([['kbm', PROFILE_LABEL.kbm], ['touchpad', PROFILE_LABEL.touchpad]], keyProfile, (v) => {
        keyProfile = v as 'kbm' | 'touchpad';
        rerender();
      }));
      rows.appendChild(row);
      if (keyProfile === 'touchpad') slider('touchpadSens', 'Touchpad speed', 'Extra look speed for touchpads (short swipes).', 0.5, 3, 0.05, x2);
      const binds = resolveBinds(keyProfile, st.binds?.[keyProfile]);
      const store = (b: typeof binds) => set('binds', { ...(st.binds ?? {}), [keyProfile]: b });
      let group = '';
      for (const a of ACTIONS) {
        if (a.group !== group) head((group = a.group));
        const chips = [0, 1].map((i) => {
          const code = binds[a.id][i];
          return h('button', {
            class: `kchip${code ? '' : ' empty'}`,
            onclick: (e: Event) => capture(e.currentTarget as HTMLElement, 'key', (c) => {
              let next = binds;
              if (i === 0 || !binds[a.id][0]) next = rebind(binds, a.id, c).binds;
              else {
                // second slot: keep the first key, displace the code elsewhere
                const r = rebind(binds, a.id, c);
                r.binds[a.id] = [binds[a.id][0]!, c];
                next = r.binds;
              }
              const disp = ACTIONS.find((x) => x.id !== a.id && binds[x.id].includes(c) && !next[x.id].includes(c));
              if (disp) toast(`${keyLabel(c)} moved from ${disp.label}`);
              store(next);
              rerender();
            }),
          }, code ? keyLabel(code) : '+');
        });
        rows.appendChild(setRow(a.label, '', ...chips));
      }
      rows.appendChild(setRow('Reset keys', '', h('button', { class: 'btn small', onclick: () => {
        store({ ...DEFAULT_BINDS[keyProfile] });
        audio.play2d('ui_back', 0.3, 1, 'ui');
        rerender();
      } }, icon('undo'), 'Defaults')));
      break;
    }
    case 'pad': {
      const binds = resolvePadBinds(st.padBinds);
      rows.appendChild(h('div', { class: 'note' }, 'Standard mapping (Xbox-style names). Aim and fire stay on their own buttons; controllers get no aim assistance.'));
      let group = '';
      for (const a of ACTIONS) {
        if (a.group !== group) head((group = a.group));
        const b = binds[a.id];
        rows.appendChild(setRow(a.label, '', h('button', {
          class: `kchip${b >= 0 ? '' : ' empty'}`,
          onclick: (e: Event) => capture(e.currentTarget as HTMLElement, 'pad', (c) => {
            const r = rebindPad(binds, a.id as Action, Number(c));
            if (r.displaced) toast(`${padLabel(Number(c))} moved from ${ACTIONS.find((x) => x.id === r.displaced)!.label}`);
            set('padBinds', r.binds);
            rerender();
          }),
        }, b >= 0 ? padLabel(b) : 'none')));
      }
      rows.appendChild(setRow('Reset controller', '', h('button', { class: 'btn small', onclick: () => {
        set('padBinds', { ...PAD_BINDS });
        audio.play2d('ui_back', 0.3, 1, 'ui');
        rerender();
      } }, icon('undo'), 'Defaults')));
      break;
    }
  }
}

/** Waits for one key / mouse button (or controller button) and hands its code over. Esc cancels. */
function capture(el: HTMLElement, kind: 'key' | 'pad', done: (code: string) => void): void {
  stopCapture?.();
  const before = el.textContent;
  el.classList.add('capturing');
  el.textContent = kind === 'key' ? 'Press a key…' : 'Press a button…';
  audio.play2d('ui_select', 0.3, 1, 'ui');
  let raf = 0;
  const timer = setTimeout(() => stop(), 8000);
  const finish = (code: string) => {
    stop(false);
    audio.play2d('ui_confirm', 0.35, 1, 'ui');
    done(code);
  };
  const onKey = (e: KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.code === 'Escape') stop();
    else if (kind === 'key') finish(e.code);
  };
  const onMouse = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    finish(`Mouse${e.button}`);
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    finish(e.deltaY < 0 ? 'WheelUp' : 'WheelDown');
  };
  const pressed = new Set<number>();
  const poll = () => {
    for (const gp of navigator.getGamepads?.() ?? []) {
      if (!gp) continue;
      for (let i = 0; i < gp.buttons.length; i++) {
        const on = gp.buttons[i]!.pressed;
        if (on && !pressed.has(i)) return finish(String(i));
        if (!on) pressed.delete(i);
      }
    }
    raf = requestAnimationFrame(poll);
  };
  const stop = (restore = true) => {
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    removeEventListener('keydown', onKey, true);
    removeEventListener('mousedown', onMouse, true);
    removeEventListener('wheel', onWheel, true);
    el.classList.remove('capturing');
    if (restore) el.textContent = before;
    stopCapture = null;
  };
  const stopThis = () => stop();
  stopCapture = stopThis;
  if (kind === 'key') {
    addEventListener('keydown', onKey, true);
    // arm mouse capture after the click that opened it has finished
    setTimeout(() => {
      if (stopCapture !== stopThis) return;
      addEventListener('mousedown', onMouse, true);
      addEventListener('wheel', onWheel, { capture: true, passive: false });
    }, 0);
  } else {
    // buttons already held when capture starts do not count
    for (const gp of navigator.getGamepads?.() ?? []) gp?.buttons.forEach((b, i) => b.pressed && pressed.add(i));
    addEventListener('keydown', onKey, true);
    raf = requestAnimationFrame(poll);
  }
}
