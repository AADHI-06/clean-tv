// @vitest-environment node
//
// Regression test for the offline shell's precache list (audit 2026-12).
// Plain JS because the frontend has no @types/node, and adding one only for
// this test is not worth a dependency.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, 'build-sw.mjs');
const template = join(here, '..', 'public', 'sw.js');

function fakeDist(extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ptv-sw-'));
  mkdirSync(join(dir, 'assets'));
  copyFileSync(template, join(dir, 'sw.js'));
  writeFileSync(join(dir, 'index.html'), '<html></html>');
  writeFileSync(join(dir, 'assets', 'index-abc.js'), 'console.log(1)');
  for (const [rel, body] of Object.entries(extra)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), body);
  }
  return dir;
}

function build(dir) {
  execFileSync(process.execPath, [script, dir], { stdio: 'pipe' });
  const sw = readFileSync(join(dir, 'sw.js'), 'utf8');
  const core = JSON.parse(sw.match(/const CORE = (\[[^\]]*\]);/)[1]);
  const cache = sw.match(/const CACHE = '([^']*)';/)[1];
  return { core, cache };
}

describe('build-sw precache list', () => {
  const dirs = [];
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

  it('precaches the shell but never a published wallpaper library', () => {
    const dir = fakeDist({
      'wallpapers/manifest.json': '{}',
      'wallpapers/nature/huge.jpg': 'x'.repeat(1000),
      'icons/youtube.png': 'png',
    });
    dirs.push(dir);
    const { core } = build(dir);
    expect(core).toContain('./index.html');
    expect(core).toContain('./assets/index-abc.js');
    expect(core.some((f) => f.startsWith('./wallpapers/'))).toBe(false);
    expect(core).not.toContain('./sw.js');
  });

  it('names the cache after the build, so a new build replaces the old cache', () => {
    const a = fakeDist();
    const b = fakeDist({ 'assets/index-abc.js': 'console.log(2)' });
    const c = fakeDist();
    dirs.push(a, b, c);
    const first = build(a).cache;
    expect(first).toMatch(/^personal-tv-shell-[0-9a-f]{12}$/);
    expect(build(b).cache).not.toBe(first);
    expect(build(c).cache).toBe(first);
  });

  it('a new wallpaper alone does not invalidate the shell cache', () => {
    const a = fakeDist();
    const b = fakeDist({ 'wallpapers/nature/new.jpg': 'y' });
    dirs.push(a, b);
    expect(build(b).cache).toBe(build(a).cache);
  });
});
