// Source adapters. Each returns normalised search hits and knows how to download one asset with
// its license, so `am fetch` can record source, author and license next to the file hashes.
import { join } from 'node:path';
import { download, politeFetch } from './lib/store.mjs';

const json = async (url, opts) => {
  const r = await politeFetch(url, opts);
  if (!r.ok) throw new Error(`${r.status} for ${url}`);
  return r.json();
};

/** Poly Haven: all assets CC0 (https://polyhaven.com/license). API: https://api.polyhaven.com */
const polyhaven = {
  license: { license: 'CC0-1.0', licenseUrl: 'https://polyhaven.com/license' },
  async search(q, { type = 'textures', limit = 20 } = {}) {
    const all = await json(`https://api.polyhaven.com/assets?type=${type}`);
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return Object.entries(all)
      .filter(([id, a]) => words.every((w) => id.includes(w) || a.name.toLowerCase().includes(w) || (a.categories ?? []).some((c) => c.includes(w)) || (a.tags ?? []).some((t) => t.includes(w))))
      .sort((a, b) => (b[1].download_count ?? 0) - (a[1].download_count ?? 0))
      .slice(0, limit)
      .map(([id, a]) => ({ id: `polyhaven:${id}`, title: a.name, author: Object.keys(a.authors ?? {}).join(', '), kind: type === 'models' ? 'model' : type === 'hdris' ? 'hdri' : 'texture', url: `https://polyhaven.com/a/${id}`, tags: [...(a.categories ?? []), ...(a.tags ?? [])].slice(0, 8) }));
  },
  async fetch(id, dir, { res = '1k' } = {}) {
    const info = await json(`https://api.polyhaven.com/info/${id}`);
    const files = await json(`https://api.polyhaven.com/files/${id}`);
    const out = [];
    if (files.gltf) {
      const g = files.gltf[res]?.gltf ?? files.gltf['1k']?.gltf;
      out.push({ url: g.url, name: g.url.split('/').pop() });
      for (const [p, inc] of Object.entries(g.include ?? {})) out.push({ url: inc.url, name: p });
    } else {
      // textures: albedo, GL normal, AO/rough/metal packed (arm), displacement for height
      const pick = { Diffuse: 'albedo', nor_gl: 'normal', arm: 'arm', Rough: 'rough', AO: 'ao' };
      for (const [k, role] of Object.entries(pick)) {
        const f = files[k]?.[res]?.jpg ?? files[k]?.[res]?.png;
        if (f) out.push({ url: f.url, name: `${role}.${f.url.split('.').pop()}` });
      }
    }
    const got = [];
    for (const f of out) got.push({ name: f.name, ...(await download(f.url, join(dir, f.name))) });
    return { title: info.name, author: Object.keys(info.authors ?? {}).join(', '), url: `https://polyhaven.com/a/${id}`, files: got, extra: { dimensionsMm: info.dimensions ?? null, category: (info.categories ?? []).join(', ') }, ...this.license };
  },
};

/** ambientCG: all assets CC0 (https://docs.ambientcg.com/license/). API v2. */
const ambientcg = {
  license: { license: 'CC0-1.0', licenseUrl: 'https://docs.ambientcg.com/license/' },
  async search(q, { limit = 20, type = 'Material' } = {}) {
    const d = await json(`https://ambientcg.com/api/v2/full_json?type=${type}&q=${encodeURIComponent(q)}&limit=${limit}&sort=Popular`);
    return d.foundAssets.map((a) => ({ id: `ambientcg:${a.assetId}`, title: a.displayName ?? a.assetId, author: 'ambientCG (Lennart Demes)', kind: 'texture', url: `https://ambientcg.com/view?id=${a.assetId}`, tags: (a.tags ?? []).slice(0, 8) }));
  },
  async fetch(id, dir, { res = '1K' } = {}) {
    const d = await json(`https://ambientcg.com/api/v2/full_json?id=${id}&include=downloadData`);
    const a = d.foundAssets[0];
    const dl = a.downloadFolders.default.downloadFiletypeCategories.zip.downloads.find((z) => z.attribute === `${res.toUpperCase()}-JPG`);
    const zip = join(dir, `${id}.zip`);
    const f = await download(dl.downloadLink ?? dl.fullDownloadPath, zip);
    return { title: a.displayName ?? id, author: 'ambientCG (Lennart Demes)', url: `https://ambientcg.com/view?id=${id}`, files: [{ name: `${id}.zip`, ...f }], ...this.license };
  },
};

