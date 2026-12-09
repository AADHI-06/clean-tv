import { describe, expect, it } from 'vitest';
import { dateParts, formatTime, greetingFor, timeParts } from '../hooks/useClock';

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

describe('dateParts', () => {
  it('puts the day before the month', () => {
    const d = new Date(2026, 9, 22, 22, 1);
    const { weekday, dayMonth } = dateParts(d);
    expect(weekday).toBe(d.toLocaleDateString(undefined, { weekday: 'long' }));
    expect(dayMonth).toBe(`22 ${d.toLocaleDateString(undefined, { month: 'long' })}`);
  });
});
