import { describe, expect, it } from 'vitest';
import { FocusRect, mapKey, pickNeighbour } from '../services/navigation';

/** A shortcut rail: eight tiles in a row, plus a footer button below. */
function rail(): FocusRect[] {
  const tiles: FocusRect[] = Array.from({ length: 8 }, (_, i) => ({
    id: `t${i}`,
    x: 100 + i * 200,
    y: 800,
    width: 150,
    height: 150,
    group: 'shortcuts',
  }));
  tiles.push({ id: 'footer', x: 100, y: 1000, width: 300, height: 60, group: 'bottom' });
  tiles.push({ id: 'clock', x: 1500, y: 80, width: 300, height: 120, group: 'top' });
  return tiles;
}

describe('pickNeighbour', () => {
  it('moves right along a row', () => {
    expect(pickNeighbour(rail(), 't0', 'right')).toBe('t1');
    expect(pickNeighbour(rail(), 't3', 'right')).toBe('t4');
  });

  it('moves left along a row', () => {
    expect(pickNeighbour(rail(), 't4', 'left')).toBe('t3');
  });

  it('returns null at the end of a row', () => {
    expect(pickNeighbour(rail(), 't7', 'right')).toBeNull();
    expect(pickNeighbour(rail(), 't0', 'left')).toBeNull();
  });

  it('moves down to the footer rather than diagonally across the row', () => {
    expect(pickNeighbour(rail(), 't0', 'down')).toBe('footer');
  });

  it('moves up to the nearest element above', () => {
    expect(pickNeighbour(rail(), 't7', 'up')).toBe('clock');
  });

  it('skips disabled items', () => {
    const rects = rail().map((r) => (r.id === 't1' ? { ...r, disabled: true } : r));
    expect(pickNeighbour(rects, 't0', 'right')).toBe('t2');
  });

  it('falls back to the first item when the current id is unknown', () => {
    expect(pickNeighbour(rail(), 'ghost', 'right')).toBe('t0');
  });

  it('returns null when nothing is focusable', () => {
    expect(pickNeighbour([], 'anything', 'up')).toBeNull();
  });

  it('prefers the same group when distances tie', () => {
    const rects: FocusRect[] = [
      { id: 'cur', x: 0, y: 0, width: 100, height: 100, group: 'a' },
      { id: 'other', x: 300, y: 0, width: 100, height: 100, group: 'b' },
      { id: 'same', x: 300, y: 0, width: 100, height: 100, group: 'a' },
    ];
    expect(pickNeighbour(rects, 'cur', 'right')).toBe('same');
  });
});

describe('mapKey', () => {
  const k = (key: string, keyCode = 0) => mapKey({ key, keyCode } as KeyboardEvent);

  it('maps the four arrows', () => {
    expect(k('ArrowUp')).toBe('up');
    expect(k('ArrowDown')).toBe('down');
    expect(k('ArrowLeft')).toBe('left');
    expect(k('ArrowRight')).toBe('right');
  });

  it('maps Enter and Space to OK', () => {
    expect(k('Enter')).toBe('ok');
    expect(k(' ')).toBe('ok');
  });

  it('maps the several spellings of Back', () => {
    expect(k('Escape')).toBe('back');
    expect(k('Backspace')).toBe('back');
    expect(k('GoBack')).toBe('back');
    expect(k('Unidentified', 10009)).toBe('back'); // Tizen
    expect(k('Unidentified', 461)).toBe('back'); // webOS
  });

  it('ignores keys that are not remote keys', () => {
    expect(k('q')).toBeNull();
    expect(k('F5')).toBeNull();
  });
});

describe('row discipline', () => {
  /** Footer buttons sit below a rail of tiles; Right must stay in the footer. */
  const layout: FocusRect[] = [
    ...Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, x: 72 + i * 188, y: 750, width: 150, height: 150, group: 'shortcuts' })),
    { id: 'wallpapers', x: 70, y: 995, width: 310, height: 40, group: 'bottom' },
    { id: 'prev', x: 1350, y: 995, width: 90, height: 40, group: 'bottom' },
    { id: 'next', x: 1470, y: 995, width: 70, height: 40, group: 'bottom' },
    { id: 'exit', x: 1570, y: 995, width: 280, height: 40, group: 'bottom' },
  ];

  it('stays in the footer instead of jumping diagonally into the rail', () => {
    expect(pickNeighbour(layout, 'wallpapers', 'right')).toBe('prev');
    expect(pickNeighbour(layout, 'prev', 'right')).toBe('next');
    expect(pickNeighbour(layout, 'next', 'right')).toBe('exit');
    expect(pickNeighbour(layout, 'exit', 'right')).toBeNull();
  });

  it('walks the whole footer back to the start', () => {
    expect(pickNeighbour(layout, 'exit', 'left')).toBe('next');
    expect(pickNeighbour(layout, 'prev', 'left')).toBe('wallpapers');
    expect(pickNeighbour(layout, 'wallpapers', 'left')).toBeNull();
  });

  it('moves up from the footer into the rail', () => {
    expect(pickNeighbour(layout, 'wallpapers', 'up')).toBe('t0');
    // Nothing in the rail sits directly above the exit button, so the
    // cross-row fallback picks the nearest tile rather than going nowhere.
    expect(pickNeighbour(layout, 'exit', 'up')).toBe('t7');
  });

  it('moves down from the rail into whatever sits below it', () => {
    expect(pickNeighbour(layout, 't0', 'down')).toBe('wallpapers');
    // 't7' overlaps 'next' horizontally, so that is the honest target.
    expect(pickNeighbour(layout, 't7', 'down')).toBe('next');
  });
});
