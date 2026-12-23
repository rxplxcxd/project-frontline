import './styles.css';
import { availableMapId, FACTIONS, getMap, getOperation, isLargeMap, MAP_LIST, MODES, selectScenario, type ModeId, type OperationDef, type Profile } from '@frontline/game-core';
import { audio } from './audio/audio';
import { diary } from './core/diary';
import { Cancelled, guard, Loading, STEPS, WAYS, type LoadState, type StepId } from './core/loading';
import { leaving, startOver } from './core/revive';
import { lessMotion, loadProfile, loadSettings, saveSettings, type Settings } from './core/store';
import { watchView } from './core/viewport';
import { autoQuality, detectDevice, QUALITY } from './engine/quality';
import { Stage } from './engine/stage';
import { credit } from './game/credit';
import { Game, weatherFor, type MatchSummary } from './game/game';
import { Input } from './game/input';
import { MenuScene } from './game/menuScene';
import { prepareNav } from './game/navLoader';
import { LocalSession, type Session } from './game/session';
import { h, toast, titleCase } from './ui/dom';
import { applyHudPrefs } from './ui/hud/prefs';
import { copyDetails, fallDialog } from './ui/fallDialog';
import { LoadingScreen, plainly } from './ui/loadingScreen';
import { Menu, type PlayRequest } from './ui/menu';
import { PauseMenu } from './ui/pause';
import { RenderOverlay } from './ui/renderOverlay';
import { navDevice } from './ui/focusNav';
import { playMoment } from './ui/results/moment';
import { keepReport, makeReport, type MatchReport } from './ui/results/report';
import { ResultsScreen } from './ui/results/screen';

/**
 * Boot + app state machine: BOOT → MENU ⇄ MATCH → RESULTS → MENU or the next MATCH.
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
let results: ResultsScreen | null = null;
/** Takes the title of a decided match away again. */
let moment: (() => void) | null = null;
let lastRequest: PlayRequest | null = null;
let booted = false;
/** The card on the screen from the click on Play until the match can be seen, and what it waits for. */
let card: LoadingScreen | null = null;
let load: Loading | null = null;
/** Behind the card nothing is drawn: the picture stands still and all the time goes into loading. */
let still = false;
let starting = false;
let renderOverlay: RenderOverlay | null = null;

watchView();
applyBodySettings(settings);

function progress(s: LoadState): void {
  bootFill.style.width = `${Math.floor(s.f * 100)}%`;
  bootStatus.textContent = s.count ? `${s.label}: ${s.count}` : s.label;
}

/** Something nobody waited for went wrong; the game goes on. */
function fail(err: unknown): void {
  console.error(err);
  if (leaving) return;
  const m = err instanceof Error ? err.message : String(err);
  diary.note(`error: ${m}`);
  if (booted) toast(`Something went wrong: ${m}`);
}

/** The game did not get as far as the menu. */
function noStart(err: unknown): void {
  console.error(err);
  if (leaving) return;
  // the next start takes the small map and knows that this one was not the device's doing
  diary.restarting(`start failed: ${err instanceof Error ? err.message : String(err)}`);
  bootFill.style.width = '0%';
  bootStatus.replaceChildren(
    h('div', { class: 'boot-why', role: 'alert' }, plainly(err)),
    h('div', { class: 'boot-ways' },
      h('button', { class: 'btn', type: 'button', onclick: copyDetails }, 'Copy details'),
      h('button', { class: 'btn primary', type: 'button', onclick: () => location.reload() }, 'Try again')));
}
window.addEventListener('error', (e) => fail(e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) => fail(e.reason));

/**
 * The map behind the menu. A phone starts with a small one, and so does every device that did not
 * get through the last time: the island alone needs more memory than all the rest.
 */
function firstMap(): string {
  const id = availableMapId(settings.map, true), careful = detectDevice().mobile || diary.fell || !!diary.before?.restart;
  return careful ? availableMapId(id) : id;
}

const menuWeather = (map: string) => weatherFor(selectScenario(map, settings.mode).operation, map);

/** The names of the steps go into the diary: should the device close the game, the next start knows where. */
const entered = (s: StepId): void => diary.step(STEPS[s]);

