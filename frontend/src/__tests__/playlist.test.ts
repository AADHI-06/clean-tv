import { describe, expect, it } from 'vitest';
import { Playlist } from '../services/playlist';

const ids = ['a', 'b', 'c', 'd'];

describe('Playlist sequential', () => {
  it('advances in order and wraps', () => {
    const p = new Playlist(ids);
    expect(p.currentId()).toBe('a');
    expect(p.next()).toBe('b');
    expect(p.next()).toBe('c');
    expect(p.next()).toBe('d');
    expect(p.next()).toBe('a');
  });

  it('goes backwards and wraps', () => {
    const p = new Playlist(ids);
    expect(p.previous()).toBe('d');
    expect(p.previous()).toBe('c');
  });

  it('handles an empty library', () => {
    const p = new Playlist([]);
    expect(p.currentId()).toBeNull();
    expect(p.next()).toBeNull();
    expect(p.previous()).toBeNull();
  });

  it('handles a single wallpaper', () => {
    const p = new Playlist(['only']);
    expect(p.next()).toBe('only');
    expect(p.previous()).toBe('only');
  });
});

describe('Playlist shuffle', () => {
  const rng = () => 0.42; // deterministic

  it('visits every item exactly once per pass', () => {
    const p = new Playlist(ids, 'shuffle', rng);
    const seen = new Set<string>([p.currentId()!]);
    for (let i = 0; i < ids.length - 1; i++) seen.add(p.next()!);
    expect(seen.size).toBe(ids.length);
  });

  it('reshuffles after a full pass instead of repeating the permutation', () => {
    let calls = 0;
    const p = new Playlist(ids, 'shuffle', () => {
      calls++;
      return 0.3;
    });
    const before = calls;
    for (let i = 0; i < ids.length; i++) p.next();
    expect(calls).toBeGreaterThan(before);
  });
});

describe('Playlist library changes', () => {
  it('keeps showing the same wallpaper when the list changes', () => {
    const p = new Playlist(ids);
    p.next();
    expect(p.currentId()).toBe('b');
    p.setItems(['x', 'b', 'y']);
    expect(p.currentId()).toBe('b');
  });

  it('keeps the current wallpaper when the mode flips', () => {
    const p = new Playlist(ids, 'sequential', () => 0.5);
    p.next();
    const before = p.currentId();
    p.setMode('shuffle');
    expect(p.currentId()).toBe(before);
    expect(p.getMode()).toBe('shuffle');
  });

  it('jumpTo reports whether the wallpaper exists', () => {
    const p = new Playlist(ids);
    expect(p.jumpTo('c')).toBe(true);
    expect(p.currentId()).toBe('c');
    expect(p.jumpTo('zzz')).toBe(false);
  });

  it('copes when the current wallpaper is deleted', () => {
    const p = new Playlist(ids);
    p.jumpTo('d');
    p.setItems(['a', 'b']);
    expect(['a', 'b']).toContain(p.currentId());
  });
});
