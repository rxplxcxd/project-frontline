import { describe, expect, it } from 'vitest';
import { FreeCamera, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import { ScopeView } from '../../apps/game-client/src/engine/scopeView';

describe('the picture in a magnifying glass', () => {
  // seen by the owner in a picture: everybody in the glass was thin, because the picture took the shape of the screen
  for (const [w, h] of [[1920, 1080], [844, 390], [1024, 1366]] as const)
    it(`has the same scale across and upright on a screen of ${w} × ${h}`, () => {
      const engine = new NullEngine({ renderWidth: w, renderHeight: h, textureSize: 512, deterministicLockstep: false, lockstepMaxSteps: 1 }), scene = new Scene(engine), main = new FreeCamera('main', new Vector3(0, 1.6, 0), scene);
      const view = new ScopeView(scene, main, 512, 1);
      view.show(4, new Vector3(0, 0, 1), 0.2);
      scene.onBeforeCameraRenderObservable.notifyObservers(main);
      // what the engine asks for when it draws the picture
      const m = view.picture.activeCamera!.getProjectionMatrix(true).m;
      expect(m[0]).toBeCloseTo(m[5]!, 6);
      // four times closer than the pane, with a little room around it
      expect(1 / m[5]!).toBeCloseTo((0.2 * 1.12) / 4, 6);
      view.dispose();
      engine.dispose();
    });
});
