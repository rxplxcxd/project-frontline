import { describe, expect, it } from 'vitest';
import { fitView } from '../../apps/game-client/src/core/viewport';

const app = (w: number, h: number, sw: number, sh: number) => fitView({ inner: { w, h }, screen: { w: sw, h: sh }, iosApp: true });

describe('size of the picture', () => {
  it('an iPhone app started in landscape gets back the status bar it is not showing', () => {
    // [laid out as, screen (always portrait numbers), wanted]: 15 Pro Max, 15 Pro, 16 Pro Max, 13, SE
    for (const [w, h, sw, sh, want] of [[932, 371, 430, 932, 430], [852, 334, 393, 852, 393], [956, 378, 440, 956, 440], [844, 343, 390, 844, 390], [667, 355, 375, 667, 375]] as const) {
      expect(app(w, h, sw, sh)).toEqual({ w, h: want });
    }
  });
  it('the same in portrait, and nothing changes where the numbers are right', () => {
    expect(app(430, 873, 430, 932)).toEqual({ w: 430, h: 932 });
    expect(app(430, 932, 430, 932)).toEqual({ w: 430, h: 932 });
    expect(app(932, 430, 430, 932)).toEqual({ w: 932, h: 430 });
  });
  it('windows of an iPad end where they say', () => {
    expect(app(1194, 810, 834, 1194)).toEqual({ w: 1194, h: 834 }); // full screen, 24 px short
    expect(app(590, 810, 834, 1194)).toEqual({ w: 590, h: 810 }); // half the screen
    expect(app(1194, 600, 834, 1194)).toEqual({ w: 1194, h: 600 }); // a low window
  });
  it('a browser tab is as big as the browser says', () => {
    expect(fitView({ inner: { w: 932, h: 371 }, screen: { w: 430, h: 932 }, iosApp: false })).toEqual({ w: 932, h: 371 });
    expect(fitView({ inner: { w: 1280, h: 677 }, screen: { w: 1280, h: 720 }, iosApp: false })).toEqual({ w: 1280, h: 677 });
  });
});
