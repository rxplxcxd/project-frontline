#!/usr/bin/env node
// Recomputes sha256 and size of every asset-manifest entry whose file changed (e.g. after a
// Blender generator re-run). Prints what changed; never adds or removes entries.
//   node tools/manifest-sync.mjs [--check]
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const file = join(root, 'content/asset-manifest.json');
const manifest = JSON.parse(readFileSync(file, 'utf8'));
const list = Array.isArray(manifest) ? manifest : manifest.assets;
const check = process.argv.includes('--check');
let changed = 0;
for (const a of list) {
  const p = join(root, a.path);
  if (!existsSync(p)) {
    console.log(`MISSING ${a.path}`);
    continue;
  }
  const buf = readFileSync(p);
  const sha = createHash('sha256').update(buf).digest('hex');
  if (sha !== a.sha256 || buf.length !== a.bytes) {
    console.log(`${check ? 'STALE  ' : 'UPDATE '} ${a.path}  ${a.bytes} -> ${buf.length} bytes`);
    a.sha256 = sha;
    a.bytes = buf.length;
    changed++;
  }
}
if (!check && changed) writeFileSync(file, JSON.stringify(manifest, null, 1) + '\n');
console.log(`${changed} entr${changed === 1 ? 'y' : 'ies'} ${check ? 'stale' : 'updated'}`);
process.exit(check && changed ? 1 : 0);
