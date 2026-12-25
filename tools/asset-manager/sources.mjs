// Source adapters. Each returns normalised search hits and knows how to download one asset with
// its license, so `am fetch` can record source, author and license next to the file hashes.
import { join } from 'node:path';
import { download, politeFetch } from './lib/store.mjs';
import { zipPick } from './lib/zipPart.mjs';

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
    } else if (files.hdri) {
      const h = files.hdri[res]?.hdr ?? files.hdri['4k']?.hdr;
      out.push({ url: h.url, name: h.url.split('/').pop() });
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

/** Sketchfab: only downloadable models with CC0 or CC BY, and none its author has marked "NoAI" (an AI looks at everything that goes
 *  through this tool). Download needs the owner's token, which the environment injects as a network secret; it is never read or stored here. */
export const noAI = (m) => (m.tags ?? []).some((t) => /^no-?ai$/i.test(t.slug ?? t.name ?? t));
const sketchfab = {
  async search(q, { limit = 20, license = 'cc0,by' } = {}) {
    const lic = license.split(',').map((l) => `&license=${l}`).join('');
    const d = await json(`https://api.sketchfab.com/v3/search?type=models&downloadable=true&q=${encodeURIComponent(q)}${lic}&count=${Math.min(24, limit)}&sort_by=-likeCount`);
    return d.results.filter((m) => !noAI(m)).map((m) => ({ id: `sketchfab:${m.uid}`, title: m.name, author: m.user?.displayName ?? m.user?.username, kind: 'model', url: m.viewerUrl, license: m.license?.label, faces: m.faceCount, tags: (m.tags ?? []).map((t) => t.name).slice(0, 8) }));
  },
  async fetch(uid, dir) {
    const m = await json(`https://api.sketchfab.com/v3/models/${uid}`);
    const lic = m.license?.slug ?? m.license?.label ?? '';
    if (!/cc0|by$|by-4|cc-by$|attribution$/i.test(lic) || /nc|nd|sa/i.test(lic)) throw new Error(`license "${lic}" is not CC0/CC BY – not downloading`);
    if (noAI(m)) throw new Error('its author has marked it "NoAI" – not downloading');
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

/** 3dassets.dev: CC0 GLB library with a public, key-less API (https://3dassets.dev/skill.md).
 *  Rate limits are generous; politeFetch spaces requests anyway and never mirrors the catalogue:
 *  `pack/<slug>` fetches one pack (optionally `--only "word,word"` to take part of it).
 *  Every asset there is marked AI-generated; that flag is stored with the entry. */
const threedassets = {
  base: 'https://3dassets.dev/api/v1',
  async search(q, { limit = 20, pack } = {}) {
    if (pack) {
      const d = await json(`${this.base}/packs?q=${encodeURIComponent(q)}`);
      return d.data.slice(0, limit).map((p) => ({ id: `3dassets:pack/${p.slug}`, title: p.title, author: '3dassets.dev', kind: 'pack', url: p.url, license: p.licenseLabel, faces: p.totalTriangles, aiGenerated: p.aiGenerated }));
    }
    const d = await json(`${this.base}/assets?q=${encodeURIComponent(q)}&limit=${Math.min(50, limit)}`);
    return d.data.map((a) => ({ id: `3dassets:${a.slug}`, title: a.title, author: '3dassets.dev', kind: 'model', url: a.url, license: a.license?.name, faces: a.stats?.triangles, aiGenerated: a.aiGenerated }));
  },
  async fetch(id, dir, opt = {}) {
    const isPack = id.startsWith('pack/');
    const slug = isPack ? id.slice(5) : id;
    const d = (await json(`${this.base}/${isPack ? 'packs' : 'assets'}/${slug}`)).data;
    let assets = isPack ? d.assets : [d];
    if (opt.only) {
      const words = String(opt.only).toLowerCase().split(',').map((w) => w.trim()).filter(Boolean);
      assets = assets.filter((a) => words.some((w) => a.title.toLowerCase().includes(w) || a.slug.includes(w)));
    }
    const bad = assets.filter((a) => a.license?.slug !== 'cc0-1.0');
    if (bad.length) throw new Error(`not CC0: ${bad.map((a) => a.slug).join(', ')}`);
    const files = [];
    const items = [];
    for (const a of assets) {
      const name = `${a.slug}.glb`;
      files.push({ name, ...(await download(a.cdnUrl, join(dir, name))) });
      items.push({ slug: a.slug, title: a.title, file: name, triangles: a.stats?.triangles, sizeMeters: a.stats?.sizeMeters, animations: a.stats?.animations ?? [], aiGenerated: !!a.aiGenerated, url: a.url });
    }
    return {
      title: d.title,
      author: '3dassets.dev contributors',
      url: d.url,
      files,
      license: 'CC0-1.0',
      licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      attribution: null,
      aiGenerated: assets.some((a) => a.aiGenerated),
      extra: { items },
    };
  },
};

/** mint.gg free models: CC0 per the page's JSON-LD; generated with Mint Modeler (AI). The license is
 *  read from the page itself and the download refused if it is not CC0. */
const mint = {
  async fetch(slug, dir) {
    const page = `https://mint.gg/free-3d-models/${slug}`;
    const r = await politeFetch(page);
    if (!r.ok) throw new Error(`${r.status} for ${page}`);
    const html = await r.text();
    const ld = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].flatMap((m) => {
      try {
        const j = JSON.parse(m[1]);
        return j['@graph'] ?? [j];
      } catch {
        return [];
      }
    });
    const model = ld.find((x) => x['@type'] === '3DModel');
    if (!model) throw new Error('no 3DModel metadata on the page');
    if (!/publicdomain\/zero/.test(String(model.license))) throw new Error(`license ${model.license} is not CC0`);
    const name = `${slug}.glb`;
    const f = await download(model.contentUrl, join(dir, name));
    return {
      title: model.name,
      author: 'Mint (mint.gg)',
      url: page,
      files: [{ name, ...f }],
      license: 'CC0-1.0',
      licenseUrl: model.license,
      attribution: null,
      aiGenerated: /generated with Mint Modeler/i.test(html),
      extra: { description: model.description, genre: model.genre ?? null },
    };
  },
};

/** itch.io free / name-your-own-price uploads through the public "No thanks, just take me to the
 *  downloads" flow (no account, no payment). The license must be passed by the person who read the
 *  page (--license, --license-url), and only the uploads matching --upload are taken. */
const itch = {
  async fetch(id, dir, opt = {}) {
    const [user, game] = id.split('/');
    const page = `https://${user}.itch.io/${game}`;
    const jar = new Map();
    const keep = (r) => {
      for (const c of r.headers.getSetCookie?.() ?? []) {
        const [kv] = c.split(';');
        const i = kv.indexOf('=');
        jar.set(kv.slice(0, i), kv.slice(i + 1));
      }
      return r;
    };
    const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const html = await keep(await politeFetch(page, {}, 1500)).text();
    const csrf = html.match(/name="csrf_token" value="([^"]+)"/)?.[1];
    if (!csrf) throw new Error('no csrf token on the itch page');
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? game;
    const form = (o) => new URLSearchParams(o).toString();
    const post = async (url, body) => keep(await politeFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie(), 'X-Requested-With': 'XMLHttpRequest' }, body: form(body) }, 1500));
    const du = await (await post(`${page}/download_url`, { csrf_token: csrf })).json();
    if (!du.url) throw new Error(`no download page: ${JSON.stringify(du).slice(0, 200)}`);
    const dpage = await (await keep(await politeFetch(du.url, { headers: { Cookie: cookie() } }, 1500))).text();
    // the key carries '/', '+' and '='; the download page also issues its own csrf token
    const key = encodeURIComponent(decodeURIComponent(du.url.split('/download/')[1]?.split(/[?#]/)[0] ?? ''));
    const csrf2 = dpage.match(/name="csrf_token" value="([^"]+)"/)?.[1] ?? csrf;
    const uploads = [...dpage.matchAll(/data-upload_id="(\d+)"[\s\S]*?<strong[^>]*\btitle="([^"]+)"/g)].map((m) => ({ id: m[1], name: m[2] }));
    const want = opt.upload ? String(opt.upload).toLowerCase().split(',') : null;
    const take = uploads.filter((u) => !want || want.some((w) => u.name.toLowerCase().includes(w.trim())));
    if (!take.length) throw new Error(`no matching upload; offered: ${uploads.map((u) => u.name).join(', ')}`);
    const files = [];
    for (const u of take) {
      const j = await (await post(`${page}/file/${u.id}?source=game_download&key=${key}`, { csrf_token: csrf2 })).json();
      if (!j.url) throw new Error(`no file url for ${u.name}: ${JSON.stringify(j).slice(0, 300)}`);
      files.push({ name: u.name, ...(await download(j.url, join(dir, u.name))) });
    }
    return { title: title.replace(/&amp;/g, '&'), author: opt.author ?? user, url: page, files, extra: { uploadsOffered: uploads.map((u) => u.name) } };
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

/** OpenGameArt: every page states its own licences, which are read from it. Only CC0 pages are taken;
 *  the author's wish for a credit is kept although CC0 asks for none. */
const text = (h) => h.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const oga = {
  async search(q, { type = 'audio', limit = 24 } = {}) {
    const kind = { audio: 13, texture: 14, model: 10 }[type] ?? 13;
    const r = await politeFetch(`https://opengameart.org/art-search-advanced?keys=${encodeURIComponent(q)}&field_art_type_tid%5B%5D=${kind}&field_art_licenses_tid%5B%5D=4&sort_by=count&sort_order=DESC&items_per_page=${limit}`);
    const seen = new Map([...(await r.text()).matchAll(/<a href="\/content\/([^"]+)">([^<]+)/g)].map((m) => [m[1], text(m[2])]));
    return [...seen].map(([slug, title]) => ({ id: `oga:${slug}`, title, kind: type, url: `https://opengameart.org/content/${slug}`, license: 'CC0-1.0' }));
  },
  async fetch(slug, dir, opt = {}) {
    const page = `https://opengameart.org/content/${slug}`;
    const r = await politeFetch(page);
    if (!r.ok) throw new Error(`${r.status} for ${page}`);
    const h = await r.text(), field = (n) => text(h.match(new RegExp(`field-name-${n}\\b[\\s\\S]*?<div class="field-items">([\\s\\S]*?)</div></div></div>`))?.[1] ?? '');
    const licences = [...new Set([...h.matchAll(/license-name.>([^<]+)/g)].map((m) => m[1].trim()))];
    if (licences.length !== 1 || licences[0] !== 'CC0') throw new Error(`${page}: licence is ${licences.join(', ') || 'not stated'}, only pages under CC0 alone are taken`);
    const links = [...new Set([...h.matchAll(/href="(https:\/\/opengameart\.org\/sites\/default\/files\/[^"]+\.(?:zip|7z|ogg|wav|mp3|flac))"/g)].map((m) => m[1]))].filter((u) => !/audio_preview|preview\.|_prev[._]/.test(u) && (!opt.only || opt.only.split(',').some((o) => u.includes(o))));
    if (!links.length) throw new Error(`${page}: no files found`);
    const files = [];
    for (const u of links) {
      const name = decodeURIComponent(u.split('/').pop()).replace(/[^\w.-]+/g, '_');
      // of a very large pack only the recordings in use
      if (opt.pick && name.endsWith('.zip')) files.push(...(await zipPick(u, new RegExp(opt.pick, 'i'), join(dir, 'unpacked', name.slice(0, -4)))));
      else files.push({ name, ...(await download(u, join(dir, name))) });
    }
    return { title: text(h.match(/<title>([^|<]+)/)?.[1] ?? slug), author: field('author-submitter').replace(/\s*\(Submitted by.*$/, '') || null, url: page, license: 'CC0-1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', attribution: field('field-art-attribution').replace(/^Attribution Instructions:\s*/, '') || null, files, extra: { submitter: h.match(/\/users\/([\w.-]+)"[^>]*>/)?.[1] } };
  },
};

export const SOURCES = { polyhaven, ambientcg, sketchfab, '3dassets': threedassets, mint, itch, url, oga };
