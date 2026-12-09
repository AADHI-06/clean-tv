import { SlideshowMode } from '../types';

/**
 * Pure slideshow ordering. No DOM, no storage, no timers — so rotation
 * behaviour can be tested exactly.
 */
export class Playlist {
  private ids: string[] = [];
  private order: number[] = [];
  private cursor = 0;
  private mode: SlideshowMode;
  private rng: () => number;

  constructor(ids: string[], mode: SlideshowMode = 'sequential', rng: () => number = Math.random) {
    this.mode = mode;
    this.rng = rng;
    this.setItems(ids);
  }

  setItems(ids: string[]): void {
    const current = this.currentId();
    this.ids = [...ids];
    this.rebuildOrder();
    // Keep showing the same wallpaper across a collection edit when possible.
    if (current) {
      const pos = this.order.findIndex((i) => this.ids[i] === current);
      if (pos >= 0) this.cursor = pos;
    }
  }

  setMode(mode: SlideshowMode): void {
    if (mode === this.mode) return;
    const current = this.currentId();
    this.mode = mode;
    this.rebuildOrder();
    if (current) {
      const pos = this.order.findIndex((i) => this.ids[i] === current);
      if (pos >= 0) this.cursor = pos;
    }
  }

  getMode(): SlideshowMode {
    return this.mode;
  }

  size(): number {
    return this.ids.length;
  }

  currentId(): string | null {
    if (this.order.length === 0) return null;
    const idx = this.order[this.cursor % this.order.length];
    return this.ids[idx] ?? null;
  }

  /** Jumps to a specific wallpaper; returns false when it is not present. */
  jumpTo(id: string): boolean {
    const pos = this.order.findIndex((i) => this.ids[i] === id);
    if (pos < 0) return false;
    this.cursor = pos;
    return true;
  }

  next(): string | null {
    if (this.order.length === 0) return null;
    const shown = this.currentId();
    this.cursor = (this.cursor + 1) % this.order.length;
    // A new shuffle pass each time the deck is exhausted, so a shuffled
    // slideshow does not repeat the same permutation forever.
    if (this.mode === 'shuffle' && this.cursor === 0) {
      this.rebuildOrder(true);
      // The new pass must not open with the image that closed the last one,
      // or the slideshow appears to stall for a whole interval.
      if (this.order.length > 1 && this.ids[this.order[0]] === shown) {
        const swap = 1 + Math.floor(this.rng() * (this.order.length - 1));
        [this.order[0], this.order[swap]] = [this.order[swap], this.order[0]];
      }
    }
    return this.currentId();
  }

  previous(): string | null {
    if (this.order.length === 0) return null;
    this.cursor = (this.cursor - 1 + this.order.length) % this.order.length;
    return this.currentId();
  }

  private rebuildOrder(keepCursorAtZero = false): void {
    this.order = this.ids.map((_, i) => i);
    if (this.mode === 'shuffle') {
      for (let i = this.order.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [this.order[i], this.order[j]] = [this.order[j], this.order[i]];
      }
    }
    if (!keepCursorAtZero) {
      this.cursor = this.order.length === 0 ? 0 : this.cursor % this.order.length;
    } else {
      this.cursor = 0;
    }
  }
}
