// The cameras of High Stakes in the running game: the screens of the security office show what is happening, a camera shot out leaves its
// screen dark, and nobody pays for it who is not there.   PORT=… APP=apps/game-client node tests/browser/eyes.mjs [--shots]
import { ingame } from './ingame.mjs';

await ingame('eyes', { map: 'high_stakes', mode: 'tdm', bots: 4 }, async ({ run, ask, shot, say }) => {
  const put = (x, y, z, yaw, pitch = 0) => ask(([x, y, z, yaw, pitch]) => { window.__t.put({ x, y, z }, yaw); window.__t.G.pitch = pitch; }, [x, y, z, yaw, pitch]);
  const state = () => ask(() => { const e = window.__t.G.stage.mapRenderer.eyes; return { ...e.state, dead: [...e.state.dead], on: e.on }; });
  // (the harness draws only the last picture of a run)
  const drawn = async (n) => { for (let i = 0; i < n; i++) await run(0.05); };
  await put(30, 0.05, 12, 0);
  await run(1);
  say('nothing is drawn for the screens while nobody is there', (await state()).drawn === 0);
  const shaders = () => ask(() => Object.keys(window.__t.G.stage.scene.getEngine()._compiledEffects));
  await put(0, 4.85, -13, Math.PI, -0.05);
  await ask(() => (window.__t.G.stage.mapRenderer.eyes.update = () => {}));
  // (what stands near the place comes with shaders of its own, in the background)
  await drawn(44);
  const had = await shaders();
  await ask(() => delete window.__t.G.stage.mapRenderer.eyes.update);
  await drawn(40);
  const a = await state(), has = await shaders();
  say('no shader is built for them beside the game', has.length === had.length, has.filter((x) => !had.includes(x)).map((x) => x.slice(0, 60) + '…' + x.slice(-160)).join(' || '));
  say('all twelve screens are drawn', a.drawn > 14, `${a.drawn} fields, ${a.things} things in the last`);
  await shot('wall');
  await put(-0.6, 4.85, -14.9, Math.PI, -0.1);
  await drawn(30);
  await shot('near');
  // somebody walks into the bar: the picture of that screen changes
  const shots = await ask(() => {
    const t = window.__t, m = t.M, e = t.G.stage.map.machines.find((d) => d.kind === 'house').eyes[1], b = m.map.boxes[e.lens], D = m.destruction, th = D.thingOf(b), o = { x: e.at.x + 2, y: e.at.y, z: e.at.z }, d = { x: -1, y: 0, z: 0 };
    let n = 0;
    while (!D.isGone(th.id) && n < 20) (D.begin(), D.shot(o, d, 4, [], [{ t: 1.95, box: b }], 34, 1), D.end('shot', o, d, 'x'), n++);
    return n;
  });
  await drawn(20);
  const b = await state();
  say('a camera that is shot out leaves its screen dark, only that one', b.dead.filter(Boolean).length === 1 && b.dead[1], `after ${shots} rounds of 34`);
  await shot('dark');
  // the camera itself, from the bar
  await put(19, 0.05, 7, -2.36, -0.55);
  await run(0.6);
  await shot('camera');
  await put(-36, 0.05, 14, -0.8, -0.35);
  await run(0.6);
  await shot('camera2');
});
