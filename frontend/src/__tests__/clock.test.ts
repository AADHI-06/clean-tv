import { describe, expect, it } from 'vitest';
import { formatTime, greetingFor } from '../hooks/useClock';

const at = (h: number, m = 0) => new Date(2026, 0, 9, h, m);

describe('formatTime', () => {
  it('formats 24-hour time with padding', () => {
    expect(formatTime(at(9, 5), '24h')).toBe('09:05');
    expect(formatTime(at(0, 0), '24h')).toBe('00:00');
    expect(formatTime(at(23, 59), '24h')).toBe('23:59');
  });

  it('formats 12-hour time including the midnight and noon edges', () => {
    expect(formatTime(at(0, 0), '12h')).toBe('12:00 AM');
    expect(formatTime(at(12, 0), '12h')).toBe('12:00 PM');
    expect(formatTime(at(13, 7), '12h')).toBe('01:07 PM');
  });
});

describe('greetingFor', () => {
  it('changes through the day', () => {
    expect(greetingFor(at(8), null)).toBe('Good Morning');
    expect(greetingFor(at(14), null)).toBe('Good Afternoon');
    expect(greetingFor(at(20), null)).toBe('Good Evening');
    expect(greetingFor(at(23), null)).toBe('Good Night');
    expect(greetingFor(at(3), null)).toBe('Good Night');
  });

  it('includes a name when one is set', () => {
    expect(greetingFor(at(8), 'Aadhi')).toBe('Good Morning, Aadhi');
  });
});
