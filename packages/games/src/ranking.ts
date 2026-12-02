import type { ScoreOrder } from './types';

/** True when score `a` ranks strictly ahead of score `b`. */
export function isBetter(order: ScoreOrder, a: number, b: number): boolean {
  return order === 'asc' ? a < b : a > b;
}

/**
 * "Top X %" shown after a game. `position` is 1-based: 1 + number of strictly
 * better scores. Rounded up, so the claim is never better than the truth.
 */
export function topPercent(position: number, total: number): number {
  if (total <= 0) return 100;
  return Math.min(100, Math.max(1, Math.ceil((100 * position) / total)));
}

/**
 * Daily points, 0 to 1000, linear by position: 1000 for first, 0 for last.
 * Makes games with different units (ms, hits) add up in leagues.
 */
export function dailyPoints(position: number, total: number): number {
  if (total <= 1) return 1000;
  const clamped = Math.min(Math.max(position, 1), total);
  return Math.round((1000 * (total - clamped)) / (total - 1));
}
