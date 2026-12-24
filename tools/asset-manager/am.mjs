#!/usr/bin/env node
// PROJECT: FRONTLINE asset manager – search free sources, download with license, unpack, analyse,
// render previews, keep the library database (content/asset-library.json) and the report.
//
//   node tools/asset-manager/am.mjs search polyhaven "rusty metal" [--type models] [--limit 10] [--add]
//   node tools/asset-manager/am.mjs fetch polyhaven:rusty_metal_02 [--res 1k]
//   node tools/asset-manager/am.mjs fetch 3dassets:pack/<slug> [--only "pistol,rifle"]   (or 3dassets:<asset-slug>)
//   node tools/asset-manager/am.mjs fetch mint:<slug>
//   node tools/asset-manager/am.mjs fetch itch:<user>/<game> --license CC0-1.0 --license-url <url> [--upload name,name]
//   node tools/asset-manager/am.mjs fetch url:kenney-ui-pack --url <file> --title .. --author .. --license CC0-1.0 --page <url>
//   node tools/asset-manager/am.mjs fetch oga:<page slug> --kind audio [--only name,name] [--pick <pattern>]     (OpenGameArt, CC0 pages only; --pick takes single files out of a large ZIP)
//   node tools/asset-manager/am.mjs preview <id> [--max 12]
//   node tools/asset-manager/am.mjs set <id> --status accepted|integrated|deferred|rejected --reason ".." [--use path]
//   node tools/asset-manager/am.mjs list [--status rejected]
//   node tools/asset-manager/am.mjs report
import { execFileSync, spawnSync } from 'node:child_process';

// Node's built-in fetch ignores HTTPS_PROXY unless NODE_USE_ENV_PROXY is set at start-up; behind a
// proxy, re-run this script with it so every download goes the same way as curl/npm.
if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
  const r = spawnSync(process.execPath, ['--disable-warning=UNDICI-EHPA', ...process.argv.slice(1)], { env: { ...process.env, NODE_USE_ENV_PROXY: '1' }, stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join, relative } from 'node:path';
import { analyzeGltf } from './lib/gltf.mjs';
import { CACHE, ROOT, STATUSES, cacheDir, duplicatesOf, loadDb, rel, saveDb, sha256File, upsert, walk } from './lib/store.mjs';
import { SOURCES } from './sources.mjs';

const BLENDER_PY = process.env.BLENDER_PY ?? [join(process.env.HOME ?? '', '.venv-blender/bin/python'), '/home/user/.venv-blender/bin/python'].find((p) => existsSync(p)) ?? 'python3';
const MODEL_EXT = new Set(['.glb', '.gltf', '.fbx', '.obj', '.blend']);
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.tga', '.ktx2']);
const AUDIO_EXT = new Set(['.ogg', '.wav', '.mp3', '.flac', '.aif', '.aiff']);
const PREVIEW_DIR = join(ROOT, 'documentation/assets/previews');

function args(argv) {
  const pos = [], opt = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      opt[k] = v;
    } else pos.push(argv[i]);
  }
  return { pos, opt };
}

/** Extracts every zip in dir into dir/unpacked/<zip>/, refusing entries that escape the folder. */
function unpackAll(dir) {
  const zips = walk(dir).filter((p) => p.endsWith('.zip') && !p.includes('/unpacked/'));
  const py = `
import sys, zipfile, os
src, dst = sys.argv[1], sys.argv[2]
root = os.path.realpath(dst)
with zipfile.ZipFile(src) as z:
    for m in z.infolist():
        target = os.path.realpath(os.path.join(dst, m.filename))
        if not (target == root or target.startswith(root + os.sep)):
            raise SystemExit("refusing path outside target: " + m.filename)
    z.extractall(dst)
print(len(z.infolist()))`;
  for (const z of zips) {
    const dst = join(dir, 'unpacked', basename(z, '.zip'));
    if (existsSync(dst)) continue;
    mkdirSync(dst, { recursive: true });
    const n = execFileSync('python3', ['-I', '-c', py, z, dst], { encoding: 'utf8' }).trim();
    console.log(`  unpacked ${basename(z)}: ${n} entries`);
  }
  // 7z archives (many sound packs): read with py7zr of the Blender environment, same rule for paths
  const py7 = `
import sys, os, py7zr
src, dst = sys.argv[1], sys.argv[2]
root = os.path.realpath(dst)
with py7zr.SevenZipFile(src) as z:
    names = z.getnames()
    for n in names:
        t = os.path.realpath(os.path.join(dst, n))
        if not (t == root or t.startswith(root + os.sep)):
            raise SystemExit("refusing path outside target: " + n)
    z.extractall(dst)
print(len(names))`;
  for (const z of walk(dir).filter((p) => p.endsWith('.7z') && !p.includes('/unpacked/'))) {
    const dst = join(dir, 'unpacked', basename(z, '.7z'));
    if (existsSync(dst)) continue;
    mkdirSync(dst, { recursive: true });
    console.log(`  unpacked ${basename(z)}: ${execFileSync(BLENDER_PY, ['-I', '-c', py7, z, dst], { encoding: 'utf8' }).trim()} entries`);
  }
}

