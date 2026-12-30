import { availableMapId, DIFFICULTIES, DIFFICULTY_IDS, FACTIONS, getOperation, HUNT, isLargeMap, MAP_LIST, MODES, RINGS, riskOf, scenarioOf, settingsOf, taskText, type DifficultyId, type MapInfo, type ModeId, type OperationDef } from '@frontline/game-core';
import { audio } from '../../audio/audio';
import { h, titleCase, toast } from '../dom';
import { emblem } from '../emblems';
import { navGlyph } from '../hud/prompts';
import { icon } from '../icons';
import { modal, seg, toggle } from '../widgets';
import { challengeRow } from './profile';
import { click, list, type Page, type Shell } from './page';
import type { PlayRequest } from './menu';
import { stash } from '../../core/salvage';
import { nf } from '../count';
import { StashPane } from './stash';

/** Roaming the island is a match without opponents, but to the player it is a mode of its own. */
type Pick = ModeId | 'roam';

interface Entry {
  id: Pick;
  name: string;
  /** In the list: what decides it, in one line. */
  line: string;
  desc: string;
  icon: string;
  tag: string;
}

const mode = (id: ModeId, pic: string, line: (limit: number) => string): Entry => {
  const m = MODES[id], xp = Math.round((m.xpMult - 1) * 100);
  return { id, name: m.name, line: line(m.scoreLimit), desc: m.desc, icon: pic, tag: xp > 0 ? `+${xp}% XP` : '' };
};
/** Only what can be played; anything else has no place here until it is finished. Sorted by what one has to do. */
const GROUPS: { name: string; note: string; modes: Entry[] }[] = [
  { name: 'Survive', note: 'How long you last decides', modes: [
    mode('br', 'x-parachute', () => 'Jump, search, outlive 49 others'), mode('sv', 'x-pouch', () => 'Take what is worth it, and get away'), mode('nw', 'k-skull', () => 'The dead come in rounds: hold the shed'),
  ] },
  { name: 'Fight', note: 'Kills decide', modes: [
    mode('tdm', 'mode-tdm', (n) => `First team to ${n} kills`), mode('ffa', 'k-skull', (n) => `First to ${n} kills, three win`),
    mode('kc', 'mode-kc', (n) => `Collect ${n} tags of the fallen`),
  ] },
  { name: 'Objectives', note: 'The task decides', modes: [
    mode('dom', 'flag', (n) => `Hold three points, up to ${n}`), mode('koth', 'mode-koth', (n) => `One hill at a time, first to ${n}`),
    mode('ctf', 'mode-ctf', (n) => `Bring their flag home ${n} times`), mode('sd', 'c-charge', (n) => `One life a round, first to ${n}`),
  ] },
  { name: 'Hide and seek', note: 'Eyes and ears decide', modes: [
    { ...mode('ph', 'invisible', () => `${HUNT.rounds} rounds, both sides hide twice`), tag: 'New' },
  ] },
  { name: 'On your own', note: 'No clock', modes: [
    { ...mode('training', 'target', () => 'Every weapon, no end'), tag: 'Endless ammo' },
    { id: 'roam', name: 'Explore the island', line: '7.8 square kilometres, alone', desc: 'Walk 7.8 square kilometres alone. No opponents, no clock.', icon: 'map', tag: '' },
  ] },
];
/** What is played on the large map. */
const wideOpen = (p: Pick): boolean => p === 'roam' || p === 'br' || p === 'sv';
const ENTRIES = GROUPS.flatMap((g) => g.modes);
/** Where Night Watch can be played. */
const NIGHTS = ['dead_freight'];
const BASE = import.meta.env.BASE_URL;

/** A map as it looks in one of its weathers. */
const photo = (map: string, variant: string): HTMLElement => h('img', { src: `${BASE}assets/maps/${map}.${variant}.webp`, alt: '', draggable: 'false', width: '640', height: '360' });

/** What the number says that has to be reached. */
const WINS: Partial<Record<Pick, string>> = { dom: 'points to win', koth: 'seconds to win', ctf: 'flags to win', kc: 'tags to win', sd: 'rounds to win' };

type Step = 'match' | 'mode' | 'map' | 'time' | 'foes' | 'kit';

/**
 * Operations: the match as it stands (what, where, in which light, against whom) and the button that starts it. Each of the
 * four opens its own choice over the whole width, the same on every screen. The map that is chosen lies on
 * the table and is on the screens of the hall.
 */
