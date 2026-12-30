import type { Profile } from '@frontline/game-core';
import { CREDITS, LICENSE_URL } from '../content/credits';
import { getCode } from '../core/files';
import { saveProfile, type HudPrefs, type QualityId, type Settings } from '../core/store';
import { QUALITY, QUALITY_IDS } from '../engine/quality';
import type { Stage } from '../engine/stage';
import { MOTION_KEYS, MOTION_PRESETS, matchPreset, type MotionPreset, type MotionPrefs } from '../game/cameraMotion';
import { buildControlsRows } from './controlsSettings';
import { h } from './dom';
import { seg, setRow, toggle } from './widgets';

/** The rows of every page of the settings, for the main menu and the pause menu alike. */
export function buildSettingsRows(
  rows: HTMLElement,
  tab: string,
  st: Settings,
  set: <K extends keyof Settings>(k: K, v: Settings[K]) => void,
  extra: { account?: () => HTMLElement; reset?: () => void; exportProfile?: () => void; importProfile?: () => void; former?: Profile | null; bringBack?: (p: Profile) => void; kept?: 'yes' | 'full' | 'off'; profile?: Profile; stage?: Stage } = {},
): void {
  const slider = (k: keyof Settings, label: string, desc: string, min: number, max: number, step: number, fmt: (v: number) => string) => {
    const out = h('output', {}, fmt(st[k] as number));
    const r = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(st[k]) }) as HTMLInputElement;
    r.addEventListener('input', () => {
      out.textContent = fmt(Number(r.value));
      set(k, Number(r.value) as never);
    });
    rows.appendChild(setRow(label, desc, r, out));
  };
  const tog = (k: keyof Settings, label: string, desc: string) => rows.appendChild(setRow(label, desc, toggle(!!st[k], (v) => set(k, v as never))));
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  switch (tab) {
    case 'gameplay': {
      const name = h('input', { type: 'text', value: extra.profile?.name ?? '', maxlength: '16' }) as HTMLInputElement;
      name.addEventListener('change', () => {
        if (!extra.profile) return;
        const n = name.value.trim().replace(/[^\w .\-]/g, '').slice(0, 16);
        if (n) {
          extra.profile.name = n;
          saveProfile(extra.profile);
        }
      });
      if (extra.profile) rows.appendChild(setRow('Callsign', 'Shown on scoreboards and killfeeds.', name));
      slider('fov', 'Field of view', 'Horizontal FOV in first person.', 70, 110, 1, (v) => `${v}°`);
      rows.appendChild(setRow('Default camera', 'Ranked playlists force first person.', seg([['fpp', 'First person'], ['tpp', 'Third person']], st.perspective, (v) => set('perspective', v as 'fpp' | 'tpp'))));
      tog('tutorialHints', 'Hints', 'Contextual tips on the death screen and in menus.');
      tog('slips', 'Reload fumbles', 'Under heavy fire a magazine can miss its well and need a second push. For matches against bots; online the server decides.');
      break;
    }
    case 'controls':
      buildControlsRows(rows, st, set);
      break;
    case 'graphics': {
      const q = seg([['auto', 'Auto'], ...QUALITY_IDS.map((id) => [id, QUALITY[id].label] as [string, string])], st.quality, (v) => set('quality', v as QualityId | 'auto'));
      q.classList.add('grid');
      const cur = extra.stage?.renderer.quality;
      const row = setRow('Quality preset', `Auto picks a preset for your device${cur ? ` (now: ${cur.label} — ${cur.blurb})` : ''}. Resolution adapts to hold the frame rate but never drops below each preset's sharpness floor.`, q);
      row.classList.add('stack');
      rows.appendChild(row);
      slider('renderScale', 'Resolution scale', 'Multiplies the preset\'s pixel budget. 100% is recommended; the sharpness floor always applies.', 0.75, 1.5, 0.05, pct);
      tog('showFps', 'Render & performance overlay', 'Render resolution, DPR, scaling, FPS, frame time, draw calls, triangles, texture memory. Also F3.');
      const dev = extra.stage?.renderer.device;
      if (dev) rows.appendChild(setRow('Device', `${dev.renderer || 'unknown GPU'}${dev.software ? ' (software renderer — expect low performance)' : ''}`, h('span', { class: 'chip' }, 'WebGL2')));
      rows.appendChild(setRow('Graphics API', 'WebGPU support is planned; this build renders with WebGL2 everywhere.', h('span', { class: 'chip' }, 'WebGL2')));
      break;
    }
    case 'hud':
      buildHudRows(rows, st, set);
      break;
    case 'audio':
      slider('master', 'Master volume', '', 0, 1, 0.01, pct);
      slider('sfx', 'Effects', 'Weapons, impacts, everything in a match.', 0, 1, 0.01, pct);
      slider('steps', 'Steps', 'Your own and those of others, as a share of the effects.', 0, 1, 0.01, pct);
      slider('ambience', 'Surroundings', 'Wind, rain, water and machines, outside and within.', 0, 1, 0.01, pct);
      slider('music', 'Music', 'Generative score, follows the action.', 0, 1, 0.01, pct);
      slider('voice', 'Voice & radio', 'Callouts and announcer.', 0, 1, 0.01, pct);
      break;
    case 'credits':
      rows.appendChild(h('div', { class: 'credits' },
        h('p', { class: 'muted' }, 'PROJECT: FRONTLINE is built with free assets. Everything not listed here (maps, textures, audio, music, other models) is original work generated by the project\'s own tools.'),
        ...CREDITS.map((c) => h('div', { class: 'credit' },
          h('b', {}, c.title), ' by ', h('span', {}, c.author), ' · ',
          h('a', { href: LICENSE_URL[c.license], target: '_blank', rel: 'noopener' }, c.license), ' · ',
          h('a', { href: c.url, target: '_blank', rel: 'noopener' }, 'source'),
          h('div', { class: 'muted' }, `Used for: ${c.use}. Changes: ${c.changes}`),
        )),
        libraryCredits(),
        h('p', { class: 'muted' }, 'Engine: Babylon.js (Apache-2.0), Havok physics (MIT), Colyseus (MIT), Firebase (Apache-2.0). Full lists: content/ASSET_LICENSES.md and documentation/ASSET_LICENSE_MANIFEST.md in the repository.'),
      ));
      break;
    case 'access':
      tog('colorblind', 'Colour-blind palette', 'Enemy markers become orange instead of red.');
      buildMotionRows(rows, st, set);
      break;
    case 'data':
      if (extra.account) rows.appendChild(extra.account());
      rows.appendChild(setRow('Export profile', 'Your progress as a file, to keep or to take to another device.', h('button', { class: 'btn small', onclick: () => extra.exportProfile?.() }, 'Export')));
      rows.appendChild(setRow('Import profile', 'Takes the progress from such a file. You see what is in it before anything changes.', h('button', { class: 'btn small', onclick: () => extra.importProfile?.() }, 'Import')));
      if (extra.former) rows.appendChild(setRow('Bring back the old profile', `${extra.former.name}, level ${extra.former.level}: from before the last import or reset.`, h('button', { class: 'btn small', onclick: () => extra.bringBack?.(extra.former!) }, 'Bring back')));
      rows.appendChild(setRow('Reset profile', 'Start over from level 1.', h('button', { class: 'btn small', onclick: () => extra.reset?.() }, 'Reset')));
      rows.appendChild(h('div', { class: 'note', style: { marginTop: '14px' } }, NOT_KEPT[extra.kept ?? 'yes'] ?? 'Without an account your progress is stored in this browser only, with a copy of how it was at your last visit. Export it before you clear the browser data.'));
      break;
  }
}

