/**
 * Match framework: each mode is declarative data + hooks inside Match.
 */
import type { RoundRule } from './rounds.js';

export type ModeId = 'tdm' | 'ffa' | 'kc' | 'dom' | 'koth' | 'ctf' | 'sd' | 'br' | 'nw' | 'sv' | 'ph' | 'training';

export interface ModeDef {
  id: ModeId;
  name: string;
  short: string;
  desc: string;
  teams: boolean;
  scoreLimit: number;
  timeLimit: number;
  respawnDelay: number;
  maxPlayers: number;
  defaultBots: number;
  xpMult: number;
  /** How often reloads go wrong under heavy pressure, as a share of the usual (left out: 1). 0 where every round counts. */
  slips?: number;
  /** Played in rounds with one life each (rounds.ts); `scoreLimit` is then the number of rounds to win. */
  rounds?: RoundRule;
  /** Ranked playlists lock perspective to first person. */
  perspective: 'fpp' | 'any';
  icon: string;
}

export const MODES: Record<ModeId, ModeDef> = {
  br: {
    id: 'br',
    name: 'Battle Royale',
    short: 'BR',
    desc: 'Jump from a plane over the island, arm yourself with what you find, stay inside the ring. One life; the last one standing wins.',
    teams: false,
    scoreLimit: 0,
    timeLimit: 0,
    respawnDelay: Infinity,
    maxPlayers: 50,
    defaultBots: 49,
    xpMult: 1.3,
    perspective: 'any',
    icon: '⬡',
  },
  sv: {
    id: 'sv',
    name: 'Salvage',
    short: 'SALVAGE',
    desc: 'Land on the closed island, find what is worth something, and get to a boat before the coast guard comes. Whoever does not get out loses all they carried.',
    teams: false,
    scoreLimit: 0,
    timeLimit: 0,
    respawnDelay: Infinity,
    maxPlayers: 30,
    defaultBots: 29,
    xpMult: 1,
    perspective: 'any',
    icon: '⚓',
  },
  nw: {
    id: 'nw',
    name: 'Night Watch',
    short: 'NIGHT',
    desc: 'The dead of the yard come in rounds. Board up, earn marks, open doors, buy weapons, help each other up. How long do you last?',
    teams: true,
    scoreLimit: 0,
    timeLimit: 0,
    respawnDelay: Infinity,
    maxPlayers: 4,
    defaultBots: 2,
    xpMult: 1,
    perspective: 'any',
    icon: '☾',
  },
  tdm: {
    id: 'tdm',
    name: 'Team Deathmatch',
    short: 'TDM',
    desc: 'Two teams, one objective: out-frag the other side. First to the score limit wins.',
    teams: true,
    scoreLimit: 50,
    timeLimit: 600,
    respawnDelay: 3.0,
    maxPlayers: 12,
    defaultBots: 9,
    xpMult: 1,
    perspective: 'any',
    icon: '⚔',
  },
  ffa: {
    id: 'ffa',
    name: 'Free for All',
    short: 'FFA',
    desc: 'Everyone for themselves. Top three make the podium.',
    teams: false,
    scoreLimit: 25,
    timeLimit: 600,
    respawnDelay: 2.5,
    maxPlayers: 10,
    defaultBots: 7,
    xpMult: 1.1,
    perspective: 'any',
    icon: '✶',
  },
  kc: {
    id: 'kc',
    name: 'Kill Confirmed',
    short: 'KC',
    desc: 'Kills drop ID tags. Grab enemy tags to score, grab friendly tags to deny.',
    teams: true,
    scoreLimit: 40,
    timeLimit: 600,
    respawnDelay: 3.0,
    maxPlayers: 12,
    defaultBots: 9,
    xpMult: 1.15,
    perspective: 'any',
    icon: '◈',
  },
  dom: {
    id: 'dom',
    name: 'Domination',
    short: 'DOM',
    desc: 'Capture and hold the three points. Each held point scores over time.',
    teams: true,
    scoreLimit: 150,
    timeLimit: 720,
    respawnDelay: 3.5,
    maxPlayers: 12,
    defaultBots: 9,
    xpMult: 1.2,
    perspective: 'any',
    icon: '⬢',
  },
  koth: {
    id: 'koth',
    name: 'King of the Hill',
    short: 'KOTH',
    desc: 'One place counts at a time. Stand in it alone and every second scores; after a minute the next one counts.',
    teams: true,
    scoreLimit: 150,
    timeLimit: 600,
    respawnDelay: 4,
    maxPlayers: 12,
    defaultBots: 9,
    xpMult: 1.2,
    perspective: 'any',
    icon: '♛',
  },
  ctf: {
    id: 'ctf',
    name: 'Capture the Flag',
    short: 'CTF',
    desc: 'Take their flag and bring it to yours. It only counts while your own is at home.',
    teams: true,
    scoreLimit: 3,
    timeLimit: 720,
    respawnDelay: 5,
    maxPlayers: 12,
    defaultBots: 9,
    xpMult: 1.25,
    perspective: 'any',
    icon: '⚑',
  },
  sd: {
    id: 'sd',
    name: 'Search and Destroy',
    short: 'SD',
    desc: 'One life a round. The attackers set a charge at one of two sites, the defenders keep them from it. Sides change after three rounds.',
    teams: true,
    scoreLimit: 4,
    timeLimit: 0,
    respawnDelay: 0,
    maxPlayers: 10,
    defaultBots: 9,
    xpMult: 1.6,
    // one life, and every round counts: no bad luck with the hands
    slips: 0,
    rounds: { win: 4, half: 3, prep: 8, time: 105, over: 6, arm: 4, disarm: 7, fuse: 40 },
    perspective: 'any',
    icon: '⌖',
  },
  ph: {
    id: 'ph',
    name: 'Prop Hunt',
    short: 'HUNT',
    desc: 'One side turns into things of the map, the other has to find them. A shot at an innocent crate costs. Sides change after every round.',
    teams: true,
    scoreLimit: 0,
    timeLimit: 0,
    respawnDelay: 0,
    maxPlayers: 12,
    defaultBots: 11,
    xpMult: 1.2,
    slips: 0,
    perspective: 'any',
    icon: '▣',
  },
  training: {
    id: 'training',
    name: 'Bot Training',
    short: 'TRAIN',
    desc: 'No limits, no pressure. Tune your loadout against bots of your chosen difficulty.',
    teams: true,
    scoreLimit: 0,
    timeLimit: 0,
    respawnDelay: 1.5,
    maxPlayers: 12,
    defaultBots: 5,
    xpMult: 0.5,
    perspective: 'any',
    icon: '◎',
  },
};