export class PlayPage implements Page {
  readonly el = h('div', { class: 'mn-page p-play' });
  private step: Step = 'match';
  private readonly stash = new StashPane();
  private pick: Pick;
  private map: string;

  constructor(private readonly m: Shell, private readonly start: (r: PlayRequest) => void) {
    const s = m.settings;
    this.map = availableMapId(s.map, true);
    this.pick = isLargeMap(this.map) ? (s.mode === 'br' || s.mode === 'sv' ? s.mode : 'roam') : s.mode !== 'br' && s.mode !== 'sv' && MODES[s.mode as ModeId] ? (s.mode as ModeId) : 'tdm';
    this.render();
  }

  private get entry(): Entry {
    return ENTRIES.find((e) => e.id === this.pick) ?? ENTRIES[0]!;
  }
  private get mode(): ModeId {
    return this.pick === 'roam' ? 'training' : this.pick;
  }
  private get maps(): MapInfo[] {
    return MAP_LIST.filter((x) => x.available && !!x.large === wideOpen(this.pick) && (this.pick !== 'nw' || NIGHTS.includes(x.id)));
  }

  private choose(p: Pick): void {
    this.pick = p;
    const as = p === 'roam' ? 'training' : p;
    if (this.m.settings.mode !== as) this.m.set('mode', as);
    if (!this.maps.some((x) => x.id === this.map)) this.setMap(availableMapId(p === 'nw' ? NIGHTS[0]! : wideOpen(p) ? 'meridian_island' : (this.m.profile.settings.arena as string), wideOpen(p)));
  }

  private setMap(id: string): void {
    this.map = id;
    if (!isLargeMap(id)) this.m.profile.settings.arena = id;
    if (this.m.settings.map !== id) this.m.set('map', id);
  }

  back(): boolean {
    if (this.step === 'match') return false;
    this.show('match');
    return true;
  }

  /** Opens a choice, or goes back to the match with the focus on what was chosen. */
  private show(step: Step): void {
    const from = this.step, keys = this.el.contains(document.activeElement);
    this.step = step;
    this.render();
    if (keys) this.el.querySelector<HTMLElement>(step === 'match' ? `[data-open="${from}"]` : step === 'foes' ? '.seg .on, .seg button' : step === 'kit' ? '.sv-list button' : '.on')?.focus({ preventScroll: step === 'match' });
  }

  refresh(): void {
    this.render();
  }

  first(): HTMLElement | null {
    return this.el.querySelector<HTMLElement>('.mn-go .primary');
  }
  scroller(): HTMLElement | null {
    return this.step === 'kit' ? this.stash.scroller() : this.el.querySelector<HTMLElement>('[data-list]');
  }

  private render(): void {
    this.el.dataset.step = this.step;
    this.el.replaceChildren(...(this.step === 'mode' ? this.modes() : this.step === 'map' ? this.places() : this.step === 'time' ? this.times() : this.step === 'foes' ? this.foes() : this.step === 'kit' ? this.kit() : this.match()));
    this.m.hall.plan(this.map, this.mode, this.chosen(this.map));
    this.m.layout();
  }

  private get bots(): number {
    const b = this.m.settings.bots, m = MODES[this.mode];
    // (who else is out there belongs to the raid)
    if (this.pick === 'sv') return m.defaultBots;
    // a number that was picked for a fight in an arena is none for the island, and the other way round
    return b < 0 || b > 11 !== (this.pick === 'br') ? m.defaultBots : Math.min(b, m.maxPlayers - 1);
  }
  /** The setting that was picked for a map: an operation and its weather; empty: that of the week, as on a server. */
  private chosen(map: string): string {
    // (the dead come at night)
    if (this.pick === 'nw') return '';
    const id = String(this.m.profile.settings[`set.${map}`] ?? '');
    // (kept as an operation; another mode has another one in the same light)
    const all = settingsOf(map, this.mode);
    return id && (all.find((o) => o.id === id) ?? all.find((o) => o.variant === getOperation(id)?.variant))?.id || '';
  }
  private weather(x: MapInfo, o: OperationDef = scenarioOf(x.id, this.mode, this.chosen(x.id)).operation): string {
    return (x.weathers?.[o.variant] ?? '').replace(' · ', ', ');
  }

