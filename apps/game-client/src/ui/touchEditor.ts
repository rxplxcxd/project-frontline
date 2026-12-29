import { audio } from '../audio/audio';
import type { Settings } from '../core/store';
import { onView, view } from '../core/viewport';
import { STICK_DEFAULT } from '../game/controls';
import { h } from './dom';
import { Hud } from './hud';
import { sampleHud } from './hud/sample';
import './hud/touch.css';
import { icon } from './icons';
import { uiState } from './uiState';
import {
  BUTTON_BY_ID,
  buildFace,
  buttonRect,
  clamp,
  defaultConf,
  defaultSlot,
  fitScale,
  layoutOverlaps,
  rectsOverlap,
  LAYOUT_SLOTS,
  normalizeSlots,
  PILL,
  PRESETS,
  presetSlot,
  TOUCH_BUTTONS,
  type ButtonFace,
  type FireMode2,
  type BtnRect,
  type Insets,
  type PresetId,
  type TouchLayoutSlot,
} from './touchLayout';

/**
 * Touch layout editor. It shows the game as it will look: the real HUD with an invented match state,
 * the real buttons, over the running match (or a picture of one when opened from the main menu).
 * Five layout slots, presets for two to five fingers, drag to move, a corner handle or slider to
 * resize, opacity, visibility, spacing, how each fire button fires and turns the view, move-stick
 * settings, per-element and full resets, overlap warnings, the safe area drawn on screen and a test
 * mode that shows every finger. Nothing is stored until Save.
 */

export interface TouchEditorResult {
  slots: TouchLayoutSlot[];
  slot: number;
  /** global button size and opacity (Settings.touchLayout / touchOpacity) */
  size: number;
  opacity: number;
}

const nameOf = (id: string) => (id === 'stick' ? 'Move stick' : BUTTON_BY_ID.get(id)?.name ?? id);

