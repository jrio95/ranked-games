import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createRng } from '../src/rng';

const take = (seed: string, n: number) => {
  const rng = createRng(seed);
  return Array.from({ length: n }, () => rng.next());
};

describe('createRng', () => {
  it('repeats the same sequence for the same seed', () => {
    expect(take('2026-12-01:reaction', 1000)).toEqual(take('2026-12-01:reaction', 1000));
  });

  it('gives different sequences for different seeds', () => {
    expect(take('a', 10)).not.toEqual(take('b', 10));
  });

  it('keeps known values, so a change to the algorithm cannot slip in', () => {
    // Pinned outputs. If this fails, every daily game would change for players.
    expect(take('ranked-games', 3)).toEqual(GOLDEN);
  });

  it('returns floats in [0, 1)', () => {
    for (const v of take('range', 10_000)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('int() stays inside the inclusive range', () => {
    fc.assert(
      fc.property(
        fc.string(),
        fc.integer({ min: -1000, max: 1000 }),
        fc.nat(500),
        (seed, min, span) => {
          const rng = createRng(seed);
          for (let i = 0; i < 20; i++) {
            const v = rng.int(min, min + span);
            expect(Number.isInteger(v)).toBe(true);
            expect(v).toBeGreaterThanOrEqual(min);
            expect(v).toBeLessThanOrEqual(min + span);
          }
        },
      ),
    );
  });

  it('int() rejects an empty range', () => {
    expect(() => createRng('x').int(5, 4)).toThrow(RangeError);
  });

  it('pick() rejects an empty list', () => {
    expect(() => createRng('x').pick([])).toThrow(RangeError);
  });
});

const GOLDEN = [0.36943847918882966, 0.9891180212143809, 0.059451788663864136];
