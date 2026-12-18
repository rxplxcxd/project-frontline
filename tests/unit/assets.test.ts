import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// The asset license database must cover every shipped model and texture, byte for byte
// (ASSET_PIPELINE.md: "Add to asset-manifest.json in the same commit as the file").
const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const ASSETS = join(ROOT, 'apps/game-client/public/assets');

interface Entry {
  id: string;
  path: string;
  license: string;
  author: string;
  sha256?: string;
  bytes?: number;
  origin: string;
  source?: string | string[];
  attribution?: string;
}
const manifest = JSON.parse(readFileSync(join(ROOT, 'content/asset-manifest.json'), 'utf8')) as { assets: Entry[] };

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe('asset manifest', () => {
  const byPath = new Map(manifest.assets.map((a) => [a.path, a]));

  it('lists every shipped model and texture with its current hash and size', () => {
    const files = walk(ASSETS).filter((p) => /\.(glb|gltf|bin|jpe?g|png|webp|ktx2)$/i.test(p));
    expect(files.filter((p) => p.endsWith('.glb')).length).toBeGreaterThan(0);
    expect(files.filter((p) => /\.(jpe?g|png)$/i.test(p)).length).toBeGreaterThan(0);
    for (const abs of files) {
      const rel = relative(ROOT, abs).split('\\').join('/');
      const e = byPath.get(rel);
      expect(e, `${rel} missing from content/asset-manifest.json`).toBeDefined();
      const buf = readFileSync(abs);
      expect(e!.sha256, `${rel} sha256`).toBe(createHash('sha256').update(buf).digest('hex'));
      expect(e!.bytes, `${rel} bytes`).toBe(buf.length);
    }
  });

  it('points only at files that exist', () => {
    for (const e of manifest.assets) {
      if (!e.path.startsWith('apps/')) continue;
      expect(existsSync(join(ROOT, e.path)), e.path).toBe(true);
    }
  });

  it('records source and license for every third-party asset', () => {
    for (const e of manifest.assets.filter((a) => a.origin.startsWith('third-party'))) {
      expect(e.source, e.id).toBeTruthy();
      expect(e.license, e.id).toMatch(/CC0|CC-BY/);
      expect(e.attribution, e.id).toBeTruthy();
    }
  });
});
