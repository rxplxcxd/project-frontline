// The asset library database (content/asset-library.json) and the local download cache.
// The database lists every candidate we looked at, including rejected ones, so the reasoning
// survives; the cache (.asset-cache/, gitignored) holds the raw downloads.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
export const CACHE = join(ROOT, '.asset-cache');
export const DB_PATH = join(ROOT, 'content/asset-library.json');
/** A plain client name: requests to other services carry no project or owner details. */
export const UA = 'game-asset-manager/0.1';

export const STATUSES = ['candidate', 'downloaded', 'accepted', 'integrated', 'deferred', 'rejected'];

export function loadDb() {
  if (!existsSync(DB_PATH)) return { version: 1, policy: 'content/ASSET_LICENSES.md', entries: [] };
  return JSON.parse(readFileSync(DB_PATH, 'utf8'));
}

export function saveDb(db) {
  db.entries.sort((a, b) => a.id.localeCompare(b.id));
  db.updated = new Date().toISOString().slice(0, 10);
  writeFileSync(DB_PATH, JSON.stringify(db, null, 1) + '\n');
}

export function upsert(db, entry) {
  const i = db.entries.findIndex((e) => e.id === entry.id);
  if (i >= 0) db.entries[i] = { ...db.entries[i], ...entry };
  else db.entries.push(entry);
  return db.entries.find((e) => e.id === entry.id);
}

export function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

export function sha256File(p) {
  return sha256(readFileSync(p));
}

export function cacheDir(id) {
  const d = join(CACHE, id.replace(/[:/\\]/g, '__'));
  mkdirSync(d, { recursive: true });
  return d;
}

export function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

export const rel = (p) => relative(ROOT, p).split('\\').join('/');

/** Returns ids of other entries that already hold a file with one of these hashes. */
export function duplicatesOf(db, id, hashes) {
  const set = new Set(hashes);
  return db.entries.filter((e) => e.id !== id && (e.files ?? []).some((f) => set.has(f.sha256))).map((e) => e.id);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastCall = 0;

/** fetch with a generic user agent, a small gap between calls and retries on 429/5xx. */
export async function politeFetch(url, opts = {}, gapMs = 350) {
  let limited = 0;
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = lastCall + gapMs - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    const r = await fetch(url, { ...opts, headers: { 'User-Agent': UA, ...(opts.headers ?? {}) } });
    if (r.status === 429 || r.status >= 500) {
      if (r.status === 429) limited++;
      const ra = Number(r.headers.get('retry-after')) || (r.status === 429 ? 15 * 2 ** attempt : 2 ** attempt * 2);
      await sleep(ra * 1000);
      continue;
    }
    return r;
  }
  const e = new Error(`gave up on ${url}`);
  e.rateLimited = limited === 4;
  throw e;
}

export async function download(url, dest, opts = {}) {
  // a large file that was fetched beforehand (with resuming, say) is taken if it is as long as the one on the server
  if (existsSync(dest)) {
    const h = await politeFetch(url, { ...opts, method: 'HEAD' }), size = Number(h.headers.get('content-length'));
    if (h.ok && size && size === statSync(dest).size) return { bytes: size, sha256: sha256(readFileSync(dest)) };
  }
  const r = await politeFetch(url, opts);
  if (!r.ok) throw new Error(`${r.status} ${r.statusText} for ${url}`);
  const buf = Buffer.from(await r.arrayBuffer());
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, buf);
  return { bytes: buf.length, sha256: sha256(buf) };
}
