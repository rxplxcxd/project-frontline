/**
 * How much memory the menu takes, a map while it loads and while it is played, and the menu after it.
 *
 *   node tools/look/memory.mjs meridian_island --quality mobile-high --port 4175 [--app dir] [--size 932x430]
 *     [--dpr 1] [--start blackwater] [--rounds 2] [--walk "x,z x,z …"] [--json file] [--list 25] [--profile]
 *
 * Counted are: textures, buffers and render targets of the graphics card (every WebGL call that asks for
 * memory is watched), JavaScript objects and typed arrays (from the browser), decoded sounds, and how much
 * the browser's process really held at its worst moment (Linux: VmHWM). Phones close a page that takes too
 * much; no phone tells a page how much that is, so the numbers are compared with targets written down in
 * documentation/TECHNICAL_ARCHITECTURE.md.
 *
 * --watch s prints a line every s seconds while the map loads: what the program holds (with what it has not
 * cleaned up yet) next to what the process takes, and what the loading screen says.
 * --heap n gives the program n MB at most (phones have less than this machine: the clean-up runs earlier).
 * --list n names the n largest textures. --profile says what the program was doing while the process grew
 * (build with `vite build --minify false` first, or the names are single letters).
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startPreview } from '../../tests/browser/preview.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const [map, ...rest] = process.argv.slice(2);
const opt = (n, d) => { const i = rest.indexOf('--' + n); return i < 0 ? d : rest[i + 1]; };
const [W, H] = opt('size', '932x430').split('x').map(Number);
const start = opt('start', 'blackwater'), rounds = +opt('rounds', 1), quality = opt('quality', 'mobile-high');
const MB = 1 / 1048576, f = (n) => String(Math.round(n * MB)).padStart(5);

/** Runs in the page before anything else: keeps the books on what the graphics card is asked for. */
function books() {
  const M = (window.__mem = { tex: 0, buf: 0, target: 0, audio: 0, peak: 0, texs: 0, bufs: 0, big: new Map() });
  const size = new WeakMap(), kind = new WeakMap();
  M.size = (o) => size.get(o) ?? 0;
  const put = (o, k, n, label) => {
    if (!o) return;
    const was = size.get(o) ?? 0;
    M[k] += n - was;
    if (!was && n) k === 'tex' ? M.texs++ : k === 'buf' ? M.bufs++ : 0;
    size.set(o, n);
    kind.set(o, k);
    if (label) o.__label = label;
    M.peak = Math.max(M.peak, M.tex + M.buf + M.target);
  };
  const drop = (o) => {
    if (!o || !size.has(o)) return;
    const k = kind.get(o);
    M[k] -= size.get(o);
    k === 'tex' ? M.texs-- : k === 'buf' ? M.bufs-- : 0;
    size.delete(o);
  };
  const P = WebGL2RenderingContext.prototype, G = WebGL2RenderingContext;
  // ASTC 4x4, BC7, BC5: 16 bytes for 16 texels
  const bpp = (f) => ({ 0x93b0: 1, 0x93d0: 1, 0x8e8c: 1, 0x8e8d: 1, 0x8dbd: 1, [G.RGBA8]: 4, [G.SRGB8_ALPHA8]: 4, [G.RGBA]: 4, [G.RGB]: 4, [G.RGB8]: 4, [G.R8]: 1, [G.RED]: 1, [G.LUMINANCE]: 1, [G.RG8]: 2, [G.RG]: 2, [G.RGBA16F]: 8, [G.RGBA32F]: 16, [G.R16F]: 2, [G.R32F]: 4, [G.RG16F]: 4, [G.RG32F]: 8, [G.RGB16F]: 8, [G.RGB32F]: 16, [G.R11F_G11F_B10F]: 4, [G.RGB9_E5]: 4, [G.RGB10_A2]: 4, [G.DEPTH_COMPONENT16]: 2, [G.DEPTH_COMPONENT24]: 4, [G.DEPTH_COMPONENT32F]: 4, [G.DEPTH24_STENCIL8]: 4, [G.DEPTH32F_STENCIL8]: 8, [G.DEPTH_COMPONENT]: 4, [G.DEPTH_STENCIL]: 4, [G.STENCIL_INDEX8]: 1 }[f] ?? 4);
  const bound = new Map();
  let unit = 0;
  const wrap = (n, g) => { const o = P[n]; P[n] = function (...a) { const r = o.apply(this, a); g.call(this, a, r); return r; }; };
  wrap('activeTexture', (a) => (unit = a[0]));
  wrap('bindTexture', (a) => bound.set(unit + ':' + a[0], a[1]));
  const face = (t) => (t >= G.TEXTURE_CUBE_MAP_POSITIVE_X && t <= G.TEXTURE_CUBE_MAP_NEGATIVE_Z ? G.TEXTURE_CUBE_MAP : t);
  const tex = (t) => bound.get(unit + ':' + face(t));
  const levels = new WeakMap();
  const level = (t, lvl, w, h, d, fmt) => {
    const o = tex(t);
    if (!o) return;
    const l = levels.get(o) ?? new Map();
    levels.set(o, l);
    l.set((face(t) !== t ? t : 0) + ':' + lvl, w * h * d * bpp(fmt));
    let n = 0;
    for (const v of l.values()) n += v;
    put(o, 'tex', n, `${w}x${h}${d > 1 ? 'x' + d : ''}`);
  };
  wrap('texImage2D', (a) => {
    if (a.length >= 9) level(a[0], a[1], a[3], a[4], 1, a[2]);
    else { const s = a[a.length - 1]; if (s) level(a[0], a[1], s.videoWidth ?? s.naturalWidth ?? s.width, s.videoHeight ?? s.naturalHeight ?? s.height, 1, a[2]); }
  });
  wrap('texImage3D', (a) => level(a[0], a[1], a[3], a[4], a[5], a[2]));
  const storage = (t, n, fmt, w, h, d) => {
    const o = tex(t);
    let b = 0;
    for (let i = 0; i < n; i++) b += Math.max(1, w >> i) * Math.max(1, h >> i) * (t === G.TEXTURE_3D ? Math.max(1, d >> i) : d) * bpp(fmt);
    put(o, 'tex', b * (t === G.TEXTURE_CUBE_MAP ? 6 : 1), `${w}x${h}${d > 1 ? 'x' + d : ''}`);
  };
  wrap('texStorage2D', (a) => storage(a[0], a[1], a[2], a[3], a[4], 1));
  wrap('texStorage3D', (a) => storage(a[0], a[1], a[2], a[3], a[4], a[5]));
  wrap('generateMipmap', (a) => { const o = tex(a[0]), l = o && levels.get(o); if (l && !l.mip) { l.mip = true; put(o, 'tex', (size.get(o) ?? 0) * 4 / 3); } });
  wrap('deleteTexture', (a) => drop(a[0]));
  const buffers = new Map();
  let vao = null;
  const own = new WeakMap();
  wrap('bindVertexArray', (a) => (vao = a[0]));
  wrap('bindBuffer', (a) => (a[0] === G.ELEMENT_ARRAY_BUFFER && vao ? own.set(vao, a[1]) : buffers.set(a[0], a[1])));
  wrap('bufferData', (a) => put(a[0] === G.ELEMENT_ARRAY_BUFFER && vao ? own.get(vao) : buffers.get(a[0]), 'buf', typeof a[1] === 'number' ? a[1] : a[1]?.byteLength ?? 0));
  wrap('deleteBuffer', (a) => drop(a[0]));
  let rb = null;
  wrap('bindRenderbuffer', (a) => (rb = a[1]));
  wrap('renderbufferStorage', (a) => put(rb, 'target', a[2] * a[3] * bpp(a[1])));
  wrap('renderbufferStorageMultisample', (a) => put(rb, 'target', a[3] * a[4] * bpp(a[2]) * Math.max(1, a[1])));
  wrap('deleteRenderbuffer', (a) => drop(a[0]));
  const dec = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = function (...a) {
    const p = dec.apply(this, a);
    return p.then((b) => ((M.audio += b.length * b.numberOfChannels * 4), b));
  };
}

