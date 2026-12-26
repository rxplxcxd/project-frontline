#!/usr/bin/env node
// Checks the documents: every relative link leads to a file, every table row has as many cells as its head.
//   node tools/links.mjs
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const files = ['CLAUDE.md', 'README.md', ...['documentation', 'content'].flatMap((d) => readdirSync(join(root, d), { recursive: true }).filter((f) => f.endsWith('.md')).map((f) => join(d, f)))];
let bad = 0;
const say = (m) => { bad++; console.log(m); };
const cells = (l) => l.replace(/`[^`]*`/g, '').replace(/\\\|/g, '').trim().split('|').length;
for (const f of files) {
  const lines = readFileSync(join(root, f), 'utf8').split('\n');
  let head = 0, code = false;
  lines.forEach((l, i) => {
    if (l.startsWith('```')) code = !code;
    if (code) return;
    for (const m of l.matchAll(/\]\(([^)\s#]+)(#[^)]*)?\)/g)) if (!/^[a-z]+:/.test(m[1]) && !existsSync(join(root, dirname(f), decodeURI(m[1])))) say(`${f}:${i + 1} leads nowhere: ${m[1]}`);
    if (!l.startsWith('|')) { head = 0; return; }
    const n = cells(l);
    if (!head) head = n; else if (n !== head) say(`${f}:${i + 1} row has ${n - 2} cells, head ${head - 2}`);
  });
}
console.log(bad ? `${bad} faults` : `${files.length} documents, all links and tables in order`);
process.exit(bad ? 1 : 0);
