/**
 * Salvage in the built game: one lands with what one has on, searches, opens a safe, sees where one can leave, waits at the water and is
 * away; then the same with a rifle at risk, and shot. What the stash says afterwards is what the raid came to.
 *
 *   npm run build && node tests/browser/salvage.mjs [--shots] [--touch|--pad] [--only=lost]
 */
import { ingame, arg } from './ingame.mjs';

const only = arg('only'), pad = process.argv.includes('--pad');
const setup = () => {
  const { G, M, S, text } = window.__t, R = M.royale, D = M.raid, me = G.me, W = (window.__w = { heard: [], safe: true }), A = window.__frontline.audio;
  for (const f of ['play3d', 'play2d']) { const play = A[f].bind(A); A[f] = (k, ...r) => { W.heard.push(k); return play(k, ...r); }; }
  const step = M.step.bind(M);
  M.step = (dt) => (me.alive && W.safe && !D.away.has(me.id) && (me.hp = 100), step(dt));
  W.look = () => {
    const pad = document.querySelector('.touch .tbtn[data-id="interact"]'), V = G.salvage.scene;
    return { t: +M.time.toFixed(1), alive: me.alive, away: D.away.has(me.id), goods: [...R.of.get(me.id).bag.goods], guns: me.weapons.map((w) => w.id), pos: [me.move.pos.x, me.move.pos.y, me.move.pos.z].map((v) => +v.toFixed(1)),
      prompt: (pad && document.querySelector('.touch')?.offsetParent !== null && pad.textContent.trim()) || text('.hud .ctx-prompt'), top: text('.hud .top').replace(/\s+/g, ' '), use: text('.hud .usebar'), tags: [...document.querySelectorAll('.hud .wtag')].map((e) => e.textContent.trim()).filter(Boolean),
      safe: D.safes.filter((s) => s.open).length, boats: V.boats.filter((b) => b.parts.length).length, boxes: V.boxes.size, said: window.__said.slice(-4).join(' | '), heard: [...new Set(W.heard)].join(' '), stash: JSON.parse(localStorage.getItem('frontline.salvage.v1') || 'null') };
  };
  // so many metres inland of a landing, facing the sea
  W.shore = (w, d, pitch = 0.02) => {
    const x = w.at.x - Math.sin(w.yaw) * d, z = w.at.z - Math.cos(w.yaw) * d;
    window.__t.put({ x, y: S.world.groundHeight(x, z, w.at.y + 12, 30) + 0.05, z }, w.yaw);
    G.pitch = pitch;
    return { ...w, d };
  };
  // beside something, eyes on it, on ground that is really there
  W.stand = (p, d = 1.25, up = 0.2, yaw = null) => {
    for (let k = 0; k < 16; k++) {
      const an = (yaw ?? 0) + k * (Math.PI / 8), x = p.x + Math.sin(an) * d, z = p.z + Math.cos(an) * d, y = S.world.groundHeight(x, z, p.y + 0.6, 4);
      if (y === null || Math.abs(y - p.y) > 0.5 || S.world.raycast({ x, y: y + 1.4, z }, { x: -Math.sin(an), y: 0, z: -Math.cos(an) }, d - 0.35)) continue;
      window.__t.put({ x, y: y + 0.05, z }, Math.atan2(p.x - x, p.z - z));
      G.pitch = Math.atan2(1.6 - up, d);
      return true;
    }
    return false;
  };
};
const tools = ({ run, ask, tap, touch }) => {
  const look = () => ask(() => window.__w.look());
  const hold = async (on) => {
    if (pad) return ask((on) => { const p = window.__pad; p.connected = true; p.buttons[2] = { pressed: on, value: on ? 1 : 0, touched: on }; }, on);
    if (touch) return ask((on) => { const b = document.querySelector('.touch .tbtn[data-id="interact"]'), r = b.getBoundingClientRect(), t = new Touch({ identifier: 9, target: b, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }); b.dispatchEvent(new TouchEvent(on ? 'touchstart' : 'touchend', { bubbles: true, cancelable: true, touches: on ? [t] : [], targetTouches: on ? [t] : [], changedTouches: [t] })); b.dispatchEvent(new PointerEvent(on ? 'pointerdown' : 'pointerup', { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 })); }, on);
    return ask((on) => window.__t.key(on ? 'keydown' : 'keyup', 'KeyF'), on);
  };
  return { look, hold };
};