function inventory(dir) {
  const files = walk(dir).filter((p) => !p.includes('/previews/') && !/\.(zip|7z)$/.test(p));
  const byExt = {};
  let total = 0;
  const kept = [];
  for (const p of files) {
    const e = extname(p).toLowerCase();
    const b = statSync(p).size;
    byExt[e || '(none)'] = (byExt[e || '(none)'] ?? 0) + 1;
    total += b;
    if ((MODEL_EXT.has(e) || IMAGE_EXT.has(e) || AUDIO_EXT.has(e)) && kept.length < 400) kept.push({ path: relative(dir, p), bytes: b, sha256: sha256File(p) });
  }
  return { files: kept, counts: byExt, unpackedBytes: total };
}

function analyzeModels(dir) {
  const models = walk(dir).filter((p) => ['.glb', '.gltf'].includes(extname(p).toLowerCase()) && !p.includes('/previews/'));
  const out = {};
  for (const m of models.slice(0, 300)) {
    try {
      out[relative(dir, m)] = analyzeGltf(m);
    } catch (e) {
      out[relative(dir, m)] = { error: String(e.message ?? e) };
    }
  }
  return out;
}

function summarise(analysis) {
  const ok = Object.values(analysis).filter((a) => !a.error);
  if (!ok.length) return null;
  const tris = ok.map((a) => a.triangles).sort((a, b) => a - b);
  return {
    models: ok.length,
    broken: Object.values(analysis).length - ok.length,
    trianglesMin: tris[0],
    trianglesMedian: tris[Math.floor(tris.length / 2)],
    trianglesMax: tris.at(-1),
    withWarnings: ok.filter((a) => a.warnings.length).length,
    skinned: ok.filter((a) => a.skins).length,
    animated: ok.filter((a) => a.animations.length).length,
  };
}

async function cmdSearch(source, q, opt) {
  const s = SOURCES[source];
  if (!s?.search) throw new Error(`no search for source ${source}`);
  const hits = await s.search(q, { limit: Number(opt.limit ?? 15), type: opt.type });
  const db = opt.add ? loadDb() : null;
  for (const h of hits) {
    console.log(`${h.id.padEnd(48)} ${String(h.title).slice(0, 40).padEnd(40)} ${h.license ?? ''} ${h.faces ? h.faces + ' faces' : ''} ${h.aiGenerated ? '[AI]' : ''}`);
    if (db && !db.entries.some((e) => e.id === h.id)) upsert(db, { ...h, source, status: 'candidate', query: q, found: new Date().toISOString().slice(0, 10) });
  }
  if (db) saveDb(db);
}

