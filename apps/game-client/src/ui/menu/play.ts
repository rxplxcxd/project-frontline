import { availableMapId, DIFFICULTIES, DIFFICULTY_IDS, FACTIONS, isLargeMap, MAP_LIST, MODES, selectScenario, type DifficultyId, type MapInfo, type ModeId } from '@frontline/game-core';
import { audio } from '../../audio/audio';
import { h, titleCase, toast } from '../dom';
import { emblem } from '../emblems';
import { navGlyph } from '../hud/prompts';
import { icon } from '../icons';
import { modal, seg, toggle } from '../widgets';
import { challengeRow } from './profile';
import { click, list, type Page, type Shell } from './page';
import type { PlayRequest } from './menu';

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
/** Only what can be played; anything else has no place here until it is finished. */
const GROUPS: { name: string; note: string; modes: Entry[] }[] = [
  { name: 'Quick play', note: 'Against bots, or on a server', modes: [
    mode('tdm', 'mode-tdm', (n) => `First team to ${n} kills`), mode('ffa', 'k-skull', (n) => `First to ${n} kills, three win`),
    mode('kc', 'mode-kc', (n) => `Collect ${n} tags of the fallen`), mode('dom', 'flag', (n) => `Hold three points, up to ${n}`),
    mode('koth', 'mode-koth', (n) => `One hill at a time, first to ${n}`), mode('ctf', 'mode-ctf', (n) => `Bring their flag home ${n} times`),
  ] },
  { name: 'Rounds', note: 'One life each', modes: [mode('sd', 'c-charge', (n) => `Set the charge or stop it, first to ${n}`)] },
  { name: 'Large scale', note: 'Battle Royale is being built', modes: [{ id: 'roam', name: 'Explore the island', line: '7.8 square kilometres, alone', desc: 'Walk 7.8 square kilometres alone. No opponents, no clock.', icon: 'map', tag: '' }] },
  { name: 'Training', note: '', modes: [{ ...mode('training', 'target', () => 'Every weapon, no end'), tag: 'Endless ammo' }] },
];
const ENTRIES = GROUPS.flatMap((g) => g.modes);
const BASE = import.meta.env.BASE_URL;

/**
 * Operations: first what is played, then where. The map that is chosen lies on the table and is on the
 * screens of the hall.
 */
export class PlayPage implements Page {
  readonly el = h('div', { class: 'mn-page p-play' });
  private step: 'mode' | 'map' = 'mode';
  private pick: Pick;
  private map: string;

  constructor(private readonly m: Shell, private readonly start: (r: PlayRequest) => void) {
    const s = m.settings;
    this.map = availableMapId(s.map, true);
    this.pick = isLargeMap(this.map) ? 'roam' : MODES[s.mode as ModeId] ? (s.mode as ModeId) : 'tdm';
    this.render();
  }

  private get entry(): Entry {
    return ENTRIES.find((e) => e.id === this.pick) ?? ENTRIES[0]!;
  }
  private get mode(): ModeId {
    return this.pick === 'roam' ? 'training' : this.pick;
  }
  private get maps(): MapInfo[] {
    return MAP_LIST.filter((x) => x.available && !!x.large === (this.pick === 'roam'));
  }

  private choose(p: Pick): void {
    this.pick = p;
    if (p !== 'roam' && this.m.settings.mode !== p) this.m.set('mode', p);
    if (!this.maps.some((x) => x.id === this.map)) this.setMap(availableMapId(p === 'roam' ? 'meridian_island' : (this.m.profile.settings.arena as string), p === 'roam'));
  }

  private setMap(id: string): void {
    this.map = id;
    if (!isLargeMap(id)) this.m.profile.settings.arena = id;
    if (this.m.settings.map !== id) this.m.set('map', id);
  }

  back(): boolean {
    if (this.step === 'mode') return false;
    this.step = 'mode';
    this.render();
    return true;
  }

  refresh(): void {
    this.render();
  }

  first(): HTMLElement | null {
    return this.el.querySelector<HTMLElement>('.mn-go .primary');
  }
  scroller(): HTMLElement | null {
    return this.el.querySelector<HTMLElement>('[data-list]');
  }

