import './styles.css';
import { availableMapId, crewOf, FACTIONS, getMap, getOperation, isLargeMap, MAP_LIST, MODES, personOf, scenarioOf, selectScenario, weatherFor, type ModeId, type OperationDef, type Profile } from '@frontline/game-core';
import { audio } from './audio/audio';
import { diary } from './core/diary';
import { FileLost, getCode } from './core/files';
import { Cancelled, guard, Loading, STEPS, WAYS, type LoadState, type StepId } from './core/loading';
import { leaving, startOver } from './core/revive';
import { Account } from './core/account';
import { freshen, lessMotion, loadProfile, loadSettings, saved, saveSettings, saveState, type Settings } from './core/store';
import { askForLandscape } from './core/turned';
import { onView, view, watchView } from './core/viewport';
import { autoQuality, QUALITY } from './engine/quality';
import type { StationId } from './engine/hall/hall';
import { Stage } from './engine/stage';
import { credit } from './game/credit';
import { Game, type MatchSummary } from './game/game';
import { Input } from './game/input';
import { HallScene } from './game/hall/scene';
import { fetchMap } from './game/mapFiles';
import { prepareNav } from './game/navLoader';
import { ResultScene } from './game/resultScene';
import { LocalSession, type Session } from './game/session';
import { ashore, ashoreNoMore, forsaken, packed } from './core/salvage';
import { h, toast, titleCase } from './ui/dom';
import { askWhich } from './ui/accountDialog';
import { NOT_KEPT } from './ui/settingsRows';
import { modal } from './ui/widgets';
import { applyHudPrefs } from './ui/hud/prefs';
import { copyDetails, fallDialog } from './ui/fallDialog';
import { LoadingScreen, plainly } from './ui/loadingScreen';
import { Menu, type PlayRequest } from './ui/menu/menu';
import { lookOf, shownFaction } from './ui/menu/operators';
import { PauseMenu } from './ui/pause';
import { RenderOverlay } from './ui/renderOverlay';
import { navDevice } from './ui/focusNav';
import { playMoment } from './ui/results/moment';
import { keepReport, makeReport, type MatchReport } from './ui/results/report';
import { ResultsScreen } from './ui/results/screen';

/**
 * Boot + app state machine: BOOT → MENU ⇄ MATCH → RESULTS → MENU or the next MATCH.
 * One Babylon scene lives for the whole session; menus are DOM on top of it. The menu takes place in a hall
 * of its own (game/hall), the results on the map that was played (game/resultScene.ts).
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
let hall: HallScene;
let ending: ResultScene;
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
askForLandscape(document.body);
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

/** Whether this start is already the second go; from now on it is. */
function again(): boolean {
  try {
    const was = sessionStorage.getItem('fl-again') === '1';
    if (was) sessionStorage.removeItem('fl-again');
    else sessionStorage.setItem('fl-again', '1');
    return was;
  } catch {
    // no memory, no second go: it would go round for ever
    return true;
  }
}

