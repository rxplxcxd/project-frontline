/**
 * Audio at the device's sample rate (headless Chromium).
 *
 *   npm run build && npm run test:audio
 *
 * The reverb impulse responses used to be generated at a fixed 44.1 kHz. On a 48 kHz device
 * Chrome refuses such a buffer on a ConvolverNode ("The buffer sample rate of 44100 does not
 * match the context rate of 48000 Hz"), which aborted audio start-up: no sound at all. This test
 * starts the game with the AudioContext forced to 44.1 kHz and to 48 kHz and checks that audio
 * comes up, without errors, at that rate. It also checks that this browser really rejects a
 * mismatched impulse response, so a regression would show here.
 */
import { createRequire } from 'node:module';
import { startPreview } from './preview.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

let preview = null;
let url = process.env.URL;
if (!url) {
  preview = await startPreview(4183);
  url = preview.url;
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
try {
  for (const rate of [44100, 48000]) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    const errors = [];
    const warnings = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/favicon|GPU stall/.test(m.text())) errors.push(m.text());
      if (m.type() === 'warning' && /audio|reverb/i.test(m.text())) warnings.push(m.text());
    });
    // the device rate: every AudioContext the game makes runs at `rate`
    await page.addInitScript((r) => {
      const A = window.AudioContext;
      window.AudioContext = class extends A {
        constructor(opts) {
          super({ ...(opts ?? {}), sampleRate: r });
        }
      };
    }, rate);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.menu', { timeout: 300000 });
    if (rate === 48000) {
      const rejects = await page.evaluate(() => {
        const c = new AudioContext();
        const conv = c.createConvolver();
        try {
          conv.buffer = c.createBuffer(2, 128, 44100);
          return 'accepted';
        } catch (e) {
          return String(e.message ?? e);
        } finally {
          void c.close();
        }
      });
      check('this browser rejects a 44.1 kHz impulse response on a 48 kHz context (the original bug)', rejects !== 'accepted', rejects);
    }
    // a user gesture starts audio
    await page.mouse.click(5, 5);
    const state = await page
      .waitForFunction(() => document.documentElement.dataset.audio, null, { timeout: 120000 })
      .then((h) => h.jsonValue())
      .catch(() => 'timeout');
    const usedRate = await page.evaluate(() => document.documentElement.dataset.audioRate);
    check(`audio starts at ${rate} Hz`, state === 'ready' && usedRate === String(rate), `state=${state} rate=${usedRate}`);
    check(`no errors or audio warnings at ${rate} Hz`, errors.length === 0 && warnings.length === 0, [...errors, ...warnings].join(' | ').slice(0, 300));
    await ctx.close();
  }
} finally {
  await browser.close();
  preview?.stop();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} audio checks passed`);
process.exit(failed.length ? 1 : 0);
