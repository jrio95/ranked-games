import { createRng } from '../rng';
import type { GameDefinition, GameInput, GameResult } from '../types';

/**
 * Memoria numérica: a number shows for a moment, then hides, and the player
 * types it back. Each right answer adds a digit. The first mistake, or no
 * answer in time, ends the game. Score = digits of the longest number recalled.
 */
export const DIGITS = {
  startDigits: 3,
  maxDigits: 20,
  /** Before the first number, so the player can get ready. */
  firstShowAt: 600,
  showBaseMs: 700,
  showPerDigitMs: 400,
  answerBaseMs: 3000,
  answerPerDigitMs: 700,
  /** Pause after a right answer, before the next number shows. */
  feedbackMs: 900,
} as const;

/** The digits typed by the player, as text: "0" matters at the start. */
export type DigitsAction = string;

export interface DigitsState {
  /** One number per round, each one digit longer than the last. */
  readonly numbers: readonly string[];
  readonly round: number;
  /** When the current number shows. */
  readonly roundStart: number;
  /** Digits of the longest number recalled so far. */
  readonly best: number;
  readonly over: boolean;
  readonly failure: 'wrong' | 'timeout' | null;
  /** The answer that ended the game, for the result screen. */
  readonly lastAnswer: string | null;
  /** Answers sent while the number was still showing. A normal app never sends them. */
  readonly early: number;
}

export type DigitsPhase =
  | { readonly kind: 'ready'; readonly round: number; readonly showAt: number }
  | {
      readonly kind: 'show';
      readonly round: number;
      readonly number: string;
      readonly hideAt: number;
    }
  | {
      readonly kind: 'answer';
      readonly round: number;
      readonly length: number;
      readonly deadline: number;
    }
  | {
      readonly kind: 'right';
      readonly round: number;
      readonly number: string;
      readonly nextAt: number;
    }
  | {
      readonly kind: 'finished';
      readonly best: number;
      readonly failure: 'wrong' | 'timeout' | null;
      /** The number the player missed, or null after a perfect game. */
      readonly number: string | null;
      readonly answer: string | null;
    };

export function showMs(digits: number): number {
  return DIGITS.showBaseMs + DIGITS.showPerDigitMs * digits;
}

export function answerMs(digits: number): number {
  return DIGITS.answerBaseMs + DIGITS.answerPerDigitMs * digits;
}

const digitsOf = (round: number): number => DIGITS.startDigits + round;
const hideAt = (s: DigitsState): number => s.roundStart + showMs(digitsOf(s.round));
const deadline = (s: DigitsState): number => hideAt(s) + answerMs(digitsOf(s.round));

export function digitsNumbers(seed: string): string[] {
  const rng = createRng(`digits:v1:${seed}`);
  const numbers: string[] = [];
  for (let digits = DIGITS.startDigits; digits <= DIGITS.maxDigits; digits++) {
    let number = String(rng.int(1, 9));
    while (number.length < digits) number += String(rng.int(0, 9));
    numbers.push(number);
  }
  return numbers;
}

function advance(s: DigitsState, t: number): DigitsState {
  if (s.over || t <= deadline(s)) return s;
  return { ...s, over: true, failure: 'timeout' };
}

function apply(s: DigitsState, input: GameInput<DigitsAction>): DigitsState {
  const state = advance(s, input.t);
  if (state.over) return state;
  if (input.t < hideAt(state)) return { ...state, early: state.early + 1 };
  if (input.a !== state.numbers[state.round]) {
    return { ...state, over: true, failure: 'wrong', lastAnswer: input.a };
  }
  const round = state.round + 1;
  return {
    ...state,
    round,
    roundStart: input.t + DIGITS.feedbackMs,
    best: digitsOf(state.round),
    over: round >= state.numbers.length,
  };
}

function result(s: DigitsState): GameResult {
  return { score: s.best, flags: s.early > 0 ? ['answer-while-showing'] : [], breakdown: [s.best] };
}

/** Longest possible game: every round shown in full and answered at the last moment. */
function longestGameMs(): number {
  let total = DIGITS.firstShowAt;
  for (let digits = DIGITS.startDigits; digits <= DIGITS.maxDigits; digits++) {
    total += showMs(digits) + answerMs(digits) + DIGITS.feedbackMs;
  }
  return total;
}

export const digitsGame: GameDefinition<DigitsState, DigitsAction> = {
  id: 'digits',
  version: 1,
  scoreOrder: 'desc',
  scoreUnit: 'points',
  limits: {
    minScore: 0,
    maxScore: DIGITS.maxDigits,
    maxDurationMs: longestGameMs(),
    maxInputs: 100,
  },
  init(seed) {
    return {
      numbers: digitsNumbers(seed),
      round: 0,
      roundStart: DIGITS.firstShowAt,
      best: 0,
      over: false,
      failure: null,
      lastAnswer: null,
      early: 0,
    };
  },
  parseAction(raw) {
    return typeof raw === 'string' && /^[0-9]{1,20}$/.test(raw) ? raw : null;
  },
  apply,
  advance,
  isFinished: (s) => s.over,
  result,
};

/** Pure view helper for the UI: what to draw at clock time `t`. */
export function digitsPhaseAt(s: DigitsState, t: number): DigitsPhase {
  const state = advance(s, t);
  if (state.over) {
    const missed = state.failure === null ? null : (state.numbers[state.round] ?? null);
    return {
      kind: 'finished',
      best: state.best,
      failure: state.failure,
      number: missed,
      answer: state.lastAnswer,
    };
  }
  const number = state.numbers[state.round] ?? '';
  if (state.round > 0 && t < state.roundStart) {
    return {
      kind: 'right',
      round: state.round - 1,
      number: state.numbers[state.round - 1] ?? '',
      nextAt: state.roundStart,
    };
  }
  if (t < state.roundStart) return { kind: 'ready', round: state.round, showAt: state.roundStart };
  if (t < hideAt(state)) return { kind: 'show', round: state.round, number, hideAt: hideAt(state) };
  return { kind: 'answer', round: state.round, length: number.length, deadline: deadline(state) };
}
