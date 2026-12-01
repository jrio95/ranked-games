import { describe, expect, it } from 'vitest';
import { dayKey, msUntilNextDay } from '../src/day';
import { dailyPoints, isBetter, topPercent } from '../src/ranking';

describe('ranking math', () => {
  it('rounds the top percent up, never flattering', () => {
    expect(topPercent(1, 1)).toBe(100);
    expect(topPercent(1, 3)).toBe(34);
    expect(topPercent(29, 100)).toBe(29);
    expect(topPercent(1, 1000)).toBe(1);
    expect(topPercent(1000, 1000)).toBe(100);
    expect(topPercent(1, 0)).toBe(100);
  });

  it('gives 1000 points to first and 0 to last', () => {
    expect(dailyPoints(1, 1)).toBe(1000);
    expect(dailyPoints(1, 5)).toBe(1000);
    expect(dailyPoints(3, 5)).toBe(500);
    expect(dailyPoints(5, 5)).toBe(0);
  });

  it('compares scores by the game order', () => {
    expect(isBetter('asc', 200, 250)).toBe(true);
    expect(isBetter('desc', 200, 250)).toBe(false);
    expect(isBetter('asc', 200, 200)).toBe(false);
  });
});

describe('daily reset', () => {
  it('uses the UTC day', () => {
    expect(dayKey(new Date('2026-12-01T23:30:00-05:00'))).toBe('2026-12-02');
    expect(dayKey(new Date('2026-12-01T00:30:00+01:00'))).toBe('2026-11-30');
  });

  it('counts down to the next 00:00 UTC', () => {
    expect(msUntilNextDay(new Date('2026-12-01T23:59:59.000Z'))).toBe(1000);
  });
});