if (only !== 'lost') await ingame('salvage', { map: 'meridian_island', mode: 'sv', bots: 29, still: false, operation: arg('operation') ?? 'salvage_rights' }, async (t) => {
  const { run, ask, shot, tap, touch, say, page } = t, { look, hold } = tools(t);
  await ask(setup);
  await run(1.5);
  let a = await look();
  await shot('1-ashore');
  say('one stands on the shore with what the harbour lends, and is told what for', a.alive && a.guns.join() === 'p9' && /coast guard/i.test(a.top) && a.stash?.raid && a.top.length > 20, a);
  // ---- something that is worth something
  const g = await ask(() => {
    const { M, S } = window.__t, R = M.royale, me = window.__t.G.me;
    const all = [...R.items.values()].filter((i) => i.what.k === 'good' && !R.near(i.pos, 1).some((o) => o !== i)).sort((x, y) => Math.hypot(x.pos.x - me.move.pos.x, x.pos.z - me.move.pos.z) - Math.hypot(y.pos.x - me.move.pos.x, y.pos.z - me.move.pos.z));
    const i = all.find((i) => window.__w.stand(i.pos));
    return i && { id: i.id, what: i.what };
  });
  await run(0.8);
  a = await look();
  await shot('2-good');
  say(touch ? 'on touch a thing of worth comes along in passing' : 'a thing of worth lies there with its name and what it brings', !!g && (touch ? a.goods.includes(g.what.id) : a.tags.length > 0 && /take/i.test(a.prompt) && /worth/i.test(a.prompt)), { g, a });
  await hold(true); await run(0.12); await hold(false); await run(0.4);
  a = await look();
  say('taken, it is in the bag and counted', a.goods.includes(g.what.id) && /good_take/.test(a.heard) && /[1-9]/.test(await ask(() => window.__t.text('.hud .score .s.f b'))), a);
  // ---- a safe
  const s = await ask(() => { const D = window.__t.M.raid, s = D.safes.find((s) => window.__w.stand(s.pos, 1.15, 0.45, s.yaw)); return s && s.id; });
  await run(0.8);
  a = await look();
  await shot('3-safe');
  say('in front of a safe one is asked to hold', s !== undefined && /open/i.test(a.prompt) && a.boxes > 0, { s, a });
  await hold(true);
  await run(3);
  a = await look();
  await shot('4-dial');
  say('the dial turns, and one sees how long it takes', /safe/i.test(a.use) && /safe_dial/.test(a.heard) && !a.safe, a);
  await run(5.6);
  await hold(false);
  await run(0.7);
  a = await look();
  await shot('5-open');
  say('it opens, and what was in it lies there', a.safe === 1 && /safe_open/.test(a.heard), a);
  // ---- bag and map
  await ask(() => { const { M, G } = window.__t, b = M.royale.of.get(G.me.id).bag; b.pack = 3; b.goods.push('gold', 'watch', 'camera', 'sextant', 'laptop'); });
  if (touch) await tap('score'); else if (pad) await ask(() => void (window.__pad.buttons[8] = { pressed: true, value: 1, touched: true })); else await ask(() => window.__t.key('keydown', 'Tab'));
  await run(0.15);
  if (pad) await ask(() => void (window.__pad.buttons[8] = { pressed: false, value: 0, touched: false })); else if (!touch) await ask(() => window.__t.key('keyup', 'Tab'));
  await run(0.5);
  await shot('6-bag');
  let q = await ask(() => ({ n: document.querySelectorAll('.bagp .good').length, h: Math.min(...[...document.querySelectorAll('.bagp .goods button')].map((b) => b.getBoundingClientRect().height)), pics: [...document.querySelectorAll('.bagp .good img')].every((i) => i.complete && i.naturalWidth > 0), t: window.__t.text('.bagp .goods h4') }));
  say('the bag shows what is worth something, each with its picture', q.n >= 5 && q.pics && /kg/.test(q.t) && (!touch || q.h >= 28), q);
  const n0 = (await look()).goods.length;
  await page.locator('.bagp .goods .dr').first().click();
  await run(0.3);
  say('and lets one lay it down', (await look()).goods.length === n0 - 1);
  if (pad) { await ask(() => void (window.__pad.buttons[1] = { pressed: true, value: 1, touched: true })); await run(0.15); await ask(() => void (window.__pad.buttons[1] = { pressed: false, value: 0, touched: false })); } else await page.locator('.bagp .x').click();
  await run(0.3);
  if (!touch) {
    const map = async (on) => (pad ? ask((on) => void (window.__pad.buttons[12] = { pressed: on, value: on ? 1 : 0, touched: on }), on) : ask((on) => window.__t.key(on ? 'keydown' : 'keyup', 'KeyM'), on));
    await map(true); await run(pad ? 0.5 : 0.1); await map(false); await run(0.5);
    await shot('7-map');
    await map(true); await run(pad ? 0.5 : 0.1); await map(false); await run(0.2);
  }
  // ---- the cutter is announced
  // (the minutes until then pass at once)
  await ask(() => { const D = window.__t.M.raid; window.__said.length = 0; D.start -= Math.max(0, D.ferryIn() - 63); });
  for (let n = 0; n < 20 && !/cutter is coming/i.test(await ask(() => window.__said.join('|'))); n++) await run(4, false);
  const f = await ask(() => { const w = window.__t.M.raid.ways.find((w) => w.kind === 'ferry'); return window.__w.shore(w, 14); });
  await run(1);
  a = await look();
  say('the horn sounds and says where', /boat_horn/.test(a.heard), a);
  for (let n = 0; n < 40 && !(await ask(() => window.__t.M.raid.open(window.__t.M.raid.ways.find((w) => w.kind === 'ferry')))); n++) { await run(3, false); if (await ask(() => window.__t.M.raid.ferryIn() < 9 && !window.__w.pic && (window.__w.pic = true))) { await run(0.2); await shot('8-cutter'); } }
  await run(11, false); await run(0.4);
  await shot('9-lies');
  // ---- away
  const w = await ask(() => { const { M, G } = window.__t, D = M.raid, w = D.ways.find((w) => w.kind === 'boat'); return window.__w.shore(w, 5, 0.06); });
  await run(4);
  a = await look();
  await shot('10-boat');
  say('a boat waits there, afloat, and casts off after a while', a.boats > 0 && /casts off/i.test(a.use), { w, a });
  const worth = await ask(() => window.__t.G.salvage.worth), had = a.goods.length;
  for (let n = 0; n < 30 && !(await look()).away; n++) await run(0.5, n % 3 === 0);
  await run(0.3);
  a = await look();
  await shot('11-away');
  say('one is away', a.away && /boat_off/.test(a.heard), a);
  await ask(() => window.__clock.free?.());
  for (let n = 0; n < 30 && !(await page.locator('.results').count()); n++) await run(0.5);
  await run(2.5);
  await shot('12-result');
  const r = await ask(() => ({ t: document.querySelector('.results .r-out')?.textContent, s: document.querySelector('.results .r-score')?.textContent, stash: JSON.parse(localStorage.getItem('frontline.salvage.v1')) }));
  say('the result says what was brought out, and the store has it', r.t === 'Got away' && r.s.includes(worth.toLocaleString('en-US')) && r.stash.store.goods.length === had && !r.stash.raid && r.stash.out === 1, r);
});

