/**
 * Registers the files that tools/materials (surfaces and camos), tools/sky, tools/light, tools/fx/bullets.py,
 * tools/audio/bank.py, tools/look/cards.mjs, tools/look/photos.mjs and tools/nav/build.ts write (scanned surfaces,
 * photographed skies, baked light, bullet marks, the sounds of the world, map pictures, bots' ways) in content/asset-manifest.json, with the source and licence of what each one
 * was made from (content/asset-library.json). The same for the hall of the main menu (blender/hall), the finer pictures
 * of the weapons (tools/pack-glb.mjs --weapon), the people (blender/people, tools/pack-people.mjs) and one's own hands
 * (blender/hands, tools/pack-hands.mjs).
 *
 *   node tools/visual-manifest.mjs
 *
 * Run it after any of those tools. Entries of files that no longer exist are dropped. It also writes
 * apps/game-client/src/content/scans.json, from which the game's credits list them.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const A = 'apps/game-client/public/assets';
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const manifest = json('content/asset-manifest.json'), library = json('content/asset-library.json');
const lib = new Map(library.entries.map((e) => [e.id, e]));
const files = (d) => (existsSync(d) ? readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? files(join(d, n)) : [join(d, n)])) : []);
const mine = new Map(), used = new Map(), missing = [];

function add(path, id, type, src, generator) {
  const buf = readFileSync(path);
  const e = { id, path, type };
  if (src) {
    const l = lib.get(`polyhaven:${src}`);
    if (!l) return void missing.push(`${path}: polyhaven:${src} is not in content/asset-library.json`);
    if (l.license !== 'CC0-1.0') throw new Error(`${l.id}: ${l.license}`);
    Object.assign(e, { origin: 'third-party+derived', generator, license: l.license, author: `${l.author} / Poly Haven`, source: l.url, sourceTitle: l.title, attribution: `"${l.title}" by ${l.author}, Poly Haven, CC0 1.0 (attribution optional, given as courtesy)` });
    const u = used.get(l.id) ?? used.set(l.id, new Set()).get(l.id);
    u.add(path.replace(/[^/]+$/, ''));
  } else Object.assign(e, { origin: 'project-original', generator, license: 'project-original', author: 'PROJECT: FRONTLINE' });
  mine.set(path, { ...e, sha256: createHash('sha256').update(buf).digest('hex'), bytes: buf.length });
}

const materials = json('tools/materials/materials.json');
for (const [name, m] of Object.entries(materials))
  for (const f of files(`${A}/textures/${name}`)) add(f, `tex-${f.slice(`${A}/textures/`.length).replace(/\.\w+$/, '').replaceAll('/', '-')}`, 'texture', m.src, 'tools/materials/build.py: levelled brightness, seamless, ORM packed, resized to 1024 and 512 px');
for (const [name, m] of Object.entries(json('tools/materials/fine.json')))
  for (const f of files(`${A}/textures/${name}`)) add(f, `tex-${f.slice(`${A}/textures/`.length).replace(/\.\w+$/, '').replaceAll('/', '-')}`, 'texture', m.src, 'tools/materials/fine.py: own patterns' + (m.src ? ' over a scanned material' : ''));
const noise = `${A}/textures/surface_noise.webp`;
if (existsSync(noise)) add(noise, 'tex-surface-noise', 'texture', null, 'tools/materials/noise.py');
for (const [id, s] of Object.entries(json('tools/sky/skies.json')))
  for (const f of files(`${A}/sky`).filter((f) => new RegExp(`/${id}(_s)?\\.\\w+$`).test(f))) add(f, `sky-${f.split('/').pop().replace('.', '-')}`, 'sky', s.src, 'tools/sky/build.py + prefilter.mjs: rotated, levelled, sun taken out, tone-packed panorama and prefiltered light');
for (const f of files(`${A}/camos`)) add(f, `camo-${f.split('/').pop().replace('.webp', '')}`, 'texture', null, 'tools/materials/camos.py');
for (const n of ['bullets', 'bullets_n']) add(`${A}/fx/${n}.webp`, `fx-${n.replace('_', '-')}`, 'texture', null, 'tools/fx/bullets.py');
// (the bags hold work of others too: they keep the entries written by hand, tools/manifest-sync.mjs sees to their hashes)
for (const f of files(`${A}/weapons/fine`)) if (!f.includes('/bags_')) add(f, `weapon-${f.slice(`${A}/weapons/fine/`.length).replace('.webp', '').replaceAll(/[/_]/g, '-')}`, 'texture', null, `blender/generators/${/\/(kit|items)_/.exec(f)?.[1] ?? 'guns'}.py + tools/pack-glb.mjs --weapon`);
for (const f of files(`${A}/maps`)) add(f, `map-${f.split('/').pop().replace(/\.(webp|gz)$/, '').replaceAll(/[._]/g, '-')}`, f.endsWith('.gz') ? 'placements' : 'texture', null, f.endsWith('.gz') ? 'tools/world/furnish.ts: where the pieces of the model library stand' : f.endsWith('.view.webp') ? 'tools/look/photos.mjs: photographed in the game' : 'tools/look/cards.mjs: drawn from the map');
for (const f of files(`${A}/nav`)) add(f, `nav-${f.split('/').pop().split('.')[0].replaceAll('_', '-')}`, 'navigation', null, 'tools/nav/build.ts: worked out from the map');
for (const f of files(`${A}/light`)) add(f, `light-${f.split('/').pop().replace('.', '-')}`, 'light', null, 'tools/light: baked from the map with Blender Cycles, denoised with Open Image Denoise');

// the sounds: one file each for the world, the weapons and the steps, one for every loop of the beds, layered from many CC0 recordings
const SOUNDS = [['world', 'bank', 'sources'], ['guns', 'guns', 'guns'], ['ground', 'ground', 'ground'], ['beds', 'beds', 'beds'], ['works', 'works', 'works'], ['storm', 'storm', 'storm'], ['rig', 'rig', 'rig'], ['house', 'house', 'house']];
for (const [what, recipe, list] of SOUNDS) for (const path of files(`apps/game-client/public/audio/${what}`).filter((f) => f.endsWith('.mp3'))) {
  const id = `audio-${what}-${path.split('/').pop().replace('.mp3', '').replaceAll('_', '-')}`, buf = readFileSync(path), from = Object.values(json(`tools/audio/${list}.json`)).map((s) => lib.get(s.id));
  for (const l of from) if (l?.license !== 'CC0-1.0') throw new Error(`${l?.id}: ${l?.license}`);
  const by = [...new Set(from.map((l) => l.author))].sort((a, b) => a.localeCompare(b));
  mine.set(path, {
    id, path, type: 'audio', origin: 'third-party+derived', generator: `tools/audio/${recipe}.py: cut, layered, filtered, levelled by loudness, MP3`, license: 'CC0-1.0', author: by.join(', '),
    source: 'https://opengameart.org', sourceTitle: from.map((l) => l.title).sort().join('; '), attribution: `${from.length} recordings by ${by.join(', ')} (OpenGameArt), CC0 1.0 (attribution optional, given as courtesy); each with its page in public/audio/${what}/SOURCE.md`,
    sha256: createHash('sha256').update(buf).digest('hex'), bytes: buf.length,
  });
}

// the hall of the main menu: scanned surfaces, models packed together, and what was drawn and lit for it
const models = Object.values(json('blender/hall/sources.json'));
for (const m of models) if (m.license !== 'CC0-1.0') throw new Error(`${m.title}: ${m.license}`);
const byWhom = [...new Set(models.map((m) => m.author))].sort((a, b) => a.localeCompare(b)), scan = { floor: 'painted_concrete_02', wall: 'concrete_layers_02', wood: 'wood_table_worn' };
for (const f of files(`${A}/hall`)) {
  const id = `hall-${f.slice(`${A}/hall/`.length).replace(/\.webp$/, '').replaceAll(/[/._]/g, '-')}`, part = f.split('/').pop().split(/[_.]/)[0];
  if (scan[part]) add(f, id, 'texture', scan[part], 'blender/hall/export.py: toned, ORM packed, 1024 and 512 px');
  else if (part === 'things' || f.endsWith('hall.bin')) {
    const buf = readFileSync(f);
    mine.set(f, {
      id, path: f, type: part === 'things' ? 'texture' : 'model', origin: 'third-party+derived', generator: 'blender/hall: slim.mjs, export.py, pack.mjs; the building itself is project-original (structure.py)', license: 'CC0-1.0', author: byWhom.join(', '),
      source: 'blender/hall/sources.json', sourceTitle: models.map((m) => m.title).sort().join('; '), attribution: `${models.length} CC0 models by ${byWhom.join(', ')} (attribution optional, given as courtesy); each with its page in blender/hall/sources.json`,
      aiGenerated: 'partly: the models from mint.gg', sha256: createHash('sha256').update(buf).digest('hex'), bytes: buf.length,
    });
  } else add(f, id, f.endsWith('.env') ? 'sky' : 'texture', null, 'blender/hall: drawn and baked with Blender Cycles for the hall of the main menu');
}

// the people of the game: figures and recorded movements of Microsoft Rocketbox, changed; the licence travels with them
const ROCKETBOX = { origin: 'third-party+derived', license: 'MIT', author: 'Microsoft (Rocketbox Avatar Library)', source: 'https://github.com/microsoft/Microsoft-Rocketbox', sourceTitle: 'Microsoft Rocketbox Avatar Library' };
if (existsSync(`${A}/people`) && !/Copyright \(c\) 2020 Microsoft[\s\S]*Permission is hereby granted/.test(readFileSync(`${A}/people/LICENSE.txt`, 'utf8'))) throw new Error('people/LICENSE.txt has to carry the notice and the licence');
for (const f of files(`${A}/people`)) {
  const name = f.slice(`${A}/people/`.length), buf = readFileSync(f), moves = name === 'moves.gz';
  if (name === 'LICENSE.txt') continue;
  mine.set(f, {
    id: `people-${name.replace(/\.\w+$/, '').replaceAll(/[/_]/g, '-')}`, path: f, type: moves ? 'animation' : name.endsWith('.glb') ? 'model' : 'texture', ...ROCKETBOX,
    generator: moves ? 'blender/people/clips.py' : name.startsWith('face/') ? 'blender/people/{build,portraits}.py' : 'blender/people/build.py + tools/pack-people.mjs',
    attribution: `Microsoft Rocketbox Avatar Library, Copyright (c) 2020 Microsoft, MIT licence (text in people/LICENSE.txt, credited in Settings → Credits). ${moves ? 'Recorded movements carried over to another skeleton; jumping, falling and the grip from the Universal Animation Library by Quaternius (CC0 1.0).' : 'Changed: clothes dyed, badges and lettering replaced by invented ones, heads recombined, new skeleton and cutting sheet.'}`,
    sha256: createHash('sha256').update(buf).digest('hex'), bytes: buf.length,
  });
}

// one's own hands, gloves and sleeves: scans under CC BY 4.0, so every author is named (SOURCE.md beside the files, Settings → Credits)
const HANDS = `${A}/hands`;
const SCANS = { arm: 'arm-76c7f128c3fd427ca939c3050ae95e26', hand: 'hand-145bf7391dab43f28914215f8adf6e32', leather: 'leather-driving-gloves-3d-scan-e47dd2b1c075455e85962ccc8330170e', army: 'real-army-jacket-730e9269cdb647f1898b2b87190d6b4e', bomber: 'man-with-leather-jacket-jeans-and-salomon-2388cabdbfec4c93aba0ccabd60029b1' };
const MADE_FROM = [[/^(strong|slim)_|_arm\.glb$/, ['arm', 'hand']], [/^leather_/, ['leather']], [/^tactical_/, ['leather']], [/^fingerless_/, ['leather', 'arm', 'hand']], [/^(army|shirt|knit)\./, ['army']], [/^bomber\./, ['bomber']], [/^tone\/\w+_hand/, ['arm', 'hand', 'leather']], [/^tone\/\w+_arm/, ['arm', 'army', 'bomber']]];
for (const f of files(HANDS)) {
  const name = f.slice(HANDS.length + 1);
  // (the cloth of bandages is no hand: its entries are written by hand)
  if (name === 'SOURCE.md' || name.startsWith('gauze_')) continue;
  if (name === 'grips.json') { add(f, 'hands-grips', 'placements', null, 'blender/hands/{grip,grips}.py: how the fingers lie on every weapon'); continue; }
  const from = MADE_FROM.find(([re]) => re.test(name))[1].map((k) => lib.get(`sketchfab:${SCANS[k].split('-').pop()}`)), buf = readFileSync(f);
  for (const l of from) if (l?.license !== 'CC-BY-4.0') throw new Error(`${name}: ${l?.id} ${l?.license}`);
  if (!readFileSync(`${HANDS}/SOURCE.md`, 'utf8').includes(from[0].url)) throw new Error('hands/SOURCE.md has to name every scan');
  mine.set(f, {
    id: `hands-${name.replace(/\.\w+$/, '').replaceAll(/[/_]/g, '-')}`, path: f, type: name.endsWith('.glb') ? 'model' : 'texture', origin: 'third-party+derived',
    generator: 'blender/hands + tools/pack-hands.mjs', license: 'CC-BY-4.0', author: from.map((l) => l.author).join(', '), source: from[0].url, sourceTitle: from.map((l) => l.title).join('; '),
    attribution: `${from.map((l) => `"${l.title}" by ${l.author} (${l.url})`).join('; ')}: CC BY 4.0, credited in Settings → Credits. Redrawn over one common mesh with joints, marks taken off, relief baked anew, dyed and painted for PROJECT: FRONTLINE.`,
    sha256: createHash('sha256').update(buf).digest('hex'), bytes: buf.length,
  });
}

// found models put together in one file: whose they are stands in content/ASSET_LICENSES.md, one line each
const lines = readFileSync('content/ASSET_LICENSES.md', 'utf8').split('\n').filter((l) => l.startsWith('| ')).map((l) => l.split('|').map((c) => c.trim()));
for (const [where, made] of [['props/royale.glb', 'blender/generators/royale_found.py'], ['props/night.glb', 'blender/generators/night_found.py'], ['props/salvage.glb', 'blender/generators/salvage_found.py'], ['goods/', 'blender/generators/salvage_pictures.py'], ['infected/', 'blender/people/infected.py']]) {
  const rows = lines.filter((c) => c[5]?.includes(`\`${where}\``)).map((c) => ({ title: c[1], by: c[2].split(',')[0], url: `https://${c[2].split(',').pop().trim()}`, license: c[3], as: c[5].match(/ as (?:one of )?(?:the )?(.*?);/)?.[1] ?? '' }));
  for (const path of where.endsWith('/') ? files(`${A}/${where.slice(0, -1)}`) : [`${A}/${where}`]) {
    const name = path.split('/').pop().replace(/(_n)?\.\w+$/, '').replace('hazmat', 'protective suit'), from = rows.filter((r) => !where.endsWith('/') || name === 'index' || r.as.includes(`(${name})`));
    if (!from.length || from.some((r) => !r.license.startsWith('CC BY 4.0'))) throw new Error(`${path}: no line in content/ASSET_LICENSES.md`);
    const buf = readFileSync(path);
    mine.set(path, { id: path.slice(A.length + 1).replace(/^props\//, '').replace(/\.glb$/, '').replaceAll(/[/_.]/g, '-'), path, type: /webp$/.test(path) ? 'texture' : 'model', origin: 'third-party+derived', generator: made, license: 'CC-BY-4.0', author: [...new Set(from.map((r) => r.by))].join(', '), source: from.map((r) => r.url).join(' , '), sourceTitle: from.map((r) => r.title).join(', '), attribution: from.map((r) => `"${r.title}" by ${r.by}, CC BY 4.0, changed`).join('; '), sha256: createHash('sha256').update(buf).digest('hex'), bytes: buf.length });
  }
}

const before = manifest.assets.length;
const kept = manifest.assets.filter((e) => !mine.has(e.path) && (!e.path.startsWith('apps/') || existsSync(e.path)));
manifest.assets = [...kept, ...mine.values()];
const today = new Date().toISOString().slice(0, 10);
manifest.updated = today;
writeFileSync('content/asset-manifest.json', JSON.stringify(manifest, null, 2) + '\n');

// what Settings, Credits lists of them: every scan, photograph and recording once
const scans = new Map();
for (const e of manifest.assets)
  if (/\/(textures|sky|hall)\//.test(e.path) && e.source?.startsWith('http') && !scans.has(e.source)) scans.set(e.source, { title: e.sourceTitle, author: e.author.replace(' / Poly Haven', ' (Poly Haven)'), url: e.source, kind: e.path.includes('/sky/') ? 'sky' : 'surface' });
for (const s of SOUNDS.map(([, , list]) => list).flatMap((f) => Object.values(json(`tools/audio/${f}.json`)))) {
  const l = lib.get(s.id);
  scans.set(l.url, { title: l.title, author: `${l.author} (OpenGameArt)`, url: l.url, kind: 'sound' });
}
for (const m of models) scans.set(m.url, { title: m.title, author: m.aiGenerated ? `${m.author}, AI-generated` : `${m.author} (Poly Haven)`, url: m.url, kind: 'model' });
const order = ['surface', 'sky', 'sound', 'model'];
writeFileSync('apps/game-client/src/content/scans.json', '[\n' + [...scans.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.title.localeCompare(b.title)).map((s) => '  ' + JSON.stringify(s)).join(',\n') + '\n]\n');

for (const [id, where] of used) Object.assign(lib.get(id), { status: 'integrated', usedAs: [...where].sort().join(', ') });
const raw = readFileSync('content/asset-library.json', 'utf8');
writeFileSync('content/asset-library.json', JSON.stringify(library, null, /\n {2}"/.test(raw) ? 2 : 1) + '\n');
console.log(`manifest ${before} -> ${manifest.assets.length} entries, ${mine.size} written by the visual tools, ${used.size} sources marked integrated`);
if (missing.length) (console.error(missing.join('\n')), process.exit(1));
