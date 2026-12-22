import './styles.css';
import { availableMapId, FACTIONS, MAP_LIST, selectScenario, type Profile } from '@frontline/game-core';
import { audio } from './audio/audio';
import { loadProfile, loadSettings, saveSettings, type Settings } from './core/store';
import { autoQuality, QUALITY } from './engine/quality';
import { Stage } from './engine/stage';
import { Game, type MatchSummary } from './game/game';
import { Input } from './game/input';
import { MenuScene } from './game/menuScene';
import { prepareNav } from './game/navLoader';
import { LocalSession, type Session } from './game/session';
import { toast, titleCase } from './ui/dom';
import { applyHudPrefs } from './ui/hud/prefs';
import { EndScreen } from './ui/endScreen';
import { Menu, type PlayRequest } from './ui/menu';
import { PauseMenu } from './ui/pause';
import { RenderOverlay } from './ui/renderOverlay';

/**
 * Boot + app state machine: BOOT → MENU ⇄ MATCH → END → MENU.
 * One Babylon scene lives for the whole session; menus are DOM on top of it.
 */
const canvas = document.getElementById('render') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;
const bootEl = document.getElementById('boot') as HTMLElement;
const bootFill = document.getElementById('boot-fill') as HTMLElement;
const bootStatus = document.getElementById('boot-status') as HTMLElement;

const settings: Settings = loadSettings();
let profile: Profile = loadProfile();
const stage = new Stage();
let input: Input;
let menuScene: MenuScene;
let menu: Menu | null = null;
let game: Game | null = null;
let pause: PauseMenu | null = null;
let endScreen: EndScreen | null = null;
let lastRequest: PlayRequest | null = null;
let booted = false;
let renderOverlay: RenderOverlay | null = null;

applyBodySettings(settings);

function progress(f: number, label: string): void {
  bootFill.style.width = `${Math.round(f * 100)}%`;
  bootStatus.textContent = label;
}

function fail(err: unknown): void {
  console.error(err);
  const msg = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
  if (!booted) {
    bootStatus.innerHTML = '';
    const e = document.createElement('div');
    e.className = 'boot-error';
    const hint = /webgl/i.test(msg) ? 'Your browser or device could not start WebGL2. Try a current Chrome, Edge, Firefox or Safari, and make sure hardware acceleration is enabled.\n\n' : '';
    e.textContent = `${hint}${msg}`;
    bootStatus.appendChild(e);
  } else {
    toast(`Something went wrong: ${err instanceof Error ? err.message : String(err)}`);
  }
}
window.addEventListener('error', (e) => fail(e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) => fail(e.reason));

async function boot(): Promise<void> {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) throw new Error('WebGL2 is not available.');
  await stage.boot(canvas, settings, import.meta.env.BASE_URL, progress, availableMapId(settings.map, true));
  audio.sampleBase = import.meta.env.BASE_URL;
  input = new Input(canvas, settings);
  const touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window || settings.inputProfile === 'touch';
  if (touch) {
    input.buildTouch(ui);
    input.setTouchVisible(false);
  }
  input.onPointerLockChange = (locked) => {
    if (!locked && game && !game.isPaused && !game.session.ended && !input.touchActive) game.setPaused(true);
  };
  input.onLockDenied = () => {
    if (game && !game.isPaused) toast('Click the game to take control of the mouse');
  };
  renderOverlay = new RenderOverlay(document.body, stage.renderer);
  renderOverlay.setEnabled(settings.showFps || new URLSearchParams(location.search).has('debug'));
  window.addEventListener('keydown', (e) => {
    if (e.code === 'F3') {
      e.preventDefault();
      renderOverlay?.setEnabled(!renderOverlay.on);
    }
  });
  menuScene = new MenuScene(stage);
  menuScene.enter(profile, settings.mode);
  openMenu();

  // audio needs a user gesture
  const unlock = () => {
    void audio
      .unlock()
      .then(() => {
        audio.applySettings(settings);
        if (!game) audio.setMusic('menu', FACTIONS[selectScenario(stage.map.id, settings.mode).teamFactions[0]] ?? null);
      })
      .catch((e: unknown) => {
        document.documentElement.dataset.audio = 'failed';
        console.warn('audio unavailable:', e);
      });
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game && game.session.kind === 'offline' && !game.isPaused && !game.session.ended) game.setPaused(true);
  });

  const engine = stage.renderer.engine;
  engine.runRenderLoop(() => {
    const dtMs = engine.getDeltaTime();
    const dt = Math.min(0.1, dtMs / 1000);
    try {
      if (game) game.frame(dt);
      else menuScene.update(dt);
      stage.scene.render();
      stage.renderer.govern(dtMs, true);
      renderOverlay?.frame(dtMs);
    } catch (e) {
      engine.stopRenderLoop();
      fail(e);
    }
  });
  booted = true;
  bootEl.classList.add('hide');
  setTimeout(() => bootEl.remove(), 800);
  // the map behind the menu is the one most likely played next
  void prepareNav(stage.map.id);
  (window as unknown as { __frontline: unknown }).__frontline = { stage, get game() { return game; }, get profile() { return profile; }, get menuScene() { return menuScene; }, settings, startMatch };
}

