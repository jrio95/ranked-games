import { createRng, type Rng } from '../rng';
import type { GameDefinition, GameInput, GameResult } from '../types';

/**
 * Cálculo rápido: 60 seconds of mental arithmetic. Problems get harder with
 * each answer, not with time, so everyone sees the same sequence. Each answer
 * moves to the next problem. Score = right answers minus wrong ones, never
 * below 0, so guessing does not pay.
 */
export const MATH = {
  durationMs: 60_000,
  /** More than anyone can answer in a minute. */
  problems: 300,
  /** Largest answer any problem can have. */
  maxAnswer: 999,
} as const;

export type MathOp = 'add' | 'sub' | 'mul' | 'div';

export interface MathProblem {
  readonly a: number;
  readonly b: number;
  readonly op: MathOp;
  readonly answer: number;
}

/** The player's answer to the current problem. */
export type MathAction = number;

export interface MathState {
  readonly problems: readonly MathProblem[];
  /** Index of the problem on screen. */
  readonly index: number;
  readonly right: number;
  readonly wrong: number;
  /** True once the clock reached the end. */
  readonly over: boolean;
}

function add(a: number, b: number): MathProblem {
  return { a, b, op: 'add', answer: a + b };
}

function sub(a: number, b: number): MathProblem {
  return { a, b, op: 'sub', answer: a - b };
}

function mul(a: number, b: number): MathProblem {
  return { a, b, op: 'mul', answer: a * b };
}

/** `quotient × divisor ÷ divisor`: divisions are always exact. */
function div(quotient: number, divisor: number): MathProblem {
  return { a: quotient * divisor, b: divisor, op: 'div', answer: quotient };
}

/** Difficulty climbs in four steps: one digit, tables, two digits, bigger numbers. */
function problemAt(rng: Rng, index: number): MathProblem {
  const kind = rng.int(0, 99);
  if (index < 6) {
    if (kind < 60) return add(rng.int(2, 9), rng.int(2, 9));
    const a = rng.int(6, 18);
    return sub(a, rng.int(2, a - 2));
  }
  if (index < 16) {
    if (kind < 35) return add(rng.int(11, 49), rng.int(3, 9));
    if (kind < 65) return sub(rng.int(12, 59), rng.int(3, 9));
    return mul(rng.int(2, 9), rng.int(2, 9));
  }
  if (index < 30) {
    if (kind < 30) return add(rng.int(12, 69), rng.int(12, 39));
    if (kind < 55) {
      const a = rng.int(30, 99);
      return sub(a, rng.int(11, a - 5));
    }
    if (kind < 80) return mul(rng.int(3, 12), rng.int(3, 12));
    return div(rng.int(2, 12), rng.int(2, 9));
  }
  if (kind < 25) return add(rng.int(45, 199), rng.int(25, 99));
  if (kind < 50) return sub(rng.int(100, 199), rng.int(15, 99));
  if (kind < 75) return mul(rng.int(11, 25), rng.int(3, 9));
  return div(rng.int(6, 25), rng.int(3, 12));
}

export function mathProblems(seed: string): MathProblem[] {
  const rng = createRng(`math:v1:${seed}`);
  return Array.from({ length: MATH.problems }, (_, i) => problemAt(rng, i));
}

function isOver(s: MathState): boolean {
  return s.over || s.index >= s.problems.length;
}

function advance(s: MathState, t: number): MathState {
  return !s.over && t >= MATH.durationMs ? { ...s, over: true } : s;
}

function apply(s: MathState, input: GameInput<MathAction>): MathState {
  const state = advance(s, input.t);
  if (isOver(state)) return state;
  const correct = state.problems[state.index]?.answer === input.a;
  return {
    ...state,
    index: state.index + 1,
    right: state.right + (correct ? 1 : 0),
    wrong: state.wrong + (correct ? 0 : 1),
  };
}

function result(s: MathState): GameResult {
  // Fast adults answer well under one problem a second on a phone keypad.
  const flags = s.right >= 90 ? ['superhuman'] : [];
  return { score: Math.max(0, s.right - s.wrong), flags, breakdown: [s.right, s.wrong] };
}

export const mathGame: GameDefinition<MathState, MathAction> = {
  id: 'math',
  version: 1,
  scoreOrder: 'desc',
  scoreUnit: 'points',
  limits: {
    minScore: 0,
    maxScore: MATH.problems,
    maxDurationMs: MATH.durationMs,
    maxInputs: MATH.problems,
  },
  init(seed) {
    return { problems: mathProblems(seed), index: 0, right: 0, wrong: 0, over: false };
  },
  parseAction(raw) {
    return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= MATH.maxAnswer
      ? raw
      : null;
  },
  apply,
  advance,
  isFinished: isOver,
  result,
};

/** Text of a problem for the screen, with proper minus, times and division signs. */
export function mathText(p: MathProblem): string {
  const sign = { add: '+', sub: '−', mul: '×', div: '÷' }[p.op];
  return `${p.a} ${sign} ${p.b}`;
}
