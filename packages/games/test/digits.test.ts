import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  answerMs,
  DIGITS,
  digitsGame,
  digitsNumbers,
  digitsPhaseAt,
  showMs,
} from '../src/games/digits';
import { replay } from '../src/replay';

const SEED = '2026-12-03';

/** Answers every round right, `delay` ms after the number hides. */
function perfectInputs(seed: string, delay: (digits: number) => number) {
  const inputs: { t: number; a: string }[] = [];
  let showAt = DIGITS.firstShowAt;
  for (const number of digitsNumbers(seed)) {
    const t = showAt + showMs(number.length) + delay(number.length);
    inputs.push({ t, a: number });
    showAt = t + DIGITS.feedbackMs;
  }
  return inputs;
}

describe('digits numbers', () => {
  it('grow one digit a round and never start with 0', () => {
    const numbers = digitsNumbers(SEED);
    expect(numbers).toEqual(digitsNumbers(SEED));
    expect(numbers).not.toEqual(digitsNumbers('2026-12-04'));
    numbers.forEach((n, i) => {
      expect(n).toMatch(/^[1-9][0-9]*$/);
      expect(n.length).toBe(DIGITS.startDigits + i);
    });
    expect(numbers.at(-1)?.length).toBe(DIGITS.maxDigits);
  });
});

describe('digits game', () => {
  it('shows, hides, waits for the answer and shows the next number', () => {
    const [first = '', second = ''] = digitsNumbers(SEED);
    let s = digitsGame.init(SEED);
    expect(digitsPhaseAt(s, 0)).toMatchObject({ kind: 'ready', round: 0 });
    const hide = DIGITS.firstShowAt + showMs(3);
    expect(digitsPhaseAt(s, DIGITS.firstShowAt)).toMatchObject({ kind: 'show', number: first });
    expect(digitsPhaseAt(s, hide)).toMatchObject({ kind: 'answer', length: 3 });
    s = digitsGame.apply(s, { t: hide + 1500, a: first });
    expect(digitsPhaseAt(s, hide + 1600)).toMatchObject({ kind: 'right', number: first });
    expect(digitsPhaseAt(s, hide + 1500 + DIGITS.feedbackMs)).toMatchObject({
      kind: 'show',
      number: second,
    });
  });

  it('ends on the first wrong answer, scoring the longest number recalled', () => {
    const [first = '', second = ''] = digitsNumbers(SEED);
    const hide1 = DIGITS.firstShowAt + showMs(3);
    const hide2 = hide1 + 1000 + DIGITS.feedbackMs + showMs(4);
    const wrong = second.replace(/.$/, (d) => String((Number(d) + 1) % 10));
    const inputs = [
      { t: hide1 + 1000, a: first },
      { t: hide2 + 1000, a: wrong },
    ];
    const out = replay(digitsGame, SEED, inputs);
    expect(out.ok && out.result.score).toBe(3);
    let s = digitsGame.init(SEED);
    for (const input of inputs) s = digitsGame.apply(s, input);
    expect(digitsPhaseAt(s, hide2 + 2000)).toEqual({
      kind: 'finished',
      best: 3,
      failure: 'wrong',
      number: second,
      answer: wrong,
    });
  });

  it('ends when time runs out', () => {
    const s = digitsGame.init(SEED);
    const deadline = DIGITS.firstShowAt + showMs(3) + answerMs(3);
    expect(digitsGame.isFinished(digitsGame.advance(s, deadline))).toBe(false);
    const late = digitsGame.advance(s, deadline + 1);
    expect(digitsGame.isFinished(late)).toBe(true);
    expect(digitsPhaseAt(late, deadline + 1)).toMatchObject({
      kind: 'finished',
      failure: 'timeout',
    });
  });

  it('ignores and flags answers sent while the number shows', () => {
    const [first = ''] = digitsNumbers(SEED);
    const out = replay(digitsGame, SEED, [{ t: DIGITS.firstShowAt + 10, a: first }]);
    expect(out.ok && out.result).toEqual({
      score: 0,
      flags: ['answer-while-showing'],
      breakdown: [0],
    });
  });

  it('allows a perfect game even at the slowest pace', () => {
    const slowest = perfectInputs(SEED, answerMs);
    const out = replay(digitsGame, SEED, slowest);
    expect(out.ok && out.result.score).toBe(DIGITS.maxDigits);
    expect(slowest.at(-1)?.t).toBeLessThanOrEqual(digitsGame.limits.maxDurationMs);
  });

  it('accepts only digits', () => {
    expect(digitsGame.parseAction('0123')).toBe('0123');
    expect(digitsGame.parseAction('12a')).toBeNull();
    expect(digitsGame.parseAction('')).toBeNull();
    expect(digitsGame.parseAction(123)).toBeNull();
    expect(digitsGame.parseAction('1'.repeat(21))).toBeNull();
  });

  it('scores any input log inside the limits', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 10 }),
        fc.array(
          fc.record({
            t: fc.integer({ min: 0, max: 120_000 }),
            a: fc.stringMatching(/^[0-9]{1,8}$/),
          }),
          { maxLength: 30 },
        ),
        (seed, raw) => {
          const inputs = [...raw].sort((x, y) => x.t - y.t);
          const out = replay(digitsGame, seed, inputs);
          expect(out.ok).toBe(true);
          if (out.ok) {
            expect(out.result.score).toBeGreaterThanOrEqual(0);
            expect(out.result.score).toBeLessThanOrEqual(DIGITS.maxDigits);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
