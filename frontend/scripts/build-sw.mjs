/**
 * Injects the real asset list into the built service worker.
 *
 * Runtime caching alone is not enough for a television: the first visit
 * fetches the bundle before the worker controls the page, so a set that is
 * unplugged after one use would start to a blank screen. Precaching the
 * actual build output removes that window.
 */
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
  .filter((f) => f !== './sw.js')
  .sort();

const swPath = join(dist, 'sw.js');
const source = readFileSync(swPath, 'utf8');
const list = ['./', ...assets];
const patched = source.replace(
  /const CORE = \[[^\]]*\];/,
  `const CORE = ${JSON.stringify(list, null, 2)};`,
);

if (patched === source) {
  console.error('build-sw: could not find the CORE list in sw.js');
  process.exit(1);
}

writeFileSync(swPath, patched);
console.log(`build-sw: precaching ${list.length} entries`);