/** What to say when the browser does not keep the progress. */
export const NOT_KEPT: Partial<Record<'yes' | 'full' | 'off', string>> = {
  full: 'The storage of this browser is full: what you earn now is lost when you close the page. Free some space, or export your profile.',
  off: 'This browser keeps nothing (a private window, or storage is switched off): what you earn is lost when you close the page. Export your profile to keep it.',
};

/** HUD: sizes and opacities, map behaviour, hit feedback. */
function buildHudRows(rows: HTMLElement, st: Settings, set: <K extends keyof Settings>(k: K, v: Settings[K]) => void): void {
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const put = <K extends keyof HudPrefs>(k: K, v: HudPrefs[K]) => set('hud', { ...st.hud, [k]: v });
  const slide = (label: string, desc: string, min: number, max: number, step: number, get: () => number, on: (v: number) => void) => {
    const out = h('output', {}, pct(get()));
    const r = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(get()), 'aria-label': label }) as HTMLInputElement;
    r.addEventListener('input', () => {
      out.textContent = pct(Number(r.value));
      on(Number(r.value));
    });
    rows.appendChild(setRow(label, desc, r, out));
  };
  slide('HUD size', 'Everything except the touch buttons, which have their own size.', 0.75, 1.3, 0.05, () => st.hudScale, (v) => set('hudScale', v));
  const c = h('input', { type: 'color', value: st.crosshair, 'aria-label': 'Crosshair colour' }) as HTMLInputElement;
  c.addEventListener('input', () => set('crosshair', c.value));
  rows.appendChild(setRow('Crosshair colour', '', c));
  rows.appendChild(h('h3', {}, 'Sights'));
  buildSightRows(rows, st, set);
  rows.appendChild(h('h3', {}, 'Minimap'));
  slide('Size', '', 0.7, 1.5, 0.05, () => st.hud.mapSize, (v) => put('mapSize', v));
  slide('Opacity', '', 0.3, 1, 0.05, () => st.hud.mapOpacity, (v) => put('mapOpacity', v));
  slide('Range', 'How much of the surroundings it shows.', 0.6, 1.8, 0.05, () => st.hud.mapZoom, (v) => put('mapZoom', v));
  rows.appendChild(setRow('Turns with you', 'Off: north always stays up.', toggle(st.hud.mapRotate, (v) => put('mapRotate', v))));
  rows.appendChild(setRow('Compass', 'Bearings and objectives above the score.', seg([['auto', 'Large maps'], ['on', 'Always'], ['off', 'Off']], st.hud.compass, (v) => put('compass', v as HudPrefs['compass']))));
  rows.appendChild(h('h3', {}, 'Hit feedback'));
  rows.appendChild(setRow('Hit marker', 'Hits, headshots, armour and kills each have their own mark.', seg([['all', 'All hits'], ['kills', 'Kills only'], ['off', 'Off']], st.hud.marker, (v) => put('marker', v as HudPrefs['marker']))));
  slide('Hit marker sound', '', 0, 1, 0.05, () => st.hud.markerSound, (v) => put('markerSound', v));
  slide('Damage direction', 'Strength of the arcs that point to whoever hit you.', 0, 1, 0.05, () => st.hud.damage, (v) => put('damage', v));
}

