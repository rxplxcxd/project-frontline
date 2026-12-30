/**
 * Accounts in the running game, against the makers' own stand-in for the service on this computer (nothing goes to the real one):
 *
 *   npx firebase-tools@14 emulators:start --project frontline-9c8d5 --only auth,firestore      # in the repository; needs Java 21
 *   cd apps/game-client && VITE_ACCOUNTS=9099,8085 BASE=/ npx vite build --outDir <dir>/dist
 *   APP=<dir> node tests/browser/accounts.mjs [--touch] [--shots]
 *
 * Not tested here: the window of Google, which needs Google.
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lobby } from './lobby.mjs';
import { quietMouse, startPreview } from './preview.mjs';

const { chromium } = createRequire(import.meta.url)('playwright'), out = join(dirname(fileURLToPath(import.meta.url)), 'out'), touch = process.argv.includes('--touch'), shots = process.argv.includes('--shots');
mkdirSync(out, { recursive: true });
const PROJECT = 'frontline-9c8d5', AUTH = 'http://127.0.0.1:9099', DB = `http://127.0.0.1:8085/v1/projects/${PROJECT}/databases/(default)/documents`, P = 'frontline.profile.v2';
const mail = `player${Date.now() % 1e7}@example.com`, pass = 'harbor lamp 9';
let bad = 0;
const check = (name, ok, detail = '') => (ok || bad++, console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`));

const preview = await startPreview(Number(process.env.PORT ?? 4196), process.env.APP), browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
async function device(profile) {
  const ctx = await browser.newContext({ viewport: touch ? { width: 844, height: 390 } : { width: 1100, height: 620 }, hasTouch: touch, isMobile: touch }), page = await ctx.newPage(), errors = [], far = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => !/^(http:\/\/127\.0\.0\.1|data:|blob:)/.test(r.url()) && far.push(r.url().slice(0, 80)));
  await quietMouse(page);
  await page.addInitScript(([P, p]) => {
    if (!localStorage.getItem(P)) localStorage.setItem(P, JSON.stringify({ tutorialDone: true, ...p }));
    if (!localStorage.getItem('frontline.settings.v1')) localStorage.setItem('frontline.settings.v1', JSON.stringify({ quality: 'mobile-balanced', map: 'blackwater', mode: 'tdm' }));
  }, [P, profile]);
  await page.goto(preview.url, { waitUntil: 'domcontentloaded' });
  const L = lobby(page, { touch }), until = (f, a, ms = 60000) => page.waitForFunction(f, a, { timeout: ms, polling: 120 });
  await L.ready();
  const press = async (s) => { await page.locator(s).evaluate((b) => b.scrollIntoView({ block: 'center' })); await (touch ? page.locator(s).tap({ timeout: 60000 }) : page.locator(s).click({ timeout: 60000 })); };
  return {
    ctx, page, errors, far, until, press, L,
    shot: (n) => (shots ? page.screenshot({ path: join(out, `account-${n}${touch ? '-touch' : ''}.jpg`), type: 'jpeg', quality: 88, timeout: 120000 }) : null),
    me: () => page.evaluate(() => { const p = window.__frontline.profile; return { name: p.name, level: p.level, credits: p.credits, xp: p.totalXp, matches: p.stats.matches }; }),
    async data() { await L.go('settings'); await L.press('.p-settings [role="tab"], .p-settings button', 'Profile data'); },
    // what a match does to the profile, through the same door as everything that is saved
    earn: (id, xp, credits) => page.evaluate(([id, xp, credits]) => { const F = window.__frontline, p = F.profile; p.totalXp += xp; p.xp += xp; p.credits += credits; p.stats.matches++; p.booked.unshift(id); p.history.unshift({ id, date: new Date().toISOString(), mode: 'tdm', map: 'blackwater', result: 'win', kills: 3, deaths: 1, xp }); F.menu.save(); }, [id, xp, credits]),
    async sign(m, w, id = '#acc-enter') { await press('#account'); await page.fill('.acc input[type=email]', m); await page.fill('.acc input[type=password]', w); await press(id); },
  };
}
const cloud = async (uid, token) => fetch(`${DB}/profiles/${uid}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
const rest = async (m, w, what = 'signInWithPassword') => (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:${what}?key=x`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: m, password: w, returnSecureToken: true }) })).json();

try {
  const a = await device({ name: 'Marlow', level: 5, xp: 100, totalXp: 6000, credits: 2000, stats: { kills: 40, matches: 6 } });
  await a.data();
  check('without an account nothing is loaded from it and nobody is asked', !a.far.length && !(await a.page.evaluate(() => performance.getEntriesByType('resource').some((r) => /\/fire-/.test(r.name)))), a.far.join(' '));
  await a.press('#account');
  await a.until(() => !document.querySelector('#acc-google').disabled);
  await a.shot('sign');
  const fits = await a.page.evaluate(() => { const m = document.querySelector('.modal').getBoundingClientRect(); return m.top >= 0 && m.bottom <= innerHeight && document.querySelector('.modal').scrollWidth <= m.width + 1; });
  check('the window fits on the screen', fits);
  await a.page.fill('.acc input[type=email]', mail);
  await a.page.fill('.acc input[type=password]', 'short');
  await a.press('#acc-new');
  await a.until(() => /8 characters/.test(document.querySelector('.acc-note').textContent));
  await a.page.fill('.acc input[type=password]', pass);
  await a.press('#acc-enter');
  await a.until(() => /wrong/.test(document.querySelector('.acc-note').textContent));
  check('a short password and an unknown account are told in words', true);
  await a.press('#acc-new');
  await a.until(() => /example\.com\. Saved/.test(document.querySelector('.set-row .ds')?.textContent ?? ''));
  const letters = async () => (await (await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/oobCodes`)).json()).oobCodes.filter((x) => x.email === mail).map((x) => x.requestType);
  check('a new account: signed in, saved, and a letter to confirm the e-mail', (await letters()).join() === 'VERIFY_EMAIL');

  const { localId: uid, idToken } = await rest(mail, pass), doc = await (await cloud(uid, idToken)).json(), f = doc.fields.profile.mapValue.fields;
  check('the account holds the progress', f.name.stringValue === 'Marlow' && +f.credits.integerValue === 2000 && +f.totalXp.integerValue === 6000);

  // ---- the fence round it
  const other = await rest(`x${mail}`, pass, 'signUp'), put = (id, token, fields) => fetch(`${DB}/profiles/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ fields }) });
  const codes = [(await cloud(uid)).status, (await cloud(uid, other.idToken)).status, (await put(uid, other.idToken, doc.fields)).status, (await put(other.localId, other.idToken, { rev: { integerValue: 1 }, junk: { stringValue: 'x' } })).status, (await fetch(`${DB}/other/1`, { headers: { Authorization: `Bearer ${idToken}` } })).status, (await fetch(`${DB}/profiles`, { headers: { Authorization: `Bearer ${idToken}` } })).status, (await put(uid, idToken, doc.fields)).status];
  check('nobody reads or writes another profile, anything else, a list, or an old state', codes.every((c) => c === 403), codes.join(' '));

  // ---- a second device
  const b = await device({ name: 'Fresh' });
  await b.data();
  await b.sign(mail, pass);
  await b.until(() => window.__frontline.profile.totalXp === 6000);
  check('a new device takes over the progress without a question', (await b.me()).name === 'Marlow' && !(await b.page.locator('.modal .swap').count()));
  await b.until(() => /Saved/.test(document.querySelector('.set-row .ds')?.textContent ?? ''));
  const now = async (d) => { await d.press('#account'); await d.press('#acc-now'); await d.until(() => /^Saved/.test(document.querySelector('#acc-state').textContent)); await d.shot('manage'); await d.press('.modal .btn:text-is("Close")'); };
  await a.earn('m-a', 900, 120);
  await b.earn('m-b', 700, 80);
  await now(a);
  await now(b);
  await now(a);
  const [ma, mb] = [await a.me(), await b.me()];
  check('both played: each has what both earned', ma.xp === 7600 && ma.credits === 2200 && ma.matches === 8 && JSON.stringify(ma) === JSON.stringify(mb), JSON.stringify([ma, mb]));

  // ---- without a line, and by itself
  await b.ctx.setOffline(true);
  await b.earn('m-c', 500, 10);
  await b.press('#account');
  await b.press('#acc-now');
  await b.until(() => /No connection/.test(document.querySelector('#acc-state').textContent));
  await b.press('.modal .btn:text-is("Close")');
  await b.ctx.setOffline(false);
  await b.until(() => /Saved/.test(document.querySelector('.set-row .ds')?.textContent ?? ''), undefined, 90000);
  check('without a line it says so, and goes on by itself when it is back', true);
  await a.page.reload();
  await a.L.ready();
  await a.until(() => window.__frontline.profile.totalXp === 8100, undefined, 60000);
  check('after a reload one is still signed in and has what the other device earned', (await a.me()).matches === 9);

  // ---- two pasts
  const c = await device({ name: 'Second', level: 3, xp: 0, totalXp: 2200, credits: 900, stats: { matches: 2 } });
  await c.data();
  await c.sign(mail, pass);
  await c.until(() => document.querySelector('.modal .swap'));
  await c.shot('which');
  const w = (await c.page.locator('.modal .swap').innerText()).replace(/\s+/g, ' ');
  check('two pasts: one is asked which goes on, with what is in each', /Second/.test(w) && /Marlow/.test(w) && /2,210/.test(w), w);
  await c.press('.modal .btn:text-is("Add both up")');
  await c.until(() => window.__frontline.profile.totalXp === 10300);
  check('added up: points and matches of both', (await c.me()).matches === 11);

  // ---- letters, out, gone
  await c.until(() => /Saved/.test(document.querySelector('.set-row .ds')?.textContent ?? ''));
  await c.press('#account');
  await c.press('#acc-leave');
  await c.until(() => /without an account/.test(document.querySelector('.set-row .ds')?.textContent ?? ''));
  check('signed out: the progress stays on the device', (await c.me()).xp === 10300);
  await c.press('#account');
  await c.page.fill('.acc input[type=email]', mail);
  await c.press('#acc-forgot');
  await c.until(() => /on its way/.test(document.querySelector('.acc-note').textContent));
  check('a forgotten password: a letter with a link', (await letters()).includes('PASSWORD_RESET'));
  await c.press('.modal .btn:text-is("Close")');
  await c.sign(mail, pass);
  await c.until(() => document.querySelector('.modal .swap') || /Saved/.test(document.querySelector('.set-row .ds')?.textContent ?? ''));
  if (await c.page.locator('.modal .swap').count()) await c.press('.modal .btn:text-is("Account")');
  await c.until(() => /Saved/.test(document.querySelector('.set-row .ds')?.textContent ?? ''));
  await c.press('#account');
  await c.press('#acc-erase');
  await c.press('.modal .btn:text-is("Delete")');
  await c.until(() => /without an account/.test(document.querySelector('.set-row .ds')?.textContent ?? ''));
  const gone = await rest(mail, pass), left = await fetch(`${DB}/profiles/${uid}`, { headers: { Authorization: 'Bearer owner' } });
  check('deleted: account and progress are gone from the service, not from the device', !!gone.error && left.status === 404 && (await c.me()).xp === 10300, `${gone.error?.message} ${left.status}`);
  await b.page.evaluate(() => window.dispatchEvent(new Event('online')));
  await b.until(() => /without an account/.test(document.querySelector('.set-row .ds')?.textContent ?? ''), undefined, 90000);
  const back = await fetch(`${DB}/profiles/${uid}`, { headers: { Authorization: 'Bearer owner' } });
  check('another device that was signed in notices, and does not put it back', back.status === 404 && (await b.me()).xp >= 8100, back.status);
  const errors = [a, b, c].flatMap((d) => d.errors);
  check('no errors on the page', !errors.length, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('ran to the end', false, e.stack?.split('\n').slice(0, 4).join(' '));
  for (const [i, x] of browser.contexts().entries()) await x.pages()[0]?.screenshot({ path: join(out, `account-stuck${i}.jpg`), type: 'jpeg', timeout: 60000 }).catch(() => {});
}
await browser.close();
preview.stop();
process.exit(bad ? 1 : 0);