  // ---------------------------------------------------------------- the match as it stands
  private match(): Node[] {
    const st = this.m.settings, e = this.entry, m = MODES[this.mode], roam = this.pick === 'roam', br = this.pick === 'br', sv = this.pick === 'sv', night = this.pick === 'nw', training = this.pick === 'training', wide = this.m.fit === 'wide';
    const set = this.chosen(this.map), sc = scenarioOf(this.map, this.mode, set), op = sc.operation, side = op.factions[0] === sc.teamFactions[0] ? 0 : 1, info = MAP_LIST.find((x) => x.id === this.map)!;
    const mine = FACTIONS[sc.teamFactions[0]]!, theirs = FACTIONS[sc.teamFactions[1]]!, several = this.maps.length > 1;
    const st0 = stash(), risk = riskOf(st0);
    const card = (step: Step, what: string, pic: Node, name: string, sub: string, open = true): HTMLElement => h('button', {
      class: 'mn-pick', type: 'button', 'data-open': step, disabled: !open, 'aria-label': open ? `${what}: ${name}. Change` : `${what}: ${name}`, onclick: () => (click(), this.show(step)),
    }, h('span', { class: 'pc' }, pic), h('span', { class: 'tx' }, h('i', {}, what), h('b', {}, name), h('span', {}, sub)), open ? h('span', { class: 'go' }, 'Change') : null);
    const cards = h('div', { class: 'mn-picks' },
      card('mode', 'Mode', icon(e.icon), e.name, e.line),
      sv ? card('kit', 'Kit', icon(st0.on.guns[0] ? `w-${st0.on.guns[0].id}` : 'x-pack'), risk ? `At risk: ${nf(risk)}` : 'Nothing at risk', st0.offers[st0.task] ? `Task: ${taskText(st0.offers[st0.task]!).name}` : '') : null,
      card('map', 'Map', h('img', { src: `${BASE}assets/maps/${this.map}.view.webp`, alt: '', draggable: 'false', width: '960', height: '540' }), titleCase(info.name), info.subtitle, several),
      card('time', 'Setting', photo(this.map, op.variant), this.weather(info), night ? 'They only come at night' : set ? 'Your choice' : 'This week\'s, as online', !night),
      roam ? null : sv ? card('foes', 'Opponents', icon('k-skull'), DIFFICULTIES[st.difficulty as DifficultyId]?.name ?? '', '7 others and 22 guards') : card('foes', night ? 'With you' : 'Opponents', icon('k-skull'), DIFFICULTIES[st.difficulty as DifficultyId]?.name ?? '', `${this.bots} ${this.bots === 1 ? 'bot' : 'bots'}${this.m.profile.settings.mixedBots ? ', mixed skill' : ''}`));
    const facts = roam ? [['Alone', 'no opponents'], ['Any time', 'leave when you like']]
      : br ? [[`1 of ${this.bots + 1}`, 'is left at the end'], ['One life', 'what you carry is what you find'], [`${RINGS.length} rings`, 'about eleven minutes']]
      : sv ? [['18 min', 'until the coast guard comes'], ['One life', 'who does not get away loses what they carry'], [st0.raids ? `${st0.out} of ${st0.raids}` : 'Practice', st0.raids ? 'raids got away with' : 'a stash on this device only']]
      : night ? [['Round after round', 'until nobody stands'], ['Marks', 'buy boards, doors, weapons'], ['Up to 4', 'help each other up']]
      : [training ? ['No end', 'leave when you like'] : [String(m.scoreLimit), WINS[this.pick] ?? (m.rounds ? 'rounds to win' : 'kills to win')], ...(training ? [] : m.rounds ? [['One life', 'until the next round'], ['Sides', `change after ${m.rounds.half}`]] : [[`${m.timeLimit / 60} min`, 'at most']]), m.teams ? ['Teams', 'side against side'] : ['Alone', 'against everyone']];
    const daily = this.m.profile.challenges.filter((c) => c.kind === 'daily');
    const news = [
      h('p', {}, e.desc), h('dl', { class: 'mn-facts' }, ...facts.map(([v, k]) => h('div', {}, h('dt', {}, k!), h('dd', {}, v!)))),
      h('h3', {}, titleCase(info.name)), h('p', {}, info.blurb ?? ''),
      ...(roam || br || sv ? [] : [
        h('div', { class: 'mn-op' }, titleCase(op.codename)), h('p', {}, op.briefing), h('p', {}, h('b', {}, 'Your side: '), op.sideBrief[side]!),
        h('div', { class: 'mn-vs' }, emblem(mine), h('span', {}, mine.short), h('i', {}, 'against'), h('span', {}, theirs.short), emblem(theirs)),
      ]),
      h('h3', {}, 'Today', h('span', {}, 'Every mode counts')), ...daily.map(challengeRow),
    ];
    const go = h('div', { class: 'mn-go' }, this.deploy(''), roam || br || sv ? null : h('button', { class: 'btn', type: 'button', onclick: () => this.online() }, 'Play on a server'));
    return [
      h('section', { class: 'mn-p a-main', 'aria-label': 'Your match' }, wide ? h('h2', {}, 'Your match') : null, wide ? cards : list('', cards, ...news), go),
      h('div', { class: 'mn-free', 'data-free': '' }),
      ...(wide ? [h('section', { class: 'mn-p a-more', 'aria-label': 'About this match' }, h('h2', {}, e.name), list('', ...news))] : []),
    ];
  }

