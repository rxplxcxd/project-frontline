// Takes single files out of a ZIP on a server: reads its directory with range requests and downloads only the
// entries that are wanted, each checked against the checksum in the archive. For packs of hundreds of MB of which
// a handful of recordings is used.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { crc32, inflateRawSync } from 'node:zlib';
import { politeFetch, sha256 } from './store.mjs';

async function part(url, range) {
  const r = await politeFetch(url, { headers: { Range: `bytes=${range}` } });
  if (r.status !== 206) throw new Error(`${r.status} for a part of ${url}: the server does not serve parts, fetch the whole pack`);
  return { bytes: Buffer.from(await r.arrayBuffer()), whole: Number(r.headers.get('content-range')?.split('/')[1]) };
}

/** Everything in the archive: `{ name, method, packed, size, crc, at }`. */
export async function zipEntries(url) {
  const { bytes: tail, whole } = await part(url, '-66000');
  const end = tail.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (end < 0) throw new Error(`no ZIP directory at the end of ${url}`);
  const size = tail.readUInt32LE(end + 12), at = tail.readUInt32LE(end + 16);
  if (at === 0xffffffff) throw new Error(`${url} is a ZIP64 archive, fetch the whole pack`);
  const { bytes: dir } = await part(url, `${at}-${at + size - 1}`);
  const out = [];
  for (let p = 0; p + 46 <= dir.length && dir.readUInt32LE(p) === 0x02014b50; ) {
    const n = dir.readUInt16LE(p + 28);
    out.push({ method: dir.readUInt16LE(p + 10), crc: dir.readUInt32LE(p + 16), packed: dir.readUInt32LE(p + 20), size: dir.readUInt32LE(p + 24), at: dir.readUInt32LE(p + 42), name: dir.toString('utf8', p + 46, p + 46 + n) });
    p += 46 + n + dir.readUInt16LE(p + 30) + dir.readUInt16LE(p + 32);
  }
  return Object.assign(out, { whole });
}

/** Downloads the entries whose path matches `want` into `dir`, keeping their folders. */
export async function zipPick(url, want, dir) {
  const root = resolve(dir), got = [];
  for (const e of (await zipEntries(url)).filter((x) => !x.name.endsWith('/') && !x.name.includes('__MACOSX') && want.test(x.name))) {
    const to = resolve(root, e.name);
    if (!to.startsWith(root + sep)) throw new Error(`refusing path outside target: ${e.name}`);
    const { bytes: head } = await part(url, `${e.at}-${e.at + 29}`);
    const from = e.at + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
    const { bytes: packed } = await part(url, `${from}-${from + e.packed - 1}`);
    const data = e.method === 8 ? inflateRawSync(packed) : packed;
    if (data.length !== e.size || crc32(data) !== e.crc) throw new Error(`${e.name} arrived damaged`);
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, data);
    got.push({ name: e.name, bytes: data.length, sha256: sha256(data) });
  }
  if (!got.length) throw new Error(`nothing in ${url} matches ${want}`);
  return got;
}