async function cmdFetch(id, opt) {
  const [source, ...rest] = id.split(':');
  const sid = rest.join(':');
  const s = SOURCES[source];
  if (!s?.fetch) throw new Error(`no fetch for source ${source}`);
  const dir = cacheDir(id);
  console.log(`fetch ${id} -> ${rel(dir)}`);
  const meta = await s.fetch(sid, dir, opt);
  unpackAll(dir);
  const inv = inventory(dir);
  const analysis = analyzeModels(dir);
  writeFileSync(join(dir, 'analysis.json'), JSON.stringify(analysis, null, 1));
  const db = loadDb();
  const dup = duplicatesOf(db, id, inv.files.map((f) => f.sha256));
  const e = upsert(db, {
    id,
    source,
    title: meta.title ?? opt.title ?? sid,
    author: meta.author ?? opt.author ?? null,
    url: meta.url ?? opt.page ?? null,
    license: meta.license ?? opt.license ?? null,
    licenseUrl: meta.licenseUrl ?? opt['license-url'] ?? null,
    attribution: meta.attribution ?? opt.attribution ?? null,
    aiGenerated: meta.aiGenerated ?? (opt.ai ? true : undefined),
    kind: opt.kind ?? db.entries.find((x) => x.id === id)?.kind ?? (Object.keys(analysis).length ? 'model' : 'texture'),
    downloaded: new Date().toISOString().slice(0, 10),
    downloadBytes: meta.files.reduce((a, f) => a + f.bytes, 0),
    downloads: meta.files.map((f) => ({ name: f.name, bytes: f.bytes, sha256: f.sha256 })),
    counts: inv.counts,
    unpackedBytes: inv.unpackedBytes,
    files: inv.files,
    models: summarise(analysis),
    ...(meta.extra ?? {}),
    duplicateOf: dup.length ? dup : undefined,
    status: ['accepted', 'integrated', 'rejected', 'deferred'].includes(db.entries.find((x) => x.id === id)?.status) ? db.entries.find((x) => x.id === id).status : 'downloaded',
  });
  if (!e.license) console.warn('  WARNING: no license recorded – do not use until it is checked');
  if (dup.length) console.warn(`  duplicate files also in: ${dup.join(', ')}`);
  saveDb(db);
  console.log(`  ${(e.downloadBytes / 1e6).toFixed(2)} MB, ${inv.files.length} asset files, models: ${JSON.stringify(e.models)}`);
}

function cmdPreview(id, opt) {
  const dir = cacheDir(id);
  const pdir = join(dir, 'previews');
  mkdirSync(pdir, { recursive: true });
  mkdirSync(PREVIEW_DIR, { recursive: true });
  const models = walk(dir).filter((p) => MODEL_EXT.has(extname(p).toLowerCase()) && extname(p) !== '.blend' && !p.includes('/previews/'));
  const only = opt.file ? models.filter((m) => m.includes(opt.file)) : models;
  const shots = [];
  for (const m of only.slice(0, Number(opt.max ?? 12))) {
    const png = join(pdir, basename(m).replace(/\.[^.]+$/, '') + '.png');
    try {
      const log = execFileSync(BLENDER_PY, ['-I', join(ROOT, 'blender/tools/preview.py'), '--', m, png, String(opt.size ?? 384)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 240000 });
      const j = log.split('\n').find((l) => l.startsWith('PREVIEW_JSON '));
      shots.push({ png, label: basename(m), info: j ? JSON.parse(j.slice(13)) : null });
      console.log(`  ${basename(m)} ${j ? j.slice(13) : ''}`);
    } catch (e) {
      console.warn(`  preview failed for ${basename(m)}: ${String(e.stderr ?? e.message).split('\n').filter(Boolean).slice(-2).join(' ')}`);
    }
  }
  const images = shots.map((s) => s.png);
  if (!images.length) {
    // texture sets: contact sheet of the images themselves
    images.push(...walk(dir).filter((p) => IMAGE_EXT.has(extname(p).toLowerCase()) && !p.includes('/previews/')).slice(0, 8));
  }
  if (!images.length) return console.warn('  nothing to preview');
  const sheet = join(PREVIEW_DIR, id.replace(/[:/\\]/g, '__') + '.jpg');
  const py = `
import sys
from PIL import Image, ImageDraw
out, cell, files = sys.argv[1], 192, sys.argv[2:]
cols = min(4, len(files)); rows = (len(files) + cols - 1) // cols
sheet = Image.new('RGB', (cols * cell, rows * cell), (24, 26, 28))
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB'); im.thumbnail((cell, cell))
    sheet.paste(im, ((i % cols) * cell + (cell - im.width) // 2, (i // cols) * cell + (cell - im.height) // 2))
    ImageDraw.Draw(sheet).text(((i % cols) * cell + 4, (i // cols) * cell + 4), f.split('/')[-1][:28], fill=(230, 230, 230))
sheet.save(out, quality=78)`;
  execFileSync('python3', ['-I', '-c', py, sheet, ...images]);
  const db = loadDb();
  const e = db.entries.find((x) => x.id === id);
  if (e) {
    e.preview = rel(sheet);
    e.previewInfo = shots.map((s) => ({ file: s.label, ...s.info }));
    saveDb(db);
  }
  console.log(`  preview sheet ${rel(sheet)}`);
}

