export type Direction = 'up' | 'down' | 'left' | 'right';

export interface FocusRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Items in the same group are preferred when moving along a row/column. */
  group?: string;
  disabled?: boolean;
}

interface Centre {
  id: string;
  cx: number;
  cy: number;
  rect: FocusRect;
}

/**
 * Spatial navigation. Picks the nearest candidate in the travel direction,
 * weighting cross-axis drift so a remote press feels predictable instead of
 * diagonal. Pure geometry, so the behaviour is unit-tested rather than
 * eyeballed on a TV.
 */
export function pickNeighbour(rects: FocusRect[], currentId: string, dir: Direction): string | null {
  const items = rects.filter((r) => !r.disabled);
  const current = items.find((r) => r.id === currentId);
  if (!current) return items[0]?.id ?? null;

  const c: Centre = centre(current);
  const inLine = items.filter((r) => r.id !== currentId).map(centre).filter((o) => inDirection(c, o, dir));

  // Two tiers. Anything that shares the perpendicular axis with the current
  // element wins outright — pressing Right along the footer must stay in the
  // footer even when a shortcut tile above it is closer in raw distance.
  // Only when that tier is empty does navigation jump to another row, and
  // then only to something genuinely more ahead than sideways.
  const aligned = inLine.filter((o) => overlapsPerpendicular(current, o.rect, dir));
  const candidates = aligned.length > 0 ? aligned : inLine.filter((o) => mostlyAhead(c, o, dir));

  if (candidates.length === 0) return null;

  let best: Centre | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const o of candidates) {
    const along = Math.abs(dir === 'left' || dir === 'right' ? o.cx - c.cx : o.cy - c.cy);
    const across = Math.abs(dir === 'left' || dir === 'right' ? o.cy - c.cy : o.cx - c.cx);
    // Cross-axis drift costs four times as much as travel distance.
    let score = along + across * 4;
    if (o.rect.group && o.rect.group === current.group) score -= 1;
    if (score < bestScore) {
      bestScore = score;
      best = o;
    }
  }
  return best?.id ?? null;
}

function centre(r: FocusRect): Centre {
  return { id: r.id, cx: r.x + r.width / 2, cy: r.y + r.height / 2, rect: r };
}

/** True when the two elements share the axis perpendicular to travel. */
function overlapsPerpendicular(from: FocusRect, to: FocusRect, dir: Direction): boolean {
  return dir === 'left' || dir === 'right'
    ? spansOverlap(from.y, from.y + from.height, to.y, to.y + to.height)
    : spansOverlap(from.x, from.x + from.width, to.x, to.x + to.width);
}

/**
 * Used only for cross-row jumps, when nothing shares the perpendicular axis.
 * The target has to be roughly ahead rather than off to one side: up to
 * twice as much sideways drift as forward travel is allowed, which reaches
 * the last tile of the row above but not the opposite corner of the screen.
 */
const MAX_DRIFT_RATIO = 2;

function mostlyAhead(from: Centre, to: Centre, dir: Direction): boolean {
  const horizontal = dir === 'left' || dir === 'right';
  const along = Math.abs(horizontal ? to.cx - from.cx : to.cy - from.cy);
  const across = Math.abs(horizontal ? to.cy - from.cy : to.cx - from.cx);
  return across <= along * MAX_DRIFT_RATIO;
}

function spansOverlap(a1: number, a2: number, b1: number, b2: number): boolean {
  return Math.min(a2, b2) - Math.max(a1, b1) > 1;
}

function inDirection(from: Centre, to: Centre, dir: Direction): boolean {
  const dx = to.cx - from.cx;
  const dy = to.cy - from.cy;
  const eps = 1;
  switch (dir) {
    case 'left':
      return dx < -eps;
    case 'right':
      return dx > eps;
    case 'up':
      return dy < -eps;
    case 'down':
      return dy > eps;
  }
}

export type RemoteKey = Direction | 'ok' | 'back' | null;

/**
 * Maps keyboard and TV remote key events to logical actions. TV remotes
 * report arrows and Enter as normal keys; Back arrives as Escape, Backspace
 * or the Android `GoBack`/keyCode 10009 depending on platform.
 */
export function mapKey(e: Pick<KeyboardEvent, 'key' | 'keyCode'>): RemoteKey {
  switch (e.key) {
    case 'ArrowUp':
      return 'up';
    case 'ArrowDown':
      return 'down';
    case 'ArrowLeft':
      return 'left';
    case 'ArrowRight':
      return 'right';
    case 'Enter':
    case ' ':
      return 'ok';
    case 'Escape':
    case 'Backspace':
    case 'BrowserBack':
    case 'GoBack':
      return 'back';
    default:
      break;
  }
  if (e.keyCode === 10009 || e.keyCode === 461) return 'back'; // Tizen / webOS back
  return null;
}