export function openTouchEditor(st: Settings, save: (r: TouchEditorResult) => void, onClose?: () => void): HTMLElement {
  const slots = normalizeSlots(JSON.parse(JSON.stringify(st.touchLayouts ?? [])));
  let cur = clamp(st.touchSlot | 0, 0, LAYOUT_SLOTS - 1);
  let size = st.touchLayout || 1;
  let opacity = st.touchOpacity ?? 0.85;
  let selected = 'fire';
  let testing = false;
  let dirty = false;
  const sound = (k: string, v = 0.3) => {
    if (st.uiSounds !== false) audio.play2d(k, v, 1, 'ui');
  };
  const slot = () => slots[cur]!;
  const changed = () => {
    dirty = true;
  };

  // ------------------------------------------------------------------ scene
  // `touch-ui` lays the HUD out for touch even when the editor is opened with a mouse
  const inMatch = uiState.inMatch;
  const overlay = h('div', { class: `touch-editor touch-ui${inMatch ? '' : ' te-scene'}`, role: 'dialog', 'aria-label': 'Touch layout editor' });
  const safe = h('div', { class: 'te-safe' }, h('span', {}, 'Safe area'));
  const hud = h('div', { class: 'te-hud' });
  const stage = h('div', { class: 'te-stage touch' });
  overlay.append(hud, safe, stage);

  const preview = new Hud(hud);
  const sample = sampleHud(preview, { device: 'touch', binds: {} as never, pad: {} as never, ps: false });
  document.documentElement.classList.add('te-open');

  const els = new Map<string, HTMLElement>();
  const faces = new Map<string, ButtonFace>();
  for (const def of TOUCH_BUTTONS) {
    const el = h('div', {});
    const face = buildFace(el, def);
    faces.set(def.id, face);
    if (def.face === 'weapon') {
      const w = sample.slots[def.id === 'slot1' ? 0 : 1]!;
      face.weapon?.set(w);
      el.classList.toggle('active', w.active);
    }
    if (def.face === 'item' && sample.items) face.item?.set(def.id === 'nade' ? sample.items.nade : def.id === 'heal' ? sample.items.med : sample.items.plate);
    if (def.context) el.append(h('em', { class: 'te-ctx' }, def.context === 'interact' ? 'near things' : def.context === 'throw' ? 'grenade in hand' : def.context === 'scope' ? 'behind a scope' : def.context === 'dark' ? 'dark maps' : 'third person'));
    els.set(def.id, el);
    stage.appendChild(el);
    dragMove(el, def.id);
  }
  const stickEl = h('div', { class: 'stick te-stick', 'data-id': 'stick' }, h('i'), h('span', { class: 'te-stick-l' }, ''));
  stage.appendChild(stickEl);
  dragMove(stickEl, 'stick');
  const handle = h('div', { class: 'te-handle', 'aria-label': 'Resize' }, icon('expand'));
  stage.appendChild(handle);
  dragResize(handle);

  // ------------------------------------------------------------------ panel
  const slotBar = h('div', { class: 'te-slots' });
  const nameIn = h('input', { type: 'text', maxlength: '20', class: 'te-name', 'aria-label': 'Layout name' }) as HTMLInputElement;
  nameIn.addEventListener('input', () => {
    slot().name = nameIn.value.slice(0, 20) || `Layout ${cur + 1}`;
    changed();
    renderSlots();
  });
  const presetSel = h('select', { class: 'te-preset', 'aria-label': 'Preset' },
    h('option', { value: '' }, 'Preset…'),
    ...PRESETS.map((p) => h('option', { value: p.id }, p.label)),
    h('option', { value: 'default' }, 'Default'),
  ) as HTMLSelectElement;
  presetSel.addEventListener('change', () => {
    const v = presetSel.value;
    presetSel.value = '';
    if (!v) return;
    const name = slot().name;
    slots[cur] = v === 'default' ? defaultSlot(name) : presetSlot(v as PresetId, name);
    const p = PRESETS.find((x) => x.id === v);
    setStatus(p ? `${p.label}: ${p.blurb}` : 'Default layout loaded.');
    sound('ui_switch');
    changed();
    renderAll();
  });

  const selName = h('b', { class: 'te-selname' });
  const selCtl = h('div', { class: 'te-selctl' });
  const status = h('div', { class: 'te-status', 'aria-live': 'polite' });
  const hidden = h('div', { class: 'te-hidden' });
  let statusMsg = '';
  const setStatus = (m: string) => {
    statusMsg = m;
    renderStatus();
  };

  const btn = (label: string, fn: () => void, cls = '', ico?: string, aria?: string) =>
    h('button', { class: `btn small ${cls}`, onclick: fn, 'aria-label': aria ?? label }, ...(ico ? [icon(ico)] : []), label ? h('span', { class: 'bl' }, label) : null);
  const close = () => {
    overlay.remove();
    document.documentElement.classList.remove('te-open');
    offView();
    onClose?.();
  };
  // one compact bar on top; the inspector and the "more" card float on the half of the screen
  // away from the selected control, so they never cover what is being edited
  const bar = h('div', { class: 'te-bar' },
    slotBar, presetSel,
    btn('Test', () => setTesting(true), '', 'controller'),
    btn('', () => {
      more.classList.toggle('open');
      sound(more.classList.contains('open') ? 'ui_open' : 'ui_close', 0.2);
      layout();
    }, 'te-morebtn', 'settings-02', 'Layout options'),
    btn('Cancel', () => {
      sound('ui_back');
      close();
    }),
    btn('Save', () => {
      sound('ui_confirm', 0.4);
      save({ slots, slot: cur, size, opacity });
      close();
    }, 'primary', 'save'),
  );
  const inspector = h('div', { class: 'te-card te-inspect' },
    h('div', { class: 'te-cardhead' }, selName, h('button', { class: 'te-x', 'aria-label': 'Close', onclick: () => select('') }, icon('x-cancel'))),
    selCtl,
  );
  const more = h('div', { class: 'te-card te-more' },
    h('div', { class: 'te-cardhead' }, h('b', {}, 'Layout'), h('button', { class: 'te-x', 'aria-label': 'Close', onclick: () => {
      more.classList.remove('open');
      layout();
    } }, icon('x-cancel'))),
    nameIn,
    range('Spacing', 0.8, 1.3, 0.01, () => slot().spacing, (v) => (slot().spacing = v), pct),
    range('All buttons', 0.7, 1.4, 0.05, () => size, (v) => (size = v), pct),
    range('Opacity', 0.3, 1, 0.05, () => opacity, (v) => (opacity = v), pct),
    hidden,
    btn('Reset layout', () => {
      const name = slot().name;
      slots[cur] = defaultSlot(name);
      sound('ui_back');
      setStatus('Every control of this layout is back to its default place.');
      changed();
      renderAll();
    }, '', 'undo'),
  );
  overlay.append(bar, status, inspector, more);
  // a tap on empty space clears the selection
  stage.addEventListener('pointerdown', (e) => {
    if (e.target === stage && !testing) select('');
  });

  // test mode: fingers and pressed buttons
  const testBar = h('div', { class: 'te-testbar' },
    h('span', { class: 'te-fingers' }, 'Touch the screen with up to five fingers'),
    btn('Done', () => setTesting(false), 'primary'),
  );
  const fingerLayer = h('div', { class: 'te-fingerlayer' });
  overlay.append(testBar, fingerLayer);
  const fingers = new Map<number, HTMLElement>();
  const testTouch = (e: TouchEvent) => {
    // the test bar's own button must still get its click
    if (!testing || (e.target as HTMLElement).closest?.('.te-testbar')) return;
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      let dot = fingers.get(t.identifier);
      if (e.type === 'touchend' || e.type === 'touchcancel') {
        dot?.remove();
        fingers.delete(t.identifier);
        continue;
      }
      if (!dot) {
        dot = h('i', { class: 'te-finger' }, String(fingers.size + 1));
        fingers.set(t.identifier, dot);
        fingerLayer.appendChild(dot);
        if (e.type === 'touchstart') sound('ui_tick', 0.2);
      }
      dot.style.transform = `translate(${t.clientX}px, ${t.clientY}px)`;
      dot.dataset.on = hitButton(t.clientX, t.clientY) ?? '';
    }
    const on = new Set([...fingers.values()].map((d) => d.dataset.on).filter(Boolean) as string[]);
    for (const [id, el] of els) el.classList.toggle('press', on.has(id));
    (testBar.firstChild as HTMLElement).textContent = fingers.size
      ? `${fingers.size} finger${fingers.size > 1 ? 's' : ''}${on.size ? ' · ' + [...on].map(nameOf).join(' + ') : ''}`
      : 'Touch the screen with up to five fingers';
  };
  for (const ev of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) overlay.addEventListener(ev, testTouch, { passive: false });
  // no pinch zoom / page gestures while the editor is open (iOS Safari)
  overlay.addEventListener('gesturestart', (e) => e.preventDefault());

  function setTesting(v: boolean): void {
    testing = v;
    overlay.classList.toggle('testing', v);
    for (const d of fingers.values()) d.remove();
    fingers.clear();
    for (const el of els.values()) el.classList.remove('press');
    sound(v ? 'ui_open' : 'ui_close');
    renderAll();
  }

  // ------------------------------------------------------------------ geometry
  let ins: Insets = view.ins;
  let rects = new Map<string, BtnRect>();
  const vw = () => view.w;
  const vh = () => view.h;

  function hitButton(x: number, y: number): string | null {
    for (const [id, r] of rects) {
      const def = BUTTON_BY_ID.get(id)!;
      if (!slot().btn[id]!.on) continue;
      if (def.pill ? x >= r.left && x <= r.left + r.w && y >= r.top && y <= r.top + r.h : Math.hypot(x - r.left - r.w / 2, y - r.top - r.h / 2) <= r.w / 2 + 6) return id;
    }
    return null;
  }

  function layout(): void {
    const s = slot();
    rects = new Map();
    safe.style.cssText = `left:${ins.l}px;top:${ins.t}px;right:${ins.r}px;bottom:${ins.b}px`;
    for (const def of TOUCH_BUTTONS) {
      const c = s.btn[def.id]!;
      const r = buttonRect(def, c, size, s.spacing, vw(), vh(), ins);
      rects.set(def.id, r);
      const el = els.get(def.id)!;
      el.style.left = `${r.left}px`;
      el.style.top = `${r.top}px`;
      el.style.width = `${r.w}px`;
      el.style.height = `${r.h}px`;
      el.style.opacity = String(c.on ? clamp(opacity * c.o, 0.15, 1) : 0.22);
      el.classList.toggle('off', !c.on);
      el.classList.toggle('sel', selected === def.id);
      // hidden buttons stay out of the way while testing
      el.style.display = testing && !c.on ? 'none' : '';
    }
    const k = s.stick;
    stickEl.style.width = stickEl.style.height = `${k.size}px`;
    stickEl.style.left = `${ins.l + k.x - k.size / 2}px`;
    stickEl.style.top = `${vh() - ins.b - k.y - k.size / 2}px`;
    stickEl.classList.toggle('sel', selected === 'stick');
    stickEl.classList.toggle('floating', k.mode === 'floating');
    (stickEl.lastChild as HTMLElement).textContent = k.mode === 'floating' ? 'Floating: follows your thumb' : 'Fixed';
    // overlap highlight
    const clash = new Set(layoutOverlaps([...rects.values()].filter((r) => s.btn[r.id]!.on)).flatMap((p) => p.split('/')));
    for (const [id, el] of els) el.classList.toggle('clash', clash.has(id));
    // handle on the selected element
    const sr = selected === 'stick'
      ? { left: ins.l + k.x - k.size / 2, top: vh() - ins.b - k.y - k.size / 2, w: k.size, h: k.size }
      : rects.get(selected);
    if (sr && !testing) {
      handle.style.display = '';
      handle.style.left = `${Math.min(vw() - 30, sr.left + sr.w - 6)}px`;
      handle.style.top = `${Math.max(4, sr.top - 22)}px`;
    } else handle.style.display = 'none';
    const moreOpen = more.classList.contains('open');
    inspector.style.display = !testing && selected && !moreOpen ? '' : 'none';
    more.style.display = !testing && moreOpen ? '' : 'none';
    // floating cards go where they cover the fewest controls, never the selected one
    const card = moreOpen ? more : inspector;
    if (card.style.display !== 'none') {
      const cw = card.offsetWidth || 252, ch = card.offsetHeight || 200, top = card.offsetTop || 92;
      const lefts = [(vw() - cw) / 2, ins.l + 8, vw() - ins.r - 8 - cw];
      const stickR = { left: ins.l + k.x - k.size / 2, top: vh() - ins.b - k.y - k.size / 2, w: k.size, h: k.size };
      const others = [...[...rects.values()].filter((r) => s.btn[r.id]!.on), stickR];
      let best = lefts[0]!, bestScore = Infinity;
      for (const left of lefts) {
        const box = { left, top, w: cw, h: ch };
        let score = sr && rectsOverlap(box, sr) ? 1000 : 0;
        for (const o of others) if (rectsOverlap(box, o)) score += 1;
        if (score < bestScore) {
          best = left;
          bestScore = score;
        }
      }
      card.style.left = `${Math.round(best)}px`;
    }
    renderStatus();
  }

  function renderStatus(): void {
    const s = slot();
    const pairs = layoutOverlaps([...rects.values()].filter((r) => s.btn[r.id]!.on));
    status.classList.toggle('warn', pairs.length > 0);
    status.textContent = pairs.length
      ? `Overlapping: ${pairs.map((p) => p.split('/').map(nameOf).join(' + ')).join(', ')}. Overlapping buttons steal each other's touches.`
      : statusMsg || 'Drag to move · tap to edit · corner handle resizes · controls stay inside the safe area';
  }

  function renderSlots(): void {
    slotBar.replaceChildren(...slots.map((s, i) => h('button', {
      class: `te-slot${i === cur ? ' on' : ''}`,
      title: s.name,
      onclick: () => {
        cur = i;
        sound('ui_select');
        setStatus(`Editing ${s.name}. Save makes it the layout in use.`);
        renderAll();
      },
    }, String(i + 1))));
    nameIn.value = slot().name;
  }

  function renderSel(): void {
    const s = slot();
    selName.replaceChildren();
    selCtl.replaceChildren();
    if (!selected) return;
    if (selected === 'stick') {
      const k = s.stick;
      selName.append(icon('cursor-move'), nameOf('stick'));
      selCtl.append(
        segCtl([['floating', 'Floating'], ['fixed', 'Fixed']], k.mode, (v) => (k.mode = v as 'floating' | 'fixed')),
        range('Size', 100, 240, 2, () => k.size, (v) => (k.size = v), (v) => `${Math.round(v)} px`),
        range('Dead zone', 0, 0.3, 0.01, () => k.dead, (v) => (k.dead = v), pct),
        range('Sensitivity', 0.6, 1.6, 0.05, () => k.sens, (v) => (k.sens = v), (v) => v.toFixed(2)),
        h('div', { class: 'te-inl' },
          check('Push to sprint', () => k.sprint, (v) => (k.sprint = v)),
          btn('Reset', () => {
            s.stick = { ...STICK_DEFAULT };
            sound('ui_back');
            changed();
            renderAll();
          }, '', 'undo'),
        ),
      );
      return;
    }
    const def = BUTTON_BY_ID.get(selected)!;
    const c = s.btn[selected]!;
    if (def.icon) selName.append(icon(def.icon));
    selName.append(nameOf(selected));
    selCtl.append(
      range('Size', 0.6, 1.8, 0.05, () => c.s, (v) => (c.s = v), pct),
      range('Opacity', 0.2, 1, 0.05, () => c.o, (v) => (c.o = v), pct),
      h('div', { class: 'te-inl' },
        check('Visible', () => c.on, (v) => (c.on = v)),
        btn('Reset', () => {
          s.btn[selected] = defaultConf(def);
          sound('ui_back');
          changed();
          renderAll();
        }, '', 'undo'),
      ),
    );
    if (def.cls === 'fire') {
      selCtl.append(
        h('span', { class: 'te-lab' }, 'Fires'),
        segCtl([['hold', 'While held'], ['toggle', 'Tap on / off'], ['release', 'On release']], c.mode ?? 'hold', (v) => (c.mode = v as FireMode2)),
        range('Look speed', 0, 2, 0.05, () => c.look ?? 1, (v) => (c.look = v), (v) => (v < 0.03 ? 'Off' : pct(v))),
        h('span', { class: 'te-note' }, st.fireLook ? 'Drag on the button to aim while you fire. Each fire button has its own speed.' : 'Turning the view on fire buttons is switched off in the control settings.'),
      );
    }
    if (def.context) {
      selCtl.append(h('span', { class: 'te-note' }, { interact: 'Shows only near ziplines, ladders and pouches on the ground.', tpp: 'Shows only where third person is allowed.', throw: 'Shows while a grenade is in your hand.', dark: 'Shows only on dark maps.', scope: 'Shows behind a scope that can be turned. Tap for the next step, draw up or down for anything in between.' }[def.context]));
    }
  }

  function renderHidden(): void {
    const off = TOUCH_BUTTONS.filter((d) => !slot().btn[d.id]!.on);
    hidden.replaceChildren(...(off.length ? [h('span', { class: 'te-note' }, 'Hidden:')] : []), ...off.map((d) => h('button', {
      class: 'chip',
      onclick: () => {
        slot().btn[d.id]!.on = true;
        selected = d.id;
        sound('ui_toggle');
        changed();
        renderAll();
      },
    }, '+ ', nameOf(d.id))));
  }

  function renderAll(): void {
    renderSlots();
    renderSel();
    renderHidden();
    layout();
  }

  function select(id: string): void {
    if (selected !== id && id) sound('ui_tick', 0.18);
    selected = id;
    if (id) more.classList.remove('open');
    renderSel();
    layout();
  }

  // ------------------------------------------------------------------ dragging
  function dragMove(el: HTMLElement, id: string): void {
    let d: { px: number; py: number; cx: number; cy: number; pid: number; moved: boolean } | null = null;
    el.addEventListener('pointerdown', (e) => {
      if (testing) return;
      e.preventDefault();
      e.stopPropagation();
      el.setPointerCapture(e.pointerId);
      select(id);
      const r = el.getBoundingClientRect();
      d = { px: e.clientX, py: e.clientY, cx: r.left + r.width / 2, cy: r.top + r.height / 2, pid: e.pointerId, moved: false };
      el.classList.add('drag');
    });
    el.addEventListener('pointermove', (e) => {
      if (!d || e.pointerId !== d.pid) return;
      const cx = d.cx + e.clientX - d.px, cy = d.cy + e.clientY - d.py;
      if (!d.moved && Math.hypot(e.clientX - d.px, e.clientY - d.py) < 3) return;
      d.moved = true;
      place(id, cx, cy);
      changed();
      layout();
    });
    const end = (e: PointerEvent) => {
      if (!d || e.pointerId !== d.pid) return;
      if (d.moved) sound('ui_drop', 0.25);
      d = null;
      el.classList.remove('drag');
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  /** Stores a new centre for a button or the stick, anchored to the nearer screen edge. */
  function place(id: string, cx: number, cy: number): void {
    const s = slot();
    const W = vw(), H = vh();
    if (id === 'stick') {
      s.stick.x = Math.round(clamp(cx - ins.l, s.stick.size / 2, W - ins.l - ins.r - s.stick.size / 2));
      s.stick.y = Math.round(clamp(H - ins.b - cy, s.stick.size / 2, H - ins.t - ins.b - s.stick.size / 2));
      return;
    }
    const c = s.btn[id]!;
    const g = size * fitScale(W, H);
    const k = g * s.spacing;
    const mid = ins.l + (W - ins.l - ins.r) / 2;
    const side = cx < mid - W * 0.14 ? 'l' : cx > mid + W * 0.14 ? 'r' : 'c';
    c.side = side;
    c.x = Math.round(side === 'r' ? (W - ins.r - cx) / k : side === 'l' ? (cx - ins.l) / k : (cx - mid) / Math.max(1, g));
    c.y = Math.round((H - ins.b - cy) / k);
  }

  function dragResize(el: HTMLElement): void {
    // relative: the size scales with the handle's distance from the centre, from where it was grabbed
    let d: { pid: number; half0: number; s0: number } | null = null;
    const centre = () => {
      const s = slot();
      if (selected === 'stick') return { x: ins.l + s.stick.x, y: vh() - ins.b - s.stick.y, pill: false };
      const r = rects.get(selected)!;
      return { x: r.left + r.w / 2, y: r.top + r.h / 2, pill: !!BUTTON_BY_ID.get(selected)!.pill };
    };
    const halfAt = (x: number, y: number) => {
      const c = centre();
      return Math.max(Math.abs(x - c.x) / (c.pill ? PILL : 1), Math.abs(y - c.y), 8);
    };
    el.addEventListener('pointerdown', (e) => {
      if (!selected) return;
      e.preventDefault();
      e.stopPropagation();
      el.setPointerCapture(e.pointerId);
      const s = slot();
      d = { pid: e.pointerId, half0: halfAt(e.clientX, e.clientY), s0: selected === 'stick' ? s.stick.size : s.btn[selected]!.s };
    });
    el.addEventListener('pointermove', (e) => {
      if (!d || e.pointerId !== d.pid) return;
      const s = slot();
      const k = halfAt(e.clientX, e.clientY) / d.half0;
      if (selected === 'stick') s.stick.size = Math.round(clamp(d.s0 * k, 100, 240));
      else s.btn[selected]!.s = Math.round(clamp(d.s0 * k, 0.6, 1.8) * 20) / 20;
      changed();
      renderSel();
      layout();
    });
    const end = (e: PointerEvent) => {
      if (d && e.pointerId === d.pid) {
        d = null;
        sound('ui_drop', 0.25);
      }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  // ------------------------------------------------------------------ small controls
  function range(label: string, min: number, max: number, step: number, get: () => number, setv: (v: number) => void, fmt: (v: number) => string): HTMLElement {
    const out = h('output', {}, fmt(get()));
    const r = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(get()), 'aria-label': label }) as HTMLInputElement;
    r.addEventListener('input', () => {
      setv(Number(r.value));
      out.textContent = fmt(Number(r.value));
      changed();
      layout();
    });
    r.addEventListener('change', () => sound('ui_tick', 0.15));
    return h('label', { class: 'te-range' }, h('span', {}, label), r, out);
  }
  function check(label: string, get: () => boolean, setv: (v: boolean) => void): HTMLElement {
    const c = h('input', { type: 'checkbox' }) as HTMLInputElement;
    c.checked = get();
    c.addEventListener('change', () => {
      setv(c.checked);
      sound('ui_toggle', 0.25);
      changed();
      renderHidden();
      layout();
    });
    return h('label', { class: 'te-check' }, c, label);
  }
  function segCtl(opts: [string, string][], value: string, on: (v: string) => void): HTMLElement {
    const el = h('div', { class: 'seg' });
    for (const [v, l] of opts) {
      const b = h('button', {
        class: v === value ? 'on' : '',
        onclick: () => {
          el.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
          b.classList.add('on');
          on(v);
          sound('ui_click', 0.3);
          changed();
          layout();
        },
      }, l);
      el.appendChild(b);
    }
    return el;
  }

  const offView = onView(() => {
    ins = view.ins;
    layout();
  });
  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (testing) setTesting(false);
      else close();
    }
  });
  // tapping empty space keeps the selection; it only closes test mode via Done
  void dirty;
  document.body.appendChild(overlay);
  sound('ui_open');
  renderAll();
  return overlay;
}

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}
