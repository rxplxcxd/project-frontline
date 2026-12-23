/**
 * Fictional organisations of the Port Meridian conflict space.
 * Factions differ in look, voice, story and cosmetics – never in combat stats (fairness rule 7.6).
 */
export type FactionKind = 'police' | 'criminal' | 'federal' | 'private' | 'maritime' | 'smuggler';
export type HelmetStyle = 'ballistic' | 'cap' | 'beanie' | 'bump' | 'maritime' | 'hood';
export type TopStyle = 'uniform' | 'jacket' | 'coverall' | 'hoodie' | 'drysuit' | 'polo';
export type VestStyle = 'plate' | 'chestrig' | 'light' | 'float';
export type EmblemShape = 'shield' | 'star' | 'anchor' | 'hex' | 'ring' | 'diamond' | 'wave' | 'chevron' | 'crown' | 'compass';

export interface FactionDef {
  id: string;
  name: string;
  short: string;
  kind: FactionKind;
  motto: string;
  lore: string;
  /** hex colours */
  colors: { primary: string; secondary: string; accent: string; cloth: string; vest: string; pants: string; helmet: string; skinTones: string[] };
  gear: { helmet: HelmetStyle[]; top: TopStyle; vest: VestStyle; mask: boolean; reflective: boolean };
  emblem: { shape: EmblemShape; glyph: string };
  voice: { pitch: number; rate: number; radio: 'clean' | 'crackle' | 'heavy'; callsign: string };
  lines: { spawn: string[]; kill: string[]; death: string[]; win: string[]; lose: string[]; reload: string[] };
  music: { root: number; scale: number[]; bpm: number };
  specialty: string;
}

