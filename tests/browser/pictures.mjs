// The picture encoder against the graphics card: real pictures of the game are squeezed in the page, read back
// from the card and compared with what went in. Runs on the sources (vite's dev server), needs no build.
// Usage: node tests/browser/pictures.mjs
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), app = path.join(root, 'apps/game-client'), port = 4197;
const srv = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: app, stdio: 'pipe', env: { ...process.env, BASE: '/' } });
let bad = 0, n = 0;
const check = (name, ok, more = '') => {
  n++;
  if (!ok) bad++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${more ? '  — ' + more : ''}`);
};
const T = 'assets/textures';
/** file, kind, lowest signal-to-noise ratio in dB that is still accepted (ASTC, BC) */
const FILES = [
  [`${T}/brick/albedo.webp`, 'colour', 37, 37],
  [`${T}/brick/normal.jpg`, 'normal', 36, 41],
  [`${T}/brick/orm.jpg`, 'colour', 34, 34],
  [`${T}/paint_smooth/albedo.webp`, 'colour', 50, 50],
  [`${T}/paint_smooth/orm.jpg`, 'colour', 46, 45],
  [`${T}/concrete_wall/normal.jpg`, 'normal', 50, 51],
  [`${T}/lib/wood_a.webp`, 'colour', 44, 46],
  [`${T}/lib/metal_m.webp`, 'colour', 48, 47],
  ['assets/fx/puffs.webp', 'alpha', 41, 43],
];
/** The same for pictures whose texels must not move. */
const EXACT = [
  ['assets/light/mi_day_l.webp', 40, 40],
  ['assets/light/bw_storm_l.webp', 44, 44],
  ['assets/sky/bw_day.webp', 55, 46],
];
const MODEL = 'assets/lib/sf_military_radio_ra_801_mt.glb';
let browser;
try {
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('vite did not start')), 60000);
    srv.stdout.on('data', (d) => /Local|ready in/.test(String(d)) && (clearTimeout(t), res()));
    srv.stderr.on('data', (d) => process.stderr.write(d));
  });
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => check('no error on the page', false, e.message));
  await page.route('**/blank.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>pictures</title>' }));
  await page.goto(`http://127.0.0.1:${port}/blank.html`);
  const trials = await page.evaluate(async () => {
    const m = await import('/src/engine/pictures/trial.ts');
    return { astc: m.trial('astc'), bc: m.trial('bc') };
  });
  check('self-check accepts what the graphics card reads: ASTC', trials.astc);
  check('self-check accepts what the graphics card reads: BC7 and BC5', trials.bc);
  for (const [file, kind, astc, bc] of FILES)
    for (const family of ['astc', 'bc']) {
      const r = await page.evaluate(
        async ({ file, kind, family }) => {
          const { pack, HEAD } = await import('/src/engine/pictures/pack.ts'), { blockBytes } = await import('/src/engine/pictures/blocks.ts');
          const res = await fetch('/' + file);
          if (!res.ok) return { error: `status ${res.status}` };
          const bmp = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
          const S = Math.min(512, bmp.width), cv = new OffscreenCanvas(S, S), cx = cv.getContext('2d', { willReadFrequently: true });
          cx.drawImage(bmp, 0, 0, S, S, 0, 0, S, S);
          const px = new Uint8Array(cx.getImageData(0, 0, S, S).data.buffer);
          pack(px.slice(0, 64 * 64 * 4), 64, 64, kind, family);
          const t0 = performance.now(), data = pack(px, S, S, kind, family), ms = performance.now() - t0;
          const c = document.createElement('canvas');
          c.width = c.height = S;
          const gl = c.getContext('webgl2', { antialias: false });
          for (const e of ['WEBGL_compressed_texture_astc', 'EXT_texture_compression_bptc', 'EXT_texture_compression_rgtc']) gl.getExtension(e);
          const head = new Uint32Array(data.buffer, 0, 4), format = head[1], levels = head[3];
          const tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texStorage2D(gl.TEXTURE_2D, levels, format, S, S);
          for (let i = 0, at = HEAD; i < levels; i++) {
            const w = Math.max(1, S >> i), h = w, nb = blockBytes(w, h);
            gl.compressedTexSubImage2D(gl.TEXTURE_2D, i, 0, 0, w, h, format, data.subarray(at, at + nb));
            at += nb;
          }
          const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
          const p = gl.createProgram();
          gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID==1?3.0:-1.0,gl_VertexID==2?3.0:-1.0),0.0,1.0);}'));
          gl.attachShader(p, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;uniform sampler2D t;uniform int l;out vec4 o;void main(){o=texelFetch(t,ivec2(gl_FragCoord.xy),l);}'));
          gl.linkProgram(p);
          gl.useProgram(p);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST);
          const fb = gl.createFramebuffer(), out = gl.createTexture();
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, out);
          gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, S, S);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, out, 0);
          gl.viewport(0, 0, S, S);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          const got = new Uint8Array(S * S * 4);
          gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, got);
          let e = 0, k = 0, worst = 0;
          for (let i = 0; i < got.length; i += 4) {
            const a = kind === 'normal' ? [[got[i], px[i]], [family === 'astc' ? got[i + 3] : got[i + 1], px[i + 1]]] : [[got[i], px[i]], [got[i + 1], px[i + 1]], [got[i + 2], px[i + 2]]];
            for (const [u, v] of a) { const d = u - v; e += d * d; k++; if (Math.abs(d) > worst) worst = Math.abs(d); }
          }
          const err = gl.getError();
          gl.getExtension('WEBGL_lose_context').loseContext();
          return { S, db: 10 * Math.log10(65025 / (e / k + 1e-9)), worst, ms, err, levels, bytes: data.byteLength };
        },
        { file, kind, family },
      );
      const least = family === 'astc' ? astc : bc;
      check(`${file.replace('assets/', '').replace('textures/', '')} as ${kind}, ${family}`, !r.error && !r.err && r.db >= least, r.error ?? `${r.db.toFixed(1)} dB (at least ${least}), worst ${r.worst}, ${r.S}x${r.S} in ${r.ms.toFixed(0)} ms, ${r.levels} sizes, ${(r.bytes / 1024).toFixed(0)} KB${r.err ? `, GL error ${r.err}` : ''}`);
    }
  // pictures whose texels must stay where they are: baked light, and the sky; through the worker, as the game loads them
  for (const [file, astc, bc] of EXACT)
    for (const family of ['astc', 'bc']) {
      const r = await page.evaluate(
        async ({ file, family }) => {
          const { pictures } = await import('/src/engine/pictures/pictures.ts'), { HEAD, headOf } = await import('/src/engine/pictures/pack.ts');
          const c = document.createElement('canvas'), gl = c.getContext('webgl2', { antialias: false });
          pictures.start(gl);
          // the game switches on only the format it uses
          gl.getExtension('WEBGL_compressed_texture_astc');
          pictures.family = family;
          const t0 = performance.now(), data = await pictures.squeeze(new URL('/' + file, location.href).href, 'colour', { exact: true, flip: true }), ms = performance.now() - t0;
          const bmp = await createImageBitmap(await (await fetch('/' + file)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), W = bmp.width, H = bmp.height;
          const cv = new OffscreenCanvas(W, H), cx = cv.getContext('2d', { willReadFrequently: true });
          cx.drawImage(bmp, 0, 0);
          const head = headOf(data), tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texStorage2D(gl.TEXTURE_2D, 1, head.format, head.w, head.h);
          gl.compressedTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, head.w, head.h, head.format, data.subarray(HEAD));
          const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }, p = gl.createProgram();
          gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID==1?3.0:-1.0,gl_VertexID==2?3.0:-1.0),0.0,1.0);}'));
          gl.attachShader(p, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;uniform sampler2D t;uniform ivec2 at;out vec4 o;void main(){o=texelFetch(t,ivec2(gl_FragCoord.xy)+at,0);}'));
          gl.linkProgram(p);
          gl.useProgram(p);
          const N = 512, fb = gl.createFramebuffer(), out = gl.createTexture(), got = new Uint8Array(N * N * 4);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, out);
          gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, N, N);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, out, 0);
          gl.viewport(0, 0, N, N);
          let e = 0, k = 0;
          // a corner, the middle and the far corner
          for (const [x, y] of [[0, 0], [(W - N) >> 1, (H - N) >> 1], [W - N, H - N]]) {
            gl.uniform2i(gl.getUniformLocation(p, 'at'), x, y);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, got);
            const px = cx.getImageData(x, H - N - y, N, N).data;
            for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) for (let c = 0; c < 3; c++) {
              const d = got[(v * N + u) * 4 + c] - px[((N - 1 - v) * N + u) * 4 + c];
              e += d * d;
              k++;
            }
          }
          const err = gl.getError();
          gl.getExtension('WEBGL_lose_context').loseContext();
          return { db: 10 * Math.log10(65025 / (e / k + 1e-9)), ms, err, levels: head.levels, size: [W, H], end: [head.fit[0] * head.w, head.fit[1] * head.h].map(Math.round) };
        },
        { file, family },
      );
      const least = family === 'astc' ? astc : bc;
      check(`${file.replace('assets/', '')} to the texel, ${family}`, !r.err && r.levels === 1 && r.db >= least && r.end[0] === r.size[0] && r.end[1] === r.size[1], `${r.db.toFixed(1)} dB (at least ${least}), ${r.size.join('x')} in ${r.ms.toFixed(0)} ms${r.err ? `, GL error ${r.err}` : ''}`);
    }
  // models: how large their pictures may be is said by the name of the file
  {
    const r = await page.evaluate(async (file) => {
      const B = await import('/src/engine/babylon.ts'), { pictures } = await import('/src/engine/pictures/pictures.ts'), { hookModels, sideOf } = await import('/src/engine/pictures/gltf.ts'), { loadModel } = await import('/src/engine/models.ts');
      const engine = new B.Engine(document.createElement('canvas'), false), scene = new B.Scene(engine), name = file.split('/').pop();
      pictures.start(engine._gl);
      hookModels();
      B.MeshoptCompression.Configuration = { decoder: { url: '/vendor/meshopt_decoder.js' } };
      const sizes = async (side) => {
        side ? sideOf.set(name, side) : sideOf.delete(name);
        const c = await loadModel('/' + file, scene), out = c.textures.map((t) => Math.max(t.getSize().width, t.getSize().height)), kinds = c.textures.map((t) => pictures.sizeOf(t) / (t.getSize().width * t.getSize().height));
        c.dispose();
        return { largest: Math.max(...out), n: out.length, perTexel: Math.max(...kinds) };
      };
      return { free: await sizes(0), half: await sizes(256), small: await sizes(128) };
    }, MODEL);
    check('a model keeps its pictures as they are unless told otherwise', r.free.largest > 256 && r.free.n > 0, JSON.stringify(r.free));
    check('a limit for one model reaches its pictures', r.half.largest === 256 && r.small.largest === 128, `${r.free.largest} → ${r.half.largest}, ${r.small.largest}`);
    check('they lie squeezed on the graphics card', r.free.perTexel < 1.5, `${r.free.perTexel.toFixed(2)} bytes a texel with all smaller sizes`);
  }
} catch (e) {
  check('ran to the end', false, e.message);
} finally {
  await browser?.close();
  srv.kill();
}
console.log(`\n${n - bad}/${n} checks passed`);
process.exit(bad ? 1 : 0);
