/** Writes documentation/AUDIO_ASSET_CATALOG.md: every sound in the game, and every pack of recordings with source, licence, format and use. */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const json = (p) => JSON.parse(readFileSync(p, 'utf8')), C = 'apps/game-client/src/content/';
const lib = json('content/asset-library.json').entries.filter((e) => e.kind === 'audio' && e.source === 'oga').sort((a, b) => a.title.localeCompare(b.title));
const banks = [['World: hits, breakage, blasts, fire', 'worldSounds', 'sources'], ['Weapons: shots near, far, suppressed; handling', 'gunSounds', 'guns'], ['Steps, landings, slide, blows, thrown things', 'groundSounds', 'ground'], ['From far off: gulls, a hull, metal, thunder', 'bedSounds', 'beds'], ['Trains, points, the crane', 'workSounds', 'works'], ['A ship in a storm', 'stormSounds', 'storm'], ['A drilling platform', 'rigSounds', 'rig'], ['A house that locks down', 'houseSounds', 'house'], ['A station in the ice', 'coldSounds', 'cold'], ['An underground station and its train', 'metroSounds', 'metro'], ['A film studio and its turning stage', 'studioSounds', 'studio'], ['A desert airfield: engine, wind, sand', 'desertSounds', 'desert'], ['The outside of a tower: hoists, sheets, pigeons', 'facadeSounds', 'facade'], ['Battle Royale: plane, canopy, the ring, what one takes up', 'royaleSounds', 'royale'], ['Night Watch: the infected, boards, machines', 'nightSounds', 'night'], ['Prop Hunt: the pipe, squeaks, things on the move', 'huntSounds', 'hunt'], ['Salvage: the boats, the safe, money', 'salvageSounds', 'salvage']];
const cell = (s) => String(s).replaceAll('|', '/'), group = (k) => k.replace(/_(kv7|vx9|m12|lr50|sr3|p9)$/, ' (each weapon)');

const inGame = banks.map(([what, f]) => {
  const clips = json(`${C}${f}.json`).clips, kinds = new Map();
  for (const [k, l] of Object.entries(clips)) kinds.set(group(k), (kinds.get(group(k)) ?? 0) + l.length);
  return { what, n: Object.values(clips).reduce((s, l) => s + l.length, 0), kinds: [...kinds].map(([k, n]) => `${k} ${n}`).join(', ') };
});
const loops = Object.entries(json(`${C}bedSounds.json`).loops);
inGame.push({ what: 'Beds: loops for places and weather', n: loops.length, kinds: loops.map(([k, [, d]]) => `${k} ${d} s`).join(', ') });
const ui = readdirSync('apps/game-client/public/audio/ui').filter((f) => f.endsWith('.wav'));
inGame.push({ what: 'Interface', n: ui.length, kinds: ui.map((f) => f.replace('.wav', '')).join(', ') });

// one recording can lie in a pack in several formats: it counts once
const names = (e) => new Set((e.files ?? []).map((f) => f.path.split('/').pop()).filter((p) => /\.(wav|ogg|flac|mp3)$/i.test(p)).map((p) => p.replace(/(_\d)?\.\w+$/, '')));
const used = new Map();
for (const [what, , f] of banks) for (const s of Object.values(json(`tools/audio/${f}.json`))) used.set(s.id, [...(used.get(s.id) ?? []), s.use ?? what.split(':')[0].toLowerCase()]);
const n = lib.reduce((s, e) => s + names(e).size, 0), all = inGame.reduce((s, g) => s + g.n, 0);
for (const e of lib) if (e.license !== 'CC0-1.0') throw new Error(`${e.id}: ${e.license}`);

writeFileSync('documentation/AUDIO_ASSET_CATALOG.md', `# Audio asset catalog

Written by \`node tools/audio/catalog.mjs\` from the files themselves; do not edit by hand.

- **In the game: ${all} sounds.** Every one is cut, layered or filtered from the recordings below, except those of the interface (see
  \`public/audio/ui/SOURCE.md\`). Several sounds can come from one recording: the suppressed shots, for one, are the open ones filtered.
- **In the library: ${n} recordings in ${lib.length} packs**, all from OpenGameArt, all under CC0 1.0: free to use, change and sell, no credit required.
  ${lib.filter((e) => used.has(e.id)).length} packs are in use. Checksums of every download and file: \`content/asset-library.json\`.
- Still synthesised: the horns of ships and trains (no recording fit to use and free was found), a round that passes close, the
  ringing in the ears, the heartbeat, the tones that tell of a hit or a medal, music. Until a file is
  loaded, or if it cannot be had, synthesised stand-ins play for all the others.

## In the game
| What | Sounds | Kinds |
|---|---|---|
${inGame.map((g) => `| ${g.what} | ${g.n} | ${cell(g.kinds)} |`).join('\n')}

## The library
| Pack | By | Licence | Credit required | Recordings | Format | Used for |
|---|---|---|---|---|---|---|
${lib.map((e) => `| [${cell(e.title)}](${e.url}) | ${cell(e.author)} | CC0 1.0 | no | ${names(e).size} | ${[...new Set((e.files ?? []).map((f) => f.path.split('.').pop().toLowerCase()).filter((x) => /wav|ogg|flac|mp3/.test(x)))].join(', ')} | ${used.has(e.id) ? cell([...new Set(used.get(e.id))].join('; ')) : e.status === 'deferred' ? 'set aside' : 'in reserve'} |`).join('\n')}
`);
console.log(`${all} sounds in the game, ${n} recordings in ${lib.length} packs`);
