import { describe, expect, it } from 'vitest';
import { rayPlayer, rayProne, targetPoints, PRONE_BOXES } from '@frontline/game-core';
import {
  AIM_DEFAULTS,
  AimController,
  aimPolicy,
  detectProfile,
  KBM_BINDS,
  MAX_HOLD,
  PAD_BINDS,
  rebind,
  rebindPad,
  resolveBinds,
  StanceController,
  stickVector,
  STICK_DEFAULT,
  type AimFrame,
  type AimPrefs,
} from '../../apps/game-client/src/game/controls';
import { layoutOverlaps, layoutRects, normalizeSlots, PRESETS, presetSlot, defaultSlot, migrateTouchCustom, buttonRect, BUTTON_BY_ID, MIN_TOUCH } from '../../apps/game-client/src/ui/touchLayout';
import { upgradeSettings } from '../../apps/game-client/src/core/store';


const frame = (f: Partial<AimFrame> = {}): AimFrame => ({ dt: 1 / 60, fire: false, adsHeld: false, adsTap: false, sprintStart: false, swapped: false, adsT: 0, canAim: true, ...f });
const touch: AimPrefs = { ...AIM_DEFAULTS.touch };

describe('Smart Aim-on-Fire', () => {
  it('is on by default for touch and touchpad, off for keyboard and controller', () => {
    expect(AIM_DEFAULTS.touch.aimOnFire).toBe(true);
    expect(AIM_DEFAULTS.touchpad.aimOnFire).toBe(true);
    expect(AIM_DEFAULTS.kbm.aimOnFire).toBe(false);
    expect(AIM_DEFAULTS.gamepad.aimOnFire).toBe(false);
  });

  it('raises the sights while firing and drops them on release (after: hip)', () => {
    const a = new AimController();
    expect(a.step(touch, frame(), 'raise').ads).toBe(false);
    const f = a.step(touch, frame({ fire: true }), 'raise');
    expect(f).toMatchObject({ ads: true, fire: true, source: 'fire' });
    expect(a.step(touch, frame({ fire: true, adsT: 0.5 }), 'raise').ads).toBe(true);
    expect(a.step(touch, frame({ fire: false, adsT: 1 }), 'raise').ads).toBe(false);
  });

  it('never changes where the player aims: it only returns aim and fire flags', () => {
    const out = new AimController().step(touch, frame({ fire: true }), 'raise');
    expect(Object.keys(out).sort()).toEqual(['ads', 'fire', 'source']);
  });

  it('off: fire shoots from the hip', () => {
    const a = new AimController();
    const p = { ...touch, aimOnFire: false };
    expect(a.step(p, frame({ fire: true }), 'raise')).toMatchObject({ ads: false, fire: true });
  });

  it('manual aim survives firing: releasing fire keeps toggled sights up', () => {
    const a = new AimController();
    a.step(touch, frame({ adsTap: true, adsHeld: true }), 'raise');
    expect(a.step(touch, frame({ adsT: 1 }), 'raise')).toMatchObject({ ads: true, source: 'manual' });
    a.step(touch, frame({ fire: true, adsT: 1 }), 'raise');
    expect(a.step(touch, frame({ fire: false, adsT: 1 }), 'raise')).toMatchObject({ ads: true, source: 'manual' });
    // tap again: down
    expect(a.step(touch, frame({ adsTap: true, adsT: 1 }), 'raise').ads).toBe(false);
  });

  it('hold mode aims only while held', () => {
    const a = new AimController();
    const p: AimPrefs = { ...touch, adsMode: 'hold' };
    expect(a.step(p, frame({ adsHeld: true, adsTap: true }), 'raise').ads).toBe(true);
    expect(a.step(p, frame({ adsHeld: true }), 'raise').ads).toBe(true);
    expect(a.step(p, frame({ adsHeld: false }), 'raise').ads).toBe(false);
  });

  it('"stay aimed" keeps the sights up after firing until aim is tapped, sprint starts or the weapon changes', () => {
    const p: AimPrefs = { ...touch, afterFire: 'stay' };
    for (const end of [{ adsTap: true }, { sprintStart: true }, { swapped: true }] as Partial<AimFrame>[]) {
      const a = new AimController();
      a.step(p, frame({ fire: true }), 'raise');
      expect(a.step(p, frame({ adsT: 1 }), 'raise')).toMatchObject({ ads: true, source: 'latched' });
      expect(a.step(p, frame({ adsT: 1, ...end }), 'raise').ads).toBe(false);
    }
  });

  it('"as before" restores the aim state from before the trigger press', () => {
    const p: AimPrefs = { ...touch, afterFire: 'previous' };
    const a = new AimController();
    a.step(p, frame({ fire: true }), 'raise');
    // toggled on while firing, back off on release because it was off before
    a.step(p, frame({ fire: true, adsTap: true }), 'raise');
    expect(a.step(p, frame({ fire: false }), 'raise').ads).toBe(false);
  });

  it('"while firing" aim mode aims only as long as the trigger is held, even with Aim-on-Fire off', () => {
    const p: AimPrefs = { ...touch, aimOnFire: false, adsMode: 'fire' };
    const a = new AimController();
    expect(a.step(p, frame({ fire: true }), 'raise').ads).toBe(true);
    expect(a.step(p, frame({ fire: false }), 'raise').ads).toBe(false);
  });

  it('scoped rifles hold the first shot until the scope is up (bounded), shotguns and rifles do not', () => {
    expect(aimPolicy({ class: 'SNIPER', scope: true })).toBe('scope-first');
    expect(aimPolicy({ class: 'AR', scope: false })).toBe('raise');
    expect(aimPolicy({ class: 'SHOTGUN', scope: false })).toBe('raise');
    const a = new AimController();
    expect(a.step(touch, frame({ fire: true, adsT: 0 }), 'scope-first').fire).toBe(false);
    expect(a.step(touch, frame({ fire: true, adsT: 0.5 }), 'scope-first').fire).toBe(false);
    expect(a.step(touch, frame({ fire: true, adsT: 0.9 }), 'scope-first').fire).toBe(true);
    // never longer than MAX_HOLD even if the scope never comes up
    const b = new AimController();
    let t = 0, fired = false;
    while (t < 1 && !fired) {
      fired = b.step(touch, frame({ fire: true, adsT: 0, dt: 0.05 }), 'scope-first').fire;
      t += 0.05;
    }
    expect(fired).toBe(true);
    expect(t).toBeLessThanOrEqual(MAX_HOLD + 0.1);
    // already aimed: no hold
    const c = new AimController();
    expect(c.step(touch, frame({ fire: true, adsT: 1 }), 'scope-first').fire).toBe(true);
  });

  it('nothing aims or is held back when aiming is impossible (sliding, dead)', () => {
    const a = new AimController();
    expect(a.step(touch, frame({ fire: true, canAim: false }), 'scope-first')).toMatchObject({ ads: false, fire: true });
  });

  it('sprint cancels toggled aim', () => {
    const a = new AimController();
    a.step(touch, frame({ adsTap: true }), 'raise');
    expect(a.step(touch, frame({ sprintStart: true }), 'raise').ads).toBe(false);
  });
});

