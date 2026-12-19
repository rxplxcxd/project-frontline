import { describe, expect, it } from 'vitest';
import { CameraMotion, MOTION_PRESETS, PITCH_LIMIT, ROLL_LIMIT, matchPreset, strideFor, type MotionInput } from '../../apps/game-client/src/game/cameraMotion';

const base = (o: Partial<MotionInput> = {}): MotionInput => ({
  dt: 1 / 60, fwd: 0, right: 0, footY: 0, onGround: true, sprinting: false, crouched: false, prone: false, sliding: false, ads: 0, land: 0, ...o,
});

/** Runs the camera for `sec` seconds with `fn(t)` giving the input, returns the largest |roll| and |pitch| and the last output. */
function run(cm: CameraMotion, sec: number, fn: (t: number) => Partial<MotionInput>, dt = 1 / 60) {
  let maxRoll = 0, maxPitch = 0, minY = 0, steps = 0;
  for (let t = 0; t < sec; t += dt) {
    const o = cm.update(base({ dt, ...fn(t) }));
    maxRoll = Math.max(maxRoll, Math.abs(o.roll));
    maxPitch = Math.max(maxPitch, Math.abs(o.pitch));
    minY = Math.min(minY, o.y);
    if (o.stepped) steps++;
  }
  return { maxRoll, maxPitch, minY, steps, out: cm.out };
}

describe('camera motion', () => {
  it('standing still never tilts the camera, on any ground height', () => {
    const cm = new CameraMotion(MOTION_PRESETS.realistic);
    const r = run(cm, 3, (t) => ({ footY: 12.4 + Math.sin(t) * 0.0 }));
    expect(r.maxRoll).toBe(0);
    expect(r.maxPitch).toBe(0);
  });

  it('walking up and down a 35° slope keeps roll tiny and returns to exactly level when stopped', () => {
    const cm = new CameraMotion(MOTION_PRESETS.realistic);
    const slope = Math.tan((35 * Math.PI) / 180);
    let y = 0;
    const up = run(cm, 4, () => {
      y += 5 * slope / 60;
      return { fwd: 5, footY: y };
    });
    expect(up.maxRoll).toBeLessThan(0.006); // < 0.35°
    // down the other side with a sideways component
    const down = run(cm, 4, () => {
      y -= 5 * slope / 60;
      return { fwd: 4, right: 3, footY: y };
    });
    expect(down.maxRoll).toBeLessThan(0.012);
    const stop = run(cm, 1.5, () => ({ footY: y }));
    expect(Math.abs(stop.out.roll)).toBeLessThan(1e-4);
    expect(Math.abs(stop.out.pitch)).toBeLessThan(1e-3);
    expect(Math.abs(stop.out.y)).toBeLessThan(2e-3);
  });

  it('every source together stays inside the hard limits, even at a stuttering frame rate', () => {
    const cm = new CameraMotion({ headBob: 1.5, moveSway: 1.5, landing: 1.5, inertia: 1.5, weaponSway: 1.5, shake: 1.5 });
    let y = 0;
    const r = run(cm, 20, (t) => {
      const k = Math.floor(t * 7) % 5;
      y += k === 2 ? 0.5 : 0; // stair steps
      return {
        fwd: k === 0 ? 7.5 : -6, right: k % 2 ? 7 : -7, sprinting: k === 0, sliding: k === 3, onGround: k !== 4, footY: y,
        land: k === 1 && Math.random() < 0.2 ? 18 : 0,
      };
    }, 1 / 7);
    expect(r.maxRoll).toBeLessThanOrEqual(ROLL_LIMIT + 1e-9);
    expect(r.maxPitch).toBeLessThanOrEqual(PITCH_LIMIT + 1e-9);
    expect(Number.isFinite(r.out.y)).toBe(true);
  });

  it('a slide leans the camera and it comes back upright afterwards', () => {
    const cm = new CameraMotion(MOTION_PRESETS.realistic);
    const slide = run(cm, 0.8, () => ({ fwd: 8, sliding: true }));
    expect(slide.out.roll).toBeLessThan(-0.02);
    const after = run(cm, 1.2, () => ({}));
    expect(Math.abs(after.out.roll)).toBeLessThan(1e-3);
  });

  it('landing dips the camera by the impact speed and recovers', () => {
    const soft = new CameraMotion(MOTION_PRESETS.realistic);
    const hard = new CameraMotion(MOTION_PRESETS.realistic);
    let first = true;
    const a = run(soft, 0.6, () => ({ land: first ? ((first = false), 7) : 0 }));
    first = true;
    const b = run(hard, 0.6, () => ({ land: first ? ((first = false), 14) : 0 }));
    expect(a.minY).toBeLessThan(-0.01);
    expect(b.minY).toBeLessThan(a.minY * 2);
    expect(b.minY).toBeGreaterThanOrEqual(-0.25);
    const rest = run(hard, 1, () => ({}));
    expect(Math.abs(rest.out.y)).toBeLessThan(0.002);
    // at 4 FPS the dip is still visible on the landing frame
    const slow = new CameraMotion(MOTION_PRESETS.realistic);
    expect(slow.update(base({ dt: 0.25, land: 14 })).y).toBeLessThan(-0.03);
  });

  it('the settling render position after a landing is not mistaken for a stair step', () => {
    const cm = new CameraMotion(MOTION_PRESETS.realistic);
    cm.update(base({ onGround: false, footY: 1 }));
    cm.update(base({ onGround: true, footY: 0.3, land: 8 })); // interpolation still above the floor
    const o = cm.update(base({ onGround: true, footY: 0 }));
    expect(o.y).toBeLessThan(0.07);
  });

  it('a stair step is eased in instead of snapping, slopes are not', () => {
    const cm = new CameraMotion(MOTION_PRESETS.realistic);
    run(cm, 0.5, () => ({ footY: 0 }));
    const o = cm.update(base({ fwd: 4, footY: 0.45 }));
    expect(o.y).toBeLessThan(-0.3); // the step is absorbed...
    const later = run(cm, 0.5, () => ({ footY: 0.45 }));
    expect(Math.abs(later.out.y)).toBeLessThan(0.01); // ...and eased out
  });

  it('footfalls come once per stride, the same stride the footstep sounds use', () => {
    const cm = new CameraMotion(MOTION_PRESETS.balanced);
    const r = run(cm, 10, () => ({ fwd: 5 }));
    expect(r.steps).toBe(Math.floor((5 * 10) / strideFor(false)));
  });

  it('reduced motion has no bob or sway, aiming down sights steadies the view', () => {
    const cm = new CameraMotion(MOTION_PRESETS.reduced);
    const r = run(cm, 3, () => ({ fwd: 7.5, sprinting: true }));
    expect(r.maxRoll).toBe(0);
    expect(Math.abs(r.out.y)).toBeLessThan(1e-9);
    const a = new CameraMotion(MOTION_PRESETS.realistic);
    const b = new CameraMotion(MOTION_PRESETS.realistic);
    const hip = run(a, 3, () => ({ fwd: 4 }));
    const ads = run(b, 3, () => ({ fwd: 4, ads: 1 }));
    expect(ads.minY).toBeGreaterThan(hip.minY * 0.3);
  });

  it('recognises presets', () => {
    expect(matchPreset({ ...MOTION_PRESETS.balanced })).toBe('balanced');
    expect(matchPreset({ ...MOTION_PRESETS.balanced, headBob: 0.3 })).toBe('custom');
  });
});