export const FACTIONS: Record<string, FactionDef> = {
  pmpd: {
    id: 'pmpd',
    name: 'Port Meridian Police — Special Response Division',
    short: 'PMPD SRD',
    kind: 'police',
    motto: 'Hold the line. Bring them home.',
    lore: 'Founded after the 2019 harbour riots, the Special Response Division is the city\'s answer to anything patrol officers cannot handle: barricaded suspects, armed robberies on the Strip, hostage situations at the docks. Underfunded, overworked, fiercely proud.',
    colors: { primary: '#1d2f4f', secondary: '#3a4352', accent: '#d8e2f0', cloth: '#1f2a3d', vest: '#24324a', pants: '#222b38', helmet: '#1a2233', skinTones: ['#c99a7a', '#8a5a3c', '#e2b896', '#5e3b28'] },
    gear: { helmet: ['ballistic', 'cap'], top: 'uniform', vest: 'plate', mask: false, reflective: true },
    emblem: { shape: 'shield', glyph: 'SRD' },
    voice: { pitch: 1.0, rate: 1.05, radio: 'clean', callsign: 'Harbor' },
    lines: {
      spawn: ['SRD on scene. Move up.', 'Units deploying. Stay sharp.', 'Dispatch, we are on site.'],
      kill: ['Suspect down.', 'One neutralised.', 'Threat cleared.'],
      death: ['Officer down!', 'I\'m hit — need cover!'],
      win: ['Scene secured. Good work, everyone.'],
      lose: ['Pull back. Regroup at the perimeter.'],
      reload: ['Changing mags!', 'Reloading — cover me.'],
    },
    music: { root: 57, scale: [0, 2, 3, 5, 7, 8, 10], bpm: 96 },
    specialty: 'Hostage rescue, armed robbery response, urban entries',
  },
  dockside: {
    id: 'dockside',
    name: 'Dockside Syndicate',
    short: 'DOCKSIDE',
    kind: 'criminal',
    motto: 'Everything moves through the docks.',
    lore: 'Part union local, part family business, part something worse. The Syndicate grew rich on "lost" freight, back-room card tables and favours nobody can refuse. Its people are dock workers, drivers, bookkeepers and the occasional hired gun — loyal to each other first.',
    colors: { primary: '#7a3b1f', secondary: '#2b2622', accent: '#f0a23a', cloth: '#3b2f27', vest: '#4a3a2c', pants: '#2c2a27', helmet: '#2a2522', skinTones: ['#d0a080', '#7b4a30', '#e8c09a', '#4f3222'] },
    gear: { helmet: ['beanie', 'cap', 'hood'], top: 'jacket', vest: 'chestrig', mask: true, reflective: false },
    emblem: { shape: 'crown', glyph: 'DS' },
    voice: { pitch: 0.9, rate: 1.0, radio: 'crackle', callsign: 'Crew' },
    lines: {
      spawn: ['Alright, you know the job.', 'Nobody leaves till it\'s done.', 'Move the crew.'],
      kill: ['Stay down.', 'That\'s one.', 'Nobody touches our cargo.'],
      death: ['Argh — they got me!', 'Man down, man down!'],
      win: ['Drinks are on the house tonight.'],
      lose: ['Scatter! Meet at the warehouse.'],
      reload: ['Reloading!', 'Gimme a sec!'],
    },
    music: { root: 52, scale: [0, 3, 5, 6, 7, 10], bpm: 88 },
    specialty: 'Smuggling, heists, ambushes',
  },
  fcig: {
    id: 'fcig',
    name: 'Federal Critical Incident Group',
    short: 'FCIG',
    kind: 'federal',
    motto: 'When the city calls the nation.',
    lore: 'A national-level crisis unit deployed when infrastructure itself is at stake. Methodical, quiet on the radio, and impossibly well equipped. FCIG operators rarely explain themselves to local authorities.',
    colors: { primary: '#3a4234', secondary: '#1d211b', accent: '#e7e3cf', cloth: '#454b3d', vest: '#3a3f33', pants: '#3b3f35', helmet: '#33372d', skinTones: ['#c49478', '#6e4630', '#e6bfa2', '#53362a'] },
    gear: { helmet: ['ballistic'], top: 'uniform', vest: 'plate', mask: true, reflective: false },
    emblem: { shape: 'star', glyph: 'FC' },
    voice: { pitch: 0.95, rate: 0.95, radio: 'clean', callsign: 'Granite' },
    lines: {
      spawn: ['Granite elements, execute.', 'Phase line one. Move.', 'Weapons free on hostiles.'],
      kill: ['Tango down.', 'Hostile neutralised.', 'Clear.'],
      death: ['Granite is hit.', 'Taking fire — down.'],
      win: ['Objective secure. Exfil when ready.'],
      lose: ['Abort. Fall back to rally point.'],
      reload: ['Reloading.', 'Mag change.'],
    },
    music: { root: 50, scale: [0, 2, 3, 5, 7, 8, 11], bpm: 104 },
    specialty: 'Critical infrastructure, national crisis response',
  },
  aegis: {
    id: 'aegis',
    name: 'Aegis Strategic Protection',
    short: 'AEGIS',
    kind: 'private',
    motto: 'Your assets. Our perimeter.',
    lore: 'A global security contractor with protection deals on half the offshore platforms in the region. Clean uniforms, corporate branding, and a legal department that writes the rules of engagement after the fact.',
    colors: { primary: '#2a2d33', secondary: '#9aa3ad', accent: '#36c5d6', cloth: '#2c3036', vest: '#22262b', pants: '#2a2d33', helmet: '#1f2226', skinTones: ['#d4a688', '#734a33', '#ecc7a8', '#59382a'] },
    gear: { helmet: ['bump', 'ballistic'], top: 'polo', vest: 'plate', mask: false, reflective: false },
    emblem: { shape: 'hex', glyph: 'Æ' },
    voice: { pitch: 1.05, rate: 1.1, radio: 'clean', callsign: 'Bastion' },
    lines: {
      spawn: ['Bastion team, contract is live.', 'Protect the asset. Billable hours start now.'],
      kill: ['Intruder neutralised.', 'Perimeter restored.'],
      death: ['Contractor down!', 'I\'m out — cover the asset!'],
      win: ['Contract fulfilled. Invoice is in the mail.'],
      lose: ['Liability event. Withdraw.'],
      reload: ['Reloading.', 'Topping off.'],
    },
    music: { root: 55, scale: [0, 2, 4, 7, 9], bpm: 110 },
    specialty: 'Asset protection, offshore security',
  },
  mis: {
    id: 'mis',
    name: 'Maritime Interdiction Service',
    short: 'MIS',
    kind: 'maritime',
    motto: 'No ship beyond reach.',
    lore: 'The coast guard\'s boarding specialists. They fast-rope onto rolling decks in the dark, in the rain, and they do it before the cargo goes over the side. Waterproof everything, no patience for smugglers.',
    colors: { primary: '#1f3f4f', secondary: '#c8562a', accent: '#f2d34a', cloth: '#24414e', vest: '#2a3a40', pants: '#1f2c33', helmet: '#26343a', skinTones: ['#cf9f80', '#7c5036', '#e9c3a3', '#4d3123'] },
    gear: { helmet: ['maritime'], top: 'drysuit', vest: 'float', mask: false, reflective: true },
    emblem: { shape: 'anchor', glyph: 'MIS' },
    voice: { pitch: 1.0, rate: 1.0, radio: 'heavy', callsign: 'Trident' },
    lines: {
      spawn: ['Trident teams, boarding now!', 'Secure the deck, then the hold.'],
      kill: ['Smuggler down.', 'Deck is clear.'],
      death: ['Trident down — man down on deck!'],
      win: ['Vessel secured. Bring her into port.'],
      lose: ['Back to the boats! Pull out!'],
      reload: ['Reloading!', 'Changing!'],
    },
    music: { root: 53, scale: [0, 2, 3, 5, 7, 9, 10], bpm: 100 },
    specialty: 'Vessel boarding, coastal security',
  },
  blackwake: {
    id: 'blackwake',
    name: 'Blackwake Network',
    short: 'BLACKWAKE',
    kind: 'smuggler',
    motto: 'What the sea hides, we deliver.',
    lore: 'Ship crews, forged manifests and a fleet of ghosts. Blackwake moves anything that pays — and defends its hulls like family homes. They know every ladder and hatch of the ships they run.',
    colors: { primary: '#1a1f24', secondary: '#4b5d58', accent: '#8fd1b0', cloth: '#2a3230', vest: '#262c2a', pants: '#22282a', helmet: '#1a1e20', skinTones: ['#c69779', '#6c4430', '#e3bb9b', '#4a2f22'] },
    gear: { helmet: ['beanie', 'hood'], top: 'coverall', vest: 'chestrig', mask: true, reflective: false },
    emblem: { shape: 'wave', glyph: 'BW' },
    voice: { pitch: 0.88, rate: 0.98, radio: 'crackle', callsign: 'Tide' },
    lines: {
      spawn: ['Repel boarders!', 'They want the cargo? Make them pay for it.'],
      kill: ['Over the side with you.', 'One less coastie.'],
      death: ['They got me — hold the hold!'],
      win: ['Cargo stays. Ship sails.'],
      lose: ['Scuttle it! Into the boats!'],
      reload: ['Loading!', 'Hold on — reloading!'],
    },
    music: { root: 48, scale: [0, 1, 4, 5, 7, 8, 10], bpm: 92 },
    specialty: 'Maritime smuggling, ship defence',
  },
  atlas: {
    id: 'atlas',
    name: 'Atlas Response Group',
    short: 'ATLAS',
    kind: 'private',
    motto: 'Carry the weight.',
    lore: 'An international intervention contractor with a reputation for doing what governments cannot be seen doing. Atlas teams train relentlessly — and their bitter rivalry with Northstar is an open secret.',
    colors: { primary: '#5a4a2a', secondary: '#2b2a26', accent: '#f0c040', cloth: '#5b5240', vest: '#4a4232', pants: '#3e3a30', helmet: '#3a352b', skinTones: ['#cc9c7e', '#744b33', '#e6c0a0', '#53352a'] },
    gear: { helmet: ['ballistic', 'cap'], top: 'uniform', vest: 'plate', mask: false, reflective: false },
    emblem: { shape: 'chevron', glyph: 'A' },
    voice: { pitch: 0.97, rate: 1.05, radio: 'clean', callsign: 'Titan' },
    lines: {
      spawn: ['Titan, step off.', 'Show Northstar how it\'s done.'],
      kill: ['Northstar down.', 'Scratch one.'],
      death: ['Titan is down!'],
      win: ['Atlas carries the day.'],
      lose: ['Pull out. Debrief at base.'],
      reload: ['Reloading!'],
    },
    music: { root: 50, scale: [0, 2, 4, 5, 7, 9, 11], bpm: 112 },
    specialty: 'Rapid intervention, contract work',
  },
  northstar: {
    id: 'northstar',
    name: 'Northstar Tactical Services',
    short: 'NORTHSTAR',
    kind: 'private',
    motto: 'True north. Every time.',
    lore: 'Smaller and hungrier than Atlas, Northstar wins contracts by underbidding and overperforming. Cold-weather specialists, cool heads, and a scoreboard in their break room that only tracks one rival.',
    colors: { primary: '#d8dde3', secondary: '#24303c', accent: '#4aa3ff', cloth: '#7f8a95', vest: '#4a5560', pants: '#434d58', helmet: '#98a2ac', skinTones: ['#d2a283', '#6f4630', '#ebc4a6', '#55372a'] },
    gear: { helmet: ['ballistic', 'beanie'], top: 'jacket', vest: 'plate', mask: true, reflective: false },
    emblem: { shape: 'compass', glyph: 'N' },
    voice: { pitch: 1.03, rate: 1.0, radio: 'clean', callsign: 'Polar' },
    lines: {
      spawn: ['Polar teams, go.', 'Eyes up. Atlas is out there.'],
      kill: ['Atlas down.', 'Got one.'],
      death: ['Polar down!'],
      win: ['Northstar holds. Update the board.'],
      lose: ['Fall back. We\'ll get them next contract.'],
      reload: ['Reloading!'],
    },
    music: { root: 54, scale: [0, 2, 3, 7, 9], bpm: 106 },
    specialty: 'Cold-weather operations, rapid response',
  },
  hct: {
    id: 'hct',
    name: 'Harbour Customs Tactical',
    short: 'CUSTOMS',
    kind: 'police',
    motto: 'Declare everything.',
    lore: 'The armed branch of Meridian Customs. Their inspectors know every container code by heart and every smuggler by name. Low profile, long memory.',
    colors: { primary: '#3b4a5c', secondary: '#e2e2dc', accent: '#ffb000', cloth: '#3d4a58', vest: '#2d3742', pants: '#2a313a', helmet: '#2b333d', skinTones: ['#c99a7a', '#7a4f36', '#e6bd9c', '#4e3125'] },
    gear: { helmet: ['cap', 'ballistic'], top: 'uniform', vest: 'light', mask: false, reflective: true },
    emblem: { shape: 'diamond', glyph: 'HC' },
    voice: { pitch: 1.02, rate: 1.02, radio: 'clean', callsign: 'Ledger' },
    lines: {
      spawn: ['Ledger teams, inspection is a go.', 'Check every box.'],
      kill: ['Contraband carrier down.', 'Seized.'],
      death: ['Inspector down!'],
      win: ['Manifest reconciled.'],
      lose: ['Withdraw and document.'],
      reload: ['Reloading.'],
    },
    music: { root: 55, scale: [0, 2, 3, 5, 7, 9, 10], bpm: 98 },
    specialty: 'Contraband interdiction, port inspections',
  },
};

export const FACTION_IDS = Object.keys(FACTIONS);