describe('stance toggles', () => {
  const f = (x: Partial<Parameters<StanceController['step']>[0]> = {}) => ({ crouchTap: false, crouchHeld: false, proneTap: false, proneHeld: false, jumpTap: false, sprintStart: false, toggle: true, ...x });
  it('crouch and prone toggle; crouch from prone rises to a crouch; jump stands up', () => {
    const s = new StanceController();
    expect(s.step(f({ crouchTap: true }))).toEqual({ crouch: true, prone: false });
    expect(s.step(f({ proneTap: true }))).toEqual({ crouch: false, prone: true });
    expect(s.step(f({ crouchTap: true }))).toEqual({ crouch: true, prone: false });
    s.step(f({ proneTap: true }));
    expect(s.step(f({ jumpTap: true }))).toEqual({ crouch: false, prone: false });
  });
  it('hold-crouch mode follows the key; prone stays a toggle', () => {
    const s = new StanceController();
    expect(s.step(f({ toggle: false, crouchHeld: true })).crouch).toBe(true);
    expect(s.step(f({ toggle: false })).crouch).toBe(false);
    expect(s.step(f({ toggle: false, proneTap: true })).prone).toBe(true);
    expect(s.step(f({ toggle: false })).prone).toBe(true);
    expect(s.step(f({ toggle: false, sprintStart: true })).prone).toBe(false);
  });
});

