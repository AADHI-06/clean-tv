import { describe, expect, it } from 'vitest';
import { formatDateLine, formatTime, greetingFor, ordinal, timeParts } from '../hooks/useClock';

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
    expect(formatTime(at(13, 7), '12h')).toBe('1:07 PM');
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

describe('timeParts (AM/PM shown smaller beside the digits)', () => {
  it('splits the period off in 12-hour mode', () => {
    expect(timeParts(at(22, 1), '12h')).toEqual({ digits: '10:01', period: 'PM' });
    expect(timeParts(at(0, 0), '12h')).toEqual({ digits: '12:00', period: 'AM' });
    expect(timeParts(at(16, 30), '12h')).toEqual({ digits: '4:30', period: 'PM' });
  });

  it('has no period in 24-hour mode', () => {
    expect(timeParts(at(22, 1), '24h')).toEqual({ digits: '22:01', period: null });
  });
});

describe('ordinal and formatDateLine ("Wednesday 9th December")', () => {
  it('uses the right English suffix, including 11th-13th', () => {
    const cases: [number, string][] = [[1, '1st'], [2, '2nd'], [3, '3rd'], [4, '4th'], [9, '9th'], [11, '11th'], [12, '12th'], [13, '13th'], [21, '21st'], [22, '22nd'], [23, '23rd'], [30, '30th'], [31, '31st']];
    for (const [n, want] of cases) expect(ordinal(n)).toBe(want);
  });

  it('puts weekday, ordinal day, then month', () => {
    const d = new Date(2026, 11, 9, 0, 28);
    const weekday = d.toLocaleDateString(undefined, { weekday: 'long' });
    const month = d.toLocaleDateString(undefined, { month: 'long' });
    expect(formatDateLine(d)).toBe(`${weekday} 9th ${month}`);
  });
});
