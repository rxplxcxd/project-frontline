// Starts `vite preview` for the built client and stops it again.
// Runs vite's own entry with node (not through npx): killing an npx wrapper left the real server
// running, and the next run on that port silently tested whatever build the old server held.
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function answers(url) {
  try {
    return (await fetch(url)).ok;
  } catch {
    return false;
  }
}

/** @returns {Promise<{ url: string, proc: import('node:child_process').ChildProcess, stop: () => void }>} */
export async function startPreview(port, appDir = join(root, 'apps/game-client')) {
  const url = `http://127.0.0.1:${port}/`;
  if (await answers(url)) throw new Error(`port ${port} already serves something (a leftover preview?) – stop it first`);
  const vite = join(root, 'node_modules/vite/bin/vite.js');
  const proc = spawn(process.execPath, [vite, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], {
    cwd: appDir,
    env: { ...process.env, BASE: '/' },
    stdio: 'pipe',
  });
  let exited = false;
  proc.on('exit', () => (exited = true));
  for (let i = 0; i < 200 && !exited; i++) {
    if (await answers(url)) break;
    await sleep(200);
  }
  if (exited) throw new Error(`vite preview on ${port} exited during start`);
  return { url, proc, stop: () => proc.kill('SIGTERM') };
}