  // ---------------------------------------------------------------- the three choices
  private modes(): Node[] {
    return [h('section', { class: 'mn-p a-main', 'aria-label': 'Choose a mode' }, h('h2', {}, 'Choose a mode'), list('', h('div', { class: 'mn-grps' }, ...GROUPS.map((g) => h('div', { class: 'mn-grp' },
      h('h3', {}, g.name, h('span', {}, g.note)),
      ...g.modes.map((e) => h('button', {
        class: `mn-row${e.id === this.pick ? ' on' : ''}`, type: 'button', 'data-mode': e.id, 'aria-pressed': String(e.id === this.pick),
        onclick: () => {
          click();
          this.choose(e.id);
          this.show('match');
        },
      }, icon(e.icon), h('span', { class: 'tx' }, h('b', {}, e.name), h('span', {}, e.line)), h('span', { class: 'tg' }, e.tag.replace(' XP', ''), e.tag.endsWith(' XP') ? h('i', {}, ' XP') : null))),
    )))))];
  }

  private places(): Node[] {
    return [h('section', { class: 'mn-p a-main', 'aria-label': 'Choose a map' }, h('h2', {}, 'Choose a map', h('span', {}, this.entry.name)), list('', h('div', { class: 'mn-maps', role: 'group', 'aria-label': 'Map' }, ...this.maps.map((x) => h('button', {
      class: `mn-map${x.id === this.map ? ' on' : ''}`, type: 'button', 'data-map': x.id, 'aria-pressed': String(x.id === this.map),
      onclick: () => {
        click();
        this.setMap(x.id);
        this.show('match');
      },
    }, h('img', { src: `${BASE}assets/maps/${x.id}.view.webp`, alt: '', draggable: 'false', width: '960', height: '540' }),
    h('span', {}, h('b', {}, titleCase(x.name)), h('span', {}, this.weather(x))))))))];
  }

  /** Day, dusk, night, storm: a picture of each from the same place on the map. */
  private times(): Node[] {
    const info = MAP_LIST.find((x) => x.id === this.map)!, on = this.chosen(this.map), week = scenarioOf(this.map, this.mode).operation;
    const tile = (id: string, o: OperationDef, name: string, sub: string): HTMLElement => h('button', {
      class: `mn-map${id === on ? ' on' : ''}`, type: 'button', 'data-set': id || 'week', 'aria-pressed': String(id === on),
      onclick: () => {
        click();
        this.m.profile.settings[`set.${this.map}`] = id;
        this.m.save();
        this.show('match');
      },
    }, photo(this.map, o.variant), h('span', {}, h('b', {}, name), h('span', {}, sub)));
    return [h('section', { class: 'mn-p a-main', 'aria-label': 'Choose a setting' }, h('h2', {}, 'Choose a setting', h('span', {}, titleCase(info.name))), list('',
      h('div', { class: 'mn-maps', role: 'group', 'aria-label': 'Setting' },
        ...settingsOf(this.map, this.mode).map((o) => tile(o.id, o, this.weather(info, o), titleCase(o.codename))),
        tile('', week, 'This week', `${this.weather(info, week)}, new on Monday`)),
      h('p', { class: 'dim' }, 'For matches against bots. On a server the game decides: everybody gets the setting of the week.')))];
  }

