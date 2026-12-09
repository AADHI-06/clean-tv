/**
 * Injects the real asset list into the built service worker.
 *
 * Runtime caching alone is not enough for a television: the first visit
 * fetches the bundle before the worker controls the page, so a set that is
 * unplugged after one use would start to a blank screen. Precaching the
 * actual build output removes that window.
 *
 * Two things are deliberately left out or varied:
 *  - `wallpapers/` — a published laptop library can be hundreds of MB. The
 *    dashboard imports it into IndexedDB on request; precaching it as well
 *    would download every image twice at install time, and `cache.addAll`
 *    is all-or-nothing, so one bad image would leave the TV with no offline
 *    shell at all.
 *  - the cache name is derived from the precached bytes, so a new build
 *    installs into a fresh cache and the old one (with its superseded
 *    hashed assets) is deleted on activate instead of growing forever.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, posix, relative, resolve } from 'node:path';

const dist = resolve(process.argv[2] ?? 'dist');

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const assets = walk(dist)
  .map((f) => './' + posix.join(...relative(dist, f).split(/[\\/]/)))
  .filter((f) => f !== './sw.js' && !f.startsWith('./wallpapers/'))
  .sort();

const digest = createHash('sha256');
for (const f of assets) {
  digest.update(f);
  digest.update(readFileSync(join(dist, f.slice(2))));
}
const cacheName = `personal-tv-shell-${digest.digest('hex').slice(0, 12)}`;

const swPath = join(dist, 'sw.js');
const source = readFileSync(swPath, 'utf8');
const list = ['./', ...assets];
const withCore = source.replace(
  /const CORE = \[[^\]]*\];/,
  `const CORE = ${JSON.stringify(list, null, 2)};`,
);
const patched = withCore.replace(/const CACHE = '[^']*';/, `const CACHE = '${cacheName}';`);

if (withCore === source || patched === withCore) {
  console.error('build-sw: could not find the CORE list or CACHE name in sw.js');
  process.exit(1);
}

writeFileSync(swPath, patched);
console.log(`build-sw: precaching ${list.length} entries into ${cacheName}`);