async function boot(): Promise<void> {
  if (!document.createElement('canvas').getContext('webgl2')) throw new Error('WebGL2 is not available.');
  const map = firstMap(), start = new Loading(WAYS.start, progress, diary.last('start'), entered);
  // twice in a row the start itself was too much: this time with less
  const easy = diary.falls > 1 && diary.before?.doing === 'start';
  diary.about({ version: `${__VERSION__} ${__COMMIT__}` });
  diary.doing('start', map);
  const hint = document.getElementById('boot-hint'), stop = guard(start, (t) => hint && (hint.textContent = t));
  try {
    // in the weather the menu shows it in: another sky right after the first would cost the time twice
    await stage.boot(canvas, settings, import.meta.env.BASE_URL, start, { map, variant: menuWeather(map), easy });
  } finally {
    stop();
  }
  start.finish();
  diary.timed('start', start.took);
  const { device, quality } = stage.renderer;
  diary.about({ device: `${device.renderer}, ${device.cores} cores, ${device.memory || '?'} GB, ${screen.width}x${screen.height}@${devicePixelRatio}`, quality: quality.id });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    still = true;
    stage.renderer.engine.stopRenderLoop();
    keepScore();
    startOver('graphics lost', 'The graphics stopped', 'Your device took the memory for the 3D graphics away from the game, most likely because another app needed it.');
    load?.cancel(new Error('graphics lost'));
  });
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
    if (locked) return;
    if (game && !card) {
      if (!game.isPaused && !game.session.ended && !input.touchActive) game.setPaused(true);
    } else if (card) {
      // Escape gives the mouse back first, and the page never hears of the key; another window taking over is no Escape
      const c = card;
      setTimeout(() => c === card && document.hasFocus() && !document.hidden && c.escape(), 150);
    }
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
  // the page goes while the server's word on a match that is over is still on its way: what this device knows counts
  window.addEventListener('pagehide', () => {
    if (game?.session.ended) keepScore();
  });

  const engine = stage.renderer.engine;
  engine.runRenderLoop(() => {
    if (still || game?.still) return;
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
      console.error(e);
      keepScore();
      startOver(`error in the ${game ? 'match' : 'menu'}: ${e instanceof Error ? e.message : String(e)}`, 'Something went wrong', plainly(e));
    }
  });
  booted = true;
  bootEl.classList.add('hide');
  setTimeout(() => bootEl.remove(), 800);
  diary.doing('menu', map);
  if (diary.fell) fallDialog(ui, lighter());
  else if (diary.before?.restart?.startsWith('graphics')) toast('The game had to start again. What you earned in the match was saved.', '', 6000);
  if (easy) toast('Started with lighter graphics, because the last two starts did not get through.', '', 6000);
  // the map behind the menu is the one most likely played next
  void prepareNav(map);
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

/** One step down in the graphics, for a device that ran out of memory; it takes a restart. */
function lighter(): (() => void) | null {
  const id = stage.renderer.quality.fallback;
  return id && (() => {
    settings.quality = id;
    saveSettings(settings);
    location.reload();
  });
}

/** A match the device or an error cuts short counts as far as it went, one that was over counts whole; what is on the books stays as it is. */
function keepScore(): void {
  const m = game && (game.session.ended ? game.summary(undefined, true) : game.summary(game.session.mode.id === 'training' ? 'training' : 'cut'));
  if (m) credit(profile, m);
}

/** From the click on Play to the match: with a card that shows what happens, and ways out of it. */
async function enterMatch(r: PlayRequest): Promise<void> {
  lastRequest = r;
  closeResults();
  // while the click that started it still counts: browsers give the mouse away only then
  if (!input.touchActive) input.requestLock();
  const home = stage.map.id;
  let answer: (again: boolean) => void = () => {}, session: Session | null = null;
  const c = (card = new LoadingScreen(ui, { cancel: () => load?.cancel(), again: () => answer(true), menu: () => answer(false) }));
  if (menu) menu.el.inert = true;
  while (!session) {
    try {
      session = await (r.online ? join(r, r.online) : local(r));
    } catch (e) {
      if (leaving) return;
      if (e instanceof Cancelled) return backToMenu(home);
      console.warn('no match:', e);
      diary.note(`failed: ${e instanceof Error ? e.message : String(e)}`);
      input.exitLock();
      c.fail(r.online ? 'Could not join' : 'Could not start the match', plainly(e));
      if (!(await new Promise<boolean>((ok) => (answer = ok)))) return backToMenu(home);
      if (!input.touchActive) input.requestLock();
    }
  }
  c.closing();
  menu?.hide();
  if (menu) menu.el.inert = false;
  menuScene.leave();
  game = new Game(stage, session, settings, profile, input, ui);
  raiseCard();
  diary.doing('match', session.map.id);
  // whoever has played for a minute has enough memory for it
  const playing = game;
  setTimeout(() => game === playing && diary.calm(), 60000);
  if (input.touchActive) input.setTouchVisible(true);
  else input.requestLock();
  game.onPause = (p) => {
    if (p) {
      input.exitLock();
      if (input.touchActive) input.setTouchVisible(false);
      const training = session.mode.id === 'training';
      pause = new PauseMenu(ui, settings, training ? 'training' : session.kind, `${session.mode.name} · ${titleCase(session.scenario.operation.codename)}`, {
        resume: () => game?.setPaused(false),
        leave: () => (training ? endTraining() : leaveMatch()),
        changed: onSettings,
      });
    } else {
      pause?.dispose();
      pause = null;
      if (input.touchActive) input.setTouchVisible(true);
    }
  };
  game.onResult = concluded;
}