if (only === 'lost') await ingame('salvage-lost', {
  map: 'meridian_island', mode: 'sv', bots: 29, still: false, operation: 'salvage_rights',
  storage: { 'frontline.salvage.v1': { v: 1, money: 900, raids: 3, out: 1, streak: 1, task: 0, parts: [], raid: null, log: [], offers: [{ kind: 'worth', n: 800, pay: 300 }],
    on: { guns: [{ id: 'kv7', fit: { optic: 'dot' }, mag: 30 }], ammo: { light: 0, medium: 90, heavy: 0, shell: 0 }, vest: 2, pack: 2, armor: 100, gear: { bandage: 3, plate: 1 } },
    store: { guns: [], ammo: { light: 0, medium: 60, heavy: 0, shell: 0 }, vests: [1, 0, 0], packs: [0, 0, 0], gear: {}, parts: [], goods: ['gold'] } } },
}, async (t) => {
  const { run, ask, shot, say, page } = t, { look } = tools(t);
  await ask(setup);
  await run(1.2);
  let a = await look();
  await shot('20-own');
  say('one lands with one’s own rifle, vest and pack', a.guns.join() === 'kv7' && a.stash.raid?.risk > 1000 && a.stash.on.guns.length === 0, a);
  const risk = a.stash.raid.risk;
  await ask(() => { window.__w.safe = false; const { M, G } = window.__t; G.me.hp = 1; window.__t.put({ ...G.me.move.pos, y: G.me.move.pos.y }, G.yaw); G.me.hp = 1; const foe = [...M.players.values()].find((p) => p.isBot); M.applyDamage(G.me, foe, 900, 'torso', 'kv7', 20, foe.move.pos, false, true); });
  for (let n = 0; n < 8 && (await look()).alive; n++) await run(0.3);
  await run(1);
  a = await look();
  await shot('21-lost');
  say('shot: one is told that it all stays there', !a.alive && /stays here/i.test(await ask(() => document.body.innerText)), a);
  await ask(() => window.__clock.free?.());
  for (let n = 0; n < 40 && !(await page.locator('.results').count()); n++) await run(0.5);
  await run(2.5);
  await shot('22-result');
  const r = await ask(() => ({ t: document.querySelector('.results .r-out')?.textContent, s: document.querySelector('.results .r-score')?.textContent, stash: JSON.parse(localStorage.getItem('frontline.salvage.v1')) }));
  say('the result says what it cost, the store is untouched', r.t === 'Lost on the island' && r.s.includes(risk.toLocaleString('en-US')) && !r.stash.raid && !r.stash.on.guns.length && r.stash.store.goods.length === 1 && r.stash.log[0].lost === risk, r);
});