/** What stands in the glass of every sight: also shown where optics are chosen. */
export function buildSightRows(rows: HTMLElement, st: Settings, set: <K extends keyof Settings>(k: K, v: Settings[K]) => void): void {
  rows.appendChild(setRow('Sight colour', 'The lit mark in optics and scopes.', seg([['#ff3b30', 'Red'], ['#48ff62', 'Green'], ['#ffb224', 'Amber'], ['#3fdcff', 'Cyan']], st.reticle, (v) => set('reticle', v))));
  rows.appendChild(setRow('Mark in open sights', 'Reflex and holographic sights.', seg([['own', 'As built'], ['dot', 'Dot'], ['ring', 'Ring'], ['chevron', 'Chevron'], ['tee', 'Beam']], st.markOpen, (v) => set('markOpen', v))));
  rows.appendChild(setRow('Mark in scopes', 'Everything that magnifies.', seg([['own', 'As built'], ['cross', 'Posts'], ['fine', 'Fine lines'], ['chevron', 'Chevron'], ['tee', 'Beam'], ['dot', 'Dot']], st.markDeep, (v) => set('markDeep', v))));
  rows.appendChild(setRow('Mark brightness', '', seg([['0.45', 'Low'], ['1', 'Normal'], ['1.8', 'High']], String(st.markBright), (v) => set('markBright', Number(v)))));
  rows.appendChild(setRow('Thermal picture', 'What is warm stands out in this.', seg([['white', 'White'], ['black', 'Black']], st.heatLook, (v) => set('heatLook', v as Settings['heatLook']))));
  rows.appendChild(setRow('Night vision picture', '', seg([['green', 'Green'], ['white', 'White']], st.nightLook, (v) => set('nightLook', v as Settings['nightLook']))));
}