const pv = await startPreview(+opt('port', 4175), opt('app'));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...(opt('heap') ? [`--js-flags=--max-old-space-size=${opt('heap')}`] : [])] });
const report = [];
let lost = false;
try {
  // a phone has no mouse to catch: in a hidden browser a caught mouse reports movements without end, and a million of them wait to be cleaned up
  const phone = quality.startsWith('mobile');
  const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +opt('dpr', 1), hasTouch: phone, isMobile: phone })).newPage();
  if (!phone) await page.addInitScript(() => { Element.prototype.requestPointerLock = () => Promise.reject(new Error('no mouse here')); });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  page.on('crash', () => { lost = true; console.log('THE PAGE CRASHED'); });
  page.on('console', (m) => /error|warning/.test(m.type()) && !/favicon|GPU stall/.test(m.text()) && console.log('console:', m.text().slice(0, 240)));
  await page.addInitScript(books);
  await page.addInitScript(([start, quality]) => {
    if (!localStorage.getItem('frontline.settings.v1')) localStorage.setItem('frontline.settings.v1', JSON.stringify({ map: start, quality, adaptive: false }));
    localStorage.setItem('frontline.profile.v2', JSON.stringify({ name: 'Look', tutorialDone: true }));
  }, [start, quality]);
  const cdp = await page.context().newCDPSession(page);
  /** The processes of this browser: the page and the software graphics card, with what each holds (bytes). Browsers of others may run beside it. */
  const procs = () => {
    const all = new Map();
    for (const d of readdirSync('/proc')) {
      if (!/^\d+$/.test(d)) continue;
      try { all.set(+d, readFileSync(`/proc/${d}/status`, 'utf8')); } catch { /* gone */ }
    }
    const up = (p) => +(/PPid:\s+(\d+)/.exec(all.get(p) ?? '')?.[1] ?? 0);
    const mine = (p) => { for (let i = p, n = 0; i > 1 && n < 20; i = up(i), n++) if (i === process.pid) return true; return false; };
    const none = { now: 0, worst: 0, own: 0, shared: 0 }, out = { page: none, gpu: none };
    for (const [p, st] of all) {
      if (!mine(p)) continue;
      try {
        const cmd = readFileSync(`/proc/${p}/cmdline`, 'utf8');
        const k = cmd.includes('--type=renderer') ? 'page' : cmd.includes('--type=gpu-process') ? 'gpu' : null;
        if (!k) continue;
        const n = (x) => +(st.match(new RegExp(`${x}:\\s+(\\d+)`))?.[1] ?? 0) * 1024;
        if (n('VmHWM') > out[k].worst) out[k] = { now: n('VmRSS'), worst: n('VmHWM'), own: n('RssAnon'), shared: n('RssShmem') };
      } catch { /* gone */ }
    }
    return out;
  };
  const note = async (name, gc = true) => {
    if (gc) await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
    const h = await cdp.send('Runtime.getHeapUsage');
    const g = await page.evaluate(() => { const { tex, buf, target, audio, peak, texs, bufs } = window.__mem, r = { tex, buf, target, audio, peak, texs, bufs }; window.__mem.peak = tex + buf + target; return r; });
    const p = procs();
    const row = { name, objects: h.usedSize, arrays: h.backingStorageSize ?? 0, ...g, page: p.page.now, pagePeak: p.page.worst, gpu: p.gpu.now, gpuPeak: p.gpu.worst };
    report.push(row);
    console.log(`${name.padEnd(30)} JS ${f(row.objects)} + arrays ${f(row.arrays)} | textures ${f(row.tex)} (${row.texs}) buffers ${f(row.buf)} (${row.bufs}) targets ${f(row.target)} peak ${f(row.peak)} | sound ${f(row.audio)} | process ${f(row.page)} worst ${f(row.pagePeak)}`);
  };
  /** The largest textures by what they take on the graphics card (mip levels counted in). */
  const list = async (n) => {
    const all = await page.evaluate(() => {
      const e = window.__frontline.stage.scene.getEngine(), out = new Map();
      for (const t of e.getLoadedTexturesCache()) {
        const mb = window.__mem.size(t._hardwareTexture?.underlyingResource) / 1048576;
        const name = (t.label || t.url || t._tempName || 'unnamed').replace(/^.*\/assets\//, '').slice(0, 90), k = `${name} ${t.width}x${t.height}${t.depth > 1 ? 'x' + t.depth : ''}${t.isCube ? ' cube' : ''} f${t.format} t${t.type}`;
        const o = out.get(k) ?? [0, 0];
        out.set(k, [o[0] + mb, o[1] + 1]);
      }
      return [...out].map(([k, [mb, n]]) => [mb, n, k]).sort((a, b) => b[0] - a[0]);
    });
    console.log(`  ${all.length} kinds of textures, ${all.reduce((n, x) => n + x[0], 0).toFixed(0)} MB; the largest:`);
    for (const [mb, k, name] of all.slice(0, n)) console.log(`  ${mb.toFixed(1).padStart(7)}  ${k > 1 ? k + 'x ' : ''}${name}`);
  };
  /** What the program did while the process grew. */
  let samples = null, timer = null, began = 0;
  const watch = async () => {
    samples = [];
    timer = setInterval(() => samples.push([Date.now(), procs().page.now]), 40);
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 5000 });
    await cdp.send('Profiler.start');
    began = Date.now();
  };
  const explain = async () => {
    const { profile } = await cdp.send('Profiler.stop');
    clearInterval(timer);
    const node = new Map(profile.nodes.map((n) => [n.id, n])), up = new Map();
    for (const n of profile.nodes) for (const c of n.children ?? []) up.set(c, n.id);
    const path = (id) => { const p = []; for (let i = id; i !== undefined; i = up.get(i)) { const c = node.get(i).callFrame; p.unshift(c.functionName || (c.url ? `(${c.url.split('/').pop()}:${c.lineNumber})` : '(…)')); } return p.filter((x) => !/^\((root|program|idle|garbage)/.test(x)); };
    let at = 0, i = 0, last = samples[0]?.[1] ?? 0, peak = last;
    const slots = new Map();
    for (const [t, rss] of samples) {
      const until = (t - began) * 1000, seen = new Map();
      for (; i < profile.samples.length && at + profile.timeDeltas[i] <= until; i++) { at += profile.timeDeltas[i]; const s = profile.samples[i]; seen.set(s, (seen.get(s) ?? 0) + 1); }
      const top = [...seen].sort((a, b) => b[1] - a[1])[0], where = top ? path(top[0]).slice(-5).join(' > ') : '(between)';
      const sec = Math.floor((t - began) / 500) / 2, slot = slots.get(sec) ?? { rss: 0, grew: 0, by: new Map() };
      slot.rss = Math.max(slot.rss, rss);
      slot.grew += rss - last;
      slot.by.set(where, (slot.by.get(where) ?? 0) + Math.max(0, rss - last) + 1);
      slots.set(sec, slot);
      last = rss;
      peak = Math.max(peak, rss);
    }
    console.log(`  growth of the page's process, half a second per line (peak ${f(peak).trim()} MB):`);
    for (const [sec, s] of slots) if (Math.abs(s.grew) > 12 * 1048576) console.log(`  ${String(sec).padStart(6)} s ${f(s.rss)} ${(s.grew > 0 ? '+' : '') + Math.round(s.grew * MB)}  ${[...s.by].sort((a, b) => b[1] - a[1])[0][0].slice(-230)}`);
  };
  /** Lines while a map loads. */
  const lines = (every) => {
    let on = true;
    const t0 = Date.now();
    const run = (async () => {
      while (on) {
        await new Promise((r) => setTimeout(r, every * 1000));
        if (!on) break;
        const h = await cdp.send('Runtime.getHeapUsage').catch(() => null);
        if (!h || !on) continue;
        const g = await page.evaluate(() => ({ g: window.__mem.tex + window.__mem.buf + window.__mem.target, s: document.querySelector('.deploying')?.innerText.replace(/\s+/g, ' ').slice(-70) ?? '' })).catch(() => ({ g: 0, s: '' }));
        const p = procs().page;
        console.log(`  ${((Date.now() - t0) / 1000).toFixed(0).padStart(4)} s  objects ${f(h.usedSize)} of ${f(h.totalSize)} arrays ${f(h.backingStorageSize ?? 0)} other ${f(h.embedderHeapUsedSize ?? 0)} | process ${f(p.now)} own ${f(p.own)} shared ${f(p.shared)} | card ${f(g.g)}  ${g.s}`);
      }
    })();
    return async () => { on = false; await run; };
  };
  console.log('all numbers in MB');
  let t = Date.now();
  await page.goto(`${pv.url}?assumeGpu=1`, { waitUntil: 'domcontentloaded' });
  /** The menu's hall stands and has been drawn. */
  const hall = () => page.waitForFunction(() => window.__frontline?.hall?.active && document.querySelector('.menu:not([hidden])') && !document.querySelector('.deploying'), null, { timeout: 280000 }).then(() => new Promise((r) => setTimeout(r, 4000)));
  await hall();
  await note(`menu (${((Date.now() - t) / 1000).toFixed(0)} s)`);
  if (opt('list')) await list(+opt('list'));
  for (let r = 0; r < rounds && !lost; r++) {
    if (rest.includes('--profile')) await watch();
    const quiet = opt('watch') ? lines(+opt('watch')) : null;
    t = Date.now();
    await page.evaluate((map) => { window.__was = window.__frontline.game; void window.__frontline.startMatch({ mode: 'tdm', difficulty: 'recruit', bots: 3, mixed: false, map }); }, map);
    await page.waitForFunction((map) => { const F = window.__frontline; return F.game && F.game !== window.__was && F.stage.map.id === map; }, map, { timeout: 580000 });
    const took = ((Date.now() - t) / 1000).toFixed(0);
    await quiet?.();
    if (rest.includes('--profile')) await explain();
    await note(`${map} loaded (${took} s)`);
    if (opt('list')) await list(+opt('list'));
    await page.evaluate(() => { const g = window.__frontline.game; if (g.isPaused) g.setPaused(false); g.setPaused = () => {}; });
    for (const at of (opt('walk', '') || '').split(' ').filter(Boolean)) {
      const [x, z] = at.split(',').map(Number);
      await page.evaluate(async ([x, z]) => {
        const F = window.__frontline, g = F.game, me = g.me, w = g.session.world;
        const y = Math.max(w.terrainAt(x, z), w.groundHeight(x, z, 200, 260) ?? -50);
        const poll = (window.__p ??= g.input.poll.bind(g.input));
        g.input.poll = (...a) => { const r = poll(...a); me.move.pos.x = x; me.move.pos.z = z; me.move.pos.y = y + 0.05; me.move.vel.x = me.move.vel.y = me.move.vel.z = 0; me.hp = 100; return r; };
        const lib = F.stage.mapRenderer.library, T = performance.now();
        while (performance.now() - T < 12000) { await new Promise((r) => setTimeout(r, 250)); if (lib && !lib.pending?.size && performance.now() - T > 6000) break; }
      }, [x, z]);
      await note(`  at ${x}, ${z}`);
    }
    await page.evaluate(() => void window.__frontline.leaveMatch());
    await hall();
    await note('back in the menu');
  }
} catch (e) {
  console.log('stopped:', e.message.split('\n')[0]);
}
if (opt('json')) writeFileSync(opt('json'), JSON.stringify(report, null, 1));
await browser.close().catch(() => {});
pv.stop();
