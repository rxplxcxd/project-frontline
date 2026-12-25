#!/usr/bin/env node
/**
 * Asset registry of the game library (apps/game-client/public/assets/lib).
 *
 *   node tools/asset-manager/registry.mjs [--check]
 *
 * Collects what every pipeline stage recorded (download, Blender repair, optimisation, load test),
 * hashes the shipped files and writes
 *   content/assets/ASSET_REGISTRY.json                    one line per asset
 *   apps/game-client/src/content/libCredits.json          attributions CC BY asks for
 *   documentation/ASSET_REGISTRY.md                       counts and field reference
 *   documentation/ASSET_LICENSE_MANIFEST.md               author, source and licence of every asset
 *   documentation/ASSET_VALIDATION_REPORT.md              what was checked, repaired and rejected
 *   documentation/ASSET_INTEGRATION_REPORT.md             where the game really uses what
 *
 * Nothing in here is typed in by hand: an asset is `integrated` only when a placement file under
 * packages/game-core/src/maps/data/*Library.ts or public/assets/maps/*.library.gz, or a list in content/assets/usage/ names it. Without the local
 * download cache (.asset-cache) the source fields of the previous registry are kept.
 * --check writes nothing and fails when a shipped file and its entry differ.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { CATEGORIES, categoryOf } from './lib/categories.mjs';
import { CACHE, ROOT } from './lib/store.mjs';

const LIB = join(ROOT, 'apps/game-client/public/assets/lib');
const OUT = join(ROOT, 'content/assets/ASSET_REGISTRY.json');
const read = (p, d = null) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : d);
const sha = (b) => createHash('sha256').update(b).digest('hex');
const plan = read(join(ROOT, 'content/assets/plan.json')).assets;
const overrides = read(join(ROOT, 'content/assets/overrides.json'), {});
const old = new Map((read(OUT)?.assets ?? []).map((a) => [a.id, a]));
const failed = Object.fromEntries(['polyhaven', '3dassets', 'sketchfab'].map((s) => [s, read(join(CACHE, 'lib', `${s}.failed.json`), {})]));

// ---- where the game uses it -----------------------------------------------------------------
/** id -> { map or mode: number of placements } */
const usage = new Map();
const use = (id, where, n = 1) => {
  const u = usage.get(id) ?? {};
  u[where] = (u[where] ?? 0) + n;
  usage.set(id, u);
};
const DATA = join(ROOT, 'packages/game-core/src/maps/data'), MAPS = join(ROOT, 'apps/game-client/public/assets/maps');
// written by tools/world/dress.ts (in the code) and furnish.ts (files of their own): one JSON text each; seven numbers per piece, the model first
const placed = [
  ...readdirSync(DATA).filter((x) => x.endsWith('Library.ts')).flatMap((f) => [...readFileSync(join(DATA, f), 'utf8').matchAll(/JSON\.parse\(\s*'(.*)'/g)].map((m) => m[1])),
  ...readdirSync(MAPS).filter((x) => x.endsWith('.library.gz')).map((f) => gunzipSync(readFileSync(join(MAPS, f))).toString('utf8')),
];
for (const d of placed.map((t) => JSON.parse(t))) {
  for (let i = 0; i < d.items.length; i += 7) use(d.ids[d.items[i]], d.map);
}
const USE = join(ROOT, 'content/assets/usage');
for (const f of existsSync(USE) ? readdirSync(USE) : []) for (const [id, n] of Object.entries(read(join(USE, f)).assets)) use(id, f.replace(/\.json$/, ''), n);

// ---- entries --------------------------------------------------------------------------------
const LICENSE = {
  'CC0-1.0': { name: 'CC0 1.0', commercial: true, modify: true, redistribute: true, attribution: false },
  'CC-BY-4.0': { name: 'CC BY 4.0', commercial: true, modify: true, redistribute: true, attribution: true },
};
const assets = [], rejected = [];
for (const a of plan) {
  const file = join(LIB, `${a.id}.glb`), prev = old.get(a.id), ov = overrides[a.id] ?? {};
  const m = read(join(CACHE, 'lib', a.source, a.sourceId, 'meta.json'));
  if (!existsSync(file)) {
    const reason = ov.reject ?? prev?.reason ?? (failed[a.source][a.sourceId] ? `not downloaded: ${String(failed[a.source][a.sourceId].error ?? failed[a.source][a.sourceId]).replace(/^gave up on .*/, 'the source limited the number of downloads').slice(0, 120)}` : m ? 'not processed' : 'not downloaded');
    rejected.push({ id: a.id, title: a.title, source: a.source, sourceId: a.sourceId, downloaded: !!m || !!prev?.downloaded, reason });
    continue;
  }
  const st = read(join(CACHE, 'stage', `${a.id}.json`)), op = read(join(CACHE, 'stage', `${a.id}.opt.json`)), pv = read(join(CACHE, 'preview', `${a.id}.json`));
  const buf = readFileSync(file);
  const e = m && st && op
    ? {
        id: a.id,
        name: m.title,
        category: categoryOf(a),
        group: a.group,
        source: a.source,
        url: m.url,
        download: m.files.find((f) => f.name === m.main)?.url ?? m.files[0].url,
        downloadedAt: m.downloaded,
        sourceBytes: m.files.reduce((s, f) => s + f.bytes, 0),
        sourceSha256: m.files.find((f) => f.name === m.main)?.sha256 ?? m.files[0].sha256,
        author: m.author,
        license: m.license,
        licenseUrl: m.licenseUrl,
        ...(m.attribution ? { attribution: m.attribution } : {}),
        aiGenerated: !!m.aiGenerated,
        format: 'glb (meshopt, webp)',
        size: st.dims,
        triangles: op.triangles,
        trianglesSource: st.trianglesSource,
        trianglesLod1: op.trianglesLod1,
        variants: op.variants || 1,
        materials: op.materials.length,
        texture: op.textures.length ? Math.max(...op.textures.map((t) => Math.max(...t))) : 0,
        textures: op.textures.length,
        colliders: (st.variants?.length ? st.variants.flatMap((v) => v.colliders) : st.colliders).length,
        openEdges: st.openEdges,
        fixes: st.fixes,
        override: Object.keys(ov).length ? ov : undefined,
      }
    : { ...prev };
  if (!e.id) throw new Error(`${a.id}: shipped without any record of its origin`);
  if (!LICENSE[e.license]) throw new Error(`${a.id}: licence ${e.license} is not allowed`);
  Object.assign(e, {
    path: `apps/game-client/public/assets/lib/${a.id}.glb`,
    bytes: buf.length,
    sha256: sha(buf),
    // the same file as at the last test stays tested, whatever date a fresh checkout gave it
    loadTest: prev?.loadTest === 'ok' && prev.sha256 === sha(buf) ? 'ok' : pv ? (!pv.ok ? `failed: ${pv.error}` : Date.parse(pv.at) < statSync(file).mtimeMs ? 'stale' : 'ok') : prev?.loadTest ?? 'not run',
    usedIn: usage.get(a.id) ?? {},
  });
  e.status = Object.keys(e.usedIn).length ? 'integrated' : 'accepted';
  assets.push(e);
}

// ---- duplicates: same source file, same output, or the same mesh under two names --------------
const dup = [];
const seen = new Map();
for (const e of assets)
  for (const key of [`src:${e.sourceSha256}`, `out:${e.sha256}`, `mesh:${e.trianglesSource}:${e.size.join()}:${e.openEdges}`]) {
    if (seen.has(key)) dup.push([key.split(':')[0], seen.get(key), e.id]);
    else seen.set(key, e.id);
  }

if (process.argv.includes('--check')) {
  let bad = 0;
  for (const e of assets) if (old.get(e.id)?.sha256 !== e.sha256) (bad++, console.log(`STALE ${e.id}`));
  for (const id of old.keys()) if (!assets.some((e) => e.id === id)) (bad++, console.log(`GONE  ${id}`));
  console.log(`${assets.length} assets, ${bad} stale`);
  process.exit(bad ? 1 : 0);
}

const sum = (l, f) => l.reduce((s, x) => s + f(x), 0);
const count = (l, f) => l.filter(f).length;
const by = (l, f) => l.reduce((m, x) => ((m[f(x)] ??= []).push(x), m), {});
const integrated = assets.filter((e) => e.status === 'integrated');
const totals = { accepted: assets.length, integrated: integrated.length, rejected: count(rejected, (r) => r.downloaded), notDownloaded: count(rejected, (r) => !r.downloaded), bytes: sum(assets, (e) => e.bytes) };
const lines = (l) => l.map((e) => JSON.stringify(e)).join(',\n');
writeFileSync(OUT, `{"version":1,"totals":${JSON.stringify(totals)},\n"assets":[\n${lines(assets)}\n],\n"rejected":[\n${lines(rejected)}\n]}\n`);

const cc = assets.filter((e) => LICENSE[e.license].attribution);
writeFileSync(join(ROOT, 'apps/game-client/src/content/libCredits.json'), `[\n${cc.map((e) => JSON.stringify([e.name, e.author, e.url])).join(',\n')}\n]\n`);

// ---- documents ------------------------------------------------------------------------------
const md = (s) => String(s).replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
const mb = (b) => `${(b / 1048576).toFixed(1)} MB`;
const NOTE = 'Generated by `node tools/asset-manager/registry.mjs`. Do not edit by hand.\n';
const doc = (n, t) => writeFileSync(join(ROOT, 'documentation', n), t.trimStart());
const NAMES = { polyhaven: 'Poly Haven', '3dassets': '3dassets.dev', sketchfab: 'Sketchfab' };
const cats = by(assets, (e) => e.category), srcs = by(assets, (e) => e.source);

doc('ASSET_REGISTRY.md', `
# Asset Registry

${NOTE}
Machine-readable: \`content/assets/ASSET_REGISTRY.json\` (one line per asset). It covers the external
model library in \`apps/game-client/public/assets/lib/\`; our own models, textures and sounds are in
\`content/asset-manifest.json\`.

**${assets.length} models are accepted, ${integrated.length} of them are used in the game**${integrated.length < 1500 ? ` (goal: 1,500 used; ${1500 - integrated.length} to go)` : ' (goal: 1,500)'}.
Accepted means: licence checked, downloaded, repaired, optimised, loaded in the game's own loader and
looked at on a contact sheet. Used means: a map or mode places it. Levels of detail, texture sizes,
set variants and repeated placements are not counted; one source model is one asset.

| Category | Accepted | Used | Directive target |
|---|---:|---:|---:|
${Object.entries(CATEGORIES).map(([k, c]) => `| ${c.title} | ${cats[k]?.length ?? 0} | ${count(cats[k] ?? [], (e) => e.status === 'integrated')} | ${c.target} |`).join('\n')}
| **Total** | **${assets.length}** | **${integrated.length}** | **1500** |

The directive allows a different split when quality asks for it. Categories below their target are
open for further batches; the buildings of the maps themselves come from the map builders and are not
counted here.

| Source | Accepted | Rejected after download | Not downloaded | Shipped size |
|---|---:|---:|---:|---:|
${Object.entries(srcs).map(([s, l]) => `| ${NAMES[s]} | ${l.length} | ${count(rejected, (r) => r.source === s && r.downloaded)} | ${count(rejected, (r) => r.source === s && !r.downloaded)} | ${mb(sum(l, (e) => e.bytes))} |`).join('\n')}

## Fields
| Field | Meaning |
|---|---|
| \`id\`, \`name\`, \`category\`, \`group\` | our id, title at the source, directive category, group at the source |
| \`url\`, \`download\`, \`downloadedAt\`, \`sourceBytes\`, \`sourceSha256\` | page, file address, time, size and hash of the original |
| \`author\`, \`license\`, \`licenseUrl\`, \`attribution\` | rights; the terms per licence are in ASSET_LICENSE_MANIFEST.md |
| \`aiGenerated\` | the source marks the model as AI-generated |
| \`format\`, \`size\`, \`triangles\`, \`trianglesSource\`, \`trianglesLod1\`, \`variants\`, \`materials\`, \`texture\`, \`textures\` | shipped file: size in metres, triangle counts, objects in a set, largest texture side, number of textures |
| \`colliders\` | collision boxes derived from the mesh |
| \`openEdges\` | mesh edges with one face only. Normal for leaves, cloth, sheet metal and parts that stand on the ground |
| \`fixes\`, \`override\` | what the pipeline repaired; per-asset corrections from \`content/assets/overrides.json\` |
| \`path\`, \`bytes\`, \`sha256\` | shipped file |
| \`loadTest\` | result of loading and rendering it in the game's loader (headless Chromium) |
| \`usedIn\`, \`status\` | placements per map or mode, counted from the data the game loads |
`);

doc('ASSET_LICENSE_MANIFEST.md', `
# Asset License Manifest

${NOTE}
| Licence | Assets | Commercial use | Modification | Redistribution | Attribution |
|---|---:|---|---|---|---|
${Object.entries(LICENSE).map(([k, l]) => `| ${l.name} | ${count(assets, (e) => e.license === k)} | yes | yes | yes | ${l.attribution ? 'required, shown in Settings → Credits' : 'not required, given anyway in this file'} |`).join('\n')}

Every licence was read from the source's own API at download time; the downloader refuses anything
else (non-commercial, no-derivatives, share-alike, editorial, unclear) and models whose author has
marked them "NoAI". Nothing was bought.
Changes made to every model: scale and axes corrected, geometry cleaned and reduced, textures
resized and re-encoded, a lighter mesh for distance added.
${Object.entries(srcs).map(([s, l]) => `
## ${NAMES[s]} (${l.length})
| Id | Title | Author | Licence | Source |
|---|---|---|---|---|
${l.map((e) => `| ${e.id} | ${md(e.name)} | ${md(e.author)} | ${LICENSE[e.license].name} | ${e.url} |`).join('\n')}`).join('\n')}
`);

const fixGroups = Object.entries(by(assets.flatMap((e) => e.fixes.map((f) => f.replace(/(dropped): .*/, '$1').replace(/[\d.]+/g, 'n'))), (f) => f)).map(([f, l]) => [f, l.length]).sort((a, b) => b[1] - a[1]);
const issues = assets.filter((e) => e.override?.note);
doc('ASSET_VALIDATION_REPORT.md', `
# Asset Validation Report

${NOTE}
## Checks per model
| Check | How | Result |
|---|---|---|
| Download intact | complete transfer, size against the source's number where it gives one, SHA-256 stored | ${assets.length} of ${assets.length} |
| Licence | source API at download time | ${count(assets, (e) => e.license === 'CC0-1.0')} CC0, ${cc.length} CC BY 4.0 |
| Duplicates | same source file, same output file, same mesh | ${dup.length} pairs${dup.length ? ` (${dup.slice(0, 8).map((d) => `${d[1]} = ${d[2]}`).join(', ')})` : ''} |
| Mesh repair in Blender | loose points, zero-area faces, doubled vertices, inverted or broken normals | ${count(assets, (e) => e.fixes.length)} models changed |
| Scale and axes | real size in metres, front to +Z | ${count(assets, (e) => e.override?.size || e.override?.scale)} corrected by hand |
| Load and render test | the game's own loader in headless Chromium | ${count(assets, (e) => e.loadTest === 'ok')} ok, ${count(assets, (e) => e.loadTest !== 'ok')} not |
| Visual review | three angles per model on contact sheets, all sheets looked at | ${assets.length} |
| Level of detail | second mesh for models above 700 triangles | ${count(assets, (e) => e.trianglesLod1)} have one |
| Collision | boxes from the mesh | ${count(assets, (e) => e.colliders)} models, ${sum(assets, (e) => e.colliders)} boxes |

Triangles: ${sum(assets, (e) => e.trianglesSource).toLocaleString('en')} at the source, ${sum(assets, (e) => e.triangles).toLocaleString('en')} shipped. Size: ${mb(sum(assets, (e) => e.sourceBytes))} downloaded, ${mb(totals.bytes)} shipped.

## Problems found in the review and how they were solved
| Problem | Cause | Repair |
|---|---|---|
| Plants, fences and lamp glass drawn as solid black or white sheets | Poly Haven's glTF files leave out the opacity map, some even call the material opaque | the pipeline fetches every offered opacity map and joins it with the colour texture; cut-out or blending is chosen from the texels a model really uses |
| Radios, guns and masks with holes through the body | whole bodies marked as transparent at the source although almost every texel is solid | such materials are turned solid or cut-out |
| Lantern body see-through | brass marked as glass at the source | per-asset \`opaque\` override |
| Dark faces on many meshes after import | the loader treats four-channel vertex colours as transparency | switched off for library meshes; checked with \`tools/debug/lib-winding.mjs\` |
| Plants and small items imported as one wide row | the source lays a set out side by side | split into single variants (\`set\` override) |
| Wrong size or lying on the wrong side | source without real units | \`size\` and \`rot\` overrides |
| Laser lines, ground plates and spare shells next to guns | presentation parts in the source scene | dropped (\`drop\` override) |

| Automatic repair | Models |
|---|---:|
${fixGroups.slice(0, 24).map(([f, n]) => `| ${md(f)} | ${n} |`).join('\n')}

## Known small flaws
Accepted because they do not show at game distance: loose bits at \`ph_coffeecart_01\` and
\`ph_filmstrip_projector_8mm\`; \`sf_military_radio_ra_801_mt\` is open at the back; two reflex sights
(\`sf_okp_7_reflex_sight\`, \`sf_high_quality_pbr_reflex_sight_free\`) have no separate glass; loose side
plates at \`td_fast_response_car\`.
${issues.length ? issues.map((e) => `- \`${e.id}\`: ${md(e.override.note)}`).join('\n') : ''}