/** The card's next wait: the steps to a map, and further ones around them. */
function wait(mapId: string, before: StepId[] = [], after: StepId[] = [], cancel = true): Loading {
  const same = stage.stands(mapId), l = (load = new Loading([...before, ...(same ? WAYS.same : WAYS.other), ...after], card!.show, diary.last(mapId + (same ? '+' : '')), entered));
  diary.doing('loading', mapId);
  card!.begin(l, cancel);
  return l;
}

/** The map a match is played on, ready to be seen from `at`. */
async function deploy(mapId: string, operation: OperationDef | undefined, at: { x: number; y: number; z: number }, l: Loading): Promise<void> {
  const same = stage.stands(mapId);
  still = true;
  // its studio lights would ask for other shaders than the match does
  menuScene.leave();
  await stage.prepare(mapId, weatherFor(operation, mapId), at, l);
  diary.timed(mapId + (same ? '+' : ''), l.took);
}

const briefing = (mapId: string, o: OperationDef | undefined): void => {
  const info = MAP_LIST.find((m) => m.id === mapId), sky = info?.weathers?.[weatherFor(o, mapId)]?.replace(' · ', ', ');
  card!.title(titleCase(info?.name ?? mapId), [titleCase(o?.codename ?? ''), info?.subtitle, sky].filter(Boolean).join(' · '), o?.briefing, `${import.meta.env.BASE_URL}assets/maps/${mapId}.webp`);
};

