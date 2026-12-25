#!/usr/bin/env node
/**
 * Batch downloader of the asset program (documentation/ASSET_ACQUISITION_REPORT.md).
 *
 *   node tools/asset-manager/batch.mjs <source> [--limit n] [--retry-failed] [--only id,id]
 *   node tools/asset-manager/batch.mjs polyhaven --opacity     fetch missing opacity maps only
 *
 * Reads content/assets/plan.json (the curated list: what the maps and modes need, never a whole
 * catalogue), downloads every planned asset of one source that is not in the cache yet and
 * writes one record per asset next to its files:
 *
 *   .asset-cache/lib/<source>/<id>/meta.json   source, author, license, hashes, original URLs
 *   .asset-cache/lib/<source>/<id>/…           the untouched original files
 *
 * Resumable: an asset with a meta.json whose files still have the recorded sizes is skipped.
 * One request at a time per source, with back-off and Retry-After (lib/store.mjs). The license
 * is read from the source for every single asset; anything but CC0 / CC BY is refused.
 *
 * In the cloud session run it with NODE_USE_ENV_PROXY=1: Sketchfab downloads need the owner's
 * token, which the session's proxy adds to the request (it is never read or stored here).
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { CACHE, ROOT, politeFetch, sha256 } from './lib/store.mjs';
import { noAI } from './sources.mjs';

const [source, ...rest] = process.argv.slice(2);
const opt = (n, d) => (rest.includes(`--${n}`) ? rest[rest.indexOf(`--${n}`) + 1] ?? true : d);
const limit = Number(opt('limit', Infinity));
const only = opt('only', null)?.split(',');
const plan = JSON.parse(readFileSync(join(ROOT, 'content/assets/plan.json'), 'utf8')).assets.filter((a) => a.source === source && (!only || only.includes(a.id)));
const base = join(CACHE, 'lib', source);
const LOG = join(CACHE, 'lib', `${source}.failed.json`);
const failed = existsSync(LOG) ? JSON.parse(readFileSync(LOG, 'utf8')) : {};

const json = async (url, gap) => {
  const r = await politeFetch(url, {}, gap);
  if (!r.ok) throw new Error(`${r.status} for ${new URL(url).pathname}`);
  return r.json();
};

/** Downloads one file into `dir`, refusing names that would leave it. */
async function grab(url, dir, name, gap, want) {
  const dest = normalize(join(dir, name));
  if (!dest.startsWith(dir + '/')) throw new Error(`unsafe file name ${name}`);
  const r = await politeFetch(url, {}, gap);
  if (!r.ok) throw new Error(`${r.status} for file ${name}`);
  const buf = Buffer.from(await r.arrayBuffer());
  const len = Number(r.headers.get('content-length'));
  if (len && !r.headers.get('content-encoding') && len !== buf.length) throw new Error(`short read of ${name}: ${buf.length}/${len}`);
  if (want && want !== buf.length) throw new Error(`size of ${name} differs from the source's own record: ${buf.length}/${want}`);
  // a GLB states its own length: catches truncated and mislabelled files
  if (name.endsWith('.glb') && (buf.readUInt32LE(0) !== 0x46546c67 || buf.readUInt32LE(8) !== buf.length)) throw new Error(`${name} is not an intact GLB`);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, buf);
  return { name, bytes: buf.length, sha256: sha256(buf), url: url.split('?')[0] };
}

/**
 * Poly Haven's glTF files leave out opacity: leaves, wire and glass come with an opaque JPEG and
 * a separate alpha map. optimize.mjs puts the two together again.
 */
async function opacityMaps(files, dir) {
  const got = [];
  for (const [k, v] of Object.entries(files)) {
    const f = /(^|_)(alpha|opacity)$/i.test(k) ? v['1k']?.png ?? v['1k']?.jpg : null;
    if (f) got.push({ ...(await grab(f.url, dir, `textures/${f.url.split('/').pop()}`, 60, f.size)), role: 'opacity' });
  }
  return got;
}