describe('bindings', () => {
  it('rebinding moves a key away from the action that had it', () => {
    const b = resolveBinds('kbm');
    const r = rebind(b, 'melee', 'KeyR');
    expect(r.binds.melee[0]).toBe('KeyR');
    expect(r.binds.reload).not.toContain('KeyR');
    expect(r.displaced).toBe('reload');
    // untouched defaults
    expect(r.binds.fire).toEqual(KBM_BINDS.fire);
  });
  it('overrides merge over the defaults', () => {
    const b = resolveBinds('kbm', { jump: ['KeyJ'] });
    expect(b.jump).toEqual(['KeyJ']);
    expect(b.fire).toEqual(KBM_BINDS.fire);
  });
  it('touchpad profile has keyboard fire and aim near WASD', () => {
    const b = resolveBinds('touchpad');
    expect(b.fire).toContain('KeyE');
    expect(b.ads).toContain('KeyX');
  });
  it('controller rebinding displaces the previous owner of a button', () => {
    const r = rebindPad({ ...PAD_BINDS }, 'melee', PAD_BINDS.jump);
    expect(r.binds.melee).toBe(PAD_BINDS.jump);
    expect(r.binds.jump).toBe(-1);
    expect(r.displaced).toBe('jump');
    // aim and fire stay separate triggers by default
    expect(PAD_BINDS.ads).not.toBe(PAD_BINDS.fire);
  });
  it('device detection', () => {
    expect(detectProfile({ coarse: true, touchPoints: 5, mobileUA: true, padActive: false })).toBe('touch');
    expect(detectProfile({ coarse: false, touchPoints: 0, mobileUA: false, padActive: false })).toBe('kbm');
    expect(detectProfile({ coarse: false, touchPoints: 10, mobileUA: false, padActive: false })).toBe('kbm');
    expect(detectProfile({ coarse: true, touchPoints: 5, mobileUA: true, padActive: true })).toBe('gamepad');
  });
});

describe('move stick', () => {
  const c = STICK_DEFAULT;
  const r = c.size * 0.43;
  it('dead zone swallows small pushes', () => {
    const v = stickVector(r * 0.05, 0, c);
    expect(Math.abs(v.x)).toBe(0);
    expect(Math.abs(v.y)).toBe(0);
  });
  it('diagonals are not faster than straight pushes', () => {
    const d = stickVector(r * 2, -r * 2, c);
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1, 5);
    const s = stickVector(0, -r * 0.6, c);
    expect(Math.hypot(s.x, s.y)).toBeLessThan(1);
    expect(s.y).toBeGreaterThan(0); // screen up = forward
  });
  it('pushing past the ring sprints, further up arms the sprint lock', () => {
    expect(stickVector(0, -r * 1.2, c).sprint).toBe(false);
    expect(stickVector(0, -r * 1.6, c).sprint).toBe(true);
    expect(stickVector(0, -r * 1.6, c).lock).toBe(false);
    expect(stickVector(0, -r * 2.5, c).lock).toBe(true);
    expect(stickVector(r * 1.6, 0, c).sprint).toBe(false); // sideways never sprints
    expect(stickVector(0, -r * 2.5, { ...c, sprint: false }).sprint).toBe(false);
  });
  it('knob stays on the ring', () => {
    const v = stickVector(r * 3, 0, c);
    expect(Math.hypot(v.knobX, v.knobY)).toBeCloseTo(r, 5);
  });
});

