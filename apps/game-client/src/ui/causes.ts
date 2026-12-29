/**
 * What kills on a map besides players' weapons: things that blow up and things that come down. Named
 * by the simulation (`BLASTS` and 'debris' in packages/game-core/src/destruction).
 */
export interface Cause {
  name: string;
  /** Icon in ui/icons, drawn by blender/generators/hud_icons.py. */
  icon: string;
  /** Headline of the death screen when nobody is to blame. */
  alone: string;
  tip: { k: string; m: string };
}

export const CAUSES: Partial<Record<string, Cause>> = {
  barrel: { name: 'Fuel drum', icon: 'c-barrel', alone: 'A fuel drum', tip: { k: 'Drums burn', m: 'A few hits and a fuel drum goes up. Never take cover behind one, and wait until somebody else does.' } },
  cylinder: { name: 'Gas cylinder', icon: 'c-cylinder', alone: 'A gas cylinder', tip: { k: 'Cylinders burst', m: 'Tall steel bottles stand near workshops and welding gear. A few rounds from far away clear the corner.' } },
  tank: { name: 'Fuel tank', icon: 'c-tank', alone: 'A fuel tank', tip: { k: 'Stay clear of the tank', m: 'It takes a lot to set off a fuel tank, and then nothing nearby stays in one piece.' } },
  vehicle: { name: 'Burning vehicle', icon: 'c-vehicle', alone: 'A burning vehicle', tip: { k: 'A car is poor cover', m: 'Bodywork stops a few rounds, and when it gives way the whole vehicle blows up. Move on before it does.' } },
  train: { name: 'Train', icon: 'c-train', alone: 'A train', tip: { k: 'Mind the track', m: 'The bell rings eight seconds before a train is in the yard, and the signals tell on which track. Jump onto a flat wagon, or stay off the rails.' } },
  debris: { name: 'Falling debris', icon: 'c-debris', alone: 'Buried by debris', tip: { k: 'Look up', m: 'What loses its support comes down. After a big explosion, keep away from cracked walls and open floors.' } },
};