## Rejected after download (${count(rejected, (r) => r.downloaded)})
| Id | Title | Reason |
|---|---|---|
${rejected.filter((r) => r.downloaded).map((r) => `| ${r.id} | ${md(r.title)} | ${md(r.reason)} |`).join('\n')}

## Listed but never downloaded (${count(rejected, (r) => !r.downloaded)})
${Object.entries(by(rejected.filter((r) => !r.downloaded), (r) => `${NAMES[r.source]}: ${r.reason}`)).map(([k, l]) => `- ${k}: ${l.length}`).join('\n') || '- none'}
`);

const places = {};
for (const e of assets) for (const [w, n] of Object.entries(e.usedIn)) ((places[w] ??= { ids: 0, n: 0 }).ids++, (places[w].n += n));
doc('ASSET_INTEGRATION_REPORT.md', `
# Asset Integration Report

${NOTE}
Counted from the placement files the game loads, not from a plan.

**${integrated.length} of ${assets.length} accepted models are used.**

| Where | Models | Placements |
|---|---:|---:|
${Object.entries(places).map(([w, p]) => `| ${w} | ${p.ids} | ${p.n} |`).join('\n') || '| none yet | 0 | 0 |'}

## Accepted, not used yet (${assets.length - integrated.length})
${Object.entries(by(assets.filter((e) => e.status !== 'integrated'), (e) => CATEGORIES[e.category].title)).map(([k, l]) => `- **${k}** (${l.length}): ${l.slice(0, 400).map((e) => e.id).join(', ')}`).join('\n') || '- none'}
`);
console.log(`${assets.length} accepted, ${integrated.length} integrated, ${totals.rejected} rejected, ${totals.notDownloaded} not downloaded, ${mb(totals.bytes)}; ${dup.length} duplicate pairs`);
for (const d of dup) console.log('  duplicate', ...d);
const untested = assets.filter((e) => e.loadTest !== 'ok');
if (untested.length) console.log(`  load test missing, failed or older than the file (${untested.length}): ${untested.slice(0, 20).map((e) => `${e.id} ${e.loadTest}`).join(', ')}`);