describe('touch layouts', () => {
  // real device classes: small phones without a notch, notched phones in landscape (insets left and
  // right plus the home indicator), tablets (home indicator only)
  const screens: [number, number, { t: number; r: number; b: number; l: number }][] = [
    [640, 360, { t: 0, r: 0, b: 0, l: 0 }],
    [667, 375, { t: 0, r: 0, b: 0, l: 0 }],
    [740, 360, { t: 0, r: 0, b: 0, l: 0 }],
    [844, 390, { t: 0, r: 47, b: 21, l: 47 }],
    [932, 430, { t: 0, r: 59, b: 21, l: 59 }],
    [1024, 768, { t: 0, r: 0, b: 20, l: 0 }],
    [1366, 1024, { t: 0, r: 0, b: 20, l: 0 }],
  ];
  it('the default layout and every preset fit common phones and tablets without overlaps', () => {
    for (const p of [{ id: 'default' }, ...PRESETS]) {
      const slot = p.id === 'default' ? defaultSlot() : presetSlot(p.id as never, 'x');
      for (const [w, h, ins] of screens) {
        const rects = layoutRects(slot, 1, w, h, ins);
        expect(layoutOverlaps(rects), `${p.id} at ${w}x${h}`).toEqual([]);
        for (const r of rects) {
          expect(r.left).toBeGreaterThanOrEqual(ins.l);
          expect(r.left + r.w).toBeLessThanOrEqual(w - ins.r + 0.01);
          expect(r.top + r.h).toBeLessThanOrEqual(h - ins.b + 0.01);
          expect(Math.min(r.w, r.h)).toBeGreaterThanOrEqual(MIN_TOUCH);
        }
      }
    }
  });
  it('two fire buttons from the start, the right one larger; presets add fingers: 3 enlarges the left one, 4 moves jump up, 5 moves aim left', () => {
    const d = defaultSlot().btn;
    expect(d.fire!.on && d.fireL!.on).toBe(true);
    expect([d.fire!.side, d.fireL!.side]).toEqual(['r', 'l']);
    expect(BUTTON_BY_ID.get('fire')!.d).toBeGreaterThan(BUTTON_BY_ID.get('fireL')!.d);
    expect(presetSlot('three', 'x').btn.fireL!.s).toBeGreaterThan(d.fireL!.s);
    expect(presetSlot('four', 'x').btn.jump!.y).toBeGreaterThan(150);
    expect(presetSlot('five', 'x').btn.ads!.side).toBe('l');
  });
  it('nothing sits over the middle of the screen', () => {
    for (const p of PRESETS) for (const [w, h, ins] of screens) {
      const cx = ins.l + (w - ins.l - ins.r) / 2, cy = h / 2;
      for (const r of layoutRects(presetSlot(p.id, 'x'), 1, w, h, ins)) {
        const dx = Math.max(r.left - cx, 0, cx - r.left - r.w), dy = Math.max(r.top - cy, 0, cy - r.top - r.h);
        expect(Math.hypot(dx, dy), `${p.id} ${r.id} at ${w}x${h}`).toBeGreaterThan(38);
      }
    }
  });
  it('the two fire buttons are independent: size, place, opacity, look speed, fire mode, on and off', () => {
    const s = defaultSlot();
    Object.assign(s.btn.fireL!, { x: 80, y: 200, s: 1.4, o: 0.5, look: 0, mode: 'release' });
    const back = normalizeSlots([JSON.parse(JSON.stringify(s))])[0]!;
    expect(back.btn.fireL).toMatchObject({ x: 80, y: 200, s: 1.4, o: 0.5, look: 0, mode: 'release', on: true });
    expect(back.btn.fire).toEqual(defaultSlot().btn.fire);
    s.btn.fire!.on = false;
    const only = normalizeSlots([s])[0]!;
    expect(only.btn.fire!.on).toBe(false);
    expect(only.btn.fireL!.on).toBe(true);
  });
  it('buttons never shrink below 44 px', () => {
    const def = BUTTON_BY_ID.get('inspect')!;
    const r = buttonRect(def, { side: 'r', x: 100, y: 100, s: 0.6, o: 1, on: true }, 0.7, 1, 800, 400);
    expect(r.w).toBeGreaterThanOrEqual(MIN_TOUCH);
  });
  it('stored layouts are repaired: five slots, missing buttons and bad values filled in', () => {
    const slots = normalizeSlots([{ name: 'Mine', btn: { fire: { side: 'r', x: 90, y: 150, s: 9, o: -1, on: true } }, spacing: 5 }]);
    expect(slots).toHaveLength(5);
    expect(slots[0]!.name).toBe('Mine');
    expect(slots[0]!.btn.fire!.s).toBe(1.8);
    expect(slots[0]!.btn.fire!.o).toBe(0.2);
    expect(slots[0]!.btn.jump).toBeDefined();
    expect(slots[0]!.spacing).toBe(1.3);
    expect(slots[0]!.stick).toEqual(STICK_DEFAULT);
  });
  it('settings from 0.6 migrate: custom layout into slot 1, toggle aim into the keyboard profile', () => {
    const s = upgradeSettings({ touchCustom: { jump: { r: 20, b: 20, s: 1.1 } }, toggleAds: true, touchLayout: 1 } as never);
    expect(s.touchLayouts).toHaveLength(5);
    const j = s.touchLayouts[0]!.btn.jump!;
    const d = Math.max(MIN_TOUCH, BUTTON_BY_ID.get('jump')!.d * 1.1);
    expect(j.x).toBeCloseTo(20 + d / 2, 0);
    expect(j.y).toBeCloseTo(20 + d / 2, 0);
    expect(s.aim.kbm.adsMode).toBe('toggle');
    expect(s.aim.touch.aimOnFire).toBe(true);
    expect((s as { touchCustom?: unknown }).touchCustom).toBeUndefined();
    expect(migrateTouchCustom(undefined)).toBeNull();
  });
});

