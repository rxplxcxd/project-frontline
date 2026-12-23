import './styles.css';
import { availableMapId, FACTIONS, getMap, getOperation, MAP_LIST, selectScenario, type OperationDef, type Profile } from '@frontline/game-core';
import { audio } from './audio/audio';
import { loadProfile, loadSettings, saveSettings, type Settings } from './core/store';
import { watchView } from './core/viewport';
import { autoQuality, QUALITY } from './engine/quality';
import { Stage } from './engine/stage';
import { Game, weatherFor, type MatchSummary } from './game/game';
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
/** The briefing card, from the click on Play until the match can be seen. */
let card: HTMLElement | null = null;
/** Behind the card nothing is drawn: the picture stands still and all the time goes into loading. */
let still = false;
let starting = false;
let renderOverlay: RenderOverlay | null = null;

watchView();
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
  // phones keep the sounds of the world in memory at two thirds of the size; above 16 kHz there is little in them
  if (stage.renderer.quality.family === 'mobile') audio.world.rate = 32000;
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
    if (still) return;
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
  // tools and tests see the match from the moment the player does
  (window as unknown as { __frontline: unknown }).__frontline = { stage, get game() { return card ? null : game; }, get profile() { return profile; }, get menuScene() { return menuScene; }, settings, startMatch, leaveMatch, audio };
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
  // Enter on a button that still has the focus must not start a second match behind the card
  if (starting) return;
  starting = true;
  try {
    await enterMatch(r);
  } finally {
    starting = false;
  }
}

async function enterMatch(r: PlayRequest): Promise<void> {
  lastRequest = r;
  endScreen?.dispose();
  endScreen = null;
  // while the click that started it still counts: browsers give the mouse away only then
  if (!input.touchActive) input.requestLock();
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
      }, async (map, operation, team) => {
        const { spawns } = getMap(map), mine = spawns.filter((s) => s.team === team), near = mine.length ? mine : spawns.slice(0, 1), mean = (k: 'x' | 'y' | 'z') => near.reduce((n, s) => n + s.pos[k], 0) / near.length;
        await deployTo(map, getOperation(operation), { x: mean('x'), y: mean('y'), z: mean('z') });
      });
      ns.onLine = (up) => toast(up ? 'Connection restored' : 'Connection interrupted. Reconnecting…');
      ns.onDisconnect = (reason) => {
        toast(reason);
        if (game?.session === ns) leaveMatch();
      };
      session = ns;
    } catch (e) {
      return stayInMenu('Could not join', e);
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
  if (session.kind === 'offline') {
    try {
      await deployTo(session.map.id, session.scenario.operation, session.players.get(session.localId)!.move.pos);
    } catch (e) {
      return stayInMenu('Could not start the match', e);
    }
  }
  menu?.hide();
  menuScene.leave();
  game = new Game(stage, session, settings, profile, input, ui);
  raiseCard();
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

/** The match did not come about: the briefing card goes at once, the menu stands as before. */
function stayInMenu(what: string, e: unknown): void {
  console.warn(`${what}:`, e);
  still = false;
  card?.remove();
  card = null;
  input.exitLock();
  if (!menuScene.active) menuScene.enter(profile, settings.mode);
  toast(`${what}: ${e instanceof Error ? e.message : String(e)}`);
}

/** The match stands: its first two pictures (the weapon in the hand, the HUD) are still drawn behind the card, then it goes. */
function raiseCard(): void {
  still = false;
  const drawn = stage.scene.onAfterRenderObservable;
  let left = 2;
  const o = drawn.add(() => {
    if (--left > 0) return;
    drawn.remove(o);
    const el = card;
    card = null;
    el?.classList.add('gone');
    setTimeout(() => el?.remove(), 300);
  });
}

/** A briefing card over the menu while the map is built, the first place furnished and every shader made ready. It stays until `raiseCard` or `stayInMenu`. */
async function deployTo(mapId: string, operation: OperationDef | undefined, at: { x: number; y: number; z: number }): Promise<void> {
  const info = MAP_LIST.find((m) => m.id === mapId), since = performance.now();
  const bar = document.createElement('i');
  const label = document.createElement('div');
  label.className = 'dl';
  const el = document.createElement('div');
  el.className = 'deploying';
  const title = document.createElement('b');
  title.textContent = titleCase(info?.name ?? mapId);
  const sub = document.createElement('span');
  sub.textContent = `${titleCase(operation?.codename ?? '')} · ${info?.subtitle ?? ''}`;
  const track = document.createElement('div');
  track.className = 'bar';
  track.appendChild(bar);
  const mark = document.createElement('img');
  mark.className = 'deploy-mark';
  mark.src = `${import.meta.env.BASE_URL}brand/frontline-wordmark-640.webp`;
  mark.alt = 'FRONTLINE';
  el.append(mark, title, sub, track, label);
  ui.appendChild(el);
  card = el;
  const show = (f: number, l: string) => {
    bar.style.width = `${Math.round(f * 100)}%`;
    label.textContent = l;
  };
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  still = true;
  // its studio lights would ask for other shaders than the match does
  menuScene.leave();
  await stage.loadMap(mapId, (f, l) => show(f * 0.9, l));
  await stage.settle(weatherFor(operation, mapId), at, show);
  // a card that only flashes up is worse than none
  await new Promise((r) => setTimeout(r, Math.max(0, 700 - (performance.now() - since))));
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