function openMenu(): void {
  if (!menu) {
    menu = new Menu(ui, stage, menuScene, profile, settings, {
      play: (r) => void startMatch(r),
      settingsChanged: onSettings,
      profileReplaced: (p) => {
        profile = p;
        menu?.setProfile(p);
        menuScene.enter(profile, settings.mode);
      },
    });
  } else menu.unhide();
}

async function startMatch(r: PlayRequest): Promise<void> {
  lastRequest = r;
  endScreen?.dispose();
  endScreen = null;
  let session: Session;
  if (r.online) {
    toast('Connecting…');
    try {
      const { NetSession } = await import('./net/netSession');
      const ns = await NetSession.connect(r.online, {
        mode: r.mode,
        name: profile.name,
        primary: profile.primary,
        secondary: profile.secondary,
        loadouts: profile.loadouts,
        kit: profile.kit,
        difficulty: r.difficulty,
        look: Number(profile.settings[`look.${selectScenario(availableMapId(r.map), r.mode).teamFactions[0]}`] ?? 0) | 0,
        map: availableMapId(r.map),
      });
      ns.onDisconnect = (reason) => {
        toast(reason);
        if (game?.session === ns) leaveMatch();
      };
      session = ns;
    } catch (e) {
      toast(`Could not join: ${e instanceof Error ? e.message : String(e)}`);
      return;
    }
  } else {
    const mapId = availableMapId(r.map, true);
    const sc = selectScenario(mapId, r.mode);
    void prepareNav(mapId);
    session = new LocalSession({
      mapId,
      mode: r.mode,
      difficulty: r.difficulty,
      bots: r.bots,
      playerName: profile.name,
      primary: profile.primary,
      secondary: profile.secondary,
      loadouts: profile.loadouts,
      kit: profile.kit,
      mixedDifficulty: r.mixed,
      look: Number(profile.settings[`look.${sc.teamFactions[0]}`] ?? 0) | 0,
    });
  }
  if (session.map.id !== stage.map.id) await deployTo(session.map.id, session.scenario.operation.codename);
  menu?.hide();
  menuScene.leave();
  game = new Game(stage, session, settings, profile, input, ui);
  if (input.touchActive) input.setTouchVisible(true);
  else input.requestLock();
  game.onPause = (p) => {
    if (p) {
      input.exitLock();
      if (input.touchActive) input.setTouchVisible(false);
      pause = new PauseMenu(ui, settings, session.kind === 'online', `${session.mode.name} · ${titleCase(session.scenario.operation.codename)}`, {
        resume: () => game?.setPaused(false),
        leave: () => leaveMatch(),
        changed: onSettings,
      });
    } else {
      pause?.dispose();
      pause = null;
      if (input.touchActive) input.setTouchVisible(true);
    }
  };
  game.onEnd = (summary) => finishMatch(summary);
}

