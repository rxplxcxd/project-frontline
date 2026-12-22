import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ISLAND_LIBRARY } from '../../packages/game-core/src/maps/data/islandLibrary.js';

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

// The external model library has its own, larger register (written by tools/asset-manager/registry.mjs).
interface LibEntry extends Entry {
  url: string;
  triangles: number;
  colliders: number;
  loadTest: string;
  status: 'accepted' | 'integrated';
  usedIn: Record<string, number>;
  sourceSha256: string;
  aiGenerated: boolean;
}
const registry = JSON.parse(readFileSync(join(ROOT, 'content/assets/ASSET_REGISTRY.json'), 'utf8')) as { totals: { accepted: number; integrated: number }; assets: LibEntry[]; rejected: { id: string; reason: string }[] };

describe('asset manifest', () => {
  const byPath = new Map<string, Entry>([...manifest.assets, ...registry.assets].map((a) => [a.path, a]));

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

describe('asset registry', () => {
  it('knows origin, licence and terms of every library model', () => {
    const credits = new Set((JSON.parse(readFileSync(join(ROOT, 'apps/game-client/src/content/libCredits.json'), 'utf8')) as [string, string, string][]).map((c) => c[2]));
    for (const e of registry.assets) {
      expect(e.license, e.id).toMatch(/^(CC0-1\.0|CC-BY-4\.0)$/);
      expect(e.url, e.id).toMatch(/^https:\/\//);
      expect(e.author, e.id).toBeTruthy();
      expect(e.sourceSha256, e.id).toMatch(/^[0-9a-f]{64}$/);
      expect(e.loadTest, e.id).toBe('ok');
      if (e.license === 'CC-BY-4.0') {
        expect(e.attribution, e.id).toBeTruthy();
        expect(credits.has(e.url), `${e.id} missing from the in-game credits`).toBe(true);
      }
    }
  });

  it('counts every model once', () => {
    expect(new Set(registry.assets.map((e) => e.id)).size).toBe(registry.assets.length);
    expect(new Set(registry.assets.map((e) => e.sha256)).size).toBe(registry.assets.length);
    expect(new Set(registry.assets.map((e) => e.sourceSha256)).size).toBe(registry.assets.length);
    expect(registry.totals.accepted).toBe(registry.assets.length);
    expect(registry.totals.integrated).toBe(registry.assets.filter((e) => Object.keys(e.usedIn).length > 0).length);
    for (const r of registry.rejected) expect(r.reason, r.id).toBeTruthy();
  });

  it('places only registered models on the island, under their current file hash', () => {
    const byId = new Map(registry.assets.map((e) => [e.id, e]));
    ISLAND_LIBRARY.ids.forEach((id, i) => {
      expect(byId.get(id), id).toBeDefined();
      expect(byId.get(id)!.sha256.startsWith(ISLAND_LIBRARY.sha[i]!), `${id}: run tools/world/furnish.ts again`).toBe(true);
      expect(byId.get(id)!.usedIn[ISLAND_LIBRARY.map], id).toBeGreaterThan(0);
    });
  });

  it('points only at library files that exist', () => {
    for (const e of registry.assets) expect(existsSync(join(ROOT, e.path)), e.path).toBe(true);
  });
});