  private render(): void {
    const had = this.el.contains(document.activeElement);
    this.el.dataset.step = this.step;
    this.el.replaceChildren(...(this.step === 'mode' ? this.modes() : this.where()));
    this.m.hall.plan(this.map, this.mode);
    this.m.layout();
    if (had) (this.step === 'mode' ? this.el.querySelector<HTMLElement>('.mn-row.on') : this.first())?.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- what
  private modes(): Node[] {
    const rows = GROUPS.map((g) => h('div', { class: `mn-grp${g.modes.length > 1 ? ' many' : ''}` },
      h('h3', {}, g.name, g.note ? h('span', {}, g.note) : null),
      ...g.modes.map((e) => h('button', {
        class: `mn-row${e.id === this.pick ? ' on' : ''}`, type: 'button', 'data-mode': e.id, 'aria-pressed': String(e.id === this.pick),
        onclick: () => {
          click();
          this.choose(e.id);
          this.step = 'map';
          this.render();
        },
      }, icon(e.icon), h('span', { class: 'tx' }, h('b', {}, e.name), h('span', {}, e.line)), h('span', { class: 'tg' }, e.tag))),
    ));
    const where = titleCase(this.maps.find((x) => x.id === this.map)?.name ?? '');
    const daily = this.m.profile.challenges.filter((c) => c.kind === 'daily'), sc = selectScenario(this.map, this.mode), op = sc.operation, mine = FACTIONS[sc.teamFactions[0]]!, theirs = FACTIONS[sc.teamFactions[1]]!;
    const news = [
      h('h3', {}, 'This week', h('span', {}, where)),
      h('div', { class: 'mn-op' }, titleCase(op.codename)), h('p', {}, op.briefing),
      h('div', { class: 'mn-vs' }, emblem(mine), h('span', {}, mine.short), h('i', {}, 'against'), h('span', {}, theirs.short), emblem(theirs)),
      h('h3', {}, 'Today', h('span', {}, 'Every mode counts')), ...daily.map(challengeRow),
    ], wide = this.m.fit === 'wide';
    return [
      h('section', { class: 'mn-p a-main', 'aria-label': 'Modes' }, wide ? h('h2', {}, 'Play') : null, list('', h('div', { class: 'mn-grps' }, ...rows), ...(wide ? [] : news)),
        h('div', { class: 'mn-go' }, this.deploy(`${this.entry.name}${this.pick === 'roam' ? '' : `, ${where}`}`))),
      h('div', { class: 'mn-free', 'data-free': '' }),
      ...(wide ? [h('section', { class: 'mn-p a-more', 'aria-label': 'This week and today' }, list('', ...news))] : []),
    ];
  }

  // ---------------------------------------------------------------- where, and against whom
  private where(): Node[] {
    const st = this.m.settings, e = this.entry, m = MODES[this.mode], roam = this.pick === 'roam', training = this.pick === 'training';
    const sc = selectScenario(this.map, this.mode), op = sc.operation, side = op.factions[0] === sc.teamFactions[0] ? 0 : 1, info = MAP_LIST.find((x) => x.id === this.map)!;
    const mine = FACTIONS[sc.teamFactions[0]]!, theirs = FACTIONS[sc.teamFactions[1]]!;
    const facts = roam ? [['Alone', 'no opponents'], ['Any time', 'leave when you like']]
      : [training ? ['No end', 'leave when you like'] : [String(m.scoreLimit), this.pick === 'dom' ? 'points to win' : this.pick === 'koth' ? 'seconds to win' : this.pick === 'ctf' ? 'flags to win' : this.pick === 'kc' ? 'tags to win' : m.rounds ? 'rounds to win' : 'kills to win'], ...(training ? [] : m.rounds ? [['One life', 'until the next round'], ['Sides', `change after ${m.rounds.half}`]] : [[`${m.timeLimit / 60} min`, 'at most']]), m.teams ? ['Teams', 'side against side'] : ['Alone', 'against everyone']];
    const about = h('p', { class: 'dim' }, DIFFICULTIES[st.difficulty as DifficultyId]?.desc ?? '');
    const max = m.maxPlayers - 1, counts: [string, string][] = [['-1', `Auto (${m.defaultBots})`], ...[1, 3, 5, 7, 9, 11].filter((n) => n <= max).map((n) => [String(n), String(n)] as [string, string])];
    const foes = roam ? [] : [
      h('h3', {}, 'Opponents'),
      h('div', { class: 'mn-set' }, h('span', {}, 'Skill'), seg(DIFFICULTY_IDS.map((d) => [d, DIFFICULTIES[d].name]), st.difficulty, (v) => {
        this.m.set('difficulty', v);
        about.textContent = DIFFICULTIES[v as DifficultyId].desc;
      })), about,
      h('div', { class: 'mn-set' }, h('span', {}, 'Bots'), seg(counts, counts.some(([v]) => v === String(st.bots)) ? String(st.bots) : '-1', (v) => this.m.set('bots', Number(v)))),
      h('div', { class: 'mn-set' }, h('span', {}, 'Mixed skill'), toggle(!!this.m.profile.settings.mixedBots, (v) => {
        this.m.profile.settings.mixedBots = v;
        this.m.save();
      }), h('span', { class: 'dim' }, 'One step above and below')),
    ];
    const maps = h('div', { class: 'mn-maps', role: 'group', 'aria-label': 'Map' }, ...this.maps.map((x) => h('button', {
      class: `mn-map${x.id === this.map ? ' on' : ''}`, type: 'button', 'data-map': x.id, 'aria-pressed': String(x.id === this.map),
      onclick: () => {
        if (x.id === this.map) return;
        click();
        this.setMap(x.id);
        this.render();
        this.el.querySelector<HTMLElement>('.mn-map.on')?.focus({ preventScroll: true });
      },
    }, h('img', { src: `${BASE}assets/maps/${x.id}.view.webp`, alt: '', draggable: 'false', width: '960', height: '540' }),
    h('span', {}, h('b', {}, titleCase(x.name)), h('span', {}, (x.weathers?.[selectScenario(x.id, this.mode).operation.variant] ?? '').replace(' · ', ', '))))));
    const rules = [h('p', {}, e.desc), h('dl', { class: 'mn-facts' }, ...facts.map(([v, k]) => h('div', {}, h('dt', {}, k!), h('dd', {}, v!))))];
    const place = [h('p', {}, info.blurb ?? ''), ...(roam ? [] : [
      h('div', { class: 'mn-op' }, titleCase(op.codename)), h('p', {}, op.briefing), h('p', {}, h('b', {}, 'Your side: '), op.sideBrief[side]!),
      h('div', { class: 'mn-vs' }, emblem(mine), h('span', {}, mine.short), h('i', {}, 'against'), h('span', {}, theirs.short), emblem(theirs)),
    ])];
    const go = h('div', { class: 'mn-go' }, this.deploy(''), roam ? null : h('button', { class: 'btn', type: 'button', onclick: () => this.online() }, 'Play on a server'));
    const free = h('div', { class: 'mn-free', 'data-free': '' });
    // on a phone everything about the match is one list, the choice of the map first
    if (this.m.fit !== 'wide') return [h('section', { class: 'mn-p a-main', 'aria-label': e.name }, h('h2', {}, e.name), list('', maps, ...rules, ...foes, h('h3', {}, titleCase(info.name)), ...place), go), free];
    return [
      h('section', { class: 'mn-p a-main', 'aria-label': e.name }, h('h2', {}, e.name), list('', ...rules, ...foes)), free, maps,
      h('section', { class: 'mn-p a-more', 'aria-label': titleCase(info.name) }, h('h2', {}, titleCase(info.name)), list('', ...place), go),
    ];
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
    return { map: this.map, mode: this.mode, difficulty: s.difficulty as DifficultyId, bots: roam ? 0 : s.bots, mixed: !online && !!this.m.profile.settings.mixedBots, online };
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