  /** Kit, office and tasks of Salvage. */
  private kit(): Node[] {
    return [h('section', { class: 'mn-p a-main sv-page', 'aria-label': 'Kit and store' }, h('h2', {}, 'Kit and store'), this.stash.el,
      h('div', { class: 'mn-go' }, h('button', { class: 'btn primary', type: 'button', onclick: () => (click(), this.show('match')) }, navGlyph('select'), h('span', {}, 'Done'))))];
  }

  private foes(): Node[] {
    const st = this.m.settings, m = MODES[this.mode], about = h('p', { class: 'dim' }, DIFFICULTIES[st.difficulty as DifficultyId]?.desc ?? '');
    const max = m.maxPlayers - 1, counts: [string, string][] = [['-1', `Auto (${m.defaultBots})`], ...(this.pick === 'br' ? [19, 29, 39, 49] : [1, 3, 5, 7, 9, 11]).filter((n) => n <= max).map((n) => [String(n), String(n)] as [string, string])];
    return [h('section', { class: 'mn-p a-main', 'aria-label': 'Opponents' }, h('h2', {}, 'Opponents'), list('',
      h('div', { class: 'mn-set' }, h('span', {}, 'Skill'), seg(DIFFICULTY_IDS.map((d) => [d, DIFFICULTIES[d].name]), st.difficulty, (v) => {
        this.m.set('difficulty', v);
        about.textContent = DIFFICULTIES[v as DifficultyId].desc;
      })), about,
      this.pick === 'sv' ? null : h('div', { class: 'mn-set' }, h('span', {}, 'Bots'), seg(counts, counts.some(([v]) => v === String(st.bots)) ? String(st.bots) : '-1', (v) => this.m.set('bots', Number(v)))),
      h('div', { class: 'mn-set' }, h('span', {}, 'Mixed skill'), toggle(!!this.m.profile.settings.mixedBots, (v) => {
        this.m.profile.settings.mixedBots = v;
        this.m.save();
      }), h('span', { class: 'dim' }, 'One step above and below'))),
    h('div', { class: 'mn-go' }, h('button', { class: 'btn primary', type: 'button', onclick: () => (click(), this.show('match')) }, navGlyph('select'), h('span', {}, 'Done')))), h('div', { class: 'mn-free', 'data-free': '' })];
  }

  private deploy(what: string): HTMLElement {
    const label = this.pick === 'roam' ? 'Explore' : this.pick === 'training' ? 'Start training' : 'Deploy';
    return h('button', {
      class: 'btn primary', type: 'button', onclick: () => {
        audio.play2d('ui_confirm', 0.6);
        this.start(this.request(null));
      },
    }, navGlyph('select'), h('span', {}, label, what ? h('small', {}, what) : null));
  }

  private request(online: string | null): PlayRequest {
    const s = this.m.settings, roam = this.pick === 'roam';
    return { map: this.map, mode: this.mode, difficulty: s.difficulty as DifficultyId, bots: roam ? 0 : this.pick === 'training' ? s.bots : this.bots, mixed: !online && !!this.m.profile.settings.mixedBots, online, operation: online ? undefined : this.chosen(this.map) };
  }

  private online(): void {
    const s = this.m.settings, local = location.protocol !== 'https:' || /localhost|127\.0\.0\.1/.test(location.hostname);
    const box = h('input', { type: 'text', value: s.serverUrl || (local ? `ws://${location.hostname || 'localhost'}:2567` : ''), placeholder: 'wss://', 'aria-label': 'Server address', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement;
    this.m.root.appendChild(modal('Play on a server', [
      h('p', { class: 'fall' }, 'There is no public server yet, so nobody is searched for. Enter the address of one that you or a friend is running.'),
      h('label', { class: 'mn-field' }, h('span', {}, 'Address'), box),
      h('p', { class: 'fall' }, `${this.entry.name} on ${titleCase(MAP_LIST.find((x) => x.id === this.map)?.name ?? '')}, up to 8 players. Bots fill the empty places.`),
    ], [
      ['Cancel', () => true],
      ['Join', () => {
        const url = box.value.trim();
        if (!/^wss?:\/\//.test(url)) {
          toast('The address has to start with ws:// or wss://');
          return false;
        }
        this.m.set('serverUrl', url);
        this.start(this.request(url));
        return true;
      }, true],
    ]));
  }
}