/** The game did not get as far as the menu. */
function noStart(err: unknown): void {
  console.error(err);
  if (leaving) return;
  // the files that did arrive are kept: a second go by itself is short, and only when that fails too is the player asked
  if (err instanceof FileLost && !err.final && !again()) {
    diary.restarting('start failed: files, trying again');
    location.reload();
    return;
  }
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

/** The map that is chosen in the menu, and the music that goes with its operation. */
const chosen = (): string => availableMapId(settings.map, true);
const menuMusic = (): void => audio.setMusic('menu', FACTIONS[selectScenario(chosen(), settings.mode).teamFactions[0]] ?? null);

/** Weapon, operator and plan as the player left them. */
function dressHall(): void {
  const p = profile;
  for (const at of [hall.bench, hall.counter]) at?.set(p.primary, p.loadouts[p.primary], p.camos[p.primary]);
  hall.ready?.set(shownFaction(p, settings.map, settings.mode), lookOf(p, shownFaction(p, settings.map, settings.mode)), p.primary, p.camos[p.primary]);
  hall.plan(chosen(), settings.mode, String(profile.settings[`set.${chosen()}`] ?? ''));
}

/** Puts the player into the hall: everything in it is there, with its shaders, before it is seen. */
async function intoHall(l: Loading, first: boolean, at: StationId = 'home'): Promise<void> {
  await stage.raiseHall(l);
  await l.until(hall.enter(first, at));
  dressHall();
  await l.step('shaders');
  for (const end = performance.now() + 20000; !hall.built; await new Promise((ok) => setTimeout(ok, 24))) {
    l.done(...hall.count);
    if (performance.now() < end) continue;
    // one surface that never gets ready must not keep anybody out
    console.warn('[hall] not every shader was ready in time:', hall.missing.join(', '));
    diary.note(`hall not ready: ${hall.missing.slice(0, 6).join(', ')}`);
    break;
  }
}

/** The hall is heard: far-off work, a hum, the harbour outside. */
function hallSound(): void {
  if (!hall.active) return;
  audio.pathOf = audio.zoneOf = null;
  audio.startAmbience('hall', { rain: 0, wind: 0, waves: 0, night: false, dawn: false });
  menuMusic();
}

/** The names of the steps go into the diary: should the device close the game, the next start knows where. */
const entered = (s: StepId): void => diary.step(STEPS[s]);

async function boot(): Promise<void> {
  if (!document.createElement('canvas').getContext('webgl2')) throw new Error('WebGL2 is not available.');
  const start = new Loading(WAYS.start, progress, diary.last('start'), entered);
  // twice in a row the start itself was too much: this time with less
  const easy = diary.falls > 1 && diary.before?.doing === 'start';
  diary.about({ version: `${__VERSION__} ${__COMMIT__}` });
  diary.doing('start', 'hall');
  const hint = document.getElementById('boot-hint'), stop = guard(start, (t) => hint && (hint.textContent = t));
  try {
    const side = shownFaction(profile, settings.map, settings.mode);
    await stage.boot(canvas, settings, import.meta.env.BASE_URL, start, { easy, person: personOf(side, lookOf(profile, side)) });
    hall = new HallScene(stage);
    hall.calm = lessMotion(settings);
    hall.sound = (what, at) => {
      if (what === 'relay') {
        audio.world.crash('metal', at, 0.3, 'bits');
        audio.play3d('clank', at, { vol: 0.16, ref: 9 });
      } else audio.world.crash('wire', at, 0.5);
    };
    ending = new ResultScene(stage);
    await intoHall(start, true);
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
      if (!game.isPaused && !game.session.ended && !input.touchActive && !game.bagOpen && !game.mapOpen) game.setPaused(true);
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
  openMenu();
  // (a raid the page was closed on)
  const gone = forsaken();
  if (gone) toast(gone.lost ? `The raid you left is lost, and with it a kit worth ${gone.lost}` : 'The raid you left is lost. Nothing of yours was at risk');

  // audio needs a user gesture
  const unlock = () => {
    void audio
      .unlock()
      .then(() => {
        audio.applySettings(settings);
        if (!game) hallSound();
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
  // turned upright: no finger stays down, and whoever does not turn back at once finds the match paused
  let turned = 0 as unknown as ReturnType<typeof setTimeout>;
  onView(() => {
    clearTimeout(turned);
    if (!view.upright) return;
    input.releaseTouches();
    turned = setTimeout(() => {
      if (view.upright && game && game.session.kind === 'offline' && !game.isPaused && !game.session.ended) game.setPaused(true);
    }, 1500);
  });
  // the page goes while the server's word on a match that is over is still on its way: what this device knows counts
  window.addEventListener('pagehide', () => {
    if (game?.session.ended || game?.salvage?.aboard(game.session.localId)) keepScore();
  });

  const engine = stage.renderer.engine, thrifty = stage.renderer.quality.family === 'mobile';
  let odd = false;
  engine.runRenderLoop(() => {
    if (still) return;
    if (game?.still) {
      // nothing moves any more, but in another size it has to be drawn once again
      if (stage.renderer.due) stage.scene.render();
      return;
    }
    const dtMs = engine.getDeltaTime();
    const dt = Math.min(0.1, dtMs / 1000);
    // a phone rests while somebody reads: every second picture is enough for a camera that only hovers
    if (hall.active && hall.resting && thrifty && (odd = !odd)) return;
    try {
      // held upright there is nothing to see: a match alone stands still, one with others goes on
      if (view.upright || !stage.renderer.ready) {
        if (game && game.session.kind !== 'offline') game.frame(dt);
        return;
      }
      if (game) game.frame(dt);
      else if (ending.active) ending.update(dt);
      else {
        hall.update();
        menu?.frame();
        const cam = stage.renderer.camera;
        audio.setListener(cam.position, cam.getForwardRay(1).direction, 'hall', false);
        audio.world.update();
      }
      stage.scene.render();
      // the hall is no measure for a match: it may only cost sharpness, not the graphics that were chosen
      stage.renderer.govern(dtMs, true, !hall.active);
      renderOverlay?.frame(dtMs);
    } catch (e) {
      engine.stopRenderLoop();
      console.error(e);
      keepScore();
      startOver(`error in the ${game ? 'match' : 'menu'}: ${e instanceof Error ? e.message : String(e)}`, 'Something went wrong', plainly(e));
    }
  });
  booted = true;
  try {
    sessionStorage.removeItem('fl-again');
  } catch { /* nothing was kept */ }
  bootEl.classList.add('hide');
  setTimeout(() => bootEl.remove(), 800);
  diary.doing('menu', 'hall');
  if (diary.fell) fallDialog(ui, lighter());
  else if (diary.before?.restart?.startsWith('graphics')) toast('The game had to start again. What you earned in the match was saved.', '', 6000);
  if (easy) toast('Started with lighter graphics, because the last two starts did not get through.', '', 6000);
  // what every match needs comes in while the player looks around, and the map that was played last is the one most likely played next
  setTimeout(() => account.resume(), 1200);
  setTimeout(() => {
    if (starting || game) return;
    stage.ahead();
    // what does not arrive now is asked for again by the match
    if (!thrifty || !isLargeMap(chosen())) prepareNav(chosen()).catch(() => {});
  }, 1500);
  // tools and tests see the match from the moment the player does
  (window as unknown as { __frontline: unknown }).__frontline = { stage, get game() { return card ? null : game; }, get profile() { return profile; }, get menu() { return menu; }, hall, ending, settings, startMatch, leaveMatch, audio };
}

// another window of the game has saved: this one goes on from there
window.addEventListener('storage', (e) => {
  if (e.key?.startsWith('frontline.profile') && freshen(profile)) menu?.setProfile(profile);
});
/** Said once each: that nothing is kept here, or that a damaged save was mended. */
let toldKept = 'yes', toldMended = false;
function tellSaving(): void {
  const { kept, mended } = saveState();
  if (mended && !toldMended) toast('Your save was damaged. The game goes on from the copy of your last visit.', '', 9000);
  toldMended = mended;
  if (kept !== toldKept && kept !== 'yes') ui.appendChild(modal('Progress is not being saved', [h('p', { class: 'fall' }, NOT_KEPT[kept]!)], [['Go on', () => true, true]]));
  toldKept = kept;
}

function swapProfile(p: Profile): void {
  profile = p;
  menu?.setProfile(p);
  dressHall();
}
const account = new Account(() => profile, swapProfile, askWhich(() => ui));
saved.tell = () => account.soon();
account.gone = () => toast('Your account was deleted on another device. Your progress stays on this one.');
// whoever puts the phone away right after a match has it saved all the same
document.addEventListener('visibilitychange', () => document.hidden && account.view.phase === 'in' && void account.now());

function openMenu(at: StationId = 'home'): void {
  if (!menu) {
    menu = new Menu(ui, stage, hall, profile, settings, {
      play: (r) => void startMatch(r),
      settingsChanged: onSettings,
      profileReplaced: swapProfile,
    }, account);
  } else {
    menu.setProfile(profile);
    menu.unhide(at);
  }
  tellSaving();
}

async function startMatch(r: PlayRequest): Promise<void> {
  // Enter on a button that still has the focus must not start a second match behind the card
  if (starting) return;
  starting = true;
  try {
    await enterMatch(r);
  } catch (e) {
    // the match was there and could not be put on the screen: nothing behind the card would ever lift it
    console.error(e);
    startOver(`error on the way into the match: ${e instanceof Error ? e.message : String(e)}`, 'Something went wrong', plainly(e));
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
  if (game?.salvage) ashoreNoMore(game.session as LocalSession);
}

/** From the click on Play to the match: with a card that shows what happens, and ways out of it. */
async function enterMatch(r: PlayRequest): Promise<void> {
  lastRequest = r;
  closeResults();
  // while the click that started it still counts: browsers give the mouse away only then
  if (!input.touchActive) input.requestLock();
  const at = menu?.at ?? 'home';
  let answer: (again: boolean) => void = () => {}, session: Session | null = null;
  const c = (card = new LoadingScreen(ui, { cancel: () => load?.cancel(), again: () => answer(true), menu: () => answer(false) }));
  if (menu) menu.el.inert = true;
  let goes = 0;
  while (!session) {
    try {
      session = await (r.online ? join(r, r.online) : local(r));
    } catch (e) {
      if (leaving) return;
      if (e instanceof Cancelled) return toHall(at);
      console.warn('no match:', e);
      diary.note(`failed: ${e instanceof Error ? e.message : String(e)}`);
      // what did arrive is kept, so a second go is short; only when that fails too is the player asked
      if (e instanceof FileLost && !e.final && goes++ < 1) continue;
      input.exitLock();
      c.fail(r.online ? 'Could not join' : 'Could not start the match', plainly(e));
      if (!(await new Promise<boolean>((ok) => (answer = ok)))) return toHall(at);
      if (!input.touchActive) input.requestLock();
    }
  }
  c.closing();
  menu?.hide();
  if (menu) menu.el.inert = false;
  game = new Game(stage, session, settings, profile, input, ui);
  // only now is anything at risk: until here the way there could have failed
  if (game.salvage) game.salvage.task = ashore(session.id);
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
  const same = stage.stands(mapId), l = (load = new Loading([...before, ...(same ? WAYS.same : stage.placed ? WAYS.other : WAYS.first), ...after], card!.show, diary.last(mapId + (same ? '+' : '')), entered));
  diary.doing('loading', mapId);
  card!.begin(l, cancel);
  return l;
}

/** The map a match is played on, ready to be seen from `at` by `me` (people.ts). */
async function deploy(mapId: string, operation: OperationDef | undefined, at: { x: number; y: number; z: number }, l: Loading, me: string): Promise<void> {
  const same = stage.stands(mapId);
  still = true;
  // their light would ask for other shaders than the match does
  hall.leave();
  ending.leave();
  audio.stopAmbience();
  stage.makeRoom();
  // their finer pictures and what they wear are on the way before the weapons are drawn
  for (const w of [profile.primary, profile.secondary]) {
    stage.camo(profile.camos[w]);
    stage.fine.want(w);
  }
  await stage.prepare(mapId, weatherFor(operation, mapId), at, l, (operation?.factions ?? Object.keys(FACTIONS).slice(0, 2)).flatMap(crewOf), me);
  diary.timed(mapId + (same ? '+' : ''), l.took);
}

const briefing = (mapId: string, o: OperationDef | undefined): void => {
  const info = MAP_LIST.find((m) => m.id === mapId), sky = info?.weathers?.[weatherFor(o, mapId)]?.replace(' · ', ', ');
  card!.title(titleCase(info?.name ?? mapId), [titleCase(o?.codename ?? ''), info?.subtitle, sky].filter(Boolean).join(' · '), o?.briefing, `${import.meta.env.BASE_URL}assets/maps/${mapId}.webp`);
};

/** A match against bots on this device. */
async function local(r: PlayRequest): Promise<Session> {
  const mapId = availableMapId(r.map, true), sc = scenarioOf(mapId, r.mode, r.operation), since = performance.now();
  briefing(mapId, sc.operation);
  const l = wait(mapId);
  // the card has to be on the screen before the work begins
  await new Promise((ok) => requestAnimationFrame(ok));
  await l.step('plan');
  await l.until(fetchMap(mapId));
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
    slips: settings.slips,
    raid: r.mode === 'sv' ? packed() : undefined,
    scenario: sc,
    look: Number(profile.settings[`look.${sc.teamFactions[0]}`] ?? 0) | 0,
  });
  stage.horde = s.match.horde;
  stage.salvage = !!s.match.raid;
  try {
    const me = s.players.get(s.localId)!;
    await deploy(mapId, sc.operation, me.move.pos, l, personOf(me.faction, me.look));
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
  stage.horde = null;
  stage.salvage = false;
  briefing(mapId, sc.operation);
  const l = wait(mapId, ['connect'], ['join']);
  await l.step('connect');
  const { NetSession } = await l.until(getCode(() => import('./net/netSession')));
  const look = Number(profile.settings[`look.${sc.teamFactions[0]}`] ?? 0) | 0;
  const s = await l.until(NetSession.connect(url, {
    mode: r.mode,
    name: profile.name,
    primary: profile.primary,
    secondary: profile.secondary,
    loadouts: profile.loadouts,
    kit: profile.kit,
    difficulty: r.difficulty,
    look,
    map: mapId,
  }, async (map, operation, team, faction) => {
    // the server decides where it is played
    briefing(map, getOperation(operation));
    await l.step('plan');
    await l.until(fetchMap(map));
    const { spawns } = getMap(map), mine = spawns.filter((x) => x.team === team), near = mine.length ? mine : spawns.slice(0, 1), mean = (k: 'x' | 'y' | 'z') => near.reduce((n, x) => n + x.pos[k], 0) / near.length;
    await deploy(map, getOperation(operation), { x: mean('x'), y: mean('y'), z: mean('z') }, l, personOf(faction, look));
    await l.step('join');
  }, l.signal));
  let sign: HTMLElement | null = null;
  s.onLine = (is) => {
    sign?.remove();
    sign = is === 'down' ? toast('Connection interrupted. Reconnecting…', '', Infinity) : null;
    if (is === 'up') toast('Connection restored');
  };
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

/**
 * Back to the main menu, after a match or when one did not come about. A computer keeps the hall and is
 * there at once; a phone has given its room to the match and gets it back behind a card.
 */
async function toHall(at: StationId = 'home'): Promise<void> {
  input.exitLock();
  ending.leave();
  if (!hall.active) {
    still = true;
    if (!stage.hall && !card) card = new LoadingScreen(ui, { cancel: () => {}, again: () => {}, menu: () => {} });
    card?.title('Back to the hall', '');
    const l = (load = new Loading(WAYS.hall, card?.show, diary.last('hall'), entered));
    diary.doing('loading', 'hall');
    card?.begin(l, false);
    try {
      await intoHall(l, false, at);
      l.finish();
      diary.timed('hall', l.took);
    } catch (e) {
      startOver(`no way back: ${e instanceof Error ? e.message : String(e)}`, 'The menu did not come back', plainly(e));
      return;
    }
  } else hall.go(at);
  still = false;
  load = null;
  card?.lift(false);
  card = null;
  if (menu) menu.el.inert = false;
  openMenu(at);
  hallSound();
  diary.doing('menu', 'hall');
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
  audio.stopAmbience();
}

function leaveMatch(): void {
  if (game?.salvage) ashoreNoMore(game.session as LocalSession);
  teardownGame();
  void toHall();
}

/** On the books and in the drawer; null if it was there already. */
function book(m: MatchSummary): MatchReport | null {
  const raid = game?.salvage ? ashoreNoMore(m.session as LocalSession) : null, progress = credit(profile, m), report = progress && makeReport(m, progress, profile, Date.now(), raid);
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
  ending.enter(report, profile.camos);
  diary.doing('results', stage.map.id);
  const r = lastRequest;
  results = new ResultsScreen(ui, report, profile, {
    again: r ? () => void startMatch(r) : undefined,
    back: () => {
      closeResults();
      void toHall();
    },
    what: !r ? '' : r.online ? 'Next match on this server' : `${MODES[r.mode as ModeId]?.name ?? report.mode.name}, ${titleCase(MAP_LIST.find((m) => m.id === r.map)?.name ?? report.map.name)}`,
    stand: (s) => ending.place(s),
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
      hall.settle();
      toast('Graphics changed. Shadows and textures follow after a restart.');
      break;
    }
    case 'renderScale':
      stage.renderer.setRenderScale(s.renderScale);
      break;
    case 'showFps':
      renderOverlay?.setEnabled(s.showFps);
      break;
    case 'mode':
    case 'map':
      if (hall.active) menuMusic();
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
  if (hall) hall.calm = lessMotion(s);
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
