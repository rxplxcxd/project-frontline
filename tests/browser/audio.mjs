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
 * mismatched impulse response, so a regression would show here. The recorded sounds of the world
 * must be decoded, every clip must start where the index says whatever the decoder's delay, and a
 * grenade in a match must be heard.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { quietMouse, startPreview } from './preview.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const results = [];
/** Where the clips lie in the sound file, as data for the page. */
const INDEX = 'data:application/json,' + encodeURIComponent(readFileSync(new URL('../../apps/game-client/src/content/worldSounds.json', import.meta.url), 'utf8'));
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
    const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
    const page = await ctx.newPage();
    await quietMouse(page);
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
    await page.addInitScript(() => localStorage.setItem('frontline.settings.v1', JSON.stringify({ map: 'dead_freight', quality: 'mobile-balanced', adaptive: false })));
    await page.goto(`${url}?assumeGpu=1`, { waitUntil: 'domcontentloaded' });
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
    // the recordings: decoded, cut in the right places, none of them silent
    const count = await page.waitForFunction(() => document.documentElement.dataset.worldSounds, null, { timeout: 60000 }).then((h) => h.jsonValue()).catch(() => 'timeout');
    check(`sounds of the world decoded at ${rate} Hz`, Number(count) > 150, `${count} clips`);
    if (Number(count) > 0) {
      const cut = await page.evaluate(async (index) => {
        const { clips } = await (await fetch(index)).json();
        const w = window.__frontline.audio.world, b = w.bank, x = b.getChannelData(0), r = b.sampleRate, bad = [];
        const peak = (t0, t1) => {
          let m = 0;
          for (let i = Math.max(0, Math.round(t0 * r)); i < Math.min(x.length, Math.round(t1 * r)); i++) m = Math.max(m, Math.abs(x[i]));
          return m;
        };
        let latest = 0;
        for (const [k, l] of Object.entries(clips))
          l.forEach(([a, d], n) => {
            const t = a + w.skew, top = peak(t, t + d), before = peak(t - 0.03, t - 0.008);
            let on = 0;
            while (on < d && peak(t + on, t + on + 0.002) < top * 0.02) on += 0.002;
            latest = Math.max(latest, on);
            if (top < 0.02 || before > 0.03 || on > 0.06) bad.push(`${k}_${n} peak ${top.toFixed(2)} before ${before.toFixed(3)} starts ${Math.round(on * 1000)} ms`);
          });
        return { skew: Math.round(w.skew * 1e4) / 10, latest: Math.round(latest * 1000), rate: r, bad };
      }, INDEX);
      check(`every clip starts where the index says (${rate} Hz)`, cut.bad.length === 0, `decoder delay ${cut.skew} ms, slowest start ${cut.latest} ms ${cut.bad.slice(0, 4).join('; ')}`);
    }
    const guns = await page.waitForFunction(() => document.documentElement.dataset.gunSounds, null, { timeout: 60000 }).then((h) => h.jsonValue()).catch(() => 'timeout');
    check(`sounds of the weapons decoded at ${rate} Hz`, Number(guns) > 100, `${guns} clips`);
    if (Number(guns) > 0) {
      // each clip a buffer of its own: it begins at once, is loud enough, and is what plays for that weapon
      const cut = await page.evaluate(() => {
        const A = window.__frontline.audio, bad = [], loud = {};
        let n = 0, latest = 0;
        for (const [k, list] of A.buffers) {
          if (!/_(kv7|vx9|m12|lr50|sr3|p9)$/.test(k)) continue;
          for (const b of list) {
            const x = b.getChannelData(0);
            let top = 0, sum = 0;
            for (let i = 0; i < x.length; i++) (top = Math.max(top, Math.abs(x[i])), (sum += x[i] * x[i]));
            const on = x.findIndex((v) => Math.abs(v) > top * 0.1) / b.sampleRate;
            n++;
            latest = Math.max(latest, on);
            (loud[k] ??= []).push(Math.sqrt(sum / b.sampleRate));
            if (top < 0.05 || on > 0.03) bad.push(`${k} peak ${top.toFixed(2)} starts ${Math.round(on * 1000)} ms`);
          }
        }
        // the shots of one weapon are of one loudness
        const even = Object.entries(loud).filter(([k]) => /^(shot|far|sup)_/.test(k)).map(([k, l]) => [k, 20 * Math.log10(Math.max(...l) / Math.min(...l))]).sort((a, b) => b[1] - a[1]);
        return { n, latest: Math.round(latest * 1000), bad, even: even[0], own: ['shot', 'far', 'sup', 'draw', 'dry'].every((k) => A.of(k, 'kv7') === `${k}_kv7`) };
      });
      check(`every weapon's own sounds begin at once and are what is played (${rate} Hz)`, cut.bad.length === 0 && cut.own, `${cut.n} clips, slowest start ${cut.latest} ms ${cut.bad.slice(0, 4).join('; ')}`);
      check(`the shots of one weapon are equally loud (${rate} Hz)`, cut.even[1] < 6, `most apart: ${cut.even[0]}, ${cut.even[1].toFixed(1)} dB`);
    }
    const ground = await page.waitForFunction(() => document.documentElement.dataset.groundSounds, null, { timeout: 60000 }).then((h) => h.jsonValue()).catch(() => 'timeout');
    const steps = await page.evaluate(() => {
      const A = window.__frontline.audio, loud = {}, late = [];
      for (const [k, list] of A.buffers) {
        if (!/^(step|land)_/.test(k) || list.length < 2) continue;
        loud[k] = list.map((b) => {
          const x = b.getChannelData(0), n = Math.round(b.sampleRate * 0.12), top = x.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
          if (x.findIndex((v) => Math.abs(v) > top * 0.08) / b.sampleRate > 0.05) late.push(k);
          let best = 0, sum = 0;
          for (let i = 0; i < x.length; i++) { sum += x[i] * x[i] - (i >= n ? x[i - n] * x[i - n] : 0); best = Math.max(best, sum); }
          return 10 * Math.log10(best / n);
        });
      }
      const spread = Object.entries(loud).map(([k, l]) => [k, Math.max(...l) - Math.min(...l)]).sort((a, b) => b[1] - a[1]);
      return { n: Object.keys(loud).length, late, most: spread[0] };
    });
    check(`a step and a landing of its own on every ground, at once and equally loud (${rate} Hz)`, Number(ground) > 120 && steps.n === 32 && !steps.late.length && steps.most[1] < 7, `${ground} clips, ${steps.n} kinds, most apart: ${steps.most[0]} ${steps.most[1].toFixed(1)} dB ${steps.late.join(' ')}`);
    const farOnes = await page.waitForFunction(() => document.documentElement.dataset.farSounds, null, { timeout: 60000 }).then((h) => h.jsonValue()).catch(() => 'timeout');
    check(`the sounds from far off decoded at ${rate} Hz`, Number(farOnes) >= 19, `${farOnes} clips`);
    if (rate === 48000) {
      // a real match: a wall is shot at, a grenade goes off
      await page.evaluate(() => void window.__frontline.startMatch({ mode: 'tdm', difficulty: 'recruit', bots: 1, mixed: false, map: 'dead_freight' }));
      await page.waitForFunction(() => window.__frontline.game?.me?.alive && window.__frontline.stage.map.id === 'dead_freight', null, { timeout: 280000 });
      const heard = await page.evaluate(async () => {
        const F = window.__frontline, g = F.game, w = F.audio.world, wait = (ms) => new Promise((r) => setTimeout(r, ms));
        // a headless browser has no mouse to hold: the match would pause at once
        if (g.isPaused) g.setPaused(false);
        g.setPaused = () => {};
        const m = g.session.match, D = m.destruction, me = g.me.move.pos;
        m.applyDamage = () => false;
        m.kill = () => {};
        await wait(500);
        // the bed of sound: its recordings take over from the stand-ins, and it follows where one stands
        for (let i = 0; i < 80 && !document.documentElement.dataset.beds; i++) await wait(250);
        window.__beds = { ready: document.documentElement.dataset.beds, now: structuredClone(F.audio.beds.state) };
        // the way of a sound: through a wall it arrives quieter and duller than in the open, and a crowd of sounds keeps to the voices there are
        const A = F.audio, eye = { ...A.ear }, b0 = A.buffers.get('step_concrete')[0], paths = [];
        for (let i = 0; i < 64; i++) { const r = 6 + (i % 4) * 6, p = { x: eye.x + Math.cos(i / 10) * r, y: eye.y - 1, z: eye.z + Math.sin(i / 10) * r }; paths.push([A.pathOf(eye, p), p]); }
        const before = { ...A.spared };
        let started = 0;
        for (let i = 0; i < 120; i++) if (A.emit(b0, paths[i % 64][1], { vol: 0.5, weight: 1 + (i % 3) })) started++;
        window.__ways = { open: Math.max(...paths.map(([p]) => p.gain)), shut: Math.min(...paths.map(([p]) => p.gain)), dull: Math.min(...paths.map(([p]) => p.cut)), bent: paths.filter(([p, s]) => p.at !== s).length, most: A.most, now: A.voices.length, started, stopped: A.spared.stopped - before.stopped, hushed: A.spared.hushed - before.hushed };
        w.played.clear();
        // grenades in front of the nearest thin walls, until one gives way
        const near = [];
        for (let i = 0; i < D.plan.pieceBase; i++) {
          const t = D.plan.thing(i);
          if (!t || t.kind !== 'wall' || (t.mat !== 'sheet' && t.mat !== 'plaster' && t.mat !== 'wood')) continue;
          const c = { x: (t.min.x + t.max.x) / 2, y: (t.min.y + t.max.y) / 2, z: (t.min.z + t.max.z) / 2 };
          const half = (t.thin ? t.max.z - t.min.z : t.max.x - t.min.x) / 2;
          // a hand grenade does not get through the thick ones, and by some of the starting points there is nothing else
          if (half > 0.125) continue;
          near.push({ i, c, half, thin: t.thin, mat: t.mat, d: Math.hypot(c.x - me.x, c.y - me.y, c.z - me.z) });
        }
        near.sort((p, q) => p.d - q.d);
        const broken = () => [...D.states.values()].filter((s) => s.gone || s.mask).length, was = broken();
        let hit = null, thrown = 0;
        for (const wall of near.slice(0, 8)) {
          const side = Math.sign((wall.thin ? me.z - wall.c.z : me.x - wall.c.x) || 1) * (wall.half + 0.35);
          m.explode('frag', { x: wall.c.x + (wall.thin ? 0 : side), y: wall.c.y, z: wall.c.z + (wall.thin ? side : 0) }, '');
          thrown++;
          await wait(400);
          if (broken() > was) {
            hit = wall;
            break;
          }
        }
        for (let i = 0; i < 80 && ![...w.played.keys()].some((k) => k.startsWith('blast')); i++) await wait(100);
        await wait(3000);
        return { mat: hit?.mat, d: Math.round(hit?.d ?? 0), broken: broken() - was, thrown, played: [...w.played] };
      });
      const kinds = heard.played.map(([k]) => k), list = heard.played.map(([k, n]) => `${k}×${n}`).join(' ');
      const beds = await page.evaluate(() => window.__beds), on = Object.entries(beds.now);
      check('the bed of sound plays from its recordings', beds.ready !== 'failed' && on.length >= 4 && on.every(([, l]) => l.recorded) && on.some(([, l]) => l.vol > 0.1), on.map(([k, l]) => `${k} ${l.vol.toFixed(2)}${l.recorded ? '' : ' (stand-in)'}`).join(', '));
      const ways = await page.evaluate(() => window.__ways);
      check('sounds behind walls are quieter and duller, and some come round a corner', ways.open === 1 && ways.shut < 0.5 && ways.shut > 0.02 && ways.dull < 5000 && ways.bent > 0, JSON.stringify(ways));
      check('a crowd of sounds keeps to its voices, the weightier ones stay', ways.now <= ways.most && ways.stopped + ways.hushed > 0, `${ways.now} of ${ways.most} voices`);
      check('a grenade in a match is heard', kinds.some((k) => k.startsWith('blast')), list);
      check('and so is what it breaks', heard.broken > 0 && kinds.some((k) => /^(metal|wood|plaster|stone|glass|ceramic|plastic|soft|wire)_/.test(k)), `${heard.mat} wall, ${heard.d} m away, grenade ${heard.thrown}, ${heard.broken} things broken: ${list}`);
    }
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