const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';
const FETCH = {
  async polyhaven(id, dir) {
    const info = await json(`https://api.polyhaven.com/info/${id}`, 120);
    const files = await json(`https://api.polyhaven.com/files/${id}`, 120);
    const g = files.gltf?.['1k']?.gltf;
    if (!g) throw new Error('no glTF offered');
    const got = [await grab(g.url, dir, `${id}.gltf`, 60, g.size)];
    for (const [p, inc] of Object.entries(g.include ?? {})) got.push(await grab(inc.url, dir, p, 60, inc.size));
    got.push(...(await opacityMaps(files, dir))); // offered or not is the only reliable sign: some glTFs call cut-out leaves opaque
    return { title: info.name, author: Object.keys(info.authors ?? {}).join(', '), url: `https://polyhaven.com/a/${id}`, main: `${id}.gltf`, files: got, license: 'CC0-1.0', licenseUrl: 'https://polyhaven.com/license', attribution: null, aiGenerated: false };
  },
  async '3dassets'(id, dir) {
    const a = (await json(`https://3dassets.dev/api/v1/assets/${id}`, 120)).data;
    if (a.license?.slug !== 'cc0-1.0') throw new Error(`license ${a.license?.slug} is not CC0`);
    const f = await grab(a.cdnUrl, dir, 'model.glb', 60); // the API's fileSize lags behind re-exports
    return { title: a.title, author: '3dassets.dev contributors', url: a.url, main: 'model.glb', files: [f], license: 'CC0-1.0', licenseUrl: a.license.url ?? CC0, attribution: null, aiGenerated: !!a.aiGenerated, category: a.category?.slug ?? null };
  },
  async sketchfab(id, dir) {
    const m = await json(`https://api.sketchfab.com/v3/models/${id}`, 300);
    const lic = `${m.license?.slug ?? ''} ${m.license?.label ?? ''}`;
    const cc0 = /cc0/i.test(lic), by = /^by |^by$|attribution/i.test(lic.trim()) && !/non|share|deriv|nc|sa|nd/i.test(lic.replace(/license|standard/gi, ''));
    if (!cc0 && !by) throw new Error(`license "${lic.trim()}" is not CC0/CC BY`);
    if (noAI(m)) throw new Error('its author has marked it "NoAI"');
    const dl = await json(`https://api.sketchfab.com/v3/models/${id}/download`, 300);
    const g = dl.glb ?? dl.gltf;
    if (!g) throw new Error('no glTF download offered');
    const main = dl.glb ? 'model.glb' : 'model.zip';
    const f = await grab(g.url, dir, main, 100, g.size);
    const author = m.user?.displayName ?? m.user?.username;
    return { title: m.name, author, url: m.viewerUrl, main, files: [f], license: cc0 ? 'CC0-1.0' : 'CC-BY-4.0', licenseUrl: m.license?.url ?? null, attribution: cc0 ? null : `"${m.name}" (${m.viewerUrl}) by ${author} is licensed under Creative Commons Attribution (https://creativecommons.org/licenses/by/4.0/)`, aiGenerated: !!m.isAiGenerated };
  },
};

if (source === 'polyhaven' && rest.includes('--opacity')) {
  let n = 0, none = 0;
  for (const a of plan) {
    const dir = join(base, a.sourceId), mp = join(dir, 'meta.json');
    if (!existsSync(mp)) continue;
    const m = JSON.parse(readFileSync(mp, 'utf8'));
    if (m.opacityChecked) continue;
    const got = await opacityMaps(await json(`https://api.polyhaven.com/files/${a.sourceId}`, 120), dir);
    m.files = [...m.files.filter((f) => !got.some((x) => x.name === f.name)), ...got];
    m.opacityChecked = true;
    writeFileSync(mp, JSON.stringify(m, null, 1));
    if (got.length) (n++, console.log(`  + ${a.id}`));
    else none++;
  }
  console.log(`opacity maps: ${n} models completed; ${none} without one`);
  process.exit(0);
}

const intact = (dir) => {
  try {
    const m = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'));
    return m.files.every((f) => statSync(join(dir, f.name)).size === f.bytes);
  } catch {
    return false;
  }
};

let ok = 0, skip = 0, bad = 0, bytes = 0, denied = 0;
const t0 = Date.now();
for (const a of plan) {
  const dir = join(base, a.sourceId);
  if (intact(dir)) { skip++; continue; }
  if (failed[a.sourceId] && !rest.includes('--retry-failed')) { bad++; continue; }
  if (ok >= limit) break;
  mkdirSync(dir, { recursive: true });
  try {
    const m = await FETCH[source](a.sourceId, dir);
    writeFileSync(join(dir, 'meta.json'), JSON.stringify({ source, sourceId: a.sourceId, downloaded: new Date().toISOString(), ...m }, null, 1));
    bytes += m.files.reduce((s, f) => s + f.bytes, 0);
    delete failed[a.sourceId];
    ok++;
    denied = 0;
  } catch (e) {
    const msg = String(e.message ?? e);
    console.log(`FAIL ${a.sourceId}: ${msg}`);
    bad++;
    if (/^40[13] /.test(msg)) {
      // not the asset's fault: stop knocking instead of failing the whole list
      if (++denied >= 3) { console.log(`${source}: access denied three times in a row, stopping`); process.exit(2); }
      continue;
    }
    if (e.rateLimited) { console.log(`${source}: rate limit reached, stopping; run again later`); break; }
    failed[a.sourceId] = msg;
  }
  writeFileSync(LOG, JSON.stringify(failed, null, 1));
  if (ok && ok % 25 === 0) console.log(`${source}: ${ok} new, ${skip} cached, ${bad} failed, ${(bytes / 1e6).toFixed(0)} MB, ${Math.round((Date.now() - t0) / 1000)} s`);
}
console.log(`${source} done: ${ok} new, ${skip} cached, ${bad} failed of ${plan.length}, ${(bytes / 1e6).toFixed(0)} MB, ${Math.round((Date.now() - t0) / 1000)} s`);
