import { getMap, newGear, WEAPONS, type PlayerState, type WeaponState } from '@frontline/game-core';
import { renderMinimap } from '../../engine/mapRenderer';
import { itemIcon, type Hud, type HudFrame } from '../hud';
import { weaponInfo } from './cards';
import type { PromptSource } from './prompts';

/** An invented moment of a match: fills the HUD where no match runs (layout editor, HUD lab). */
export function sampleFrame(prompts: PromptSource): HudFrame {
  const weapon = (id: string, mag: number, reserve: number) => ({ id, def: WEAPONS[id]!, mag, reserve, loadout: { attachments: {} }, reloading: false, reloadEnd: 0 }) as unknown as WeaponState;
  const gear = newGear('assault');
  gear.armor = 25;
  const kv7 = weapon('kv7', 24, 120), p9 = weapon('p9', 15, 45);
  const me = { id: 'me', name: 'You', team: 0, hp: 100, alive: true, gear, stats: { streak: 0 }, weapons: [kv7, p9], current: 0 } as unknown as PlayerState;
  const pos = { x: 12, y: 0, z: 2 };
  const yaw = 0.6;
  return {
    me, weapon: kv7, time: 100, spread: 0.022, fov: 1.1, ads: 0, sprinting: false, glass: '', breath: null,
    modeShort: 'TDM', teams: true, scoreF: 42, scoreE: 38, scoreLimit: 75, timeLeft: 391, objective: '', zoneName: 'Container deck', yaw, pos,
    blips: [
      { x: 26, z: 12, kind: 'friend', yaw: 0.9 },
      { x: 14, z: 18, kind: 'friend', yaw: 2.4, loud: true },
      { x: pos.x, z: pos.z, kind: 'self', yaw },
    ],
    tags: [], points: [], myTeam: 0, protect: false, reloading: -1, stuck: false, lowHp: 0,
    slots: [weaponInfo(kv7, true), weaponInfo(p9, false)],
    items: {
      nade: { icon: itemIcon('frag'), count: gear.count.frag },
      med: { icon: itemIcon('firstaid'), count: gear.count.firstaid, off: true },
      plate: { icon: 'plate', count: gear.count.plate },
    },
    interact: null, compass: false, marks: [], threats: [], prompts,
  };
}

/** Puts the sample on a HUD that has no match behind it. */
export function sampleHud(hud: Hud, prompts: PromptSource): HudFrame {
  hud.setMinimap(renderMinimap(getMap('blackwater'), 512));
  const f = sampleFrame(prompts);
  hud.update(f, 0.016, '', '');
  return f;
}
