import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MATH, mathGame, mathProblems, mathText } from '../src/games/math';
import { replay } from '../src/replay';

const SEED = '2026-12-03';

describe('math problems', () => {
  it('are the same for everyone on the same day', () => {
    expect(mathProblems(SEED)).toEqual(mathProblems(SEED));
    expect(mathProblems(SEED)).not.toEqual(mathProblems('2026-12-04'));
  });

  it('have whole answers that fit the keypad, with exact divisions', () => {
    for (const seed of ['a', 'b', 'c', SEED]) {
      for (const p of mathProblems(seed)) {
        expect(Number.isInteger(p.answer)).toBe(true);
        expect(p.answer).toBeGreaterThanOrEqual(1);
        expect(p.answer).toBeLessThanOrEqual(MATH.maxAnswer);
        if (p.op === 'div') expect(p.a % p.b).toBe(0);
      }
    }
  });

  it('get harder as the player answers', () => {
    const problems = mathProblems(SEED);
    const mean = (from: number, to: number) =>
      problems.slice(from, to).reduce((sum, p) => sum + p.answer, 0) / (to - from);
    expect(mean(30, 80)).toBeGreaterThan(mean(0, 6) * 4);
  });

  it('prints with real signs', () => {
    expect(mathText({ a: 12, b: 3, op: 'div', answer: 4 })).toBe('12 ÷ 3');
    expect(mathText({ a: 9, b: 4, op: 'sub', answer: 5 })).toBe('9 − 4');
  });
});

describe('math scoring', () => {
  const answers = (seed: string) => mathProblems(seed).map((p) => p.answer);

  it('counts right answers minus wrong ones', () => {
    const right = answers(SEED);
    const inputs = [
      { t: 1000, a: right[0] },
      { t: 2000, a: right[1] },
      { t: 3000, a: (right[2] ?? 0) + 1 },
      { t: 4000, a: right[3] },
    ];
    const out = replay(mathGame, SEED, inputs);
    expect(out.ok && out.result).toEqual({ score: 2, flags: [], breakdown: [3, 1] });
  });

  it('never goes below zero', () => {
    const inputs = Array.from({ length: 10 }, (_, i) => ({ t: 1000 + i * 100, a: 0 }));
    const out = replay(mathGame, SEED, inputs);
    expect(out.ok && out.result.score).toBe(0);
  });

  it('ends at 60 seconds', () => {
    const right = answers(SEED);
    const inputs = [
      { t: 59_999, a: right[0] },
      { t: 60_000, a: right[1] },
    ];
    const out = replay(mathGame, SEED, inputs);
    expect(out.ok && out.result.breakdown).toEqual([1, 0]);
  });

  it('accepts only whole answers the keypad can type', () => {
    expect(mathGame.parseAction(42)).toBe(42);
    expect(mathGame.parseAction(0)).toBe(0);
    expect(mathGame.parseAction(-1)).toBeNull();
    expect(mathGame.parseAction(4.5)).toBeNull();
    expect(mathGame.parseAction(1000)).toBeNull();
    expect(mathGame.parseAction('42')).toBeNull();
  });

  it('scores any input log inside the limits, the same way every time', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 10 }),
        fc.array(
          fc.record({
            t: fc.integer({ min: 0, max: MATH.durationMs }),
            a: fc.integer({ min: 0, max: MATH.maxAnswer }),
          }),
          { maxLength: 120 },
        ),
        (seed, raw) => {
          const inputs = [...raw].sort((x, y) => x.t - y.t);
          const first = replay(mathGame, seed, inputs);
          expect(first).toEqual(replay(mathGame, seed, inputs));
          expect(first.ok).toBe(true);
          if (first.ok) {
            expect(first.result.score).toBeGreaterThanOrEqual(0);
            expect(first.result.score).toBeLessThanOrEqual(inputs.length);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