/** Map switch with a short briefing card over the menu while geometry and materials build. */
async function deployTo(mapId: string, codename: string): Promise<void> {
  const info = MAP_LIST.find((m) => m.id === mapId);
  const bar = document.createElement('i');
  const label = document.createElement('div');
  label.className = 'dl';
  const el = document.createElement('div');
  el.className = 'deploying';
  const title = document.createElement('b');
  title.textContent = titleCase(info?.name ?? mapId);
  const sub = document.createElement('span');
  sub.textContent = `${titleCase(codename)} · ${info?.subtitle ?? ''}`;
  const track = document.createElement('div');
  track.className = 'bar';
  track.appendChild(bar);
  const mark = document.createElement('img');
  mark.className = 'deploy-mark';
  mark.src = `${import.meta.env.BASE_URL}brand/frontline-wordmark-640.webp`;
  mark.alt = 'FRONTLINE';
  el.append(mark, title, sub, track, label);
  ui.appendChild(el);
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  try {
    await stage.loadMap(mapId, (f, l) => {
      bar.style.width = `${Math.round(f * 100)}%`;
      label.textContent = l;
    });
    menuScene.enter(profile, settings.mode);
  } finally {
    el.remove();
  }
}

function teardownGame(): void {
  pause?.dispose();
  pause = null;
  game?.dispose();
  game = null;
  input.exitLock();
  input.setTouchVisible(false);
  stage.viewmodel.setHidden(true);
  stage.resetFx();
}

function leaveMatch(): void {
  teardownGame();
  menuScene.enter(profile, settings.mode);
  audio.setMusic('menu', FACTIONS[selectScenario(stage.map.id, settings.mode).teamFactions[0]] ?? null);
  openMenu();
}

function finishMatch(summary: MatchSummary): void {
  teardownGame();
  menuScene.enter(profile, settings.mode);
  endScreen = new EndScreen(ui, summary, profile, {
    again: () => {
      endScreen?.dispose();
      endScreen = null;
      if (lastRequest) void startMatch(lastRequest);
    },
    menu: () => {
      endScreen?.dispose();
      endScreen = null;
      audio.setMusic('menu', FACTIONS[selectScenario(stage.map.id, settings.mode).teamFactions[0]] ?? null);
      openMenu();
      menu?.setProfile(profile);
    },
  });
}

function onSettings(s: Settings, k: keyof Settings): void {
  saveSettings(s);
  switch (k) {
    case 'master':
    case 'sfx':
    case 'music':
    case 'voice':
      audio.applySettings(s);
      break;
    case 'quality': {
      const id = s.quality === 'auto' ? autoQuality(stage.renderer.device) : s.quality;
      stage.renderer.setQuality(QUALITY[id], s.quality === 'auto');
      toast('Quality updated — shadows and texture detail apply fully after a reload.');
      break;
    }
    case 'renderScale':
      stage.renderer.setRenderScale(s.renderScale);
      break;
    case 'showFps':
      renderOverlay?.setEnabled(s.showFps);
      break;
    case 'mode':
      menuScene.enter(profile, s.mode);
      break;
    case 'touchLayout':
    case 'touchLayouts':
    case 'touchSlot':
    case 'touchOpacity':
    case 'touchLabels':
    case 'fireLook':
      input.relayoutTouch();
      break;
    case 'inputProfile':
    case 'binds':
    case 'padBinds':
      input.refreshBinds();
      input.relayoutTouch();
      break;
    default:
      applyBodySettings(s);
  }
}

function applyBodySettings(s: Settings): void {
  document.body.classList.toggle('cb', s.colorblind);
  document.body.classList.toggle('reduce-motion', s.reduceMotion);
  if (game) game.applyHudSettings();
  else applyHudPrefs(s);
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js?v=${encodeURIComponent(__COMMIT__ + "-" + __BUILD_TIME__)}`).catch(() => {
      /* offline cache is optional */
    });
  });
}

boot().catch(fail);