/** Sketchfab: only downloadable models with CC0 or CC BY. Download needs the owner's token, which
 *  the environment injects as a network secret; it is never read or stored here. */
const sketchfab = {
  async search(q, { limit = 20, license = 'cc0,by' } = {}) {
    const lic = license.split(',').map((l) => `&license=${l}`).join('');
    const d = await json(`https://api.sketchfab.com/v3/search?type=models&downloadable=true&q=${encodeURIComponent(q)}${lic}&count=${Math.min(24, limit)}&sort_by=-likeCount`);
    return d.results.map((m) => ({ id: `sketchfab:${m.uid}`, title: m.name, author: m.user?.displayName ?? m.user?.username, kind: 'model', url: m.viewerUrl, license: m.license?.label, faces: m.faceCount, tags: (m.tags ?? []).map((t) => t.name).slice(0, 8) }));
  },
  async fetch(uid, dir) {
    const m = await json(`https://api.sketchfab.com/v3/models/${uid}`);
    const lic = m.license?.slug ?? m.license?.label ?? '';
    if (!/cc0|by$|by-4|cc-by$|attribution$/i.test(lic) || /nc|nd|sa/i.test(lic)) throw new Error(`license "${lic}" is not CC0/CC BY – not downloading`);
    const dl = await json(`https://api.sketchfab.com/v3/models/${uid}/download`);
    const g = dl.glb ?? dl.gltf;
    if (!g) throw new Error('no glb/gltf download offered');
    const name = dl.glb ? 'model.glb' : 'model.zip';
    const f = await download(g.url, join(dir, name));
    return {
      title: m.name,
      author: m.user?.displayName ?? m.user?.username,
      url: m.viewerUrl,
      files: [{ name, ...f }],
      license: /cc0/i.test(lic) ? 'CC0-1.0' : 'CC-BY-4.0',
      licenseUrl: m.license?.url ?? null,
      attribution: `"${m.name}" by ${m.user?.displayName ?? m.user?.username} (${m.viewerUrl}), ${m.license?.label}`,
    };
  },
};

/** 3DAssets.dev: CC0 GLB library with a public API (no key). Docs: https://3dassets.dev/skill.md */
const threedassets = {
  license: { license: 'CC0-1.0', licenseUrl: 'https://3dassets.dev/license' },
  base: 'https://3dassets.dev/api/v1',
  async search(q, { limit = 20 } = {}) {
    const d = await json(`${this.base}/assets?search=${encodeURIComponent(q)}&limit=${limit}`);
    const items = d.data ?? d.assets ?? d.items ?? d;
    return items.map((a) => ({ id: `3dassets:${a.slug ?? a.id}`, title: a.name ?? a.title, author: a.author ?? '3DAssets.dev', kind: 'model', url: a.url ?? `https://3dassets.dev/assets/${a.slug ?? a.id}`, tags: a.tags ?? [], aiGenerated: a.ai_generated ?? a.aiGenerated ?? null }));
  },
};

/** Direct file from a page whose license was read by a person (itch.io free uploads, mint.gg …).
 *  License fields come from the command line and are stored verbatim. */
const url = {
  async fetch(_id, dir, { url: u, name, ...meta }) {
    if (!u) throw new Error('--url is required for source "url"');
    const file = name ?? decodeURIComponent(new URL(u).pathname.split('/').pop() || 'download.bin');
    const f = await download(u, join(dir, file));
    return { files: [{ name: file, ...f }], ...meta };
  },
};

export const SOURCES = { polyhaven, ambientcg, sketchfab, '3dassets': threedassets, url };
