/**
 * Which tests a change makes necessary.
 *
 *   node tools/due.mjs                 what has to run for the present state, and what still counts
 *   node tools/due.mjs --since <rev>   what everything changed since then touches, without looking at old results
 *   node tools/due.mjs --passed smoke=28/28 touch=52/52   notes results for the present state
 *
 * Every test names the files it looks at (tests/plan.json). Their contents make a stamp; a result in tests/passed.json counts for
 * exactly that stamp. So a result can never be used for code it has not seen, and nothing runs twice for the same code. What no test
 * names (documents, tools) needs none. Before a release `tests/browser/` runs in full once, on the build that is published.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
const plan = JSON.parse(readFileSync(join(root, 'tests/plan.json'), 'utf8')), store = join(root, 'tests/passed.json');
const passed = existsSync(store) ? JSON.parse(readFileSync(store, 'utf8')) : {};

/** Files and the hash of what is in them, changes that are not committed yet included. */
const files = new Map(git('ls-files', '-s').split('\n').filter(Boolean).map((l) => [l.slice(l.indexOf('\t') + 1), l.split(' ')[1]]));
for (const l of git('status', '--porcelain', '-uall').split('\n').filter(Boolean)) {
  const f = l.slice(3).split(' -> ').pop().replace(/^"|"$/g, '');
  if (!existsSync(join(root, f))) files.delete(f);
  else if (!f.startsWith('.asset-cache') && !f.endsWith('node_modules')) files.set(f, createHash('sha1').update(readFileSync(join(root, f))).digest('hex') + '*');
}

const looksAt = (name) => {
  const t = plan.tests[name];
  return [...(t.base ? plan.always : []), ...t.on.flatMap((g) => plan.groups[g] ?? [g]), `tests/browser/${name}.mjs`];
};
const under = (f, list) => list.some((p) => (p.endsWith('/') ? f.startsWith(p) : f === p));
const stamp = (name) => {
  const list = looksAt(name), h = createHash('sha1');
  for (const [f, x] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) if (under(f, list)) h.update(`${f} ${x.replace('*', '')}\n`);
  return h.digest('hex').slice(0, 12);
};

const args = process.argv.slice(2), names = Object.keys(plan.tests);
if (args[0] === '--passed') {
  // a hash of a file that is not committed is of another kind: results belong to a commit
  if ([...files].some(([f, x]) => x.endsWith('*') && names.some((n) => under(f, looksAt(n))))) throw new Error('commit first: a result belongs to a commit');
  const head = git('rev-parse', '--short', 'HEAD').trim();
  for (const a of args.slice(1)) {
    const [n, r] = a.split('=');
    if (!plan.tests[n]) throw new Error(`no test "${n}"`);
    const [got, of] = r.split('/').map(Number);
    if (!(got > 0) || got !== of) throw new Error(`${n}: only full marks are noted, not ${r}`);
    passed[n] = { stamp: stamp(n), result: r, commit: head, on: new Date().toISOString().slice(0, 10) };
  }
  writeFileSync(store, JSON.stringify(passed, null, 2) + '\n');
} else if (args[0] === '--since') {
  const changed = git('diff', '--name-only', args[1]).split('\n').filter(Boolean);
  for (const n of names) {
    const hit = changed.filter((f) => under(f, looksAt(n)));
    if (hit.length) console.log(`${n.padEnd(9)} ${plan.tests[n].run}   because of ${hit.slice(0, 3).join(', ')}${hit.length > 3 ? ` and ${hit.length - 3} more` : ''}`);
  }
} else {
  for (const n of names) {
    const p = passed[n], ok = p?.stamp === stamp(n);
    console.log(`${ok ? 'counts' : 'RUN   '} ${n.padEnd(9)} ${ok ? `${p.result} on ${p.commit}, ${p.on}` : plan.tests[n].run}`);
  }
}