/** Attributions of the model library. The list is long, so it loads when the page is opened. */
function libraryCredits(): HTMLElement {
  const list = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
  getCode(() => import('../content/libCredits.json'))
    .then((m) => {
      const by = LICENSE_URL['CC BY 4.0'];
      list.replaceChildren(
        ...(m.default as [string, string, string][]).map(([title, author, url]) =>
          h('div', { class: 'credit' }, h('b', {}, title), ' by ', h('span', {}, author), ' · ', h('a', { href: by, target: '_blank', rel: 'noopener' }, 'CC BY 4.0'), ' · ', h('a', { href: url, target: '_blank', rel: 'noopener' }, 'source')),
        ),
      );
    })
    .catch(() => list.replaceChildren(h('p', { class: 'muted' }, 'The list could not be loaded. It is also in documentation/ASSET_LICENSE_MANIFEST.md.')));
  return h('div', {},
    h('h3', {}, 'Model library'),
    h('p', { class: 'muted' }, 'Furniture, vehicles, tools, plants and equipment around the maps. Public domain (CC0) models come from Poly Haven and 3dassets.dev (AI-generated). The models below are used under CC BY 4.0. Changes to all of them: rescaled, geometry reduced and cleaned, textures resized, a lighter version for distance added.'),
    list,
  );
}

/** Camera comfort: three presets and the single values behind them. */
function buildMotionRows(rows: HTMLElement, st: Settings, set: <K extends keyof Settings>(k: K, v: Settings[K]) => void): void {
  const sliders: Record<string, { r: HTMLInputElement; out: HTMLElement }> = {};
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const show = () => {
    for (const k of MOTION_KEYS) {
      const e = sliders[k];
      if (!e) continue;
      e.r.value = String(st.motion[k]);
      e.out.textContent = pct(st.motion[k]);
    }
  };
  const presets = seg([['realistic', 'Realistic'], ['balanced', 'Balanced'], ['reduced', 'Reduced motion'], ['custom', 'Custom']], st.motionPreset, (v) => {
    if (v !== 'custom') {
      set('motion', { ...MOTION_PRESETS[v as MotionPreset] });
      set('motionPreset', v as MotionPreset);
      show();
    } else set('motionPreset', 'custom');
  });
  presets.classList.add('motion-presets');
  const row = setRow('Camera motion', 'Realistic: full head bob, sway and landing. Balanced: the default. Reduced motion: a steady camera and weapon. Your own steps never tilt the horizon; on Blackwater the sea does, and Reduced motion keeps that small.', presets);
  row.classList.add('stack');
  rows.appendChild(row);
  const markPreset = () => {
    const id = matchPreset(st.motion);
    set('motionPreset', id);
    presets.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', ['realistic', 'balanced', 'reduced', 'custom'][i] === id));
  };
  const LABEL: Record<keyof MotionPrefs, [string, string]> = {
    headBob: ['Head bob', 'Up and down with every footstep.'],
    moveSway: ['Movement sway', 'Side sway while walking and running, lean while strafing and sliding. Below half it also calms the sea around a rolling ship.'],
    landing: ['Landing', 'How hard the camera dips when you land.'],
    inertia: ['Camera inertia', 'Follow-through on starts, stops and direction changes.'],
    weaponSway: ['Weapon sway', 'How much a weapon in your hands lags, swings and bobs. Your breath still moves the sights while you aim: the shot goes where they point.'],
    shake: ['Camera shake', 'Recoil kick and explosions.'],
  };
  for (const k of MOTION_KEYS) {
    const out = h('output', {}, pct(st.motion[k]));
    const r = h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(st.motion[k]) }) as HTMLInputElement;
    r.addEventListener('input', () => {
      out.textContent = pct(Number(r.value));
      set('motion', { ...st.motion, [k]: Number(r.value) });
      markPreset();
    });
    sliders[k] = { r, out };
    rows.appendChild(setRow(LABEL[k][0], LABEL[k][1], r, out));
  }
  rows.appendChild(setRow('Reduce UI motion', 'Calmer menus and transitions. Switching it on also selects Reduced motion.', toggle(st.reduceMotion, (v) => {
    set('reduceMotion', v);
    if (v) {
      set('motion', { ...MOTION_PRESETS.reduced });
      set('motionPreset', 'reduced');
      show();
      presets.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', i === 2));
    }
  })));
}