/** A match against bots on this device. */
async function local(r: PlayRequest): Promise<Session> {
  const mapId = availableMapId(r.map, true), sc = selectScenario(mapId, r.mode), since = performance.now();
  briefing(mapId, sc.operation);
  const l = wait(mapId);
  // the card has to be on the screen before the work begins
  await new Promise((ok) => requestAnimationFrame(ok));
  await l.step('plan');
  const paths = prepareNav(mapId);
  const s = new LocalSession({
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
  try {
    await deploy(mapId, sc.operation, s.players.get(s.localId)!.move.pos, l);
    await l.step('paths');
    await l.until(paths);
    // a card that only flashes up is worse than none
    await l.until(new Promise((ok) => setTimeout(ok, Math.max(0, 700 - (performance.now() - since)))));
  } catch (e) {
    s.dispose();
    throw e;
  }
  l.finish();
  return s;
}

/** A match on a server. */
async function join(r: PlayRequest, url: string): Promise<Session> {
  const mapId = availableMapId(r.map), sc = selectScenario(mapId, r.mode);
  briefing(mapId, sc.operation);
  const l = wait(mapId, ['connect'], ['join']);
  await l.step('connect');
  const { NetSession } = await l.until(import('./net/netSession'));
  const s = await l.until(NetSession.connect(url, {
    mode: r.mode,
    name: profile.name,
    primary: profile.primary,
    secondary: profile.secondary,
    loadouts: profile.loadouts,
    kit: profile.kit,
    difficulty: r.difficulty,
    look: Number(profile.settings[`look.${sc.teamFactions[0]}`] ?? 0) | 0,
    map: mapId,
  }, async (map, operation, team) => {
    // the server decides where it is played
    briefing(map, getOperation(operation));
    await l.step('plan');
    const { spawns } = getMap(map), mine = spawns.filter((x) => x.team === team), near = mine.length ? mine : spawns.slice(0, 1), mean = (k: 'x' | 'y' | 'z') => near.reduce((n, x) => n + x.pos[k], 0) / near.length;
    await deploy(map, getOperation(operation), { x: mean('x'), y: mean('y'), z: mean('z') }, l);
    await l.step('join');
  }, l.signal));
  s.onLine = (up) => toast(up ? 'Connection restored' : 'Connection interrupted. Reconnecting…');
  s.onDisconnect = (reason, idle) => {
    toast(reason);
    if (game?.session !== s || s.ended) return;
    // whoever was still playing keeps what they had
    const m = idle ? null : game.summary('cut'), report = m && book(m);
    if (report?.progress.rewards.length) showResults(report);
    else leaveMatch();
  };
  l.finish();
  return s;
}

/** The match did not come about. If the map behind the menu is gone already, one has to come back first. */
async function backToMenu(home: string): Promise<void> {
  input.exitLock();
  if (!stage.whole) {
    const map = availableMapId(home);
    card!.title('Back to the menu', titleCase(MAP_LIST.find((m) => m.id === map)?.name ?? ''));
    try {
      await stage.prepare(map, menuWeather(map), null, wait(map, [], [], false));
    } catch (e) {
      startOver(`no way back: ${e instanceof Error ? e.message : String(e)}`, 'The menu did not come back', plainly(e));
      return;
    }
  }
  still = false;
  load = null;
  card?.lift(false);
  card = null;
  if (menu) menu.el.inert = false;
  if (!menuScene.active || menuScene.afterMatch) menuScene.enter(profile, settings.mode);
  openMenu();
  diary.doing('menu', stage.map.id);
}

/** The match stands: its first two pictures (the weapon in the hand, the HUD) are still drawn behind the card, then it goes. */
function raiseCard(): void {
  still = false;
  load = null;
  const drawn = stage.scene.onAfterRenderObservable;
  let left = 2;
  const o = drawn.add(() => {
    if (--left > 0) return;
    drawn.remove(o);
    card?.lift(true);
    card = null;
  });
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
  diary.doing('menu', stage.map.id);
}

function leaveMatch(): void {
  teardownGame();
  menuScene.enter(profile, settings.mode);
  audio.setMusic('menu', FACTIONS[selectScenario(stage.map.id, settings.mode).teamFactions[0]] ?? null);
  openMenu();
}

/** On the books and in the drawer; null if it was there already. */
function book(m: MatchSummary): MatchReport | null {
  const progress = credit(profile, m), report = progress && makeReport(m, progress, profile);
  if (report) keepReport(report);
  return report;
}

/** It is decided: booked before anything is shown, then its moment, and under the dark at its end the results. */
function concluded(m: MatchSummary): void {
  diary.calm();
  const report = book(m);
  input.exitLock();
  input.setTouchVisible(false);
  if (!report) return leaveMatch();
  navDevice(input.profile === 'gamepad' ? 'pad' : input.profile === 'touch' ? 'touch' : 'mouse', input.prompts.ps);
  moment = playMoment(ui, canvas, report, lessMotion(settings), () => showResults(report));
}

/** Training has no end of its own. */
function endTraining(): void {
  const m = game?.summary('training'), report = m && book(m);
  if (report?.progress.rewards.length) showResults(report);
  else leaveMatch();
}

function showResults(report: MatchReport): void {
  teardownGame();
  menuScene.enter(profile, settings.mode, report);
  const r = lastRequest;
  results = new ResultsScreen(ui, report, profile, {
    again: r ? () => void startMatch(r) : undefined,
    back: () => {
      closeResults();
      menuScene.enter(profile, settings.mode);
      audio.setMusic('menu', FACTIONS[selectScenario(stage.map.id, settings.mode).teamFactions[0]] ?? null);
      openMenu();
      menu?.setProfile(profile);
    },
    what: !r ? '' : r.online ? 'Next match on this server' : `${MODES[r.mode as ModeId]?.name ?? report.mode.name}, ${titleCase(MAP_LIST.find((m) => m.id === r.map)?.name ?? report.map.name)}`,
    stand: (s) => menuScene.place(s),
    wear: () => menu?.setProfile(profile),
  }, { reduced: lessMotion(settings) });
  moment?.();
  moment = null;
}

function closeResults(): void {
  results?.dispose();
  results = null;
  moment?.();
  moment = null;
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

boot().catch(noStart);
