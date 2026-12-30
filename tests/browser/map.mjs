/**
 * The map of the island in the built game: opened, enlarged and moved with wheel, fingers or controller, places marked and unmarked, the same
 * marks on minimap, compass and in the world, gone when one is there.
 *
 *   npm run build && node tests/browser/map.mjs [--shots] [--touch | --pad]
 */
import { ingame } from './ingame.mjs';

const pad = process.argv.includes('--pad');
await ingame('map', { map: 'meridian_island', mode: 'tdm', bots: 3, still: false }, async ({ run, ask, shot, tap, touch, say: pass, page }) => {
  await ask(() => {
    const { G } = window.__t, m = (window.__m = {});
    m.big = () => G.hud.big;
    m.see = () => {
      const b = G.hud.big, v = b.view, f = G.hud;
      return { open: G.mapOpen, paused: G.isPaused, u: v.u, v: v.v, zoom: v.zoom, most: v.most, W: v.W, H: v.H, ways: G.ways.list.map((w) => ({ ...w })), pic: !!b.whole?.naturalWidth, tiles: [...b.tiles.values()].filter((i) => i.naturalWidth).length, res: b.cv.width,
        tags: [...document.querySelectorAll('.wtag.way')].map((e) => e.textContent), names: [...b.el.querySelectorAll('.place[data-how^="full"]')].length, signs: [...b.el.querySelectorAll('.place[data-how="sign"]')].length,
        keys: [...b.el.querySelectorAll('.mb')].map((e) => { const r = e.getBoundingClientRect(); return [r.width, r.height, r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1]; }), pos: { ...G.me.move.pos } };
    };
    m.at = (x, z) => { const b = G.hud.big, p = b.view.at(...b.chart.to(x, z)), r = b.el.getBoundingClientRect(); return { x: r.left + (p[0] * r.width) / b.view.W, y: r.top + (p[1] * r.height) / b.view.H }; };
    m.place = (px, py) => { const b = G.hud.big; return b.chart.from(...b.view.back(px, py)); };
    m.blips = () => { const mm = G.hud.minimap, seen = []; const blip = mm.blip.bind(mm); mm.blip = (c, b, ...r) => (b.kind === 'way' && seen.push({ label: b.label, out: r[3] }), blip(c, b, ...r)); m.seen = seen; const c = G.hud.compass, d = c.draw.bind(c); c.draw = (y, k) => ((m.dots = k.filter((q) => q.dot).map((q) => ({ n: q.dot, dir: q.dir }))), d(y, k)); };
    m.blips();
  });
  const see = () => ask(() => window.__m.see());
  const button = async (i, on = true) => { await ask(([i, on]) => { const p = window.__pad; p.connected = true; p.buttons[i] = { pressed: on, value: on ? 1 : 0, touched: on }; }, [i, on]); };
  const push = async (i, t = 0.1) => (await button(i), await run(t), await button(i, false), await run(0.1));
  const stick = (x, y) => ask(([x, y]) => { window.__pad.axes[2] = x; window.__pad.axes[3] = y; }, [x, y]);
  const toggle = async () => (touch ? tap('map') : pad ? push(12, 0.5) : (await ask(() => window.__t.key('keydown', 'KeyM')), await run(0.1), await ask(() => window.__t.key('keyup', 'KeyM')), await run(0.1)));
  const cdp = touch ? await page.context().newCDPSession(page) : null;
  const fingers = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id: id + 5 })) });
  const poke = async (x, y) => {
    if (touch) await fingers('touchStart', [x, y]), await run(0.05), await fingers('touchEnd');
    else await page.mouse.click(x, y);
    await run(0.1);
  };
  await run(0.5);
  await toggle();
  await run(0.2);
  await page.waitForFunction(() => window.__m.see().pic, null, { timeout: 20000 });
  await run(0.1);
  let s = await see();
  pass('the map opens, whole, with the places named', s.open && !s.paused && s.zoom === 1 && s.names >= 8 && s.names + s.signs >= 14, `${s.names} names, ${s.signs} signs, ${s.W} x ${s.H}`);
  pass('its buttons are large enough for a finger and on the screen', s.keys.length === 5 && s.keys.every(([w, h, on]) => w >= 44 && h >= 44 && on), JSON.stringify(s.keys[0]));
  await shot('whole');

  // closer: what is under wheel or fingers stays there
  const cx = s.W * 0.4, cy = s.H * 0.55, before = await ask(([x, y]) => window.__m.place(x, y), [cx, cy]);
  if (touch) {
    await fingers('touchStart', [cx - 30, cy], [cx + 30, cy]);
    for (let i = 1; i <= 8; i++) await fingers('touchMove', [cx - 30 - i * 10, cy], [cx + 30 + i * 10, cy]), await run(0.02);
    await fingers('touchEnd');
  } else if (pad) await push(7, 0.8);
  else {
    await page.mouse.move(cx, cy);
    for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -120), await run(0.02);
  }
  await run(0.1);
  s = await see();
  const after = await ask(([x, y]) => window.__m.place(x, y), pad ? [s.W / 2, s.H / 2] : [cx, cy]), off = Math.hypot(after.x - before.x, after.z - before.z);
  pass(`${touch ? 'two fingers' : pad ? 'the trigger' : 'the wheel'} brings it closer, at that place`, s.zoom > 2.2 && (pad || off < 60), `x ${s.zoom.toFixed(2)}, ${off.toFixed(0)} m off`);
  await run(1);
  await page.waitForFunction(() => window.__m.see().tiles > 0 || window.__m.see().W * window.__m.see().zoom * devicePixelRatio < 2300, null, { timeout: 20000 }).catch(() => pass('the fine picture comes when one is close', false));
  await run(0.1);
  await shot('close');
  if (touch) {
    await fingers('touchStart', [cx, cy]);
    for (let i = 1; i <= 6; i++) await fingers('touchMove', [cx - i * 15, cy - i * 5]), await run(0.02);
    await fingers('touchEnd');
  } else if (pad) await stick(0.9, 0), await run(0.4), await stick(0, 0);
  else {
    await page.mouse.down();
    await page.mouse.move(cx - 90, cy - 30, { steps: 5 });
    await page.mouse.up();
  }
  await run(0.1);
  const moved = await see();
  pass('it moves along, and that sets no mark', (moved.u - s.u) * s.zoom > 0.05 && moved.ways.length === 0, `${((moved.u - s.u) * 100).toFixed(1)} % east`);

  // marks: near by, and a far one
  const me = moved.pos, goal = { x: me.x + 12, z: me.z };
  await ask(() => window.__m.big().centre());
  await run(0.1);
  if (pad) await push(0);
  else {
    const p = await ask((g) => window.__m.at(g.x, g.z), goal);
    await poke(p.x, p.y);
  }
  s = await see();
  const w1 = s.ways[0], d1 = w1 ? Math.hypot(w1.x - (pad ? me.x : goal.x), w1.z - (pad ? me.z : goal.z)) : 99;
  // (with the controller the mark is set where one stands, and is reached at once)
  if (pad) pass('A marks what is in the middle; who stands there needs no mark', s.ways.length === 0 || d1 < 12, JSON.stringify(s.ways));
  else pass('a tap marks the place under it', !!w1 && d1 < 12, `${d1.toFixed(1)} m off`);
  await ask(() => (window.__m.big().zoom(0.001), window.__m.big().zoom(1.01)));
  await run(0.1);
  if (pad) await stick(0.9, -0.5), await run(0.3), await stick(0, 0), await push(0);
  else await poke(s.W * 0.55, s.H * 0.35);
  await run(0.1);
  s = await see();
  const far = s.ways[s.ways.length - 1];
  pass('a second one far away, with its number', s.ways.length >= 1 && Math.hypot(far.x - me.x, far.z - me.z) > 150, s.ways.map((w) => `${w.n}: ${w.x.toFixed(0)}, ${w.z.toFixed(0)}`).join(' | '));
  await shot('marked');
  // walking goes on while one looks
  if (!touch) {
    if (pad) await ask(() => (window.__pad.axes[1] = -1));
    else await ask(() => window.__t.key('keydown', 'KeyW'));
    await run(0.8);
    if (pad) await ask(() => (window.__pad.axes[1] = 0));
    else await ask(() => window.__t.key('keyup', 'KeyW'));
    const now = await see();
    pass('one can walk while the map is open', now.open && Math.hypot(now.pos.x - me.x, now.pos.z - me.z) > 1, `${Math.hypot(now.pos.x - me.x, now.pos.z - me.z).toFixed(1)} m`);
  }
  if (touch) await page.locator('.bigmap .mb.close').tap();
  else if (pad) await push(1);
  else await toggle();
  await run(0.3);
  s = await see();
  pass('it closes without a pause, and lets go of its pictures', !s.open && !s.paused && !s.pic && s.res === 0);
  await ask((f) => { const { G } = window.__t, p = G.me.move.pos; window.__t.put({ ...p }, Math.atan2(f.x - p.x, f.z - p.z)); G.pitch = -0.03; window.__m.seen.length = 0; }, far);
  await run(0.2);
  const hud = await ask(() => ({ seen: window.__m.seen.slice(-4), dots: window.__m.dots, yaw: window.__t.G.yaw, tags: window.__m.see().tags }));
  const dot = hud.dots.find((d) => d.n === far.n), turn = dot ? Math.abs(((dot.dir - hud.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) : 9;
  pass('the compass has a dot for it, in the middle when one looks that way', turn < 0.05, `${((turn * 180) / Math.PI).toFixed(1)}°`);
  pass('the minimap has it, a far one at the edge', hud.seen.some((b) => b.label === String(far.n) && b.out), JSON.stringify(hud.seen));
  pass('the world has it, with the metres', hud.tags.some((t) => t.startsWith(String(far.n)) || new RegExp(`${far.n}$`).test(t)), hud.tags.join(' | '));
  await shot('hud');
  await ask((f) => window.__t.put({ x: f.x + 3, y: (window.__t.S.world.groundHeight(f.x + 3, f.z, 200, 400) ?? 20) + 0.1, z: f.z }, 0), far);
  await run(0.3);
  s = await see();
  pass('who has got there needs it no longer', !s.ways.some((w) => w.n === far.n && w.x === far.x), `${s.ways.length} left`);
  // taken away by hand
  await toggle();
  await run(0.3);
  await ask(() => (window.__t.G.ways.clear(), window.__t.G.ways.add(0, 300)));
  await run(0.1);
  if (pad) await push(2);
  else {
    const p = await ask(() => window.__m.at(0, 300));
    await poke(p.x, p.y - 10);
  }
  s = await see();
  pass(pad ? 'X takes all marks away' : 'a tap on a mark takes it away', s.open && s.ways.length === 0, `${s.ways.length}`);
});
