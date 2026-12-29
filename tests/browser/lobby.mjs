// How the tests use the main menu: they press what a player presses, at the place on the screen where it
// is, and only if nothing lies over it. Signs in the hall hover, so nothing here waits for them to stand still.

/** Runs in the page: where the control is, and what is in the way. */
const find = ({ sel, text }) => {
  const all = [...document.querySelectorAll(sel)].filter((e) => !text || (e.textContent ?? '').includes(text));
  for (const e of all) {
    let r = e.getBoundingClientRect();
    if (!r.width || !r.height || e.disabled || e.closest('[inert]')) continue;
    if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) {
      e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      r = e.getBoundingClientRect();
    }
    let x = r.left + r.width / 2, y = r.top + r.height / 2, top = document.elementFromPoint(x, y);
    // farther down in its own list: one scrolls there
    if (top && !e.contains(top) && !(top.tagName === 'LABEL' && top.contains(e))) {
      e.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      r = e.getBoundingClientRect();
      (x = r.left + r.width / 2), (y = r.top + r.height / 2), (top = document.elementFromPoint(x, y));
    }
    if (top && (e.contains(top) || (top.tagName === 'LABEL' && top.contains(e)))) return { x, y, w: r.width, h: r.height, text: (e.textContent ?? '').trim() };
    return { over: top ? `${top.tagName}.${top.className}` : 'nothing', x, y, w: r.width, h: r.height };
  }
  return { none: all.length };
};

export function lobby(page, { touch = false, patience = 60000 } = {}) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const at = async (sel, text, wait = patience) => {
    const end = Date.now() + wait;
    for (;;) {
      const f = await page.evaluate(find, { sel, text });
      if (f.x !== undefined && !f.over) return f;
      if (Date.now() > end) throw new Error(`cannot press ${sel}${text ? ` "${text}"` : ''}: ${f.over ? `${f.over} lies over it at ${Math.round(f.x)}, ${Math.round(f.y)}` : `${f.none} of them, none can be seen`}`);
      await sleep(150);
    }
  };
  const me = {
    at,
    /** Presses a control; the answer is where it was and what it said. */
    async press(sel, text, wait) {
      const f = await at(sel, text, wait);
      if (touch) await page.touchscreen.tap(f.x, f.y);
      else await page.mouse.click(f.x, f.y);
      return f;
    },
    /** The hall is there and the camera at rest. */
    async ready(wait = 300000) {
      await page.waitForFunction(() => {
        const m = document.querySelector('.menu');
        return window.__frontline?.hall?.resting && m && !m.hidden && !document.querySelector('.deploying') && !document.querySelector('#boot:not(.hide)');
      }, null, { timeout: wait, polling: 200 });
    },
    /** To a place of the hall: by its sign at home, by the row at the top elsewhere; upright always by way of home. */
    async go(place) {
      const now = await page.evaluate(() => [document.querySelector('.menu').dataset.at, document.querySelector('.menu').dataset.fit]);
      if (now[0] === place) return;
      if (now[0] === 'home') await me.press(`.mn-sign[data-to="${place}"]`);
      else if (place === 'home') return me.home();
      else if (now[1] === 'tall') return (await me.home(), me.go(place));
      else await me.press(`.mn-strip [data-to="${place}"]`);
      await me.there(place);
    },
    /** The controls of the place have appeared and stand still. */
    there: (place, wait = patience) => page.waitForFunction((p) => document.querySelector('.menu').dataset.at === p && (p === 'home' ? !document.querySelector('.mn-home').inert : !!document.querySelector(`.p-${p}`)) && window.__frontline.hall.resting && !document.getAnimations().some((a) => a.playState === 'running' && a.effect?.target?.closest?.('.mn-page')), place, { timeout: wait, polling: 150 }),
    async home() {
      while ((await page.evaluate(() => document.querySelector('.menu').dataset.at)) !== 'home') {
        await me.press('.mn-back');
        await sleep(250);
      }
      await me.there('home');
    },
    tab: (id) => me.press(`.mn-page [data-tab="${id}"]`),
    /** Chooses what is played and where, as far as the button that starts it. */
    async choose({ mode, map, skill } = {}) {
      await me.go('play');
      const step = () => page.evaluate(() => document.querySelector('.p-play').dataset.step);
      if ((await step()) !== 'match') await me.press('.mn-back');
      await me.press('[data-open="mode"]');
      await me.press(`[data-mode="${mode ?? 'tdm'}"]`);
      if (map && !(await page.evaluate(() => document.querySelector('[data-open="map"]').disabled))) {
        await me.press('[data-open="map"]');
        await me.press(`[data-map="${map}"]`);
      }
      if (skill) {
        await me.press('[data-open="foes"]');
        await me.press('.p-play .seg button', skill);
        await me.press('.mn-go .btn.primary');
      }
    },
    deploy: () => me.press('.mn-go .btn.primary'),
    async play(what) {
      await me.choose(what);
      await me.deploy();
    },
  };
  return me;
}
