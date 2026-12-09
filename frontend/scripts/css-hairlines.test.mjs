// @vitest-environment node
//
// R9 (audit 2026-12): hairline borders must scale with --u like every other
// size, or they look half as heavy on a 4K panel. Each `1px` border keeps the
// plain 1px first, because engines older than Chromium 79 do not know max()
// and would otherwise drop the border altogether; the scaled width follows.
// Plain JS because Vitest does not load CSS and the frontend has no @types/node.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');

function cssFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return cssFiles(path);
    return name.endsWith('.css') ? [path] : [];
  });
}

describe('R9: hairline borders scale with --u', () => {
  const files = cssFiles(src);

  it('found the style sheets', () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it('every 1px border is followed by a scaled width', () => {
    const unscaled = [];
    for (const file of files) {
      const css = readFileSync(file, 'utf8');
      for (const m of css.matchAll(/(border(?:-left|-right|-top|-bottom)?): 1px[^;]*;\s*([^;]*)/g)) {
        const side = m[1].slice('border'.length);
        if (!m[2].startsWith(`border${side}-width: max(1px, calc(1 * var(--u)))`)) unscaled.push(`${file}: ${m[0]}`);
      }
    }
    expect(unscaled).toEqual([]);
  });

  it('no bare px border widths other than the 1px fallback', () => {
    const bare = [];
    for (const file of files) {
      const css = readFileSync(file, 'utf8');
      for (const m of css.matchAll(/border(?:-left|-right|-top|-bottom)?(?:-width)?:\s*([2-9]|\d{2,})px/g)) bare.push(`${file}: ${m[0]}`);
    }
    expect(bare).toEqual([]);
  });
});