function cmdSet(id, opt) {
  const db = loadDb();
  const e = db.entries.find((x) => x.id === id) ?? upsert(db, { id, source: id.split(':')[0] });
  for (const k of ['reason', 'title', 'author', 'license', 'attribution', 'kind', 'url', 'notes', 'category']) if (opt[k]) e[k] = opt[k];
  if (opt.status) {
    if (!STATUSES.includes(opt.status)) throw new Error(`status must be one of ${STATUSES.join(', ')}`);
    if (['accepted', 'integrated'].includes(opt.status) && !e.license) throw new Error('refusing to accept an asset without a recorded license');
    e.status = opt.status;
  }
  if (opt.use) e.usedIn = [...new Set([...(e.usedIn ?? []), ...String(opt.use).split(',')])];
  saveDb(db);
  console.log(`${id}: ${e.status}${e.reason ? ' – ' + e.reason : ''}`);
}

function cmdList(opt) {
  for (const e of loadDb().entries.filter((x) => !opt.status || x.status === opt.status)) console.log(`${e.status.padEnd(11)} ${e.id.padEnd(50)} ${e.license ?? '?'}  ${e.title ?? ''}`);
}

function cmdReport() {
  const db = loadDb();
  const path = join(ROOT, 'documentation/ASSET_ACQUISITION_REPORT.md');
  const mb = (b) => (b ? (b / 1e6).toFixed(1) + ' MB' : '–');
  const rows = db.entries.map((e) => {
    const imgs = e.counts ? Object.entries(e.counts).filter(([k]) => IMAGE_EXT.has(k)).reduce((a, [, v]) => a + v, 0) + ' img' : '–';
    // texture sets arrive as a preview plane (gltf variant): count the images, not the plane
    const tex = e.kind === 'texture';
    const n = tex ? imgs : e.models?.models ?? imgs;
    const tris = !tex && e.models ? `${e.models.trianglesMin}–${e.models.trianglesMax}` : '–';
    return `| ${e.id} | ${e.title ?? ''} | ${e.author ?? ''} | ${e.license ?? '**unchecked**'}${e.aiGenerated ? ' (AI-generated)' : ''} | ${mb(e.downloadBytes)} | ${n} | ${tris} | ${e.status} | ${(e.reason ?? '').replace(/\|/g, '/')} | ${(e.usedIn ?? []).join(', ')} |`;
  });
  const count = (s) => db.entries.filter((e) => e.status === s).length;
  const table = [
    `Generated by \`node tools/asset-manager/am.mjs report\` from \`content/asset-library.json\` (${db.entries.length} entries: ${STATUSES.map((s) => `${count(s)} ${s}`).join(', ')}).`,
    '',
    '| Id | Title | Author | License | Download | Models / images | Triangles | Status | Decision | Used in |',
    '|---|---|---|---|---|---|---|---|---|---|',
    ...rows,
  ].join('\n');
  const begin = '<!-- am:begin -->', end = '<!-- am:end -->';
  let doc = existsSync(path) ? readFileSync(path, 'utf8') : `# Asset Acquisition Report\n\n${begin}\n${end}\n`;
  if (!doc.includes(begin)) doc += `\n${begin}\n${end}\n`;
  doc = doc.replace(new RegExp(`${begin}[\\s\\S]*?${end}`), `${begin}\n${table}\n${end}`);
  writeFileSync(path, doc);
  console.log(`wrote ${rel(path)} (${db.entries.length} entries)`);
}

const { pos, opt } = args(process.argv.slice(2));
const [cmd, a, b] = pos;
try {
  if (cmd === 'search') await cmdSearch(a, pos.slice(2).join(' '), opt);
  else if (cmd === 'fetch') await cmdFetch(a, opt);
  else if (cmd === 'analyze') {
    const an = analyzeModels(cacheDir(a));
    writeFileSync(join(cacheDir(a), 'analysis.json'), JSON.stringify(an, null, 1));
    const db = loadDb();
    const e = db.entries.find((x) => x.id === a);
    if (e) (e.models = summarise(an)), saveDb(db);
    console.log(JSON.stringify(summarise(an), null, 1));
  } else if (cmd === 'preview') cmdPreview(a, opt);
  else if (cmd === 'set') cmdSet(a, opt);
  else if (cmd === 'list') cmdList(opt);
  else if (cmd === 'report') cmdReport();
  else {
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 12).join('\n'));
    process.exitCode = cmd ? 1 : 0;
  }
} catch (e) {
  console.error('error:', e.message);
  process.exitCode = 1;
}
void b;
void CACHE;