describe('prone hitboxes', () => {
  it('a prone body is hit lying along its yaw, not as a standing column', () => {
    const p = { x: 0, y: 0, z: 0 };
    // shot from the side at shin height, 1.2 m behind the player (facing +z): legs
    const legs = rayProne({ x: -5, y: 0.12, z: -1.2 }, { x: 1, y: 0, z: 0 }, p, 0, 50);
    expect(legs?.zone).toBe('legs');
    // the same shot misses a standing player there
    expect(rayPlayer({ x: -5, y: 0.12, z: -1.2 }, { x: 1, y: 0, z: 0 }, p, 1.8, 50)).toBeNull();
    // head just ahead of the position
    const head = rayProne({ x: -5, y: PRONE_BOXES.head.y, z: PRONE_BOXES.head.z }, { x: 1, y: 0, z: 0 }, p, 0, 50);
    expect(head?.zone).toBe('head');
    // over the body: miss
    expect(rayProne({ x: -5, y: 0.8, z: -0.3 }, { x: 1, y: 0, z: 0 }, p, 0, 50)).toBeNull();
    // rotated 90°: the legs now trail along -x
    expect(rayProne({ x: -1.2, y: 0.12, z: -5 }, { x: 0, y: 0, z: 1 }, p, Math.PI / 2, 50)?.zone).toBe('legs');
  });
  it('aim points for bots follow the prone body', () => {
    const t = targetPoints({ x: 0, y: 0, z: 0 }, 0.62, 0);
    expect(t.head.z).toBeCloseTo(PRONE_BOXES.head.z, 5);
    expect(t.chest.z).toBeLessThan(0);
    const st = targetPoints({ x: 0, y: 0, z: 0 }, 1.8, null);
    expect(st.head.y).toBeCloseTo(1.63, 5);
  });
});
